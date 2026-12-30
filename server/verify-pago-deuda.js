/**
 * Registrar un pago de deuda desde Pasivos.
 *
 * Lo que fija este archivo:
 *  - Un pago escribe UN movimiento del libro en la sección «deuda», que es el
 *    único camino que llega a Mes, Pagado, Estado, el ciclo del atraso, el
 *    flujo del mes y el plan de Cheque. El otro sitio donde cabe un pago (los
 *    «pagos sueltos») solo suma al total, y usar los dos a la vez es
 *    exactamente lo que el motor marca como `doubleCountRisk`.
 *  - Pagar NO toca el balance de la deuda: el panel ya calcula el «balance
 *    después» restando lo pagado, así que decrementarlo lo contaría dos veces.
 *  - Pagar sí baja los meses de atraso, por mínimos enteros cubiertos. Si no,
 *    la deuda seguiría diciendo «4 meses atrasado» después de ponerse al día.
 *  - Una fecha sin mes en el libro no se guarda a ciegas en el mes activo.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { mesDeFecha, mesesTrasPago, montoSugerido } from "../src/debtPayment.js";
import "./verify-deudas-detalle.js";

const failures = [];
const pending = [];
function check(name, fn) {
  const done = Promise.resolve()
    .then(fn)
    .then(() => console.log(`ok  ${name}`))
    .catch((error) => failures.push(`${name}: ${error.message}`));
  pending.push(done);
  return done;
}

const deuda = (extra = {}) => ({ overdueMonths: 4, minPayment: 150, ...extra });

// --- cuánto atraso queda ----------------------------------------------------

check("un mínimo cubre un mes", () => {
  assert.equal(mesesTrasPago(deuda(), 150), 3);
});

check("tres mínimos cubren tres meses", () => {
  assert.equal(mesesTrasPago(deuda(), 450), 1);
});

check("pagar de más no deja el atraso en negativo", () => {
  assert.equal(mesesTrasPago(deuda(), 5000), 0);
});

check("un pago por debajo del mínimo no baja ningún mes", () => {
  assert.equal(mesesTrasPago(deuda(), 149), null, "null = no hay PATCH que mandar");
  assert.equal(mesesTrasPago(deuda(), 299), 3, "299 cubre uno entero, no dos");
});

check("los múltiplos exactos de un mínimo con centavos no pierden un mes", () => {
  assert.equal(mesesTrasPago(deuda({ overdueMonths:8,minPayment:10.05 }),30.15),5);
  assert.equal(mesesTrasPago(deuda({ overdueMonths:8,minPayment:10.05 }),30.14),6);
  assert.equal(mesesTrasPago(deuda({ overdueMonths:8,minPayment:10.05 }),30.16),5);
  for(let i=1;i<=500;i++){
    const min=1+(i*1729)%50000;
    for(let k=1;k<=8;k++) for(const delta of [-1,0,1]){
      const paid=min*k+delta;
      const expected=paid>0&&Math.floor(paid/min)>0?Math.max(0,8-Math.floor(paid/min)):null;
      assert.equal(mesesTrasPago(deuda({overdueMonths:8,minPayment:min/100}),paid/100),expected,`min=${min}, paid=${paid}`);
    }
  }
  for(const bad of [1.005, Infinity, true, [100], " "]) {
    assert.equal(mesesTrasPago(deuda({minPayment:bad}),150),null);
    assert.equal(mesesTrasPago(deuda(),bad),null);
  }
});

check("solo fechas civiles exactas localizan un mes existente", () => {
  const s={months:{plan:[{id:1,year:2027,month:1},{id:2,year:2026,month:3},{id:3,year:2028,month:2}]}};
  assert.equal(mesDeFecha(s,"2026-12-32"),null);
  assert.equal(mesDeFecha(s,"2026-02-29"),null);
  assert.equal(mesDeFecha(s,"2027-01-01T00:00:00"),null);
  assert.equal(mesDeFecha(s,"2027-01-01").id,1);
  assert.equal(mesDeFecha(s,"2028-02-29").id,3);
});

check("sin atraso apuntado no hay nada que ajustar", () => {
  assert.equal(mesesTrasPago(deuda({ overdueMonths: null }), 150), null);
  assert.equal(mesesTrasPago(deuda({ overdueMonths: 0 }), 150), null);
});

check("sin mínimo no se puede repartir el pago en meses", () => {
  assert.equal(mesesTrasPago(deuda({ minPayment: null }), 150), null);
  assert.equal(mesesTrasPago(deuda({ minPayment: 0 }), 150), null);
});

check("un monto que no es número no mueve el atraso", () => {
  for (const bad of ["", null, 0, -50, Number.NaN]) {
    assert.equal(mesesTrasPago(deuda(), bad), null, `aceptó ${bad}`);
  }
});

// --- a qué mes del libro va -------------------------------------------------

const model = seedToModel(initialData(new Date(2026, 11, 16)));
const state = compute(model, new Date(2026, 11, 16));

check("la fecha de hoy cae en un mes del libro", () => {
  const month = mesDeFecha(state, state.today);
  assert.ok(month, "no encontré el mes de hoy");
  assert.equal(month.id, state.activeMonth.id);
});

check("una fecha sin mes en el libro no inventa uno", () => {
  assert.equal(mesDeFecha(state, "1999-03-04"), null);
  assert.equal(mesDeFecha(state, ""), null);
  assert.equal(mesDeFecha(state, "no es fecha"), null);
});

// --- qué monto propone ------------------------------------------------------

check("propone lo atrasado si lo hay, si no el mínimo", () => {
  assert.equal(montoSugerido({ overdue: true, overdueAmount: 600, minPayment: 150 }), "600");
  assert.equal(montoSugerido({ overdue: false, overdueAmount: null, minPayment: 150 }), "150");
  assert.equal(montoSugerido({ overdue: true, overdueAmount: null, minPayment: 150 }), "150");
  assert.equal(montoSugerido({}), "");
});

check("la propuesta de pago respeta lo pagado efectivamente y nunca vuelve a sugerir un mínimo cubierto", () => {
  assert.equal(montoSugerido({ minPayment: 10.05, paidInCycle: 10.04 }), "0.01");
  assert.equal(montoSugerido({ minPayment: 10.05, paidInCycle: 10.05 }), "");
  assert.equal(montoSugerido({ minPayment: 10.05, paidInCycle: 20.10 }), "");
  assert.equal(montoSugerido({ minPayment: 10.05, paidInCycle: null, actualPaymentThisMonth: 2.25 }), "7.8");
  assert.equal(montoSugerido({ minPayment: 10.05, paidInCycle: 0, scheduledPaidInDueMonth: 10.05 }), "10.05", "el plan futuro no es un pago efectuado");
  assert.equal(montoSugerido({ overdue: true, overdueAmount: .01, minPayment: 100 }), "0.01");
  assert.equal(montoSugerido({ overdue: true, overdueAmount: 0, minPayment: 100 }), "");
  assert.equal(montoSugerido({ minPayment: 10.05, currentBalance: 0 }), "");
  assert.equal(montoSugerido({ minPayment: 10.05, currentBalance: -2 }), "");
  for (const bad of [10.001, Infinity, true, [10], "1e1"]) {
    assert.equal(montoSugerido({ minPayment: bad }), "");
    assert.equal(montoSugerido({ minPayment: 10.05, paidInCycle: bad }), "");
  }
  for (let i = 1; i <= 500; i++) {
    const min = 1 + (i * 1729) % 50000;
    const paid = (i * 193) % (min + 1);
    assert.equal(montoSugerido({ minPayment: min / 100, paidInCycle: paid / 100 }), min === paid ? "" : String((min - paid) / 100));
  }
});

// --- el pago llega a todas partes, por un solo camino -----------------------

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};
const { clientApi } = await import("../src/clientStore.js");

const creada = await clientApi.createDebt({ name: "Deuda de prueba" });
const debtId = creada.debts.rows.find((row) => row.name === "Deuda de prueba").id;
await clientApi.patchDebt(debtId, { currentBalance: 4800, minPayment: 150, overdueMonths: 4 });

await check("el movimiento de deuda mueve Pagado, Estado, flujo y atraso a la vez", async () => {
  const antes = await clientApi.state();
  const filaAntes = antes.debts.rows.find((row) => row.id === debtId);
  assert.equal(filaAntes.monthsOverdue, 4);
  assert.equal(filaAntes.overdueAmount, 600);
  assert.equal(filaAntes.totalPaid, 0);

  const month = mesDeFecha(antes, antes.today);
  const despuesTxn = await clientApi.createTxn({
    monthId: month.id,
    week: 1,
    section: "deuda",
    name: "Deuda de prueba",
    amount: 600,
    date: antes.today,
  });
  const quedan = mesesTrasPago(filaAntes, 600);
  assert.equal(quedan, 0);
  const despues = await clientApi.patchDebt(debtId, { overdueMonths: quedan });

  const fila = despues.debts.rows.find((row) => row.id === debtId);
  assert.equal(fila.totalPaid, 600, "no llegó a Pagado");
  assert.equal(fila.paidViaMes, 600, "tiene que contar por el libro, no por pagos sueltos");
  assert.equal(fila.paidViaManual, 0, "un pago suelto además sería doble conteo");
  assert.equal(fila.doubleCountRisk, false);
  assert.equal(fila.overdue, false, "pagar lo atrasado tiene que quitar el atraso");
  assert.equal(fila.monthsOverdue, 0);
  assert.equal(despues.dashboard.debtPaid, 600, "no llegó al flujo del mes");
  assert.equal(despues.debts.overdueCount, 0);
  assert.ok(despuesTxn.ledger.length, "el movimiento tiene que existir en el libro");
});

await check("pagar no toca el balance de la deuda", async () => {
  const fila = (await clientApi.state()).debts.rows.find((row) => row.id === debtId);
  assert.equal(fila.currentBalance, 4800, "el balance es del usuario, el panel ya resta lo pagado");
  assert.equal(fila.balanceAfter, 4200, "el «balance después» es quien refleja el pago");
});

await Promise.all(pending);

if (failures.length) {
  console.error("\nFAIL pago de deuda");
  for (const line of failures) console.error(" - " + line);
  process.exit(1);
}
console.log("\nPASS pago de deuda");
