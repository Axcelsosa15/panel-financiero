/**
 * ¿Un gasto sin categoría cuenta dos veces? (pregunta abierta del mapa de
 * pestañas, 18 dic 2026).
 *
 * Cómo funciona hoy, y lo que fija este archivo:
 *  - El Gasto rápido sin categoría guarda un movimiento con sección y monto pero
 *    sin nombre. Desde ese momento ya cuenta en el total del mes (Hoy, Mes,
 *    Cheque), porque monthTotals() suma por sección.
 *  - En las barras de Presupuesto todavía NO cuenta: cada línea suma solo los
 *    movimientos con su nombre (sumNamed). Por eso sale en Pendientes.
 *  - Clasificarlo en Pendientes solo le pone el nombre (patchTxn name). El total
 *    del mes no cambia; la línea de la categoría sube por el mismo monto.
 *  - En ningún momento el total del mes ve el gasto dos veces.
 *
 * Sin DOM y sin node_modules, como el resto de server/verify-*.js.
 */
import "./relojFijo.js";
import assert from "node:assert/strict";
import { initialData } from "./initial.js";
import { compute } from "./finance.js";
import { seedToModel } from "../src/clientStore.js";
import { pendingTxns, simpleSummary, categoryBars } from "../src/simple/simpleModel.js";

const TODAY = "2026-12-18";

function ok(msg) {
  console.log("ok ", msg);
}

const model = seedToModel(initialData());
const month = model.months.find((m) => m.kind === "plan" && m.year === 2026 && m.month === 12) || model.months[0];
model.budgetLines.push({ id: 9001, group: "variable", name: "Comida", monthlyAmount: 300, week: null, sortOrder: 1 });
model.txns.push({
  id: 9101, monthId: month.id, week: 3, section: "variable", name: null, date: TODAY, time: null,
  amount: 40, notes: null, paid: null, method: null, sortOrder: 1, accountId: null, transferGroupId: null, transferLeg: null,
});

function look() {
  const state = compute(model, TODAY);
  const ledger = state.ledger.find((row) => row.month.id === month.id);
  const comida = categoryBars(state).find((bar) => bar.name === "Comida");
  return {
    monthVariable: ledger.variable,
    spent: simpleSummary(state).spent,
    comida: comida.spent,
    budgetVariable: state.budget.variable.spent,
    pending: pendingTxns(state).map((txn) => txn.id),
  };
}

// 1. Recién anotado sin categoría.
const antes = look();
assert.equal(antes.monthVariable, 40, "el gasto sin categoría ya cuenta en el mes");
assert.equal(antes.spent, 40, "y en lo gastado de Hoy");
assert.equal(antes.comida, 0, "pero no en ninguna barra de Presupuesto");
assert.equal(antes.budgetVariable, 0);
assert.deepEqual(antes.pending, [9101], "y sale en Pendientes");
ok("sin categoría: cuenta en el mes, no en las barras, y sale en Pendientes");

// 2. Pendientes lo clasifica: solo cambia el nombre.
model.txns.find((txn) => txn.id === 9101).name = "Comida";
const despues = look();
assert.equal(despues.monthVariable, 40, "clasificar no cambia el total del mes");
assert.equal(despues.spent, 40, "ni lo gastado de Hoy");
assert.equal(despues.comida, 40, "la barra de Comida sube por el mismo monto");
assert.equal(despues.budgetVariable, 40);
assert.deepEqual(despues.pending, [], "y sale de Pendientes");
ok("clasificado: el mes sigue en 40, la barra pasa de 0 a 40, Pendientes queda vacío");

// 3. La suma de las barras nunca pasa del total del mes en esa sección.
assert.ok(antes.budgetVariable <= antes.monthVariable);
assert.ok(despues.budgetVariable <= despues.monthVariable);
ok("en ningún paso las barras suman más que el mes: no hay doble conteo");

console.log("PASS pendientes: un gasto sin categoría cuenta una sola vez, antes y después de clasificarlo");
