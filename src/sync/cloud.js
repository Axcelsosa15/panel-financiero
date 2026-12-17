/**
 * Sincronización con Supabase (solo en la versión del navegador / Pages).
 *
 * El hogar entero vive en UNA fila de `panel_state` por persona, protegida con
 * RLS (cada quien solo lee y escribe la suya). Cada aparato:
 *  - guarda local como siempre (funciona sin internet);
 *  - sube lo nuevo poco después de cada guardado;
 *  - baja lo de la nube al abrir, al volver a la pestaña, al recuperar internet
 *    y cada minuto con la pestaña abierta;
 *  - si los dos lados cambiaron, une con merge.js en vez de pisar.
 * `rev` sube en cada escritura; una escritura con un `rev` viejo no entra, así
 * dos aparatos nunca se pisan en silencio.
 */
import { clientApi, setPersistListener } from "../clientStore.js";
import { STORAGE_KEY } from "../storageSafety.js";
import { setIdFloor } from "../../server/plansJournal.js";
import { mergeModels, modelCounts, sameValue } from "./merge.js";

const META_KEY = `${STORAGE_KEY}.sync`;
const CONFIG_KEY = `${STORAGE_KEY}.supabase`;
const AUTH_KEY = "panel-financiero-auth";
const TABLE = "panel_state";
export const SYNC_EVENT = "panel-sync-applied";

const listeners = new Set();
let status = { state: "off", message: "", email: "", lastSync: null, choice: null };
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

function setStatus(patch) {
  status = { ...status, ...patch };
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
  localStorage.setItem(CONFIG_KEY, JSON.stringify({ url: String(url).trim().replace(/\/+$/, ""), key: String(key).trim() }));
  client = null;
  return start();
}

export function forgetConfig() {
  localStorage.removeItem(CONFIG_KEY);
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
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: AUTH_KEY },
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
    // Si no cabe la base, la próxima vez se une sin base (no se pierde nada, solo une más).
    localStorage.setItem(META_KEY, JSON.stringify({ ...meta, base: null }));
  }
}

function deviceLabel() {
  try {
    return window.matchMedia("(max-width: 760px)").matches ? "móvil" : "computadora";
  } catch {
    return "aparato";
  }
}

/** Un hogar "vacío": nada anotado todavía (solo categorías y meses del plan). */
export function isBlankModel(model) {
  const keys = ["txns", "plans", "debts", "accounts", "budgetLines", "savings", "investments", "propEvals", "journal", "manualPayments", "investmentAccounts", "investmentGoals"];
  return keys.every((key) => !Array.isArray(model?.[key]) || model[key].length === 0);
}

function applyModel(model) {
  clientApi.applySyncedModel(model);
  window.dispatchEvent(new CustomEvent(SYNC_EVENT));
}

/* ---------- sesión ---------- */

export async function signIn(email, password) {
  const supabase = await getClient();
  if (!supabase) throw new Error("Primero conecta tu proyecto de Supabase.");
  const { error } = await supabase.auth.signInWithPassword({ email: String(email).trim(), password });
  if (error) throw new Error(authMessage(error));
  await start();
}

export async function signUp(email, password) {
  const supabase = await getClient();
  if (!supabase) throw new Error("Primero conecta tu proyecto de Supabase.");
  const { data, error } = await supabase.auth.signUp({ email: String(email).trim(), password });
  if (error) throw new Error(authMessage(error));
  if (!data.session) {
    setStatus({ state: "signed-out", message: "Cuenta creada. Si Supabase pide confirmar el correo, confírmalo y luego entra aquí." });
    return;
  }
  await start();
}

export async function signOut() {
  const supabase = await getClient();
  if (supabase) await supabase.auth.signOut();
  userId = null;
  setIdFloor(null);
  setStatus({ state: "signed-out", email: "", message: "Saliste. Lo de este aparato sigue aquí.", choice: null });
}

