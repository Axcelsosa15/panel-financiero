/**
 * PF-AUDIT-026 · El pago extra del plan de deudas sale de tus cheques.
 *
 * El Simulador cuenta con `settings.extraPayment` para la fecha de salida de
 * deudas. Antes, el pronóstico 30/60/90, Liquidez y Cheque solo apartaban los
 * mínimos, así que mostraban ese dinero como libre. Ahora lo apartan el día 1
 * de cada mes mientras quede deuda, sin restarlo dos veces con «Pago extra hoy».
 * Hogar inventado: Visa $4,200 al 26.99 %, mínimo $120, banco $3,000.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { seedToModel } from "../src/clientStore.js";
import { initialData } from "./initial.js";
import { paycheckDefaults, planPaycheck } from "../src/paycheck.js";
import { buildCashForecast } from "../src/cashForecast.js";
import { liquidityCashForecast } from "../src/liquidityTimeline.js";
import { evaluar } from "../src/simuladorEscenarios.js";

const checks = [];
function check(name, fn) {
  try { fn(); checks.push(`ok  ${name}`); } catch (error) { checks.push(`FAIL ${name}: ${error.stack}`); process.exitCode = 1; }
}

function hogar(extraPayment, { today = new Date(2026, 11, 16, 12), balance = 4200, pagos = [] } = {}) {
  const model = seedToModel(initialData(today));
  model.accounts = [{ id: 1, name: "Banco QA", kind: "banco", openingBalance: 3000, sortOrder: 1 }];
  model.budgetLines = [];
  // Pagos a la Visa anotados en Movimientos, cada uno en el mes de su fecha.
  const mes = (date) => model.months.find((m) => m.year === Number(date.slice(0, 4)) && m.month === Number(date.slice(5, 7))).id;
  model.txns = pagos.map(([date, amount], i) => ({ id: 50 + i, monthId: mes(date), week: 1, name: "Visa QA", section: "deuda", amount, date, accountId: 1, sortOrder: i + 1 }));
  model.plans = [];
  model.debts = [{ id: 1, name: "Visa QA", currentBalance: balance, apr: 0.2699, minPayment: 120, dueDay: 20, sortOrder: 1 }];
  model.settings = { ...model.settings, extraPayment, strategy: "Avalancha" };
  return { ...compute(model, today), settings: model.settings };
}
const cierre = (forecast, days) => forecast.horizons.find((row) => row.days === days).closing;
const extras = (forecast) => forecast.rows.flatMap((row) => (row.items || []).filter((item) => item.name === "Pago extra a deudas").map((item) => [row.date, item.amount]));

check("con extra $200 el pronóstico a 30 días baja $200 y a 90 días $600", () => {
  const sin = buildCashForecast(hogar(0), { days: 90, weekly: "0" });
  const con = buildCashForecast(hogar(200), { days: 90, weekly: "0" });
  assert.equal(cierre(sin, 30), 2880);
  assert.equal(cierre(con, 30), cierre(sin, 30) - 200);
  assert.equal(cierre(con, 90), cierre(sin, 90) - 600);
  assert.deepEqual(extras(con), [["2027-01-01", 200], ["2027-02-01", 200], ["2027-03-01", 200]]);
});

check("con extra $0 (o sin extra guardado) nada cambia", () => {
  const cero = buildCashForecast(hogar(0), { days: 90, weekly: "0" });
  const nulo = buildCashForecast(hogar(null), { days: 90, weekly: "0" });
  assert.deepEqual(extras(cero), []);
  assert.deepEqual(cero.horizons, nulo.horizons);
  assert.equal(cierre(cero, 90), 3000 - 3 * 120);
});

check("sin deuda no se aparta extra", () => {
  const f = buildCashForecast(hogar(200, { balance: 0 }), { days: 90, weekly: "0" });
  assert.deepEqual(extras(f), []);
});

check("un pago a la deuda ya anotado con el extra no se aparta dos veces", () => {
  // $320 el 1 de enero: $120 del mínimo de enero y $200 del extra de enero.
  const f = buildCashForecast(hogar(200, { pagos: [["2027-01-01", 320]] }), { days: 60, weekly: "0" });
  const enero1 = f.rows.find((row) => row.date === "2027-01-01");
  assert.equal(enero1.outgoing, 320);
  assert.deepEqual(extras(f), [["2027-02-01", 200]]);
});

check("si los pagos anotados ya saldaron la deuda, no se aparta extra", () => {
  const f = buildCashForecast(hogar(200, { balance: 500, pagos: [["2026-12-16", 500]] }), { days: 90, weekly: "0" });
  assert.deepEqual(extras(f), []);
});

check("Liquidez usa el mismo pronóstico y también lo aparta", () => {
  assert.equal(liquidityCashForecast(hogar(200), 30, "0").minimum, liquidityCashForecast(hogar(0), 30, "0").minimum - 200);
});

// Cheque: hoy 29 de diciembre, cobras el 2 de enero; el extra del 1 de enero cae antes de cobrar.
const DIC29 = new Date(2026, 11, 29, 12);
const cheque = (state, extra = "0") => planPaycheck(state, { ...paycheckDefaults(state), cash: "3000", payday: "2027-01-02", net: "600", essentials: "0", weekly: "0", floor: "0", extra });

check("Cheque aparta el extra que vence antes de cobrar", () => {
  const sin = cheque(hogar(0, { today: DIC29 }));
  const con = cheque(hogar(200, { today: DIC29 }));
  assert.equal(con.due, sin.due + 200);
  assert.equal(con.available, sin.available - 200);
  assert.ok(con.timeline.some((row) => row.date === "2027-01-01" && row.items.some((item) => item.name === "Pago extra a deudas" && item.amount === 200)));
});

check("Cheque no resta el extra dos veces con «Pago extra hoy»", () => {
  const sinExtraPlan = cheque(hogar(0, { today: DIC29 }), "200");
  const pagadoHoy = cheque(hogar(200, { today: DIC29 }), "200");
  assert.equal(pagadoHoy.available, sinExtraPlan.available, "pagar hoy el extra cubre el del día 1");
  assert.equal(pagadoHoy.due, sinExtraPlan.due);
  const parte = cheque(hogar(200, { today: DIC29 }), "50");
  assert.equal(parte.due, sinExtraPlan.due + 150, "lo que no pagaste hoy sigue apartado");
  assert.ok(parte.timeline.some((row) => row.date === "2027-02-01" && row.items.some((item) => item.name === "Pago extra a deudas" && item.amount === 200)), "los meses siguientes no cambian");
});

check("Escenarios: tu plan es lo mismo que Cheque, sin el extra dos veces", () => {
  const state = hogar(200, { today: DIC29 });
  const escrito = { ...paycheckDefaults(state), cash: "3000", payday: "2027-01-02", net: "600", essentials: "0", weekly: "250", floor: "0", extra: "0" };
  const plan = evaluar(state, escrito);
  const directo = planPaycheck(state, escrito).horizons.at(-1);
  assert.deepEqual([plan.bajo, plan.falta], [directo.low, directo.gap]);
  // Probar otro extra reemplaza el del plan, no se suma.
  const mas = evaluar(state, escrito, [{ tipo: "deuda", monto: "300", estrategia: "Avalancha" }]);
  const con300 = planPaycheck(hogar(300, { today: DIC29 }), escrito).horizons.at(-1);
  assert.deepEqual([mas.bajo, mas.falta], [con300.low, con300.gap], "el escenario de $300 aparta $300, no $500");
});

console.log(checks.join("\n"));
if (process.exitCode) throw new Error("verify-fase2-pago-extra falló");
