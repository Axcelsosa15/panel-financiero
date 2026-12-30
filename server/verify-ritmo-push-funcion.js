/**
 * La Edge Function `ritmo-push` corriendo de verdad (index.ts completo), con
 * Supabase, Web Push y el reloj de mentira. Las reglas puras se prueban en
 * verify-ritmo-push.js; aquí, lo que decide la función: a qué hora manda, qué
 * registra, qué no repite y qué pasa si el aparato no acepta el aviso.
 */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import { readFileSync } from "node:fs";
import { transform } from "esbuild";
import * as reglas from "../supabase/functions/ritmo-push/reglas.js";
import { ritmoSnapshot } from "../src/ritmoSnapshot.js";
import { generarLlavesVapid } from "../src/pushClient.js";

const USUARIO = "u1";
const fuente = readFileSync(new URL("../supabase/functions/ritmo-push/index.ts", import.meta.url), "utf8");
const { code } = await transform(fuente, { loader: "ts", format: "esm", target: "es2022" });
// Los tres import (jsr, npm y reglas) entran como parámetros.
const cuerpo = code.replace(/^import[\s\S]*?from\s+"[^"]+";$/gm, "");
assert.doesNotMatch(cuerpo, /^import /m);

const llaves = await generarLlavesVapid();
const secretos = {
  VAPID_PUBLIC_KEY: llaves.publica,
  VAPID_PRIVATE_KEY: llaves.privada,
  VAPID_SUBJECT: "mailto:qa@example.com",
};

/** Tablas en memoria con lo poco de supabase-js que usa la función. */
function baseFalsa(tablas, caidas) {
  const from = (tabla) => {
    const filtros = [];
    let accion = "select";
    let contar = false;
    let uno = false;
    const pasa = (fila) => filtros.every(([campo, valor]) => fila[campo] === valor);
    const correr = () => {
      if (caidas.has(tabla)) return { data: null, count: null, error: { message: "sin respuesta" } };
      const filas = tablas[tabla];
      if (accion === "delete") {
        tablas[tabla] = filas.filter((fila) => !pasa(fila));
        return { error: null };
      }
      const data = filas.filter(pasa);
      if (contar) return { count: data.length, data: null };
      return { data: uno ? data[0] ?? null : data };
    };
    const consulta = {
      select: (_columnas, opciones) => ((contar = opciones?.count === "exact"), consulta),
      delete: () => ((accion = "delete"), consulta),
      eq: (campo, valor) => (filtros.push([campo, valor]), consulta),
      limit: () => consulta,
      maybeSingle: () => ((uno = true), consulta),
      insert: async (fila) => {
        // Clave primaria (user_id, regla, fecha).
        const repetida = tablas[tabla].some((f) => f.user_id === fila.user_id && f.regla === fila.regla && f.fecha === fila.fecha);
        if (repetida) return { error: { code: "23505" } };
        tablas[tabla].push(fila);
        return { error: null };
      },
      then: (bien, mal) => Promise.resolve().then(correr).then(bien, mal),
    };
    return consulta;
  };
  const rpc=async(name, args)=>{
    assert.equal(name,"ritmo_reservar_aviso_aparato");
    if(caidas.has("notificaciones_enviadas")||caidas.has(args.p_subscription_id)||caidas.has(args.p_subscription_id+":"+args.p_regla))return {error:{message:"sin respuesta"},data:null};
    const sub=tablas.push_subscriptions.find(s=>s.id===args.p_subscription_id&&s.user_id===args.p_user_id);
    if(!sub)return {data:null};
    const hash=createHash("sha256").update(sub.endpoint).digest("hex");
    const pref="aparato:"+hash+":",key=pref+args.p_regla;
    const rows=tablas.notificaciones_enviadas.filter(r=>r.user_id===args.p_user_id&&r.fecha===args.p_fecha);
    if(rows.some(r=>r.regla===args.p_regla||r.regla===key)||rows.filter(r=>!r.regla.startsWith("aparato:")||r.regla.startsWith(pref)).length>=3)return {data:null};
    tablas.notificaciones_enviadas.push({user_id:args.p_user_id,fecha:args.p_fecha,regla:key});
    return {data:key};
  };
  return { from,rpc };
}

