/**
 * Snapshot de ritmo (src/ritmoSnapshot.js): el objeto que consumen el widget
 * de Scriptable y la notificación inteligente.
 *
 * Lo que fija este archivo:
 *  - La fórmula es la de Hoy en producción: queda hoy = restante ÷ días
 *    contando hoy; semana = ritmo × 7 sin pasar del restante.
 *  - Sin límites no se inventan cifras (estado sin-presupuesto, nulls).
 *  - Mes pasado: ritmo $0 y exceso aparte.
 *  - Desde el estado completo se usa el mes en curso, no el mes activo.
 *  - hoy.gastado incluye fijos/deuda/ahorro (criterio actual del panel).
 *  - El cambio material ignora la hora de actualización.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ritmoSnapshot,
  ritmoSnapshotDeEstado,
  snapshotCambioMaterial,
} from "../src/ritmoSnapshot.js";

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
  assert.equal(s.hoy.queda, 50.57);
  assert.equal(s.hoy.presupuesto, 81.07);
  assert.equal(s.hoy.pctUsado, 38);
  assert.equal(s.semana.queda, 354);
  assert.equal(s.manana.presupuesto, 55.17);
  assert.equal(s.estado, "vas-bien");
  assert.equal(s.excesoMes, 0);
});

check("apretado entre 90 y 100, pasado por encima de 100", () => {
  // Restante $100 en 10 días: quedan $10 hoy; gastado hoy $95 → día de $105, 90%.
  const apretado = ritmoSnapshot({ ...base, budgetTotal: 1000, gastadoMes: 900, gastadoHoy: 95, diasRestantes: 10 });
  assert.equal(apretado.hoy.pctUsado, 90);
  assert.equal(apretado.estado, "apretado");
  // Gastado hoy más que el día entero posible: pct > 100 solo si queda 0.
  const pasado = ritmoSnapshot({ ...base, budgetTotal: 1000, gastadoMes: 1000, gastadoHoy: 40, diasRestantes: 10 });
  assert.equal(pasado.hoy.queda, 0);
  assert.equal(pasado.hoy.pctUsado, 100);
  assert.equal(pasado.estado, "apretado"); // restante 0 no es exceso; manda el %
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
  // Hoy incluye el fijo de $12 (criterio actual) y no el ingreso.
  assert.equal(s.hoy.gastado, 30.5);
  assert.equal(s.hoy.queda, 50.57);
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

check("fase 2: sin datos, extras en null y racha no se inventa", () => {
  const s=ritmoSnapshotDeEstado({today:"2026-12-20",budgetTotal:0,ledger:[]},new Date());
  assert.equal(s.meta,null); assert.equal(s.deudaProxima,null);
  assert.equal(s.gastoGrandeHoy,null); assert.equal(s.rachaDias,null);
});

console.log(checks.join("\n"));
if (process.exitCode) console.error("\n✗ verify-ritmo-snapshot falló");
else console.log("\n✓ verify-ritmo-snapshot en verde");
