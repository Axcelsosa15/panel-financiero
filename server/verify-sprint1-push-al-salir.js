/**
 * Sprint I (30 dic 2026) · AUD-072 (PF-AUDIT-073): al salir de la cuenta, el
 * aparato deja de recibir los avisos push de esa cuenta, y otra cuenta en el
 * mismo navegador puede activar los suyos. Base y navegador de mentira.
 */
import assert from "node:assert/strict";
import fs from "node:fs";

let actual = null, siguiente = 1;
const nueva = () => { const endpoint = `https://push.example/e${siguiente++}`; const s = { endpoint, options: { applicationServerKey: new Uint8Array([1, 2, 3]).buffer }, toJSON: () => ({ endpoint, keys: { p256dh: "p", auth: "a" } }), unsubscribe: async () => { if (actual === s) actual = null; return true; } }; return s; };
const pushManager = { getSubscription: async () => actual, subscribe: async () => (actual = nueva()) };
const registro = { pushManager };
Object.defineProperty(globalThis, "navigator", { configurable: true, value: { userAgent: "QA", serviceWorker: { getRegistration: async () => registro, ready: Promise.resolve(registro) } } });
globalThis.Notification = { requestPermission: async () => "granted" };
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };

const { activarNotificaciones, soltarAvisosAlSalir } = await import("../src/pushClient.js");

/** push_subscriptions con RLS por dueño y endpoint único en toda la tabla. */
function base(usuario, filas) {
  return {
    from: () => ({
      select: () => ({ eq: (_c, endpoint) => ({ maybeSingle: async () => ({ data: filas.find((f) => f.endpoint === endpoint && f.user_id === usuario) || null, error: null }) }) }),
      upsert: async (fila) => {
        const ajena = filas.find((f) => f.endpoint === fila.endpoint && f.user_id !== usuario);
        if (ajena) return { error: { code: "42501", message: "new row violates row-level security policy" } };
        filas.splice(0, filas.length, ...filas.filter((f) => f.endpoint !== fila.endpoint), fila);
        return { error: null };
      },
      delete: () => ({ eq: async (_c, endpoint) => { filas.splice(0, filas.length, ...filas.filter((f) => !(f.endpoint === endpoint && f.user_id === usuario))); return { error: null }; } }),
    }),
  };
}

// A activa, sale: su fila se borra y el navegador se da de baja.
const filas = [];
assert.equal((await activarNotificaciones(base("A", filas), "A", "AQID")).ok, true);
assert.equal(filas.length, 1);
assert.equal((await soltarAvisosAlSalir(base("A", filas))).ok, true);
assert.deepEqual(filas, [], "la suscripción de A ya no existe");
assert.equal(actual, null, "el navegador se dio de baja");

// Si A no salió por aquí (fila vieja), B igual puede activar: se rehace el endpoint.
assert.equal((await activarNotificaciones(base("A", filas), "A", "AQID")).ok, true);
const deA = actual.endpoint;
const conB = await activarNotificaciones(base("B", filas), "B", "AQID");
assert.equal(conB.ok, true, `B activa avisos, salió ${JSON.stringify(conB)}`);
assert.notEqual(actual.endpoint, deA, "B tiene un endpoint propio");
assert.ok(filas.some((f) => f.user_id === "B" && f.endpoint === actual.endpoint));

// Sin red, salir no se queda esperando.
const colgada = { from: () => ({ delete: () => ({ eq: () => new Promise(() => {}) }) }) };
const t0 = Date.now();
assert.equal((await soltarAvisosAlSalir(colgada, 50)).ok, false);
assert.ok(Date.now() - t0 < 1000, "salir no espera a la base");

// signOut lo usa antes de cerrar la sesión.
const cloud = fs.readFileSync(new URL("../src/sync/cloud.js", import.meta.url), "utf8");
const salir = cloud.slice(cloud.indexOf("export async function signOut"));
assert.ok(salir.indexOf("soltarAvisosAlSalir(supabase)") > 0 && salir.indexOf("soltarAvisosAlSalir(supabase)") < salir.indexOf("auth.signOut"), "se sueltan los avisos antes de cerrar la sesión");
console.log("PASS sprint1 avisos push al salir: se sueltan y otra cuenta puede activar");
