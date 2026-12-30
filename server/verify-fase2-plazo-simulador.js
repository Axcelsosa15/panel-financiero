/**
 * PF-AUDIT-027 (lo que quedaba) · Pasivos y el Simulador dan el mismo plazo.
 *
 * Antes Pasivos usaba la fórmula continua (57.5 meses e interés $3,621.91)
 * y el Simulador contaba pagos enteros (58 meses, $3,622.26) para la misma
 * deuda con solo el mínimo. El pago parcial del mes ya se corrigió en #713.
 * Datos inventados.
 */
import assert from "node:assert/strict";
import { compute, simulate, monthsIfConstantPayment } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const today = new Date(2026, 11, 16);
function state(debts, txns = []) {
  const m = seedToModel(initialData(today));
  m.months = [{ id: 1, year: 2026, month: 12, label: "Dic 2026", kind: "plan", sortOrder: 1 }];
  m.accounts = [{ id: 1, name: "Banco", kind: "banco", openingBalance: 9000, sortOrder: 1 }];
  m.budgetLines = [];
  m.debts = debts.map((d, i) => ({ id: i + 1, dueDay: 25, sortOrder: i + 1, ...d }));
  m.txns = txns;
  return compute(m, today);
}
const soloMinimo = (debt) => simulate({ debts: [debt], strategy: "Avalancha", extra: 0, start: new Date(2027, 0, 1) });

const tarjeta = { name: "Tarjeta", currentBalance: 5000, apr: 0.2499, minPayment: 150 };
const pasivos = state([tarjeta]).debts.rows[0];
const sim = soloMinimo(tarjeta);
assert.equal(sim.minimumMonths, 58);
assert.equal(pasivos.monthsToPayoff, 58, "Pasivos: 58 pagos, como el Simulador (antes 57.5)");
assert.ok(Number.isInteger(pasivos.monthsToPayoff), "un número entero de pagos");
assert.equal(pasivos.projectedInterest, sim.rows[0].minimumInterest, "el mismo interés que el Simulador");
assert.equal(pasivos.projectedInterest, 3622.26);

// Sin interés: pagos enteros también ($1,000.00 a $300.00 son 4 pagos, no 3.4).
const cero = state([{ name: "Familia", currentBalance: 1000, apr: 0, minPayment: 300 }]).debts.rows[0];
assert.equal(cero.monthsToPayoff, 4);
assert.equal(cero.projectedInterest, 0);

// Lo que ya funcionaba sigue igual.
assert.equal(monthsIfConstantPayment(1000, 0.24, 5), "pago no cubre interés");
assert.equal(monthsIfConstantPayment(0, 0.24, 50), 0, "sin saldo: plazo 0");
assert.equal(monthsIfConstantPayment(1000, 0.24, null), null, "sin cuota no hay plazo");
const parcial = state([{ name: "T", currentBalance: 1000, apr: 0.24, minPayment: 50 }],
  [{ id: 1, monthId: 1, week: 2, section: "deuda", name: "T", amount: 5, date: "2026-12-10", accountId: 1, sortOrder: 1 }]).debts.rows[0];
assert.equal(typeof parcial.monthsToPayoff, "number", "un pago parcial de $5.00 no marca «no cubre interés»");
assert.equal(parcial.monthsToPayoff, soloMinimo({ name: "T", currentBalance: parcial.owedAfterPayments ?? 995, apr: 0.24, minPayment: 50 }).minimumMonths);

// Más de 30 años (revisión de #754): el plazo sigue en pagos enteros, pero el
// último pago parcial no se cobra entero como interés. $100,000.00 al 3 % con
// $400.00: unos $57,128.91 por calendario en centavos, no $57,200.00.
const largo = state([{ name: "Hipoteca", currentBalance: 100000, apr: 0.03, minPayment: 400 }]).debts.rows[0];
assert.ok(Number.isInteger(largo.monthsToPayoff) && largo.monthsToPayoff > 360);
assert.ok(Math.abs(largo.projectedInterest - 57128.91) < 1, `interés de más de 30 años ≈ $57,128.91, no ${largo.projectedInterest}`);

console.log("ok  verify-fase2-plazo-simulador");