function authMessage(error) {
  const text = String(error?.message || "");
  if (/invalid login/i.test(text)) return "Correo o contraseña no coinciden.";
  if (/not confirmed/i.test(text)) return "Falta confirmar el correo en Supabase.";
  if (/signups not allowed|signup.*disabled/i.test(text)) return "Este proyecto ya no acepta cuentas nuevas. Entra con la que creaste.";
  if (/password/i.test(text)) return "La contraseña necesita al menos 6 caracteres.";
  return text || "No se pudo entrar.";
}

/* ---------- sincronizar ---------- */

function isNetworkError(error) {
  const text = String(error?.message || error || "");
  return /failed to fetch|networkerror|load failed|network request failed/i.test(text);
}

/** Lo que dice Supabase, en palabras que dicen qué hacer. */
export function syncErrorMessage(error) {
  const code = String(error?.code || "");
  const text = String(error?.message || "");
  if (code === "42P01" || code === "PGRST205" || /panel_state/.test(text) && /does not exist|could not find/i.test(text)) {
    return "Falta la tabla en Supabase: corre supabase/schema.sql en el SQL Editor de tu proyecto.";
  }
  if (code === "42501" || /row-level security/i.test(text)) {
    return "Supabase no dejó guardar: revisa que corriste completo supabase/schema.sql (las reglas de acceso).";
  }
  if (/jwt|refresh token|not authenticated/i.test(text)) return "Tu sesión venció. Sal y vuelve a entrar.";
  return text || "No se pudo sincronizar.";
}

async function fetchRow(supabase) {
  const { data, error } = await supabase.from(TABLE).select("rev, model, updated_at, device").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data;
}

async function pushModel(supabase, model, expectedRev) {
  const { data, error } = await supabase
    .from(TABLE)
    .update({ model, rev: expectedRev + 1, updated_at: new Date().toISOString(), device: deviceLabel() })
    .eq("user_id", userId)
    .eq("rev", expectedRev)
    .select("rev");
  if (error) throw error;
  return Array.isArray(data) && data.length > 0;
}

async function runOnce(supabase) {
  const meta = readMeta();
  const writesAtStart = writes;
  const local = clientApi.exportModel();
  const row = await fetchRow(supabase);
  const sameUser = meta.userId === userId;

  if (!row) {
    const { error } = await supabase.from(TABLE).insert({ user_id: userId, model: local, rev: 1, device: deviceLabel() });
    if (error) throw error;
    writeMeta({ userId, baseRev: 1, base: local, dirty: writes !== writesAtStart });
    return "ok";
  }

  if (!sameUser || meta.baseRev == null) {
    // Primera vez de este aparato con una nube que ya tiene datos.
    if (sameValue(local, row.model) || isBlankModel(local)) {
      if (!sameValue(local, row.model)) applyModel(row.model);
      writeMeta({ userId, baseRev: row.rev, base: row.model, dirty: false });
      return "ok";
    }
    setStatus({
      state: "choose",
      choice: { rev: row.rev, device: row.device || "otro aparato", local: modelCounts(local), cloud: modelCounts(row.model) },
    });
    return "choose";
  }

  if (row.rev === meta.baseRev) {
    if (!meta.dirty) return "ok";
    if (await pushModel(supabase, local, row.rev)) {
      writeMeta({ userId, baseRev: row.rev + 1, base: local, dirty: writes !== writesAtStart });
      return "ok";
    }
    return "retry";
  }

  // La nube cambió desde la última vez.
  const next = meta.dirty ? mergeModels(meta.base || null, local, row.model) : row.model;
  if (writes !== writesAtStart) return "retry"; // se guardó algo aquí mientras bajaba: volver a empezar
  if (!sameValue(next, local)) applyModel(next);
  if (sameValue(next, row.model)) {
    writeMeta({ userId, baseRev: row.rev, base: row.model, dirty: false });
    return "ok";
  }
  if (await pushModel(supabase, next, row.rev)) {
    writeMeta({ userId, baseRev: row.rev + 1, base: next, dirty: writes !== writesAtStart });
    return "ok";
  }
  return "retry";
}

