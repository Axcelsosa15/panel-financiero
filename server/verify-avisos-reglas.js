/**
 * Encender y apagar avisos en «Notificaciones y widget», con una base de
 * mentira. Lo que fija: un fallo de red no se calla, y nunca vuelve a
 * encender un aviso que la persona había apagado.
 */
import assert from "node:assert/strict";
import { estadoDispositivo, modoDeReglas, reglasDelModo } from "../src/simple/deviceNoticePrefs.js";
import { activarNotificaciones, desactivarNotificaciones, enviarPruebaAparato, guardarReglas, leerReglas, reglasPorDefecto } from "../src/pushClient.js";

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
    update: cambio => {
      const filtros=[];
      const q={
        eq: (campo,valor)=>{filtros.push([campo,valor]);return q;},
        select:async()=>{
          if(fallaGuardar)return {data:null,error};
          const existe=tabla.fila&&filtros.every(([campo,valor])=>campo==="endpoint"?valor===ENDPOINT:tabla.fila[campo]===valor);
          if(existe)tabla.fila={...tabla.fila,...cambio};
          return {data:existe?[{endpoint:ENDPOINT}]:[],error:null};
        },
      };
      return q;
    },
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

tabla = base(null);
assert.equal((await activarNotificaciones(tabla, "yo", "AQID", {manana:false,"umbral-100":true,invalid:"no"})).ok,true);
assert.equal(tabla.fila.reglas.manana,false);assert.equal(tabla.fila.reglas["umbral-100"],true);assert.equal(tabla.fila.reglas.invalid,undefined);
tabla = base({reglas:apagada});await activarNotificaciones(tabla,"yo","AQID",{manana:false,"racha-7":true});
assert.deepEqual(tabla.fila.reglas,apagada,"borrador solo se aplica en registro nuevo");

// Hours selected in draft apply only to a newly registered endpoint;
 // saved rules survive reactivation, malformed values cannot be installed.
tabla=base(null);
await activarNotificaciones(tabla,"yo","AQID",{manana:true,"hora-manana":7,"hora-cierre":23});
assert.equal(tabla.fila.reglas["hora-manana"],7);assert.equal(tabla.fila.reglas["hora-cierre"],23);
await activarNotificaciones(tabla,"yo","AQID",{"hora-manana":11,"hora-cierre":9});
assert.equal((await leerReglas(tabla))["hora-manana"],7);
const before={...tabla.fila.reglas};
assert.equal((await guardarReglas(tabla,{...before,"hora-cierre":18},"otro")).ok,false,"owner mismatch cannot overwrite device rules");
assert.equal(tabla.fila.reglas["hora-cierre"],23);
assert.equal((await guardarReglas(tabla,{...before,"hora-cierre":null},"yo")).ok,true);
assert.equal(tabla.fila.reglas["hora-cierre"],null);
assert.equal(tabla.fila.zona_horaria,Intl.DateTimeFormat().resolvedOptions().timeZone);
tabla=base(null);
await activarNotificaciones(tabla,"yo","AQID",{"hora-manana":"7","hora-cierre":24});
assert.equal(tabla.fila.reglas["hora-manana"],undefined);assert.equal(tabla.fila.reglas["hora-cierre"],undefined);
assert.equal(await leerReglas(base(null)),null,"sin fila no inventa reglas");
assert.equal(await leerReglas(null),null,"sin sesión no inventa reglas");
let actual = suscripcion;
registro.pushManager.getSubscription=async()=>actual;
const peticiones=[];
const mockEnvio={functions:{invoke:async(name,req)=>{peticiones.push([name,req.body]);return {data:{enviadas:1},error:null};}}};
assert.deepEqual(await enviarPruebaAparato(mockEnvio,"yo"),{ok:true,enviadas:1});
assert.deepEqual(peticiones,[["ritmo-push",{modo:"prueba-aparato",endpoint:ENDPOINT,user_id:"yo"}]]);
actual=null;assert.deepEqual(await enviarPruebaAparato(mockEnvio,"yo"),{ok:false,motivo:"sin-suscripcion"});
assert.equal(peticiones.length,1,"sin suscripción no solicita una prueba global");
actual=suscripcion;
suscripcion.unsubscribe=async()=>false;
assert.deepEqual(await desactivarNotificaciones(null),{ok:false,motivo:"desactivacion-sin-confirmar"});
suscripcion.unsubscribe=async()=>{throw Error("falló")};
assert.equal((await desactivarNotificaciones(null)).ok,false);
suscripcion.unsubscribe=async()=>{actual=null;return true;};
const baseFallida={from:()=>({delete:()=>({eq:async()=>{throw Error("offline");}})})};
assert.equal((await desactivarNotificaciones(baseFallida)).ok,true,"retira suscripción local aunque falle nube");
assert.equal(actual,null);
const soportado={soportado:true,instalado:true,esIOS:false,permiso:"granted",conSesion:true,suscrito:true};
assert.match(estadoDispositivo(soportado,apagada).label,/Activo.*sin comprobar/);
assert.equal(estadoDispositivo({...soportado,permiso:"denied"},apagada).label,"Permiso denegado");
assert.equal(estadoDispositivo({...soportado,soportado:false},null).label,"No disponible");
assert.equal(estadoDispositivo({...soportado,esIOS:true,instalado:false},null).label,"No disponible aún");
assert.equal(estadoDispositivo({...soportado,suscrito:null},null).label,"Pendiente de verificación");
assert.equal(estadoDispositivo(soportado,null,true).label,"Error temporal");
assert.equal(estadoDispositivo({...soportado,suscrito:false},null).label,"No activado");
const urgente=reglasDelModo("urgent",{"future":true});
assert.equal(modoDeReglas(urgente),"urgent");assert.equal(urgente.future,true);
assert.equal(urgente.manana,false);assert.equal(urgente["umbral-100"],true);
const resumen=reglasDelModo("daily",urgente);assert.equal(modoDeReglas(resumen),"daily");assert.equal(resumen["umbral-100"],false);assert.equal(resumen["manana-baja"],true);
assert.equal(modoDeReglas({...resumen,"gasto-grande":true}),"custom");
console.log("PASS avisos: lo apagado sigue apagado, modos/estados verificados y ningún fallo se calla");
