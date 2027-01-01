import { protectSubscriptionTransition } from "../../server/subscriptionBookMerge.js";
import { resetNoticeScope, noticeRevision } from "../noticeStore.js";
/**
 * Sincronización con Supabase (solo en la versión del navegador / Pages).
 *
 * El hogar entero vive en UNA fila de `panel_state` por persona, protegida con
 * RLS (cada quien solo lee y escribe la suya). Cada aparato:
 *  - guarda local como siempre (funciona sin internet);
 *  - sube lo nuevo poco después de cada guardado;
 *  - baja lo de la nube al abrir, al volver a la pestaña, al recuperar internet
 *    y cada minuto con la pestaña abierta;
 *  - si los dos lados cambiaron, une con merge.js en vez de pisar; si no se sabe
 *    qué era lo último en común, pregunta en vez de adivinar.
 * `rev` sube en cada escritura; una escritura con un `rev` viejo no entra, así
 * dos aparatos nunca se pisan en silencio.
 *
 * Varias personas pueden usar el mismo aparato: cada una entra con su cuenta.
 * Al salir, su hogar se quita del aparato (ya está en la nube) y lo que no se
 * alcanzó a subir queda aparte, a su nombre, hasta que vuelva a entrar.
 */
import { commitPanelModel, listPanelChanges, listPanelSnapshots, readPanelRevision, restorePanelRevision } from "./backend.js";
import { olvidarSnapshotPublicado, publicarSnapshotRitmo } from "./ritmoSnapshotSync.js";
import { describeVersions, restoreBlocker, protectedCloudRestoreError, ProtectedCloudRestoreError } from "./versions.js";
import { clientApi, isBlankHousehold, setPersistListener, setQuotaRecovery } from "../clientStore.js";
import { STORAGE_KEY, isModelShape } from "../storageSafety.js";
import { CLOUD_LIMIT_BYTES, cloudModelSize } from "../storageCapacity.js";
import { setIdFloor } from "../../server/plansJournal.js";
import { mergeModels, modelCounts, sameValue } from "./merge.js";
import { sinPatrimonioMensual } from "../patrimonioMensual.js";
import { guardarChoques } from "./choques.js";
import { anotarError, subirErrores } from "../registroErrores.js";
import { soltarAvisosAlSalir } from "../pushClient.js";
import { ALREADY_REGISTERED, CONFIRM_PENDING, START_FAILED, OFFLINE_LOCAL, authMessage, canOpenOffline, isNetworkFailure } from "./authMessages.js";

const META_KEY = `${STORAGE_KEY}.sync`;
// Separado de la base y su comparación CAS entre pestañas: solo evidencia de UI.
const SYNC_STATUS_KEY = `${STORAGE_KEY}.sync-status`;
const CONFIG_KEY = `${STORAGE_KEY}.supabase`;
const AUTH_KEY = "panel-financiero-auth";
/** Lo que una persona dejó sin subir (o su respaldo) mientras otra usa el aparato. */
const STASH_PREFIX = `${STORAGE_KEY}.pendiente.`;
const TABLE = "panel_state";
export const SYNC_EVENT = "panel-sync-applied";

const listeners = new Set();
let status = { state: "off", message: "", email: "", lastSync: null, pending: null, choice: null };
let client = null;
let clientConfigKey = "";
let userId = null;
let writes = 0;
let running = false;
let again = false;
let pushTimer = null;
let pollTimer = null;
let wired = false;
let authWired = false;
/** Abierto con lo de este aparato porque Supabase no contestó al arrancar. */
let offlineLocal = false;
let retrying = false;

function setStatus(patch) {
  status = { ...status, ...(patch.state ? {bankReview:null} : {}), ...patch };
  if (["off", "needs-config", "signed-out", "recovery"].includes(patch.state)) {
    status = { ...status, lastSync: null, pending: null };
  }
  for (const fn of listeners) fn(status);
}

export function getStatus() {
  return status;
}

export function subscribe(fn) {
  listeners.add(fn);
  fn(status);
  return () => listeners.delete(fn);
}

/* ---------- configuración ---------- */

function bakedConfig() {
  const url = import.meta.env?.VITE_SUPABASE_URL || "";
  const key = import.meta.env?.VITE_SUPABASE_ANON_KEY || "";
  return url && key ? { url, key, baked: true } : null;
}

export function validConfig(url, key) {
  try {
    const parsed = new URL(String(url).trim());
    if (parsed.protocol !== "https:") return false;
  } catch {
    return false;
  }
  return String(key || "").trim().length > 20;
}

export function getConfig() {
  const baked = bakedConfig();
  if (baked) return baked;
  try {
    const saved = JSON.parse(localStorage.getItem(CONFIG_KEY) || "null");
    if (saved && validConfig(saved.url, saved.key)) return { url: saved.url, key: saved.key, baked: false };
  } catch {
    // sin configuración
  }
  return null;
}

export function saveConfig(url, key) {
  if (!validConfig(url, key)) throw new Error("Revisa la URL (empieza con https://) y la clave anon.");
  const previousProject = projectScope();
  localStorage.setItem(CONFIG_KEY, JSON.stringify({ url: String(url).trim().replace(/\/+$/, ""), key: String(key).trim() }));
  client = null;
  if (previousProject !== projectScope()) {
    forgetSyncStamp();
    setStatus({ lastSync: null, pending: null });
  }
  return start();
}

export function forgetConfig() {
  localStorage.removeItem(CONFIG_KEY);
  forgetSyncStamp();
  client = null;
  setStatus({ state: "needs-config", message: "", email: "", choice: null });
}

async function getClient() {
  const config = getConfig();
  if (!config) return null;
  const cacheKey = `${config.url}|${config.key}`;
  if (client && clientConfigKey === cacheKey) return client;
  const { createClient } = await import("@supabase/supabase-js");
  authWired = false;
  client = createClient(config.url, config.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: AUTH_KEY, flowType: "pkce" },
  });
  clientConfigKey = cacheKey;
  return client;
}

/* ---------- metadatos locales ---------- */

function readMeta() {
  try {
    return JSON.parse(localStorage.getItem(META_KEY) || "null") || {};
  } catch {
    return {};
  }
}

function writeMeta(meta) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    // No cabe la base: al unir se busca esa versión en la nube (ver recoverBase).
    localStorage.setItem(META_KEY, JSON.stringify({ ...meta, base: null }));
  }
}

function projectScope() {
  return getConfig()?.url?.replace(/\/+$/, "") || null;
}

/** Solo una fecha del hogar/proyecto actual; nunca una de otro usuario. */
function readSyncStamp() {
  try {
    return JSON.parse(localStorage.getItem(SYNC_STATUS_KEY) || "null");
  } catch {
    return null;
  }
}

