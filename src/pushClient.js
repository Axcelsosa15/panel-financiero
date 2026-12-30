/**
 * Cliente de la notificación inteligente (Web Push) y del token del widget
 * de Scriptable. Lo usa la tarjeta «Notificaciones y widget» de Más.
 *
 * Flujo iOS: el panel debe estar agregado a la pantalla de inicio
 * (iOS 16.4+) y el permiso se pide desde un gesto del usuario. La clave
 * pública VAPID puede venir del build (VITE_VAPID_PUBLIC_KEY), pegarse una
 * vez en la tarjeta (queda en este aparato) o leerse de la suscripción ya
 * guardada en Supabase. La privada vive como secreto de la Edge Function
 * `ritmo-push`: si el par se genera en la tarjeta, nace en este navegador,
 * se enseña una sola vez para copiarla a Supabase y no se guarda en
 * localStorage, Supabase ni logs.
 */

import { preferenciasHorario } from "../supabase/functions/ritmo-push/horarioCierre.js";

export const REGLAS = [
  { id: "manana", label: "Resumen de mañana", defecto: true },
  { id: "umbral-80", label: "Al llegar al 80% de tu día", defecto: true },
  { id: "umbral-100", label: "Al pasarte de tu día", defecto: true },
  { id: "manana-baja", label: "Recordatorio de cierre en la hora elegida", defecto: true },
  { id: "mes-exceso", label: "Si el mes se pasa de presupuesto", defecto: true },
  { id: "gasto-grande", label: "Gasto grande (80% de tu día en un gasto)", defecto: true },
  { id: "meta-cerca", label: "Meta cerca de cumplirse (90%)", defecto: true },
  { id: "deuda-vence", label: "Deuda por vencer (3 días antes)", defecto: true },
  { id: "racha-7", label: "Racha de 7 días dentro del ritmo", defecto: true },
];

export function reglasPorDefecto() {
  return Object.fromEntries(REGLAS.map((regla) => [regla.id, regla.defecto]));
}

const CLAVE_LOCAL = "panel-financiero.vapidPublicKey";

function base64UrlToUint8Array(base64Url) {
  const padding = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** ¿Este aparato puede recibir Web Push y en qué estado está? */
export function estadoPush() {
  const instalado =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;
  const esIOS = /iPhone|iPad|iPod/.test(navigator.userAgent || "");
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return { soportado: false, instalado, esIOS, permiso: "sin-soporte" };
  }
  return { soportado: true, instalado, esIOS, permiso: Notification.permission };
}

export function clavePublicaGuardada() {
  const delBuild = import.meta.env?.VITE_VAPID_PUBLIC_KEY || "";
  if (delBuild) return delBuild;
  try {
    return localStorage.getItem(CLAVE_LOCAL) || "";
  } catch {
    return "";
  }
}

/**
 * Codifica un par VAPID en el formato que espera `web-push`
 * (Edge Function ritmo-push): pública = punto P-256 sin comprimir de
 * 65 bytes (0x04 || X || Y) en base64url; privada = escalar d de
 * 32 bytes en base64url. Es el mismo formato de
 * `npx web-push generate-vapid-keys`.
 */
export function codificarLlavesVapid(publicaBytes, privadaBytes) {
  const publica = new Uint8Array(publicaBytes);
  const privada = new Uint8Array(privadaBytes);
  if (publica.length !== 65 || publica[0] !== 0x04) {
    throw new Error("La clave pública VAPID debe ser un punto P-256 sin comprimir de 65 bytes.");
  }
  if (privada.length === 0 || privada.length > 32) {
    throw new Error("La clave privada VAPID debe ser el escalar P-256 de 32 bytes.");
  }
  // El escalar puede venir con ceros a la izquierda recortados: se rellena
  // a 32 bytes para que web-push lo lea igual que el de la CLI.
  const d = new Uint8Array(32);
  d.set(privada, 32 - privada.length);
  return { publica: bytesToBase64Url(publica), privada: bytesToBase64Url(d) };
}

