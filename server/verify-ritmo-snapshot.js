/**
 * Snapshot de ritmo (src/ritmoSnapshot.js): el objeto que consumen el widget
 * de Scriptable y la notificación inteligente.
 *
 * Lo que fija este archivo:
 *  - La fórmula es la de Hoy, y es la misma función: el día es lo que había
 *    al amanecer ÷ días contando hoy; queda = día − gastado hoy.
 *  - Sin límites no se inventan cifras (estado sin-presupuesto, nulls).
 *  - Mes pasado: ritmo $0 y exceso aparte.
 *  - Desde el estado completo se usa el mes en curso, no el mes activo.
 *  - hoy.gastado solo incluye variable; mes mantiene su total general.
 *  - El cambio material ignora la hora de actualización.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ritmoSnapshot,
  ritmoSnapshotDeEstado,
  snapshotCambioMaterial,
} from "../src/ritmoSnapshot.js";
import { estadoRitmoHoy, presupuestoRitmo } from "../src/simple/hoyResumen.js";

const checks = [];
function check(name, fn) {
  try {
    fn();
    checks.push(`ok  ${name}`);
  } catch (error) {
    checks.push(`FAIL ${name}: ${error.message}`);
    process.exitCode = 1;
  }
}

const base = {
  budgetTotal: 2000,
  gastadoMes: 1393.15,
  gastadoHoy: 30.5,
  diasRestantes: 12,
  fecha: "2026-12-20",
  actualizadoEn: "2026-12-20T15:04:05.000Z",
};

check("ejemplo del contrato: quedan $606.85 y 12 días", () => {
  const s = ritmoSnapshot(base);
  assert.equal(s.version, 2);
  assert.equal(s.meta, null); assert.equal(s.deudaProxima, null);
  assert.deepEqual(s.mes, { presupuesto: 2000, gastado: 1393.15, restante: 606.85, diasRestantes: 12 });
  // Amanecieron 606.85 + 30.50 = $637.35 para 12 días: $53.11 el día.
  assert.equal(s.hoy.presupuesto, 53.11);
  assert.equal(s.hoy.queda, 22.61);
  assert.equal(s.hoy.exceso, 0);
  assert.equal(s.hoy.pctUsado, 57);
  assert.equal(s.semana.presupuesto, 371.79);
  assert.equal(s.semana.queda, 341.29);
  assert.equal(s.manana.presupuesto, 55.17);
  assert.equal(s.estado, "vas-bien");
  assert.equal(s.excesoMes, 0);
});

check("apretado desde 80, como Hoy; pasado por encima de 100", () => {
  // Amanecen $300 para 10 días: el día es de $30.
  const con = (hoy) => ritmoSnapshot({ ...base, budgetTotal: 1000, gastadoMes: 700 + hoy, gastadoHoy: hoy, diasRestantes: 10 });
  assert.deepEqual([con(15).hoy.queda, con(15).hoy.pctUsado, con(15).estado], [15, 50, "vas-bien"]);
  assert.deepEqual([con(24).hoy.queda, con(24).hoy.pctUsado, con(24).estado], [6, 80, "apretado"]);
  assert.deepEqual([con(30).hoy.queda, con(30).hoy.pctUsado, con(30).estado], [0, 100, "apretado"]);
  assert.deepEqual([con(45).hoy.queda, con(45).hoy.exceso, con(45).hoy.pctUsado, con(45).estado], [0, 15, 150, "pasado"]);
  // Mañana reparte lo que quede entre los días que quedan.
  assert.equal(con(45).manana.presupuesto, 28.33);
});

check("el snapshot y la pantalla Hoy dicen lo mismo, caso por caso", () => {
  const nivel = { "vas-bien": "bien", apretado: "apretado", pasado: "pasado" };
  for (const dias of [1, 2, 7, 12, 31]) {
    for (const mes of [0, 400, 999.99, 1000, 1200]) {
      for (const hoy of [0, 0.01, 12.34, 33, 250]) {
        if (hoy > mes) continue;
        const s = ritmoSnapshot({ ...base, budgetTotal: 1000, gastadoMes: mes, gastadoHoy: hoy, diasRestantes: dias });
        const ritmo = presupuestoRitmo({ budget: 1000, left: 1000 - mes }, dias, hoy);
        const estado = estadoRitmoHoy(ritmo, hoy);
        const caso = JSON.stringify({ dias, mes, hoy });
        assert.equal(s.hoy.presupuesto, ritmo.porDia, caso);
        assert.equal(s.hoy.pctUsado, estado.pct, caso);
        assert.equal(s.hoy.queda - s.hoy.exceso, estado.quedaHoy, caso);
        assert.equal(nivel[s.estado], estado.nivel, caso);
      }
    }
  }
});

check("mes pasado: ritmo $0, exceso aparte, estado pasado", () => {
  const s = ritmoSnapshot({ ...base, gastadoMes: 2120, gastadoHoy: 10 });
  assert.equal(s.mes.restante, -120);
  assert.equal(s.hoy.queda, 0);
  assert.equal(s.semana.queda, 0);
  assert.equal(s.excesoMes, 120);
  assert.equal(s.estado, "pasado");
  assert.equal(s.manana.presupuesto, 0);
});

check("sin margen diario redondeado no inventa exceso ni porcentaje", () => {
  const s=ritmoSnapshot({...base,budgetTotal:1000,gastadoMes:999.99,gastadoHoy:0,diasRestantes:31});
  assert.equal(s.mes.restante,.01);assert.equal(s.hoy.presupuesto,0);
  assert.equal(s.hoy.queda,0);assert.equal(s.hoy.exceso,0);assert.equal(s.hoy.pctUsado,null);
  assert.equal(s.excesoMes,0);assert.equal(s.estado,"apretado");
});

check("sin límites no se inventan cifras", () => {
  const s = ritmoSnapshot({ ...base, budgetTotal: 0, gastadoMes: 300 });
  assert.equal(s.estado, "sin-presupuesto");
  assert.equal(s.hoy.queda, null);
  assert.equal(s.hoy.pctUsado, null);
  assert.equal(s.semana.queda, null);
  assert.equal(s.mes.restante, -300);
});

check("último día del mes: la semana es todo lo que queda y mañana es null", () => {
  const s = ritmoSnapshot({ ...base, diasRestantes: 1 });
  // Lo que queda hoy es exactamente lo que queda del mes: $606.85.
  assert.equal(s.hoy.presupuesto, 637.35);
  assert.equal(s.hoy.queda, 606.85);
  assert.equal(s.semana.queda, 606.85);
  assert.equal(s.manana.presupuesto, null);
});

check("desde el estado: mes en curso aunque el activo sea otro", () => {
  const state = {
    today: "2026-12-20",
    budgetTotal: 2000,
    activeMonth: { year: 2027, month: 1 },
    ledger: [
      {
        month: { kind: "plan", year: 2026, month: 12 },
        fijo: 800, variable: 500, ahorro: 50, deuda: 43.15, ingreso: 3000,
        transactions: [
          { id: 1, date: "2026-12-20", section: "variable", amount: 18.5, transferGroupId: null },
          { id: 2, date: "2026-12-20", section: "fijo", amount: 12, transferGroupId: null },
          { id: 3, date: "2026-12-20", section: "ingreso", amount: 500, transferGroupId: null },
          { id: 4, date: "2026-12-19", section: "variable", amount: 99, transferGroupId: null },
        ],
      },
      {
        month: { kind: "plan", year: 2027, month: 1 },
        fijo: 0, variable: 0, ahorro: 0, deuda: 0, ingreso: 0, transactions: [],
      },
    ],
  };
  const s = ritmoSnapshotDeEstado(state, new Date("2026-12-20T15:04:05Z"));
  assert.equal(s.fecha, "2026-12-20");
  assert.equal(s.mes.gastado, 1393.15);
  assert.equal(s.mes.diasRestantes, 12);
  // L2-8: el fijo de $12 sigue en el total mensual, pero no en el día.
  assert.equal(s.hoy.gastado, 18.5);
  assert.equal(s.mes.restante, 606.85);
  assert.equal(s.hoy.presupuesto, 52.11);
  assert.equal(s.hoy.queda, 33.61);
  const fecha=state.today;
  const abierto=ritmoSnapshotDeEstado({...state,journal:{week:[{date:fecha,closed:false,note:"Nota privada"}]}});
  const cerrado=ritmoSnapshotDeEstado({...state,journal:{week:[{date:fecha,closed:true,note:"Nota privada"}]}});
  assert.equal(abierto.cierreCompletado,false);assert.equal(cerrado.cierreCompletado,true);
  assert.equal(snapshotCambioMaterial(abierto,cerrado),true,"cerrar el día publica cambio de estado sin recalcular dinero");
  assert.doesNotMatch(JSON.stringify(cerrado),/Nota privada/);
  assert.equal(Object.hasOwn(ritmoSnapshotDeEstado({...state,journal:null}),"cierreCompletado"),false);
  const cierrePorDia = [21,23,19,21,21,21,20];
  const configurado = ritmoSnapshotDeEstado({...state, settings: {cierrePorDia}}, new Date("2026-12-20T15:04:05Z"));
  assert.deepEqual(configurado.cierrePorDia, cierrePorDia);
  assert.notEqual(configurado.cierrePorDia, cierrePorDia);
  assert.equal(snapshotCambioMaterial(s, configurado), true);
  assert.deepEqual(configurado.hoy, s.hoy);
  assert.equal(Object.hasOwn(ritmoSnapshotDeEstado({...state, settings: {cierrePorDia: [21,23]} }), "cierrePorDia"), false);
});

check("cambio material ignora la hora, no las cifras", () => {
  const a = ritmoSnapshot(base);
  const b = ritmoSnapshot({ ...base, actualizadoEn: "2026-12-20T16:00:00.000Z" });
  assert.equal(snapshotCambioMaterial(a, b), false);
  const c = ritmoSnapshot({ ...base, gastadoHoy: 31 });
  assert.equal(snapshotCambioMaterial(a, c), true);
  assert.equal(snapshotCambioMaterial(null, a), true);
});

check("la publicación degrada en silencio y la migración es aditiva", () => {
  const sync = readFileSync(new URL("../src/sync/ritmoSnapshotSync.js", import.meta.url), "utf8");
  assert.match(sync, /catch/);
  assert.match(sync, /ritmo_snapshot/);
  const sql = readFileSync(
    new URL("../supabase/migrations/20261220033000_ritmo_snapshot_push.sql", import.meta.url),
    "utf8",
  );
  assert.match(sql, /create table if not exists public\.ritmo_snapshot/);
  assert.match(sql, /enable row level security/);
  assert.doesNotMatch(sql, /drop table|delete from|alter table public\.panel_state/);
});


check("fase 2: meta, deuda próxima, gasto grande y racha desde el estado", () => {
  const txns=[];
  for(let d=14;d<=20;d++)txns.push({id:d,date:`2026-12-${d}`,section:"variable",amount:d===20?45:10,transferGroupId:null});
  const state={today:"2026-12-20",budgetTotal:3100,
    ledger:[{month:{kind:"plan",year:2026,month:12},fijo:0,variable:105,ahorro:0,deuda:0,transactions:txns}],
    investments:{goals:{rows:[
      {name:"Viaje",targetAmount:1000,scopeValue:400,progressPct:0.4,targetDate:"2027-03-01"},
      {name:"Fondo de emergencia",targetAmount:1000,scopeValue:920,progressPct:0.92,targetDate:null},
      {name:"Cumplida",targetAmount:100,scopeValue:100,progressPct:1}]}},
    debts:{rows:[
      {name:"Tarjeta",currentBalance:500,minPayment:35,nextDue:"2026-12-23"},
      {name:"Auto",currentBalance:9000,minPayment:300,nextDue:"2027-01-05"},
      {name:"Pagada",currentBalance:0,minPayment:10,nextDue:"2026-12-21"}]}};
  const s=ritmoSnapshotDeEstado(state,new Date("2026-12-20T15:00:00Z"));
  assert.equal(s.meta.nombre,"Fondo de emergencia"); assert.equal(s.meta.pct,92); assert.equal(s.meta.falta,80);
  assert.equal(s.deudaProxima.nombre,"Tarjeta"); assert.equal(s.deudaProxima.dias,3); assert.equal(s.deudaProxima.minimo,35);
  assert.equal(s.gastoGrandeHoy.monto,45); assert.ok(s.gastoGrandeHoy.pctDia>0);
  // Ritmo promedio $100/día; 7 días registrados dentro (14-20 dic).
  assert.equal(s.rachaDias,7);
});

check("ritmo no confirmado conserva el subtotal de mes sin sugerencia diaria", () => {
  const state={today:"2026-12-22",budgetTotal:100.02,
    budget:{fijo:{amount:0,lines:[{name:"Renta",monthlyAmount:"80.01"}]},
      variable:{amount:100.02,lines:[{name:"Comida",monthlyAmount:100.02}]}},
    ledger:[{month:{kind:"plan",year:2026,month:12},variable:5.04,
      transactions:[{id:1,name:"Comida",date:"2026-12-22",section:"variable",amount:5.04}]}]};
  const snap=ritmoSnapshotDeEstado(state);
  assert.equal(snap.mes.restante,94.98);
  assert.equal(snap.hoy.presupuesto,null);
  assert.equal(snap.semana.presupuesto,null);
  assert.equal(snap.manana.presupuesto,null);
  assert.equal(snap.rachaDias,null);
  assert.equal(snap.estado,"sin-presupuesto");
  state.budget.fijo.lines[0].monthlyAmount=0;
  assert.ok(ritmoSnapshotDeEstado(state).hoy.presupuesto>0);
});
check("snapshot no recomienda con identidades de creación repetidas",()=>{
 const op="000000000000000000000000000000a1";
 const state={today:"2026-12-22",budgetTotal:100.02,ledger:[{month:{kind:"plan",year:2026,month:12},variable:5.04,transactions:[
  {id:1,creationId:op,name:"Comida",date:"2026-12-21",section:"variable",amount:5.03},
  {id:2,creationId:op,name:"Comida",date:"2026-12-22",section:"variable",amount:.01}]}]};
 const before=JSON.stringify(state),snap=ritmoSnapshotDeEstado(state);
 assert.equal(snap.mes.restante,94.98);assert.equal(snap.hoy.presupuesto,null);assert.equal(snap.semana.presupuesto,null);assert.equal(snap.rachaDias,null);
 assert.equal(JSON.stringify(state),before);
 state.ledger[0].transactions[1].creationId="000000000000000000000000000000a2";
 assert.ok(ritmoSnapshotDeEstado(state).hoy.presupuesto>0);
});
check("racha: no se inventa observación histórica por fechas, transferencias o importes inválidos", () => {
  const s={today:"2026-12-02",budgetTotal:310,ledger:[
    {month:{kind:"plan",year:2026,month:12},variable:0,transactions:[]},
    {month:{kind:"plan",year:2026,month:11},transactions:[]},
  ]};
  const txns=s.ledger[1].transactions;
  for (const txn of [
    {section:"variable",amount:5,date:"2026-11-00"},
    {section:"variable",amount:5,date:"2026-11-31"},
    {section:"variable",amount:5,date:"2026-11-01",transfer_group_id:8},
    {section:"transferencia",amount:5,date:"2026-11-01"},
    {section:"variable",amount:"5",date:"2026-11-01"},
    {section:"variable",amount:5.005,date:"2026-11-01"},
    {section:"variable",amount:-5,date:"2026-11-01"},
  ]) {
    txns.splice(0,txns.length,txn);
    assert.equal(ritmoSnapshotDeEstado(s).rachaDias,null,JSON.stringify(txn));
  }
  txns.splice(0,txns.length,{section:"variable",amount:1,date:"2026-11-30"});
  assert.equal(ritmoSnapshotDeEstado(s).rachaDias,3,"observación válida conserva la racha");
  txns.unshift({section:"variable",amount:1,date:"2026-11-28"});
  txns.push({section:"variable",amount:"5",date:"2026-11-29"});
  assert.equal(ritmoSnapshotDeEstado(s).rachaDias,3,"el día incierto no cuenta como día de cero gastos");
});

check("snapshot no presenta vencimiento civil imposible como próxima obligación", () => {
  const s={today:"2026-12-22",budgetTotal:100,ledger:[],debts:{rows:[
    {name:"Fecha inválida",currentBalance:10,minPayment:1,nextDue:"2026-12-32"},
    {name:"Fecha confirmada",currentBalance:20,minPayment:2,nextDue:"2027-01-05"}
  ]}};
  const snap=ritmoSnapshotDeEstado(s);
  assert.equal(snap.deudaProxima.nombre,"Fecha confirmada");
  assert.equal(snap.deudaProxima.fecha,"2027-01-05");
  assert.equal(snap.deudaProxima.dias,14);
  s.debts.rows.pop();
  assert.equal(ritmoSnapshotDeEstado(s).deudaProxima,null);
});

check("fase 2: sin datos, extras en null y racha no se inventa", () => {
  const s=ritmoSnapshotDeEstado({today:"2026-12-20",budgetTotal:0,ledger:[]},new Date());
  assert.equal(s.meta,null); assert.equal(s.deudaProxima,null);
  assert.equal(s.gastoGrandeHoy,null); assert.equal(s.rachaDias,null);
});

// Pages: la preferencia real persiste en settings y viaja al snapshot, sin
// tocar cuentas, transacciones u otras preferencias. No hay envío de red.
const almacen = () => {
  const datos = new Map();
  return { getItem: k => datos.get(k) ?? null, setItem: (k,v) => datos.set(k,String(v)),
    removeItem: k => datos.delete(k), key: i => [...datos.keys()][i] ?? null, get length() { return datos.size; } };
};
globalThis.localStorage = almacen();
globalThis.sessionStorage = almacen();
const { clientApi } = await import("../src/clientStore.js");
await clientApi.resetToSeed();
await clientApi.patchSettings({windowDays:30}); // inicializa cierre patrimonial como cualquier guardado
const antes = clientApi.exportModel();
const horas = [7,23,21,21,19,21,22];
const estadoGuardado = await clientApi.patchSettings({cierrePorDia: horas});
assert.deepEqual(estadoGuardado.settings.cierrePorDia, horas);
assert.deepEqual((await clientApi.state()).settings.cierrePorDia, horas);
assert.deepEqual(ritmoSnapshotDeEstado(estadoGuardado).cierrePorDia, horas);
const conHorario = clientApi.exportModel();
assert.deepEqual(conHorario, {...antes, settings:{...antes.settings,cierrePorDia:horas}});
for (const invalido of [[21], [21,23,21,21,21,21,24], ["21",21,21,21,21,21,21], {}]) {
  await assert.rejects(async () => clientApi.patchSettings({cierrePorDia:invalido}), /horario de cierre/);
  assert.deepEqual(clientApi.exportModel(), conHorario);
}
await clientApi.patchSettings({windowDays:45});
assert.deepEqual((await clientApi.state()).settings.cierrePorDia, horas);
const restaurado = await clientApi.patchSettings({cierrePorDia:null});
assert.equal(Object.hasOwn(restaurado.settings,"cierrePorDia"), false);
assert.equal(Object.hasOwn(ritmoSnapshotDeEstado(restaurado),"cierrePorDia"), false);
const { mergeModels } = await import("../src/sync/merge.js");
const { normalizeImportModel } = await import("./importModel.js");
const unido = mergeModels(antes, conHorario, {...antes,settings:{...antes.settings,windowDays:60}});
assert.deepEqual(unido.settings.cierrePorDia, horas);
assert.equal(unido.settings.windowDays,60);
assert.deepEqual(normalizeImportModel(unido).settings.cierrePorDia, horas);
const nuevoAparato = clientApi.applySyncedModel(unido);
assert.deepEqual(ritmoSnapshotDeEstado(nuevoAparato).cierrePorDia, horas);
await clientApi.patchSettings({cierrePorDia:null});
const sinHorario = clientApi.exportModel();
const unidoSinHorario = mergeModels(unido,sinHorario,{...unido,settings:{...unido.settings,windowDays:90}});
assert.equal(Object.hasOwn(unidoSinHorario.settings,"cierrePorDia"),false);
assert.equal(unidoSinHorario.settings.windowDays,90);
console.log("ok  Pages persiste, valida, sincroniza y restaura el mismo horario del snapshot");
console.log(checks.join("\n"));
if (process.exitCode) console.error("\n✗ verify-ritmo-snapshot falló");
else console.log("\n✓ verify-ritmo-snapshot en verde");