function lastGoodSync(owner) {
  const record = readSyncStamp();
  const date = record?.lastSync;
  const project = projectScope();
  if (!owner || !project || record?.owner !== owner || record?.project !== project
    || typeof date !== "string" || !Number.isFinite(Date.parse(date))) return null;
  return new Date(date).toISOString() === date ? date : null;
}

/** No retener identidad ni fecha en este aparato tras una salida explícita. */
function forgetSyncStamp(owner = null) {
  try {
    if (!owner || readSyncStamp()?.owner === owner) localStorage.removeItem(SYNC_STATUS_KEY);
  } catch {
    // Un fallo de almacenamiento no impide salir o conectar.
  }
}

/**
 * true: hay cambios; false: coinciden la base y el hogar; null: sin evidencia
 * suficiente (una base que no cupo en disco no prueba que esté al día).
 */
function pendingFor(owner) {
  const meta = readMeta();
  if (!owner || meta.userId !== owner) return null;
  if (meta.dirty) return true;
  if (!meta.base) return null;
  try {
    // exportModel inicializa una casa vacía si no hay modelo. Un indicador no debe hacerlo.
    if (localStorage.getItem(STORAGE_KEY) == null) return null;
    return needsSync(meta);
  } catch {
    return null;
  }
}

function pendingNow(owner) {
  const pending = pendingFor(owner);
  // Un guardado confirmado localmente puede no haber podido marcar dirty.
  return pending == null && readMeta().userId === owner && status.pending === true ? true : pending;
}

/** Solo los tres caminos de sincronización confirmada llaman a este helper. */
function confirmedSync(owner, project) {
  if (userId !== owner || !project || project !== projectScope()) return;
  const lastSync = new Date().toISOString();
  try {
    localStorage.setItem(SYNC_STATUS_KEY, JSON.stringify({ owner, project, lastSync }));
  } catch {
    // La confirmación aún es válida en memoria. No deshacer guardado por
    // falta de espacio ni modificar la base/dirty de la sincronización.
  }
  setStatus({ state: "ok", lastSync, pending: pendingFor(owner), message: "", choice: null });
}

// The model and metadata are shared by browser tabs. A per-module counter
// alone cannot notice a write performed by a second tab while a fetch awaits.
function syncSnapshot() {
  return { model: localStorage.getItem(STORAGE_KEY), meta: localStorage.getItem(META_KEY) };
}
function sameSnapshot(a, b) {
  return a.model === b.model && a.meta === b.meta;
}
function needsSync(meta, model = clientApi.exportModel()) {
  // A full (or even compact) dirty-metadata write can fail after the actual
  // transaction was saved. Trust the data/base comparison, not a clean bit.
  return Boolean(meta.dirty) || !meta.base || !sameValue(model, meta.base);
}
function commitLocalBase(owner, rev, model, snapshot, previousMeta) {
  if (userId !== owner) return "cancelled";
  const currentMeta = readMeta();
  // Another tab may have advanced the base while this RPC was in flight.
  // Never overwrite its newer metadata; compare again on the next iteration.
  if (currentMeta.userId !== previousMeta.userId || currentMeta.baseRev !== previousMeta.baseRev) return "retry";
  const dirty = localStorage.getItem(STORAGE_KEY) !== snapshot.model || !sameValue(clientApi.exportModel(), model);
  writeMeta({ userId: owner, baseRev: rev, base: model, dirty });
  return dirty ? "retry" : "ok";
}

function deviceLabel() {
  try {
    return window.matchMedia("(max-width: 760px)").matches ? "móvil" : "computadora";
  } catch {
    return "aparato";
  }
}

/** Un hogar "vacío": la misma definición que usa el respaldo (clientStore). */
export const isBlankModel = isBlankHousehold;

/**
 * Sin red, o con Supabase sin contestar (proyecto pausado), el panel no se
 * queda en «Entra a tu cuenta»: si este aparato ya tiene el hogar de quien
 * entró la última vez (y no salió), se abre con lo guardado aquí. Lo que se
 * anote queda marcado para subir, y al volver la conexión se entra solo y se
 * une con la nube como siempre. Un aparato donde nadie ha entrado sigue
 * pidiendo la cuenta.
 * @returns {boolean} si se abrió con lo local
 */
function openOffline() {
  const meta = readMeta();
  if (!meta.userId) return false;
  offlineLocal = true;
  userId = null;
  setStatus({ state: "offline", email: "", choice: null, message: OFFLINE_LOCAL,
    lastSync: lastGoodSync(meta.userId), pending: pendingFor(meta.userId) });
  return true;
}

/** Vuelve a intentar entrar (al recuperar internet, al volver a la app, cada minuto). */
function retryStart() {
  if (retrying) return;
  retrying = true;
  start().catch(() => {}).finally(() => { retrying = false; });
}

function applyModel(model, options) {
  const outcome = clientApi.applySyncedModel(model, options);
  if (outcome?.applied === false) return false;
  window.dispatchEvent(new CustomEvent(SYNC_EVENT));
  return true;
}

/* ---------- sesión ---------- */

export async function signIn(email, password) {
  const supabase = await getClient();
  if (!supabase) throw new Error("Primero conecta tu proyecto de Supabase.");
  const { error } = await supabase.auth.signInWithPassword({ email: String(email).trim(), password });
  if (error) throw new Error(authMessage(error, "entrar"));
  await start();
}

export async function signUp(email, password) {
  const supabase = await getClient();
  if (!supabase) throw new Error("Primero conecta tu proyecto de Supabase.");
  const { data, error } = await supabase.auth.signUp({ email: String(email).trim(), password });
  if (error) throw new Error(authMessage(error, "crear"));
  // Supabase no da error si el correo ya existe: devuelve un usuario sin identidades.
  if (!data.session && Array.isArray(data.user?.identities) && data.user.identities.length === 0) {
    throw new Error(ALREADY_REGISTERED);
  }
  if (!data.session) {
    setStatus({ state: "signed-out", message: CONFIRM_PENDING });
    return;
  }
  await start();
}

/* ---------- recuperar la contraseña ---------- */

/** Manda el correo para poner una contraseña nueva. El enlace vuelve a esta misma página. */
export async function sendPasswordReset(email) {
  const supabase = await getClient();
  if (!supabase) throw new Error("Primero conecta tu proyecto de Supabase.");
  const redirectTo = window.location.origin + window.location.pathname;
  const { error } = await supabase.auth.resetPasswordForEmail(String(email).trim(), { redirectTo });
  if (error) throw new Error(authMessage(error, "olvide"));
}

/** Pone la contraseña nueva después de abrir el enlace del correo, y abre el panel. */
export async function setNewPassword(password) {
  const supabase = await getClient();
  if (!supabase) throw new Error("Primero conecta tu proyecto de Supabase.");
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw new Error(authMessage(error, "nueva"));
  await start({ skipRecovery: true });
}