/** Monta la función con su propio mundo y devuelve cómo llamarla. */
function montar({ snapshot, anterior = null, enviadas = [], rechazo = null }) {
  const mundo = {
    avisos: [],
    destinos: [],
    opciones: [],
    rechazo,
    caidas: new Set(),
    ahora: null,
    tablas: {
      ritmo_snapshot: [{ user_id: USUARIO, snapshot, anterior }],
      push_subscriptions: [{ id: "s1", user_id: USUARIO, endpoint: "https://push.example/1", p256dh: "p", auth: "a", zona_horaria: "America/New_York", reglas: {} }],
      notificaciones_enviadas: enviadas.map((fila) => ({ user_id: USUARIO, ...fila })),
    },
  };
  let atender;
  const Deno = { env: { get: (nombre) => secretos[nombre] ?? "x" }, serve: (fn) => (atender = fn) };
  const webpush = {
    setVapidDetails: () => {},
    sendNotification: async (_sub, carga, opciones) => {
      if (mundo.rechazo) throw Object.assign(new Error("rechazo"), { statusCode: mundo.rechazo==="ambiguo"?undefined:mundo.rechazo });
      mundo.opciones.push(opciones);
      mundo.avisos.push(JSON.parse(carga));
      mundo.destinos.push(_sub.endpoint);
    },
  };
  const conHora = { ...reglas, horaYFechaEnZona: (zona) => reglas.horaYFechaEnZona(zona, mundo.ahora) };
  new Function("Deno", "createClient", "webpush", ...Object.keys(conHora), cuerpo)(
    Deno, () => baseFalsa(mundo.tablas, mundo.caidas), webpush, ...Object.values(conHora),
  );
  mundo.llamar = async (iso, cuerpoPeticion = { modo: "reloj" }, role = "service_role", estado = 200) => {
    mundo.ahora = new Date(iso);
    mundo.avisos.length = 0;
    mundo.destinos.length = 0;
    mundo.opciones.length = 0;
    const token = `x.${btoa(JSON.stringify({ sub: USUARIO, role }))}.x`;
    const res = await atender(new Request("https://f.example", {
      method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(cuerpoPeticion),
    }));
    assert.equal(res.status, estado, await res.clone().text());
    assert.equal((await res.json()).enviadas, mundo.avisos.length);
    return mundo.avisos.map((aviso) => aviso.regla);
  };
  mundo.registradas = () => mundo.tablas.notificaciones_enviadas.map((f) => `${f.fecha} ${f.regla.split(":").at(-1)}`);
  return mundo;
}

// $1,000 al mes; el 22 amanecen $300 para 10 días: el día es de $30.
const el22 = (hoy) => ritmoSnapshot({ budgetTotal: 1000, gastadoMes: 700 + hoy, gastadoHoy: hoy, diasRestantes: 10, fecha: "2026-12-22" });