export async function syncNow() {
  if (!userId) return;
  if (running) {
    again = true;
    return;
  }
  const supabase = await getClient();
  if (!supabase) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    setStatus({ state: "offline", message: "Sin internet. Lo que anotes se sube al volver." });
    return;
  }
  running = true;
  setStatus({ state: "syncing", message: "" });
  try {
    let result = "retry";
    for (let attempt = 0; attempt < 4 && result === "retry"; attempt += 1) {
      result = await runOnce(supabase);
    }
    if (result === "ok") setStatus({ state: "ok", lastSync: new Date().toISOString(), message: "", choice: null });
    else if (result === "retry") setStatus({ state: "error", message: "La nube cambió varias veces seguidas. Vuelve a intentar." });
  } catch (error) {
    if (isNetworkError(error)) setStatus({ state: "offline", message: "Sin conexión con Supabase. Lo que anotes se sube al volver." });
    else setStatus({ state: "error", message: syncErrorMessage(error) });
  } finally {
    running = false;
    if (again) {
      again = false;
      schedulePush(300);
    }
  }
}

/** La persona eligió qué hogar manda la primera vez que conecta este aparato. */
export async function resolveFirstLink(choice) {
  const supabase = await getClient();
  if (!supabase || !userId || !status.choice) return;
  const row = await fetchRow(supabase);
  if (!row) return syncNow();
  if (choice === "cloud") {
    clientApi.backupCurrent("antes de usar lo de la nube");
    applyModel(row.model);
    writeMeta({ userId, baseRev: row.rev, base: row.model, dirty: false });
  } else {
    const local = clientApi.exportModel();
    if (!(await pushModel(supabase, local, row.rev))) {
      setStatus({ state: "error", message: "La nube cambió mientras elegías. Vuelve a intentar." });
      return;
    }
    writeMeta({ userId, baseRev: row.rev + 1, base: local, dirty: false });
  }
  setStatus({ state: "ok", choice: null, lastSync: new Date().toISOString(), message: "" });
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
  if (!meta.dirty) writeMeta({ ...meta, dirty: true });
  if (userId) schedulePush();
}

function wire() {
  if (wired || typeof window === "undefined") return;
  wired = true;
  setPersistListener(onLocalWrite);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") syncNow();
    else flushPending();
  });
  window.addEventListener("pagehide", flushPending);
  window.addEventListener("online", () => syncNow());
  window.addEventListener("focus", () => syncNow());
  pollTimer = setInterval(() => {
    if (document.visibilityState === "visible") syncNow();
  }, 60_000);
}

/** Arranca al abrir el panel: si hay proyecto y sesión, baja y sube. */
export async function start() {
  wire();
  if (!getConfig()) {
    setStatus({ state: "needs-config" });
    return;
  }
  let supabase;
  try {
    supabase = await getClient();
  } catch {
    setStatus({ state: "error", message: "No se pudo cargar Supabase." });
    return;
  }
  if (!authWired) {
    authWired = true;
    supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT" && userId) {
        userId = null;
        setIdFloor(null);
        setStatus({ state: "signed-out", email: "", message: "Tu sesión se cerró. Entra otra vez para seguir sincronizando.", choice: null });
      }
    });
  }
  const { data } = await supabase.auth.getSession();
  const session = data?.session;
  if (!session) {
    userId = null;
    setStatus({ state: "signed-out", email: "" });
    return;
  }
  userId = session.user.id;
  setIdFloor(() => Date.now());
  setStatus({ email: session.user.email || "" });
  await syncNow();
}

export function stopForTests() {
  clearInterval(pollTimer);
  clearTimeout(pushTimer);
}