/** Lee y quita de la dirección lo que dejó el enlace del correo (?code= o ?error=). */
function takeRecoveryFromUrl() {
  let params;
  try {
    params = new URLSearchParams(window.location.search);
  } catch {
    return null;
  }
  const code = params.get("code");
  const failed = params.get("error_code") || params.get("error");
  if (!code && !failed) return null;
  try {
    window.history.replaceState(null, "", window.location.pathname + window.location.hash);
  } catch {
    // nada
  }
  return { code, failed };
}

async function waitIdle(limitMs = 10_000) {
  const until = Date.now() + limitMs;
  while (running && Date.now() < until) await new Promise((resolve) => setTimeout(resolve, 100));
}

export async function signOut() {
  const supabase = await getClient();
  const owner = userId;
  // Antes de salir, subir lo pendiente para que no quede nada en el aparato.
  if (owner) {
    clearTimeout(pushTimer);
    pushTimer = null;
    await waitIdle();
    if (needsSync(readMeta())) {
      await syncNow();
      await waitIdle();
    }
  }
  userId = null; // no hay más subidas del hogar que se está apartando
  let kept;
  try {
    kept = putAwayLocal(owner);
  } catch (error) {
    // No cerrar la sesión antes de tener una copia recuperable. El usuario
    // todavía puede descargar su JSON o volver a sincronizar.
    userId = owner;
    setStatus({ state: "error", message: syncErrorMessage(error), pending: pendingNow(owner || readMeta().userId) });
    throw error;
  }
  offlineLocal = false; // no reabrir automáticamente por focus/online
  olvidarSnapshotPublicado();
  setIdFloor(null);
  // Los avisos push de esta cuenta dejan de llegar a este aparato (no bloquea si no hay red).
  if (supabase && owner) await soltarAvisosAlSalir(supabase);
  // Solo este aparato: el móvil o la computadora de la misma persona siguen dentro.
  if (supabase) await supabase.auth.signOut({ scope: "local" }).catch(() => {});
  if (!owner) forgetSyncStamp();
  const messages = {
    pending: "Saliste. Lo que no se alcanzó a subir queda guardado en este aparato y se sube cuando vuelvas a entrar. Si este aparato no es tuyo, puedes borrarlo abajo.",
    backup: "Saliste. Tus datos quedan en tu cuenta. En este aparato queda el respaldo de Guía para restaurarlo cuando vuelvas. Si este aparato no es tuyo, puedes borrarlo abajo.",
  };
  setStatus({
    state: "signed-out",
    email: "",
    choice: null,
    message: messages[kept] || "Saliste. Tus datos quedan en tu cuenta y no queda copia en este aparato.",
  });
}

/** Claves de lo que se guardó aparte al salir (cambios sin subir o el respaldo de Guía). */
function stashKeys() {
  const keys = [];
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith(STASH_PREFIX)) keys.push(key);
    }
  } catch {
    // sin acceso al almacenamiento: no hay nada que listar
  }
  return keys;
}

/** Cuántas personas dejaron algo guardado aparte en este aparato al salir. */
export function deviceCopies() {
  return stashKeys().length;
}

/**
 * Borra de este aparato lo que se guardó aparte al salir. Lo que ya estaba en la
 * nube sigue allí; lo que no se alcanzó a subir y el respaldo de Guía se pierden.
 */
export function forgetDeviceCopies() {
  for (const key of stashKeys()) {
    try {
      localStorage.removeItem(key);
    } catch {
      // nada
    }
  }
  clientApi.forgetLooseBackups();
  forgetSyncStamp();
  setStatus({ state: "signed-out", email: "", choice: null, message: "Borrado. En este aparato ya no queda ninguna copia de tus datos." });
}

/* ---------- varias personas en un aparato ---------- */

function readStash(owner) {
  try {
    return JSON.parse(localStorage.getItem(STASH_PREFIX + owner) || "null");
  } catch {
    return null;
  }
}

/**
 * Quita del aparato el hogar de quien sale y deja uno vacío.
 * Si había cambios sin subir (o un respaldo), se guardan aparte a su nombre: son
 * datos que no están en la nube, así que no se tiran sin preguntar. Lo que ya está
 * en la nube no se copia.
 * @returns {"pending"|"backup"|null} qué quedó guardado aparte
 */
function putAwayLocal(owner) {
  const meta = readMeta();
  const who = meta.userId || owner;
  let kept = null;
  clientApi.takeOutForSignOut({
    beforeClear: ({ model, backup }) => {
      const keepModel = model && (meta.baseRev == null || needsSync(meta, model)) && !isBlankModel(model);
      if (!keepModel && !backup) return;
      if (!who) throw new Error("No pude identificar de quién son los datos de este aparato. No se cambiaron: descarga el JSON antes de salir.");
      const stash = {
        model: keepModel ? model : null,
        meta: keepModel && meta.userId === who && meta.baseRev != null ? meta : null,
        // A previous login may have recovered its model but not its backup.
        // Re-shelving that same account must not discard the remaining copy.
        backup: backup || readStash(who)?.backup || null,
      };
      try {
        const key = STASH_PREFIX + who;
        const snapshot = JSON.stringify(stash);
        localStorage.setItem(key, snapshot);
        // Never clear the only live model/backup on an unconfirmed write.
        // Some browser storage failures return without throwing.
        if (localStorage.getItem(key) !== snapshot) throw new Error("respaldo apartado no confirmado");
        kept = keepModel ? "pending" : "backup";
      } catch {
        throw new Error("No pude apartar los datos de esta cuenta. No se cambiaron: libera espacio, descarga el JSON o vuelve a sincronizar antes de salir.");
      }
    },
  });
  if (who) forgetSyncStamp(who);
  try {
    localStorage.removeItem(META_KEY);
  } catch {
    // nada
  }
  clientApi.forgetLooseBackups();
  window.dispatchEvent(new CustomEvent(SYNC_EVENT));
  return kept;
}

/** Al entrar: si otra persona dejó su hogar aquí, se aparta; si esta persona dejó algo, vuelve. */
function takeBackLocal(owner) {
  const meta = readMeta();
  if (meta.userId && meta.userId !== owner) putAwayLocal(meta.userId);
  const stash = readStash(owner);
  if (!stash) return;
  if (stash.model) {
    const local = clientApi.exportModel();
    if (!isBlankModel(local)) {
      // La recuperación puede haber instalado ya este hogar, pero no su
      // respaldo. Reintenta solo con el mismo dueño y nunca pisa otro modelo.
      if (readMeta().userId !== owner || !sameValue(local, stash.model)) return;
    } else {
      applyModel(stash.model);
      writeMeta(stash.meta || { userId: owner, dirty: true });
    }
  }
  if (stash.backup && !clientApi.restoreBackupEntry(stash.backup)) {
    throw new Error("No pude recuperar el respaldo de esta cuenta. Sigue apartado en este aparato: libera espacio y vuelve a entrar con la misma cuenta.");
  }
  localStorage.removeItem(STASH_PREFIX + owner);
}

