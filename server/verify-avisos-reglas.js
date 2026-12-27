/**
 * Encender y apagar avisos en «Notificaciones y widget», con una base de
 * mentira. Lo que fija: un fallo de red no se calla, y nunca vuelve a
 * encender un aviso que la persona había apagado.
 */
import assert from "node:assert/strict";
import { activarNotificaciones, desactivarNotificaciones, guardarReglas, leerReglas, reglasPorDefecto } from "../src/pushClient.js";

const ENDPOINT = "https://push.example/aparato";
const suscripcion = {
  endpoint: ENDPOINT,
  options: { applicationServerKey: new Uint8Array([1, 2, 3]).buffer },
  toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: "p", auth: "a" } }),
};
const registro = { pushManager: { getSubscription: async () => suscripcion } };
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: { userAgent: "iPhone de prueba", serviceWorker: { getRegistration: async () => registro, ready: Promise.resolve(registro) } },
});
globalThis.Notification = { requestPermission: async () => "granted" };

/** Una tabla push_subscriptions con una sola fila (o ninguna) que puede fallar. */
function base(fila, { fallaLeer = false, fallaGuardar = false } = {}) {
  const tabla = { fila };
  const error = { message: "Failed to fetch" };
  tabla.from = () => ({
    select: () => ({
      eq: () => ({ maybeSingle: async () => (fallaLeer ? { data: null, error } : { data: tabla.fila, error: null }) }),
    }),
    update: (cambio) => ({
      eq: () => {
        const guardar = () => {
          if (fallaGuardar) return { data: null, error };
          if (tabla.fila) tabla.fila = { ...tabla.fila, ...cambio };
          return { data: tabla.fila ? [{ endpoint: ENDPOINT }] : [], error: null };
        };
        return { select: async () => guardar(), then: (si, no) => Promise.resolve(guardar()).then(si, no) };
      },
    }),
    upsert: async (nueva) => {
      if (fallaGuardar) return { error };
      tabla.fila = nueva;
      return { error: null };
    },
  });
  return tabla;
}

const apagada = { ...reglasPorDefecto(), "racha-7": false };

let tabla = base({ reglas: apagada });
assert.equal((await leerReglas(tabla))["racha-7"], false, "lee lo guardado");
assert.deepEqual(await guardarReglas(tabla, { ...apagada, manana: false }), { ok: true });
assert.equal(tabla.fila.reglas.manana, false);

await assert.rejects(
  leerReglas(base({ reglas: apagada }, { fallaLeer: true })),
  "si no se pudo leer, no enseña todos los avisos encendidos",
);

assert.equal((await guardarReglas(base({ reglas: apagada }, { fallaGuardar: true }), apagada)).ok, false);
assert.deepEqual(
  await guardarReglas(base(null), apagada),
  { ok: false, motivo: "aparato-sin-registro" },
  "sin fila que cambiar no dice que guardó",
);

tabla = base({ reglas: apagada }, { fallaLeer: true });
assert.equal((await activarNotificaciones(tabla, "yo", "AQID")).ok, false, "activar no pisa lo que no pudo leer");
assert.equal(tabla.fila.reglas["racha-7"], false, "el aviso apagado sigue apagado");

tabla = base({ reglas: apagada });
assert.equal((await activarNotificaciones(tabla, "yo", "AQID")).ok, true);
assert.equal(tabla.fila.reglas["racha-7"], false, "reactivar conserva lo elegido");

tabla = base(null);
assert.equal((await activarNotificaciones(tabla, "yo", "AQID")).ok, true);
assert.deepEqual(tabla.fila.reglas, reglasPorDefecto(), "la primera vez, todos encendidos");

assert.equal(await leerReglas(base(null)),null,"sin fila no inventa reglas");
assert.equal(await leerReglas(null),null,"sin sesión no inventa reglas");
let actual = suscripcion;
registro.pushManager.getSubscription=async()=>actual;
suscripcion.unsubscribe=async()=>false;
assert.deepEqual(await desactivarNotificaciones(null),{ok:false,motivo:"desactivacion-sin-confirmar"});
suscripcion.unsubscribe=async()=>{throw Error("falló")};
assert.equal((await desactivarNotificaciones(null)).ok,false);
suscripcion.unsubscribe=async()=>{actual=null;return true;};
const baseFallida={from:()=>({delete:()=>({eq:async()=>{throw Error("offline");}})})};
assert.equal((await desactivarNotificaciones(baseFallida)).ok,true,"retira suscripción local aunque falle nube");
assert.equal(actual,null);
console.log("PASS avisos: lo apagado sigue apagado y un fallo se dice");