/**
 * Genera un par de llaves VAPID en este navegador con WebCrypto
 * (ECDSA P-256), sin terminal y sin dependencias. La privada se devuelve
 * una sola vez a quien llama para enseñarla y copiarla a los secretos de
 * Supabase; aquí no se guarda en ningún sitio.
 */
export async function generarLlavesVapid(subtle = globalThis.crypto?.subtle) {
  if (!subtle) throw new Error("Este navegador no soporta WebCrypto para generar las llaves.");
  const par = await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const publicaRaw = await subtle.exportKey("raw", par.publicKey);
  const privadaJwk = await subtle.exportKey("jwk", par.privateKey);
  if (!privadaJwk.d) throw new Error("WebCrypto no entregó el escalar privado.");
  return codificarLlavesVapid(new Uint8Array(publicaRaw), base64UrlToUint8Array(privadaJwk.d));
}

/**
 * Ejecuta la acción y devuelve su resultado sin esperar el refresco de
 * estado: el refresco corre en segundo plano. Antes la tarjeta esperaba
 * refrescar() (suscripción + consultas a Supabase) antes de enseñar el
 * resultado, y si ese refresco se colgaba, generar llaves no enseñaba ni
 * clave ni error hasta recargar.
 */
export async function ejecutarYRefrescarEnSegundoPlano(fn, refrescar) {
  const resultado = await fn();
  Promise.resolve()
    .then(() => refrescar())
    .catch(() => {});
  return resultado;
}

export function guardarClavePublica(clave) {
  try {
    if (clave) localStorage.setItem(CLAVE_LOCAL, clave.trim());
    else localStorage.removeItem(CLAVE_LOCAL);
  } catch {
    // Sin almacenamiento: la clave vive en la suscripción de Supabase.
  }
}

/** La suscripción de este aparato, si ya existe. */
export async function suscripcionActual() {
  if (!("serviceWorker" in navigator)) return null;
  const registro = await navigator.serviceWorker.getRegistration();
  if (!registro?.pushManager) return null;
  return registro.pushManager.getSubscription();
}

/**
 * Activa las notificaciones en este aparato y guarda la suscripción.
 * Debe llamarse desde un toque del usuario (iOS lo exige para el permiso).
 */
export async function activarNotificaciones(supabase, ownerId, vapidPublicKey, initialRules = null, reintento = false) {
  if (!supabase || !ownerId) return { ok: false, motivo: "sin-sesion" };
  if (!vapidPublicKey) return { ok: false, motivo: "sin-clave" };
  const permiso = await Notification.requestPermission();
  if (permiso !== "granted") return { ok: false, motivo: permiso };

  const registro = await navigator.serviceWorker.ready;
  let suscripcion = await registro.pushManager.getSubscription();
  // Si la suscripción vieja se creó con otra clave VAPID, hay que rehacerla.
  if (suscripcion) {
    const claveVieja = suscripcion.options?.applicationServerKey;
    const claveNueva = base64UrlToUint8Array(vapidPublicKey);
    const misma =
      claveVieja &&
      claveVieja.byteLength === claveNueva.byteLength &&
      [...new Uint8Array(claveVieja)].every((byte, i) => byte === claveNueva[i]);
    if (!misma) {
      await suscripcion.unsubscribe().catch(() => {});
      suscripcion = null;
    }
  }
  suscripcion =
    suscripcion ||
    (await registro.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64UrlToUint8Array(vapidPublicKey),
    }));

  const json = suscripcion.toJSON();
  const { data: existente, error: errorLeer } = await supabase
    .from("push_subscriptions")
    .select("reglas")
    .eq("endpoint", json.endpoint)
    .maybeSingle();
  // Sin saber qué avisos había apagados, guardar los encendería todos.
  if (errorLeer) return { ok: false, motivo: "base-sin-respuesta" };
  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      user_id: ownerId,
      endpoint: json.endpoint,
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
      zona_horaria: Intl.DateTimeFormat().resolvedOptions().timeZone,
      aparato: navigator.userAgent.slice(0, 200),
      reglas: existente?.reglas || { ...reglasPorDefecto(), ...Object.fromEntries(REGLAS.filter(r => typeof initialRules?.[r.id] === "boolean").map(r => [r.id,initialRules[r.id]])), ...preferenciasHorario(initialRules) },
      vapid_public_key: vapidPublicKey,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "endpoint" },
  );
  if (error?.code === "42501" && !reintento) {
    // Este endpoint quedó de otra cuenta en este navegador (la base no deja
    // verlo ni cambiarlo). Uno nuevo es de esta cuenta (AUD-072 / PF-AUDIT-073).
    await suscripcion.unsubscribe().catch(() => {});
    return activarNotificaciones(supabase, ownerId, vapidPublicKey, initialRules, true);
  }
  if (error) return { ok: false, motivo: "base-sin-respuesta" };
  guardarClavePublica(vapidPublicKey);
  return { ok: true };
}