/* ---------- sincronizar ---------- */

/** La nube solo manda el número de la fila; el nombre se busca aquí. */
function txnRechazado(campo, id) {
  const txn = clientApi.exportModel().txns.find((row) => row.id === id);
  const cual = [txn?.name && `«${txn.name}»`, txn?.date && `del ${txn.date}`].filter(Boolean).join(" ");
  const que = campo === "amount" ? "su monto no es válido" : "su fecha no es válida";
  return `La nube no aceptó el movimiento ${cual || `número ${id}`}: ${que}. Corrígelo y todo se sube solo.`;
}

/** Lo que dice Supabase, en palabras que dicen qué hacer. */
/** Tope de `panel_private.validate_model` (octet_length del modelo en la nube). */
const TOPE_NUBE = CLOUD_LIMIT_BYTES;
function pesoLocal() {
  try { return new TextEncoder().encode(JSON.stringify(clientApi.exportModel())).length; } catch { return 0; }
}

/**
 * El servidor dice que el token venció aunque el aparato lo cree vigente (reloj
 * atrasado o sesión cortada en el servidor). PF-AUDIT-087: se renueva una vez
 * antes de pedir que salga y vuelva a entrar.
 */
export function jwtVencido(error) {
  const code = String(error?.code || "");
  return code === "PGRST301" || code === "PGRST303" || /jwt expired/i.test(String(error?.message || ""));
}

export function syncErrorMessage(error) {
  const code = String(error?.code || "");
  const text = String(error?.message || "");
  if (code === "42P01" || code === "PGRST205" || /panel_state/.test(text) && /does not exist|could not find/i.test(text)) {
    return "Falta una tabla en Supabase: verifica las migraciones registradas en supabase/README.md.";
  }
  if (code === "PANEL_SYNC_MODEL_TOO_LARGE") return "No se subió: el hogar supera los 4 MB que acepta la nube. Tus datos locales siguen intactos; descarga un respaldo.";
  if (code === "PANEL_SYNC_PROOF_STORAGE") return "No se subió: falta espacio para confirmar el guardado. Lo local se conserva.";
  if (code === "PANEL_SYNC_PROOF_HISTORY") return "No se pudo verificar la subida anterior. Tus datos locales y los de la nube se conservaron sin unir.";
  if (code === "42501" || /row-level security/i.test(text)) {
    return "Supabase no dejó guardar: verifica tu sesión y las reglas de acceso.";
  }
  if (text === "panel_plan_evidence_update_required") return "No se sincronizó el previsto porque tiene pagos vinculados. Actualiza P. Finance y revisa los vínculos; tus cambios locales se conservan.";
  if (text === "panel_subscription_book_update_required") return "La nube protegió el historial de Suscripciones. Actualiza P. Finance y revisa los contratos; tus cambios locales se conservan.";
  const malo = /^panel_txn_invalid:(amount|date):(\d+)$/.exec(text);
  if (malo) return txnRechazado(malo[1], Number(malo[2]));
  if (/jwt|refresh token|not authenticated/i.test(text)) return "Tu sesión venció. Sal y vuelve a entrar.";
  // Rechazos de las funciones de la nube (supabase/migrations): se dicen en
  // español y se deja el detalle original al final para poder reportarlo.
  const detalle = ` (detalle: ${text})`;
  if (/^Panel owner (mismatch|cannot be changed)$/.test(text)) return `La nube no reconoce esta cuenta como dueña del panel. Sal y vuelve a entrar; tus cambios locales se conservan.${detalle}`;
  if (/^(Invalid expected revision|Revision must advance by exactly one|Initial revision must be 1)$/.test(text)) return `La nube cambió mientras se guardaba. Vuelve a sincronizar; tus cambios locales se conservan.${detalle}`;
  if (/^Invalid or duplicate record id: /.test(text)) return `La nube rechazó los datos porque un registro tiene un número repetido o inválido. Tus cambios locales se conservan; descarga un respaldo antes de seguir.${detalle}`;
  if (text === "Invalid panel model root" && pesoLocal() > TOPE_NUBE * 0.9) return `Tus datos pesan casi o más de lo que la nube acepta (unos 4 MB), así que no se subieron. Tus cambios locales se conservan; descarga un respaldo.${detalle}`;
  if (/^Invalid panel (collection: |model root$)/.test(text)) return `La nube rechazó la forma de los datos. Actualiza P. Finance; tus cambios locales se conservan.${detalle}`;
  if (isNetworkFailure(error)) return `Sin conexión con Supabase. Revisa tu internet e inténtalo de nuevo; lo de este aparato no se tocó.${detalle}`;
  if (/^(Invalid restore revision|Snapshot no longer available)$/.test(text)) return "Esa versión ya no está guardada en la nube.";
  return text || "No se pudo sincronizar.";
}

async function fetchRow(supabase, owner) {
  const { data, error } = await supabase.from(TABLE).select("rev, model, updated_at, device").eq("user_id", owner).maybeSingle();
  if (error) throw error;
  return data;
}

/** Solo el número de versión: preguntar si algo cambió no baja el hogar entero. */
async function fetchRev(supabase, owner) {
  const { data, error } = await supabase.from(TABLE).select("rev").eq("user_id", owner).maybeSingle();
  if (error) throw error;
  return data?.rev ?? null;
}

/**
 * Huella estable de un hogar: mismas claves en cualquier orden dan la misma
 * cadena (la nube guarda JSONB, que reordena las claves). Dos FNV-1a de 32 bits
 * y la longitud: basta para reconocer «lo que yo subí», no es seguridad.
 */
export function modelFingerprint(model, { checkCapacity = false } = {}) {
  const stable = (value) => {
    if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
    if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
    return `{${Object.keys(value).filter((key) => value[key] !== undefined).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(",")}}`;
  };
  const text = stable(model);
  // Reuse the canonical JSON already needed for durable ACK evidence. Only
  // a definitely oversized compact payload is blocked; estimate is advisory.
  if (checkCapacity && text.length > CLOUD_LIMIT_BYTES / 3 && cloudModelSize(text)?.definitelyOversized) {
    throw Object.assign(new Error("No se subió: el hogar supera los 4 MB que acepta la nube."),{code:"PANEL_SYNC_MODEL_TOO_LARGE"});
  }
  let a = 0x811c9dc5, b = 0x01000193 ^ text.length;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b ^ code, 0x5bd1e995) >>> 0;
  }
  return `${text.length}:${a.toString(16)}:${b.toString(16)}`;
}

