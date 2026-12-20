/**
 * Cliente de la notificación inteligente (Web Push) y del token del widget
 * de Scriptable. Lo usa la tarjeta «Notificaciones y widget» de Más.
 *
 * Flujo iOS: el panel debe estar agregado a la pantalla de inicio
 * (iOS 16.4+) y el permiso se pide desde un gesto del usuario. La clave
 * pública VAPID puede venir del build (VITE_VAPID_PUBLIC_KEY), pegarse una
 * vez en la tarjeta (queda en este aparato) o leerse de la suscripción ya
 * guardada en Supabase. La privada jamás toca el cliente: vive como secreto
 * de la Edge Function `ritmo-push`.
 */

export const REGLAS = [
  { id: "manana", label: "Resumen de mañana (8:00 AM)", defecto: true },
  { id: "umbral-80", label: "Al llegar al 80% de tu día", defecto: true },
  { id: "umbral-100", label: "Al pasarte de tu día", defecto: true },
  { id: "manana-baja", label: "Si mañana tu día baja mucho (9:00 PM)", defecto: false },
  { id: "mes-exceso", label: "Si el mes se pasa de presupuesto", defecto: true },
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
export async function activarNotificaciones(supabase, ownerId, vapidPublicKey) {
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
  const { data: existente } = await supabase
    .from("push_subscriptions")
    .select("reglas")
    .eq("endpoint", json.endpoint)
    .maybeSingle();
  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      user_id: ownerId,
      endpoint: json.endpoint,
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
      zona_horaria: Intl.DateTimeFormat().resolvedOptions().timeZone,
      aparato: navigator.userAgent.slice(0, 200),
      reglas: existente?.reglas || reglasPorDefecto(),
      vapid_public_key: vapidPublicKey,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "endpoint" },
  );
  if (error) return { ok: false, motivo: error.message };
  guardarClavePublica(vapidPublicKey);
  return { ok: true };
}

export async function desactivarNotificaciones(supabase) {
  const suscripcion = await suscripcionActual();
  if (!suscripcion) return { ok: true };
  if (supabase) {
    await supabase.from("push_subscriptions").delete().eq("endpoint", suscripcion.endpoint);
  }
  await suscripcion.unsubscribe().catch(() => {});
  return { ok: true };
}

/** Reglas guardadas para este aparato (o los defectos si aún no hay fila). */
export async function leerReglas(supabase) {
  const suscripcion = await suscripcionActual();
  if (!supabase || !suscripcion) return reglasPorDefecto();
  const { data } = await supabase
    .from("push_subscriptions")
    .select("reglas, vapid_public_key")
    .eq("endpoint", suscripcion.endpoint)
    .maybeSingle();
  return { ...reglasPorDefecto(), ...(data?.reglas || {}) };
}

export async function guardarReglas(supabase, reglas) {
  const suscripcion = await suscripcionActual();
  if (!supabase || !suscripcion) return { ok: false, motivo: "sin-suscripcion" };
  const { error } = await supabase
    .from("push_subscriptions")
    .update({ reglas, updated_at: new Date().toISOString() })
    .eq("endpoint", suscripcion.endpoint);
  return error ? { ok: false, motivo: error.message } : { ok: true };
}

/** Pide a la Edge Function una notificación de prueba para este usuario. */
export async function enviarPrueba(supabase, ownerId) {
  if (!supabase || !ownerId) return { ok: false, motivo: "sin-sesion" };
  const { data, error } = await supabase.functions.invoke("ritmo-push", {
    body: { modo: "prueba", user_id: ownerId },
  });
  if (error) return { ok: false, motivo: error.message || "funcion-no-disponible" };
  if (data?.error) return { ok: false, motivo: data.error };
  return { ok: true, enviadas: data?.enviadas ?? 0 };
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
  if (error) return { ok: false, motivo: error.message };
  return { ok: true, token };
}

export async function revocarTokenWidget(supabase, ownerId) {
  if (!supabase || !ownerId) return { ok: false, motivo: "sin-sesion" };
  const { error } = await supabase.from("ritmo_tokens").delete().eq("user_id", ownerId);
  return error ? { ok: false, motivo: error.message } : { ok: true };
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