/**
 * Al salir de la cuenta, este aparato deja de recibir sus avisos: se borra su
 * suscripción en la base y se da de baja en el navegador (AUD-072 /
 * PF-AUDIT-073). Sin conexión, o si tarda, salir no espera más de `espera` ms.
 */
export async function soltarAvisosAlSalir(supabase, espera = 3000) {
  let reloj;
  const tope = new Promise((resolve) => { reloj = setTimeout(() => resolve({ ok: false, motivo: "sin-respuesta" }), espera); });
  try {
    return await Promise.race([desactivarNotificaciones(supabase).catch(() => ({ ok: false, motivo: "desactivacion-sin-confirmar" })), tope]);
  } finally {
    clearTimeout(reloj);
  }
}

export async function desactivarNotificaciones(supabase) {
  let suscripcion;
  try { suscripcion = await suscripcionActual(); }
  catch { return { ok: false, motivo: "desactivacion-sin-confirmar" }; }
  if (!suscripcion) return { ok: true };
  if (supabase) {
    try { await supabase.from("push_subscriptions").delete().eq("endpoint", suscripcion.endpoint); }
    catch { /* Desactivar el aparato aunque no responda la base. */ }
  }
  try {
    const desactivada = await suscripcion.unsubscribe();
    if (desactivada || !(await suscripcionActual())) return { ok: true };
  } catch {
    try { if (!(await suscripcionActual())) return { ok: true }; } catch { /* No se confirmó el estado. */ }
  }
  return { ok: false, motivo: "desactivacion-sin-confirmar" };
}

/** Reglas confirmadas por la base; sin fila no hay registro, no preferencias. */
export async function leerReglas(supabase) {
  const suscripcion = await suscripcionActual();
  if (!supabase || !suscripcion) return null;
  const { data, error } = await supabase
    .from("push_subscriptions")
    .select("reglas, vapid_public_key")
    .eq("endpoint", suscripcion.endpoint)
    .maybeSingle();
  if (error) throw new Error("base-sin-respuesta");
  if (!data) return null;
  const guardadas=data.reglas&&typeof data.reglas==="object"&&!Array.isArray(data.reglas)?data.reglas:{};
  return { ...reglasPorDefecto(), ...guardadas, ...Object.fromEntries(REGLAS.filter(r=>Object.hasOwn(guardadas,r.id)).map(r=>[r.id,guardadas[r.id]===true])) };
}

export async function guardarReglas(supabase, reglas, ownerId = null) {
  const suscripcion = await suscripcionActual();
  if (!supabase || !suscripcion) return { ok: false, motivo: "sin-suscripcion" };
  let query = supabase.from("push_subscriptions")
    .update({ reglas, zona_horaria: Intl.DateTimeFormat().resolvedOptions().timeZone, updated_at: new Date().toISOString() })
    .eq("endpoint", suscripcion.endpoint);
  if(ownerId)query=query.eq("user_id",ownerId);
  const {data,error}=await query.select("endpoint");
  if (error) return { ok: false, motivo: "base-sin-respuesta" };
  // Un update que no encuentra la fila no es un error para la base.
  return data?.length ? { ok: true } : { ok: false, motivo: "aparato-sin-registro" };
}

/**
 * Motivo real de un fallo de la Edge Function. supabase-js envuelve los
 * non-2xx en un error genérico («Edge Function returned a non-2xx status
 * code») y deja el cuerpo JSON en error.context: ahí viene el motivo
 * preciso (qué secreto falta, cuál está mal, rechazo del servicio push).
 */