/** Antes de subir, anota qué versión y qué hogar intenta dejar este aparato.
 * Si la respuesta se pierde (la red cae justo después de confirmar), la
 * siguiente sincronización reconoce esa versión como propia y no la une como
 * si fuera de otro aparato (eso duplicaba deudas, renglones y categorías).
 * Si la base completa no cabe, se conserva la marca compacta y se recupera
 * la versión desde la nube. No se envía una revisión sin prueba duradera:
 * una respuesta perdida volvería a dejar ambiguas las identidades. */
function notePendingPush(owner, fingerprint, expectedRev) {
  const meta = readMeta();
  if (meta.userId !== owner) return null;
  const pendingPush={rev:expectedRev+1,fingerprint};
  try {
    writeMeta({...meta,pendingPush});
    const stored=readMeta();
    if(stored.userId!==owner || stored.baseRev!==meta.baseRev ||
       stored.pendingPush?.rev!==pendingPush.rev || stored.pendingPush?.fingerprint!==pendingPush.fingerprint)
      throw new Error("No se conservó la comprobación de subida");
    return {pendingPush,baseRev:meta.baseRev,previous:meta.pendingPush};
  } catch {
    throw Object.assign(new Error("No se subió: falta espacio para confirmar el guardado. Lo local se conserva."),{code:"PANEL_SYNC_PROOF_STORAGE"});
  }
}

async function pushModel(supabase, owner, model, expectedRev) {
  if (userId !== owner) return false;
  const fingerprint=modelFingerprint(model,{checkCapacity:true});
  const noted = notePendingPush(owner, fingerprint, expectedRev);
  const applied = await commitPanelModel(supabase, owner, model, expectedRev, deviceLabel());
  // An explicit rejection is not a lost acknowledgement. Retain any previous
  // proof, and never replace a marker that another tab has since advanced.
  if (!applied && noted && userId === owner) {
    const latest=readMeta();
    if (latest.userId===owner && latest.baseRev===noted.baseRev &&
        latest.pendingPush?.rev===noted.pendingPush.rev &&
        latest.pendingPush?.fingerprint===noted.pendingPush.fingerprint) {
      try { writeMeta({...latest,pendingPush:noted.previous}); } catch { /* fail closed if storage remains full */ }
    }
  }
  return applied;
}

/**
 * La base que no cupo en este aparato es la versión `baseRev` de la nube. Unir
 * sin ella duplicaba lo editado y revivía lo borrado (M8).
 * @returns {Promise<object|null>} null si la nube ya no la guarda
 */
async function recoverBase(supabase, owner, baseRev) {
  try {
    return await readPanelRevision(supabase, owner, baseRev);
  } catch (error) {
    // Proyecto sin historial, o sin permiso de leerlo. Cualquier otro fallo
    // (sin red, servidor caído) se reintenta: no quiere decir que falte.
    if (["42P01", "PGRST205", "42501"].includes(error?.code)) return null;
    throw error;
  }
}

/** Dos hogares distintos y nada que diga cuál manda: decide la persona. */
function askWhich(local, row) {
  setStatus({
    state: "choose",
    choice: { rev: row.rev, device: row.device || "otro aparato", local: modelCounts(local), cloud: modelCounts(row.model) },
  });
  return "choose";
}

async function runOnce(supabase, owner) {
  if (userId !== owner) return "cancelled";
  const initial = syncSnapshot();
  const local = clientApi.exportModel();
  let snapshot = syncSnapshot();
  if (!sameSnapshot(initial, snapshot)) return "retry";
  const meta = readMeta();
  const writesAtStart = writes;
  const sameUser = meta.userId === owner;
  const current = () => writes === writesAtStart && sameSnapshot(snapshot, syncSnapshot());
  const finish = (rev, model) => commitLocalBase(owner, rev, model, snapshot, meta);

  // Cheap polling is still possible when the complete baseline proves that
  // the stored household has not changed. An absent base is not proof of clean.
  if (sameUser && meta.baseRev != null) {
    const rev = await fetchRev(supabase, owner);
    if (userId !== owner) return "cancelled";
    if (!current()) return "retry";
    if (rev === meta.baseRev && meta.base) {
      if (!needsSync(meta, local)) return "ok";
      protectSubscriptionTransition(meta.base,local);
      if (!(await pushModel(supabase, owner, local, rev))) return "retry";
      return finish(rev + 1, local);
    }
  }

  const row = await fetchRow(supabase, owner);
  if (userId !== owner) return "cancelled";
  if (!current()) return "retry";

  if (!row) {
    if (!(await pushModel(supabase, owner, local, 0))) return "retry";
    return finish(1, local);
  }

  if (!sameUser || meta.baseRev == null) {
    // The month close is generated by the app: it alone does not mean two
    // different households. Keep the monthly merge policy (including manual
    // corrections) while retaining the stale-local-write guard.
    const sameHousehold = sameValue(sinPatrimonioMensual(local), sinPatrimonioMensual(row.model));
    if (!sameHousehold && !isBlankModel(local)) return askWhich(local, row);
    const next = sameHousehold && !sameValue(local, row.model)
      ? mergeModels(null, local, row.model) : row.model;
    if (!sameValue(local, next)) {
      if (!current()) return "retry";
      if (!applyModel(next, { expectedRaw: snapshot.model })) return "retry";
      snapshot = syncSnapshot();
    }
    if (!sameValue(next, row.model)) {
      if (!(await pushModel(supabase, owner, next, row.rev))) return "retry";
      return finish(row.rev + 1, next);
    }
    return finish(row.rev, row.model);
  }
  if (sameValue(local, row.model)) return finish(row.rev, row.model);

  // Same remote revision implies the local difference is a user write even
  // if saving its dirty marker previously failed. Do not silently skip it.
  // A newer revision that is exactly this device's own last upload (its reply
  // was lost) counts the same: it is our base, not another device's edit.
  const ownLostPush = meta.pendingPush && row.rev === meta.pendingPush.rev
    && modelFingerprint(row.model) === meta.pendingPush.fingerprint;
  if (row.rev === meta.baseRev || ownLostPush) {
    protectSubscriptionTransition(row.model,local);
    if (!(await pushModel(supabase, owner, local, row.rev))) return "retry";
    return finish(row.rev + 1, local);
  }

  // Our lost upload was later built on by another device: that version (if the
  // cloud keeps its history) is the real common base, not the older meta.base.
  let ownBase = null;
  if (meta.pendingPush && row.rev > meta.pendingPush.rev) {
    const candidate = await recoverBase(supabase, owner, meta.pendingPush.rev);
    if (candidate && modelFingerprint(candidate) === meta.pendingPush.fingerprint) ownBase = candidate;
    if (userId !== owner) return "cancelled";
    if (!current()) return "retry";
    // With no retained evidence we cannot tell whether the attempted upload
    // was applied before another device advanced the cloud. An older base
    // could duplicate a newly created and then edited debt or budget line.
    if (!candidate) throw Object.assign(new Error("No se pudo verificar la subida anterior. Tus datos locales y los de la nube se conservaron sin unir."),{code:"PANEL_SYNC_PROOF_HISTORY"});
  }
  const base = ownBase || meta.base || await recoverBase(supabase, owner, meta.baseRev);
  if (userId !== owner) return "cancelled";
  if (!current()) return "retry";
  if (!base) return askWhich(local, row);
  let next = row.model;
  if (!sameValue(local, base)) {
    const choques = [];
    next = guardarChoques(mergeModels(base, local, row.model, choques), choques);
  }
  // Even a clean same-owner device must not apply a remote backup that
  // omits or changes subscription history. A known conflict leaves both.
  protectSubscriptionTransition(local,next);
  if (!sameValue(next, local)) {
    // Last synchronous check before overwriting the browser's shared model.
    if (!current()) return "retry";
    if (!applyModel(next, { conservarDeshacer: true, expectedRaw: snapshot.model })) return "retry";
    snapshot = syncSnapshot();
  }
  if (sameValue(next, row.model)) return finish(row.rev, row.model);
  if (await pushModel(supabase, owner, next, row.rev)) return finish(row.rev + 1, next);
  return "retry";
}