const pruebas = {
  "prueba individual: destino registrado del mismo usuario, nunca otro aparato": async () => {
    const f=montar({snapshot:el22(15)});
    f.tablas.push_subscriptions.push({id:"s2",user_id:USUARIO,endpoint:"https://push.example/2",p256dh:"p",auth:"a",reglas:{},zona_horaria:"America/New_York"});
    f.tablas.push_subscriptions.push({id:"s3",user_id:"other",endpoint:"https://push.example/3",p256dh:"p",auth:"a",reglas:{},zona_horaria:"America/New_York"});
    const when="2026-12-23T13:05:00Z",body={modo:"prueba-aparato",user_id:USUARIO};
    assert.deepEqual(await f.llamar(when,{...body,endpoint:"https://push.example/2"},"authenticated"),["prueba"]);
    assert.deepEqual(f.destinos,["https://push.example/2"]);
    assert.match(f.avisos[0].body,/Si lees esto/);
    assert.deepEqual(await f.llamar(when,{...body,endpoint:"https://push.example/3"},"authenticated"),[]);
    assert.deepEqual(f.destinos,[]);
    assert.deepEqual(await f.llamar(when,body,"authenticated",400),[]);
    assert.deepEqual(f.destinos,[]);
    // Legacy explicit request remains supported; it still cannot escape its owner.
    assert.deepEqual(await f.llamar(when,{modo:"prueba",user_id:USUARIO},"authenticated"),["prueba","prueba"]);
    assert.deepEqual(f.destinos,["https://push.example/1","https://push.example/2"]);
  },
  "cada aparato usa su hora, zona y dedup independiente": async () => {
    const f = montar({snapshot:el22(15)});
    const first=f.tablas.push_subscriptions[0];
    first.reglas={"hora-manana":7};
    f.tablas.push_subscriptions.push({...first,id:"s2",endpoint:"https://push.example/2",zona_horaria:"America/Los_Angeles",reglas:{"hora-manana":10}});
    assert.deepEqual(await f.llamar("2026-12-23T12:05:00Z"),["manana"]);
    assert.deepEqual(f.destinos,[first.endpoint]);
    assert.deepEqual(await f.llamar("2026-12-23T13:05:00Z"),[]);
    assert.deepEqual(await f.llamar("2026-12-23T18:05:00Z"),["manana"]);
    assert.deepEqual(f.destinos,["https://push.example/2"]);
    assert.deepEqual(await f.llamar("2026-12-23T19:05:00Z"),[]);
  },
  "cierre por aparato y cierre completado por otra pantalla": async () => {
    const f=montar({snapshot:{...el22(15),cierreCompletado:false}});
    const first=f.tablas.push_subscriptions[0];
    first.reglas={"hora-cierre":19};
    f.tablas.push_subscriptions.push({...first,id:"s2",endpoint:"https://push.example/2",reglas:{"hora-cierre":23}});
    assert.deepEqual(await f.llamar("2026-12-23T00:05:00Z"),["manana-baja"]);
    assert.deepEqual(f.destinos,[first.endpoint]);
    f.tablas.ritmo_snapshot[0].snapshot.cierreCompletado=true;
    assert.deepEqual(await f.llamar("2026-12-23T04:05:00Z"),[]);
  },
  "saltos de ritmo no duplican gasto grande, ni al reconectar": async () => {
    const f=montar({snapshot:{...el22(45),gastoGrandeHoy:{monto:45,pctDia:150}},anterior:el22(15)});
    const request={modo:"cruces",user_id:USUARIO};
    assert.deepEqual(await f.llamar("2026-12-22T18:00:00Z",request,"authenticated"),["umbral-100"]);
    assert.deepEqual(await f.llamar("2026-12-22T18:01:00Z",request,"authenticated"),[]);
    f.tablas.push_subscriptions[0].id="s-renewed";
    assert.deepEqual(await f.llamar("2026-12-22T18:02:00Z",request,"authenticated"),[]);
    const exact=montar({snapshot:{...el22(30),gastoGrandeHoy:{monto:30,pctDia:100}},anterior:el22(0)});
    assert.deepEqual(await exact.llamar("2026-12-22T18:00:00Z",request,"authenticated"),["gasto-grande"]);
    assert.match(exact.avisos[0].body,/Te quedan \$0/);
    assert.doesNotMatch(exact.avisos[0].body,/Te pasaste/);
  },
  "TTL locales, cambio horario DST y resultado de red ambiguo sin duplicado": async () => {
    const f=montar({snapshot:{...el22(15),cierreCompletado:false}});
    f.tablas.push_subscriptions[0].reglas={"hora-cierre":23};
    assert.deepEqual(await f.llamar("2026-12-23T04:45:00Z"),["manana-baja"]);
    assert.ok(f.opciones[0].TTL>=0&&f.opciones[0].TTL<=15*60);
    const summer=montar({snapshot:{...el22(15),fecha:"2027-07-06"}});
    summer.tablas.push_subscriptions[0].reglas={"hora-manana":7};
    assert.deepEqual(await summer.llamar("2027-07-06T10:05:00Z"),[]);
    assert.deepEqual(await summer.llamar("2027-07-06T11:05:00Z"),["manana"]);
    assert.ok(summer.opciones[0].TTL<=7200);
    for(const rechazo of ["ambiguo",408,503]){
      const g=montar({snapshot:el22(15),rechazo});
      assert.deepEqual(await g.llamar("2026-12-23T13:05:00Z"),[]);
      g.rechazo=null;
      assert.deepEqual(await g.llamar("2026-12-23T14:05:00Z"),[],"aceptación desconocida no se reintenta: "+rechazo);
      assert.deepEqual(g.registradas(),["2026-12-23 manana"]);
    }
  },
  "preferencias inválidas vuelven a defaults, no abren el silencio": async () => {
    const f=montar({snapshot:{...el22(15),cierreCompletado:false}});
    f.tablas.push_subscriptions[0].reglas={"hora-manana":"7","hora-cierre":24};
    assert.deepEqual(await f.llamar("2026-12-22T12:05:00Z"),[]);
    assert.deepEqual(await f.llamar("2026-12-22T13:05:00Z"),["manana"]);
    assert.deepEqual(await f.llamar("2026-12-23T02:05:00Z"),["manana-baja"]);
    assert.deepEqual(await f.llamar("2026-12-23T04:05:00Z"),[]);
  },
  "un aparato con error de reserva no impide al otro recibir":async()=>{
    const f=montar({snapshot:el22(15),anterior:el22(0)});
    const first=f.tablas.push_subscriptions[0];
    f.tablas.push_subscriptions.push({...first,id:"s2",endpoint:"https://push.example/2"});
    f.caidas.add(first.id);
    assert.deepEqual(await f.llamar("2026-12-23T13:05:00Z",undefined,undefined,500),["manana"]);
    assert.deepEqual(f.destinos,["https://push.example/2"]);
    f.caidas.clear();
    assert.deepEqual(await f.llamar("2026-12-23T14:05:00Z"),["manana"]);
    assert.deepEqual(f.destinos,[first.endpoint]);
    f.caidas.add(first.id);
    f.tablas.ritmo_snapshot[0].snapshot=el22(45);
    assert.deepEqual(await f.llamar("2026-12-22T18:05:00Z",{modo:"cruces",user_id:USUARIO},"authenticated",500),["umbral-100"]);
    assert.deepEqual(f.destinos,["https://push.example/2"]);
  },
  "reserva posterior falla sin perder conteo de avisos ya aceptados":async()=>{
    const f=montar({snapshot:{...el22(15),deudaProxima:{nombre:"QA",fecha:"2026-12-26",minimo:10}}});
    f.caidas.add("s1:manana");
    assert.deepEqual(await f.llamar("2026-12-23T13:05:00Z",undefined,undefined,500),["deuda-vence"]);
  },
  "zona explícita inválida no utiliza UTC para saltar el silencio":async()=>{
    const f=montar({snapshot:el22(15)}), first=f.tablas.push_subscriptions[0];
    first.zona_horaria="Mars/Olympus";
    f.tablas.push_subscriptions.push({...first,id:"s2",endpoint:"https://push.example/2",zona_horaria:"America/New_York"});
    assert.deepEqual(await f.llamar("2026-12-23T08:05:00Z",undefined,undefined,500),[]);
    assert.deepEqual(await f.llamar("2026-12-23T13:05:00Z",undefined,undefined,500),["manana"]);
    assert.deepEqual(f.destinos,["https://push.example/2"]);
  },
  "8 AM sin abrir el panel hoy: sale el resumen con lo de ayer, una vez": async () => {
    const f = montar({ snapshot: el22(15) });
    assert.deepEqual(await f.llamar("2026-12-23T12:05:00Z"), [], "7 AM: todavía no");
    assert.deepEqual(await f.llamar("2026-12-23T13:05:00Z"), ["manana"]);
    assert.match(f.avisos[0].body, /^De tu presupuesto quedan \$31\.67 para hoy y \$285 para el mes \(9 días\)\. Con lo anotado hasta ayer\.$/);
    assert.deepEqual(await f.llamar("2026-12-23T13:40:00Z"), [], "no repite");
    assert.deepEqual(await f.llamar("2026-12-24T13:05:00Z"), [], "dos días sin abrir: nada");
  },
  "si a las 8 falla la base, lo dice y el resumen sale a las 9": async () => {
    const f = montar({ snapshot: el22(15) });
    f.caidas.add("ritmo_snapshot");
    assert.deepEqual(await f.llamar("2026-12-23T13:05:00Z", undefined, undefined, 500), []);
    f.caidas.clear();
    assert.deepEqual(await f.llamar("2026-12-23T14:05:00Z"), ["manana"], "9 AM");
    assert.deepEqual(await f.llamar("2026-12-23T15:05:00Z"), [], "10 AM: no repite");
  },
  "si falla cualquier otra lectura, da error y no se salta el tope": async () => {
    for (const tabla of ["push_subscriptions", "notificaciones_enviadas"]) {
      const f = montar({ snapshot: el22(15), enviadas: ["umbral-80", "racha-7", "meta-cerca"].map((regla) => ({ regla, fecha: "2026-12-23" })) });
      f.caidas.add(tabla);
      assert.deepEqual(await f.llamar("2026-12-23T13:05:00Z", undefined, undefined, 500), [], tabla);
    }
    const g = montar({ snapshot: el22(45), anterior: el22(24) });
    g.caidas.add("ritmo_snapshot");
    assert.deepEqual(await g.llamar("2026-12-22T18:00:00Z", { modo: "cruces", user_id: USUARIO }, "authenticated", 500), []);
  },
  "si falla una persona, a la otra le llega igual": async () => {
    const f = montar({ snapshot: el22(15) });
    f.tablas.ritmo_snapshot.unshift({ user_id: "roto", snapshot: { fecha: "2026-12-22" } });
    f.tablas.push_subscriptions.push({...f.tablas.push_subscriptions[0],id:"roto",user_id:"roto",endpoint:"https://push.example/roto"});
    assert.deepEqual(await f.llamar("2026-12-23T13:05:00Z", undefined, undefined, 500), ["manana"]);
  },
  "si a las 8 el aparato no lo acepta, se reintenta hasta las 10": async () => {
    const f = montar({ snapshot: el22(15), rechazo: 429 });
    assert.deepEqual(await f.llamar("2026-12-23T13:05:00Z"), []);
    assert.deepEqual(await f.llamar("2026-12-23T14:05:00Z"), []);
    f.rechazo = null;
    assert.deepEqual(await f.llamar("2026-12-23T16:05:00Z"), [], "11 AM: ya es tarde");
    assert.deepEqual(await f.llamar("2026-12-23T15:05:00Z"), ["manana"], "10 AM");
  },
  "si ya abriste el panel hoy, el resumen no llega tarde": async () => {
    const f = montar({ snapshot: el22(15) });
    assert.deepEqual(await f.llamar("2026-12-22T14:05:00Z"), []);
    assert.deepEqual(await f.llamar("2026-12-22T13:05:00Z"), ["manana"], "a las 8 sí");
  },
  "la deuda que vence en 3 días también se reintenta, una vez": async () => {
    const f = montar({ snapshot: { ...el22(15), deudaProxima: { nombre: "Tarjeta", fecha: "2026-12-26", minimo: 25 } } });
    assert.deepEqual(await f.llamar("2026-12-23T14:05:00Z"), ["deuda-vence", "manana"]);
    assert.deepEqual(await f.llamar("2026-12-23T15:05:00Z"), []);
  },
  "mes pasado de noche: espera a las 7 AM aunque no abras el panel": async () => {
    const f = montar({ snapshot: el22(320), anterior: el22(15) });
    assert.deepEqual(await f.llamar("2026-12-23T04:10:00Z", { modo: "cruces", user_id: USUARIO }, "authenticated"), [], "11:10 PM: silencio");
    assert.deepEqual(await f.llamar("2026-12-23T11:05:00Z"), [], "6 AM: silencio");
    assert.deepEqual(await f.llamar("2026-12-23T12:05:00Z"), ["mes-exceso"], "7 AM");
    assert.deepEqual(await f.llamar("2026-12-23T13:05:00Z"), [], "8 AM: ni repite ni dice que quedan $20");
  },
  "mes pasado y ya avisado ayer: no lo repite por la mañana": async () => {
    const f = montar({ snapshot: el22(320), enviadas: [{ regla: "mes-exceso", fecha: "2026-12-22" }] });
    assert.deepEqual(await f.llamar("2026-12-23T12:05:00Z"), []);
  },
  "al pasarte del día, avisa del 100 % en el momento": async () => {
    const f = montar({ snapshot: el22(45), anterior: el22(24) });
    const avisos = await f.llamar("2026-12-22T18:00:00Z", { modo: "cruces", user_id: USUARIO }, "authenticated");
    assert.ok(avisos.includes("umbral-100"), avisos.join());
  },
  "si ningún aparato lo acepta no queda registrado, y se reintenta": async () => {
    const f = montar({ snapshot: el22(320), rechazo: 429 });
    assert.deepEqual(await f.llamar("2026-12-22T20:05:00Z"), []);
    assert.deepEqual(f.registradas(), []);
    f.rechazo = null;
    assert.deepEqual(await f.llamar("2026-12-22T21:05:00Z"), ["mes-exceso"]);
    assert.deepEqual(f.registradas(), ["2026-12-22 mes-exceso"]);
  },
  "cierre configurable solo en la hora local elegida, con anti-spam intacto": async () => {
    const horario = [21, 23, 19, 21, 21, 21, 20]; // lunes a domingo
    const snapshot = { ...el22(20), manana: { presupuesto: 10 }, cierrePorDia: horario };
    const f = montar({ snapshot });
    assert.deepEqual(await f.llamar("2026-12-23T02:05:00Z"), [], "martes 9 PM anterior ya no manda cierre");
    assert.deepEqual(await f.llamar("2026-12-23T04:05:00Z"), ["manana-baja"], "martes 11 PM explícito");
    assert.deepEqual(await f.llamar("2026-12-23T04:40:00Z"), [], "no repite");
    assert.deepEqual(f.registradas(), ["2026-12-22 manana-baja"]);
    const cap = montar({ snapshot, enviadas: ["umbral-80", "racha-7", "meta-cerca"].map(regla => ({ regla, fecha: "2026-12-22" })) });
    assert.deepEqual(await cap.llamar("2026-12-23T04:05:00Z"), [], "conserva el cupo");
    const apagado = montar({ snapshot });
    apagado.tablas.push_subscriptions[0].reglas = { "manana-baja": false };
    assert.deepEqual(await apagado.llamar("2026-12-23T04:05:00Z"), [], "apagado no manda");
    const noche = montar({ snapshot: {...snapshot, mes: { ...snapshot.mes, restante: -10 }, excesoMes: 10 }, anterior: el22(15) });
    assert.deepEqual(await noche.llamar("2026-12-23T04:05:00Z"), ["manana-baja"], "solo cierre, no otras reglas nocturnas");
    const legacy = montar({snapshot: {...snapshot, cierrePorDia: null}});
    assert.deepEqual(await legacy.llamar("2026-12-23T02:05:00Z"), ["manana-baja"], "legado conserva 9 PM");
    const invalid = montar({snapshot: {...snapshot, cierrePorDia: [21,23,24,21,21,21,21]}});
    assert.deepEqual(await invalid.llamar("2026-12-23T04:05:00Z"), [], "configuración rota no habilita noche");
    const stale = montar({snapshot});
    assert.deepEqual(await stale.llamar("2026-12-24T00:05:00Z"), [], "miércoles 7 PM no usa snapshot del martes");
  },
  "tope de 3 al día": async () => {
    const f = montar({ snapshot: el22(15), enviadas: ["umbral-80", "racha-7", "meta-cerca"].map((regla) => ({ regla, fecha: "2026-12-23" })) });
    assert.deepEqual(await f.llamar("2026-12-23T13:05:00Z"), []);
  },
};

for (const [nombre, fn] of Object.entries(pruebas)) {
  try {
    await fn();
    console.log(`ok  ${nombre}`);
  } catch (error) {
    console.log(`FAIL ${nombre}: ${error.message}`);
    process.exitCode = 1;
  }
}
console.log(process.exitCode ? "\n✗ verify-ritmo-push-funcion falló" : "\n✓ verify-ritmo-push-funcion en verde");