export async function extraerMotivoFuncion(error, data) {
  const desdeCuerpo = (cuerpo) =>
    cuerpo?.error
      ? {
          ok: false,
          motivo: cuerpo.error,
          faltan: cuerpo.faltan,
          detalle: cuerpo.detalle,
          status: cuerpo.status,
        }
      : null;
  const deData = desdeCuerpo(data);
  if (deData) return deData;
  try {
    const respuesta = error?.context;
    const cuerpo =
      typeof respuesta?.clone === "function"
        ? await respuesta.clone().json()
        : typeof respuesta?.json === "function"
          ? await respuesta.json()
          : null;
    const deError = desdeCuerpo(cuerpo);
    if (deError) return deError;
  } catch {
    // Cuerpo no JSON: se cae al motivo genérico de abajo.
  }
  const mensaje = error?.message || "";
  return {
    ok: false,
    motivo: /non-2xx|failed to send|fetch/i.test(mensaje)
      ? "funcion-no-disponible"
      : mensaje || "funcion-no-disponible",
  };
}

/** Pide una prueba y nunca interpreta aceptación del servicio como entrega. */
async function pedirPrueba(supabase, ownerId, body) {
  if (!supabase || !ownerId) return { ok: false, motivo: "sin-sesion" };
  const { data, error } = await supabase.functions.invoke("ritmo-push", {
    body: { ...body, user_id: ownerId },
  });
  // Éxito real manda: si la función confirmó envíos, un error de lectura
  // de la respuesta (CORS/red) no convierte la prueba en fallo.
  if (data?.enviadas >= 1) return { ok: true, enviadas: data.enviadas };
  if (error || data?.error) return extraerMotivoFuncion(error, data);
  return { ok: true, enviadas: data?.enviadas ?? 0 };
}

/** Compatibilidad con el servicio anterior; no se usa desde el botón por dispositivo. */
export async function enviarPrueba(supabase, ownerId) {
  return pedirPrueba(supabase, ownerId, {modo:"prueba"});
}
/** The new mode must fail closed on an old Edge Function instead of silently
 * broadcasting to every registered device. The endpoint is never displayed. */
export async function enviarPruebaAparato(supabase, ownerId) {
  if (!supabase || !ownerId) return {ok:false,motivo:"sin-sesion"};
  let subscription;
  try{subscription=await suscripcionActual();}catch{return {ok:false,motivo:"base-sin-respuesta"};}
  const endpoint=subscription?.endpoint;
  if(typeof endpoint!=="string"||!endpoint||endpoint.length>4096)return {ok:false,motivo:"sin-suscripcion"};
  return pedirPrueba(supabase,ownerId,{modo:"prueba-aparato",endpoint});
}

/* ---------- token del widget de Scriptable ---------- */

async function sha256Hex(texto) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Genera un token nuevo para el widget y guarda solo su hash. El token en
 * claro se devuelve una sola vez para pegarlo en Scriptable; generar otro
 * revoca el anterior.
 */
export async function generarTokenWidget(supabase, ownerId) {
  if (!supabase || !ownerId) return { ok: false, motivo: "sin-sesion" };
  const token = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const { error } = await supabase.from("ritmo_tokens").upsert(
    { user_id: ownerId, token_hash: await sha256Hex(token), created_at: new Date().toISOString() },
    { onConflict: "user_id" },
  );
  if (error) return { ok: false, motivo: "base-sin-respuesta" };
  return { ok: true, token };
}

export async function revocarTokenWidget(supabase, ownerId) {
  if (!supabase || !ownerId) return { ok: false, motivo: "sin-sesion" };
  const { error } = await supabase.from("ritmo_tokens").delete().eq("user_id", ownerId);
  return error ? { ok: false, motivo: "base-sin-respuesta" } : { ok: true };
}

export async function hayTokenWidget(supabase, ownerId) {
  if (!supabase || !ownerId) return false;
  const { data } = await supabase
    .from("ritmo_tokens")
    .select("created_at")
    .eq("user_id", ownerId)
    .maybeSingle();
  return Boolean(data);
}