export async function syncNow() {
  if (!userId) {
    if (offlineLocal) retryStart();
    return;
  }
  if (running) {
    again = true;
    return;
  }
  const owner = userId;
  const project = projectScope();
  const supabase = await getClient();
  if (!supabase || userId !== owner || project !== projectScope()) return;
  if (running) { again = true; return; }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    setStatus({ state: "offline", message: "Sin internet. Lo que anotes se sube al volver.", pending: pendingNow(owner) });
    return;
  }
  running = true;
  setStatus({ state: "syncing", message: "" });
  try {
    let result = "retry", renovada = false;
    for (let attempt = 0; attempt < 4 && result === "retry"; attempt += 1) {
      try {
        result = await runOnce(supabase, owner);
      } catch (error) {
        if (renovada || !jwtVencido(error)) throw error;
        // Una sola renovación; si falla, sale el error original.
        renovada = true;
        const renovacion = await supabase.auth.refreshSession().catch((fallo) => ({ error: fallo }));
        if (renovacion?.error || !renovacion?.data?.session) throw error;
        if (userId !== owner || project !== projectScope()) return;
        attempt -= 1;
        result = "retry";
      }
    }
    if (userId !== owner || project !== projectScope()) return;
    if (result === "ok") {
      confirmedSync(owner, project);
      // Espejo para widget/notificaciones; si falla, no pasa nada.
      publicarSnapshotRitmo(supabase, owner).catch(() => {});
      subirErrores(supabase);
    }
    else if (result === "retry") setStatus({ state: "error", pending: pendingNow(owner), message: "La nube cambió varias veces seguidas. Vuelve a intentar." });
  } catch (error) {
    if (userId !== owner || project !== projectScope()) return;
    if (isNetworkFailure(error)) setStatus({ state: "offline", pending: pendingNow(owner), message: "Sin conexión con Supabase. Lo que anotes se sube al volver." });
    else {
      anotarError(error, "sync");
      // Si la sincronización no se arregla sola, su fallo tiene que llegar igual.
      subirErrores(supabase);
      setStatus({ state: "error", pending: pendingNow(owner), message: syncErrorMessage(error), ...(error.code === "BANK_IMPORT_CONFLICT" && error.bankReview ? {bankReview:error.bankReview} : {}) });
    }
  } finally {
    running = false;
    if (again) {
      again = false;
      schedulePush(300);
    }
  }
}

/**
 * Antes de «Reemplazar todo» o «Empezar de cero» con la nube activa (AUD-052):
 * trae primero la última versión de la nube, para que el reemplazo se suba
 * contra ella y no se una con lo que otro aparato subió y este no había visto.
 * Devuelve el motivo para no seguir, o null. Sin cuenta no hay nada que traer.
 */
export async function prepareReplace() {
  const owner = userId;
  if (!owner) return null;
  clearTimeout(pushTimer);
  pushTimer = null;
  await waitIdle();
  await syncNow();
  await waitIdle();
  if (userId !== owner) return "Cambió la cuenta mientras preparaba el reemplazo. No se cambió nada.";
  if (status.state === "offline") return "Sin internet no puedo reemplazar también en la nube. Conéctate y vuelve a intentar; no se cambió nada.";
  if (running || status.state === "syncing") return "Estoy sincronizando. Espera un momento y vuelve a intentar; no se cambió nada.";
  const meta = readMeta();
  if (status.state !== "ok" || meta.userId !== owner || needsSync(meta)) {
    return "No pude traer la última versión de la nube. Toca «Sincronizar ahora» y vuelve a intentar; no se cambió nada.";
  }
  return null;
}

/** La persona eligió qué hogar manda la primera vez que conecta este aparato. */
export async function resolveFirstLink(choice) {
  const owner = userId;
  const project = projectScope();
  const shown = status.choice;
  const supabase = await getClient();
  if (!supabase || !owner || userId !== owner || !shown) return;
  const writesAtStart = writes;
  const localAtStart = syncSnapshot();
  const metaAtStart = readMeta();
  const row = await fetchRow(supabase, owner);
  if (userId !== owner) return;
  if (!row) return syncNow();
  if (row.rev !== shown.rev || writes !== writesAtStart || !sameSnapshot(localAtStart, syncSnapshot())) {
    setStatus({
      state: "choose", message: "Los datos cambiaron. Revisa de nuevo antes de elegir.",
      choice: { rev: row.rev, device: row.device || "otro aparato",
        local: modelCounts(clientApi.exportModel()), cloud: modelCounts(row.model) },
    });
    return;
  }
  if (choice === "cloud") {
    const backup = await clientApi.backupCurrent("antes de usar lo de la nube");
    if (userId !== owner) return;
    if (backup === "failed" || backup === "unreadable") {
      setStatus({
        state: "error",
        message: "No pude guardar un respaldo de lo de este aparato, así que no lo reemplacé con lo de la nube. Libera espacio o descarga el JSON y vuelve a intentar.",
      });
      return;
    }
    // Lo anotado mientras se escribía el respaldo no está en él.
    if (writes !== writesAtStart || !sameSnapshot(localAtStart, syncSnapshot())) {
      setStatus({state:"choose",message:"Los datos cambiaron mientras se guardaba el respaldo. Revisa de nuevo antes de elegir.",choice:{rev:row.rev,device:row.device || "otro aparato",local:modelCounts(clientApi.exportModel()),cloud:modelCounts(row.model)}});
      return;
    }
    if (!applyModel(row.model, { expectedRaw: localAtStart.model })) {
      setStatus({state:"choose",message:"Los datos cambiaron. Revisa de nuevo antes de elegir.",choice:{rev:row.rev,device:row.device || "otro aparato",local:modelCounts(clientApi.exportModel()),cloud:modelCounts(row.model)}});
      return;
    }
    let replaced=true;
    try{replaced=!sameValue(JSON.parse(localAtStart.model||"null"),row.model);}catch{/* Unreadable prior data was already replaced. */}
    if(replaced)resetNoticeScope("cloud:"+noticeRevision(owner));
    // applySyncedModel puede completar campos de un hogar antiguo. La base
    // sigue siendo lo realmente confirmado en la nube, no la versión migrada
    // aquí; incluso si no cabe la base, conserva el aviso de cambios.
    const dirty = !sameValue(clientApi.exportModel(), row.model);
    writeMeta({ userId: owner, baseRev: row.rev, base: row.model, dirty });
  } else {
    const local = clientApi.exportModel();
    if (!(await pushModel(supabase, owner, local, row.rev))) {
      if (userId !== owner) return;
      setStatus({ state: "error", message: "La nube cambió mientras elegías. Vuelve a intentar." });
      return;
    }
    if (userId !== owner) return;
    const result = commitLocalBase(owner, row.rev + 1, local, localAtStart, metaAtStart);
    if (result !== "ok") {await syncNow();return;}
  }
  confirmedSync(owner, project);
  // Si quedó una normalización (o un guardado local), que la unión normal
  // la suba comparando la revisión actual. No afirmar que está limpia ni
  // esperar al siguiente sondeo: la elección queda pendiente hasta el éxito.
  if (userId === owner && project && project === projectScope() && status.pending === true) await syncNow();
}

function schedulePush(delay = 1500) {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    syncNow();
  }, delay);
}

/** Al cerrar o esconder la app (muy común en el móvil), sube ya lo pendiente. */
function flushPending() {
  if (!pushTimer) return;
  clearTimeout(pushTimer);
  pushTimer = null;
  syncNow();
}

function onLocalWrite() {
  writes += 1;
  const meta = readMeta();
  try {
    if (!meta.dirty) writeMeta({ ...meta, dirty: true });
  } catch {
    if (userId) setStatus({ state: "error", message: "El movimiento está guardado en este aparato, pero falta espacio para marcarlo como pendiente de sincronizar. Volveré a verificar los datos con la nube." });
  } finally {
    if (usuarioBorradorId() && status.pending !== true) setStatus({ pending: true });
    if (userId) schedulePush();
  }
}

/** On a local quota failure reclaim only a confirmed, recoverable sync base.
 * The local model and pending ACK fingerprint are not caches. Keep every
 * field except base and require ownership + project evidence. A compact base
 * is deliberately unknown, so normal synchronization must recover it. */
function compactConfirmedBase(store, beforeModel) {
  const owner = userId;
  const config = getConfig();
  if (!owner || offlineLocal || !client || !config || clientConfigKey !== `${config.url}|${config.key}`
    || !lastGoodSync(owner) || store !== localStorage) return false;
  try {
    const raw = store.getItem(META_KEY);
    const meta = JSON.parse(raw || "null");
    if (meta?.userId !== owner || !Number.isSafeInteger(meta.baseRev) || meta.baseRev <= 0 || !isModelShape(meta.base)) return false;
    const compact = JSON.stringify({ ...meta, base: null });
    // CAS is best effort: localStorage has no transaction across tabs.
    if (store.getItem(META_KEY) !== raw || store.getItem(STORAGE_KEY) !== beforeModel || userId !== owner) return false;
    store.setItem(META_KEY, compact);
    return store.getItem(META_KEY) === compact && store.getItem(STORAGE_KEY) === beforeModel && userId === owner;
  } catch { return false; }
}

function wire() {
  if (wired || typeof window === "undefined") return;
  wired = true;
  setPersistListener(onLocalWrite);
  setQuotaRecovery(compactConfirmedBase);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") syncNow();
    else flushPending();
  });
  window.addEventListener("pagehide", flushPending);
  window.addEventListener("online", () => syncNow());
  window.addEventListener("focus", () => syncNow());
  window.addEventListener("storage", (event) => {
    const owner = usuarioBorradorId();
    if (!owner || ![STORAGE_KEY, META_KEY, SYNC_STATUS_KEY].includes(event.key)) return;
    if (event.key === SYNC_STATUS_KEY) {
      const lastSync = lastGoodSync(owner);
      if (lastSync !== status.lastSync) setStatus({ lastSync });
    } else {
      const pending = pendingNow(owner);
      if (pending !== status.pending) setStatus({ pending });
    }
  });
  pollTimer = setInterval(() => {
    if (document.visibilityState === "visible") syncNow();
  }, 60_000);
}

/** Arranca al abrir el panel: si hay proyecto y sesión, baja y sube. */
export async function start({ skipRecovery = false } = {}) {
  wire();
  if (!getConfig()) {
    setStatus({ state: "needs-config" });
    return;
  }
  let supabase;
  try {
    supabase = await getClient();
  } catch {
    // Sin la librería de Supabase (sin internet al abrir): si el aparato ya
    // tiene el hogar de quien entró, se abre con eso; si no, se pide la cuenta.
    if (openOffline()) return;
    setStatus({ state: "signed-out", email: "", message: "No se pudo cargar Supabase. Revisa tu internet y vuelve a intentar." });
    return;
  }
  if (!authWired) {
    authWired = true;
    supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT" && userId) {
        const owner = userId;
        userId = null;
        setIdFloor(null);
        let message = "Tu sesión se cerró. Entra otra vez para seguir sincronizando.";
        try {
          putAwayLocal(owner);
        } catch {
          // Auth already ended externally. Keep the local model bound to its
          // owner and hide it behind LoginPage; do not expose it to another user.
          message = "Tu sesión se cerró, pero no pude apartar los datos de este aparato. Se conservaron: vuelve a entrar con la misma cuenta para recuperarlos.";
        }
        setStatus({ state: "signed-out", email: "", message, choice: null });
      }
    });
  }
  const recovery = skipRecovery ? null : takeRecoveryFromUrl();
  if (recovery?.code) {
    const { error } = await supabase.auth.exchangeCodeForSession(recovery.code);
    if (!error) {
      setStatus({ state: "recovery", message: "" });
      return;
    }
    recovery.failed = "codigo";
  }
  // Si Supabase no contesta (sin internet, proyecto pausado), la pantalla de
  // entrada NO se puede quedar en «Abriendo tu panel…» para siempre: cae en
  // «entra con tu cuenta» para que la persona pueda intentar a mano.
  let session = null;
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    session = data?.session || null;
  } catch (error) {
    userId = null;
    if (canOpenOffline(error) && openOffline()) return;
    setStatus({
      state: "signed-out",
      email: "",
      message: isNetworkFailure(error) ? authMessage(error) : START_FAILED,
    });
    return;
  }
  if (recovery?.failed && !session) {
    setStatus({ state: "signed-out", email: "", message: "El enlace para cambiar la contraseña ya no sirve. Pide otro desde «¿Olvidaste tu contraseña?» y ábrelo en este mismo navegador." });
    return;
  }
  if (!session) {
    userId = null;
    setStatus({ state: "signed-out", email: "" });
    return;
  }
  offlineLocal = false;
  try {
    takeBackLocal(session.user.id);
  } catch (error) {
    // Never start synchronization with another account's unshelved model.
    userId = null;
    setIdFloor(null);
    setStatus({ state: "signed-out", email: "", choice: null, message: syncErrorMessage(error) });
    return;
  }
  userId = session.user.id;
  setIdFloor(() => Date.now());
  setStatus({ email: session.user.email || "", lastSync: lastGoodSync(userId), pending: pendingFor(userId) });
  await syncNow();
}

export function stopForTests() {
  clearInterval(pollTimer);
  clearTimeout(pushTimer);
}


/* ---------- volver a una versión guardada ---------- */

/** Versiones que guarda la nube (más nueva primero), con aparato y qué cambió. */
export async function listCloudVersions() {
  const supabase = await getClient();
  const owner = userId;
  if (!supabase || !owner) throw new Error(restoreBlocker({ signedIn: false }));
  const [snapshots, changes, rev] = await Promise.all([
    listPanelSnapshots(supabase, owner),
    listPanelChanges(supabase, owner, 200).catch(() => []),
    fetchRev(supabase, owner),
  ]);
  return describeVersions(snapshots, changes, rev);
}

/**
 * Vuelve a una versión guardada. No borra nada: la versión vieja se guarda como
 * una versión NUEVA, así que lo de ahora sigue en la lista y se puede volver.
 * Antes deja un respaldo local (Guía → Restaurar) y no deja hacerlo con
 * cambios sin subir, para no perderlos. Lo que se anote mientras se restaura
 * no se pisa: se une con la versión restaurada, como cualquier otro cambio.
 */
export async function restoreCloudVersion(sourceRev) {
  const project = projectScope();
  const supabase = await getClient();
  const owner = userId;
  clearTimeout(pushTimer);
  pushTimer = null;
  await waitIdle();
  if (owner && needsSync(readMeta())) {
    await syncNow();
    await waitIdle();
  }
  if(userId!==owner||project!==projectScope())return null;
  const blocked = restoreBlocker({ signedIn: Boolean(supabase && owner), dirty: !!owner && needsSync(readMeta()), syncState: running ? "syncing" : status.state });
  if (blocked) throw new Error(blocked);
  running = true;
  const writesAtStart = writes;
  const localAtStart = syncSnapshot();
  const statusBefore = {...status};
  let anotado = false;
  let rev = null;
  setStatus({ state: "syncing", message: "" });
  try {
    rev = await fetchRev(supabase, owner);
    if(userId!==owner||project!==projectScope())return null;
    if (rev == null) throw new Error("La nube no tiene datos todavía.");
    const backup = await clientApi.backupCurrent(`antes de volver a una versión guardada (${rev})`);
    if (userId !== owner || project !== projectScope()) return null;
    if (backup === "failed" || backup === "unreadable") {
      throw new Error("No pude guardar un respaldo de este aparato antes de restaurar. No se cambió nada: descarga el JSON o libera espacio y vuelve a intentar.");
    }
    let result;
    try {
      result = await restorePanelRevision(supabase, owner, rev, Number(sourceRev), deviceLabel());
    } catch(error) {
      // A transaction guard rejects the selected historical version, not a
      // synchronization push. Never merge or retry this protected snapshot.
      throw protectedCloudRestoreError(error, Number(sourceRev)) || error;
    }
    if (!result.applied) throw new Error("La nube cambió mientras elegías. Vuelve a abrir la lista e intenta otra vez.");
    if(userId!==owner||project!==projectScope())return null;
    const fresh = await fetchRow(supabase, owner);
    if (userId !== owner || project !== projectScope() || !fresh) return null;
    // `dirty` además de `writes`: lo pudo anotar otra pestaña.
    anotado = writes !== writesAtStart || !sameSnapshot(localAtStart, syncSnapshot()) || needsSync(readMeta());
    if (anotado) return fresh.rev;
    if (!applyModel(fresh.model, { expectedRaw: localAtStart.model })) { anotado = true;return fresh.rev; }
    resetNoticeScope("cloud:"+noticeRevision(owner));
    writeMeta({ userId: owner, baseRev: fresh.rev, base: fresh.model, dirty: false });
    confirmedSync(owner, project);
    return fresh.rev;
  } catch (error) {
    if (userId !== owner || project !== projectScope()) return null;
    if(error instanceof ProtectedCloudRestoreError){
      // The RPC did not commit. Restore the previous synchronization state,
      // not a made-up new confirmation/stamp. If the fetched cloud revision
      // was already newer than our base, we know it is not current.
      const pending=pendingNow(owner);
      if(statusBefore.state==="ok"&&readMeta().baseRev!==rev)
        setStatus({ ...statusBefore,state:"error",pending,message:"La nube cambió mientras consultabas. Sincroniza antes de elegir otra versión." });
      else setStatus({...statusBefore,pending});
      throw error;
    }
    if (/no longer available/i.test(String(error?.message))) {
      setStatus({ state: "ok", message: "" });
      throw new Error("Esa versión ya no está guardada en la nube.",{cause:error});
    }
    setStatus({ state: "error", message: syncErrorMessage(error), ...(error.code === "BANK_IMPORT_CONFLICT" && error.bankReview ? {bankReview:error.bankReview} : {}) });
    throw error;
  } finally {
    running = false;
    if (again && !anotado) schedulePush(300);
    again = false;
    if (anotado) await syncNow();
  }
}

/* ---------- para la tarjeta de notificaciones y widget ---------- */

/** Cliente Supabase ya autenticado (o null si no hay proyecto conectado). */
export async function clienteSupabase() {
  return getClient();
}

/** Id de la persona con sesión en este aparato, o null. */
export function usuarioActualId() {
  return userId;
}

// The only non-authenticated owner we can prove is the cached household the
// existing offline entry path already verified. Never derive ownership from
// email, and never reuse it through a signed-out or password-recovery screen.
export function usuarioBorradorId() {
  if (["signed-out", "recovery", "needs-config", "off"].includes(status.state)) return null;
  return userId || (offlineLocal && status.state === "offline" ? readMeta().userId || null : null);
}
