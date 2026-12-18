/** Pruebas de src/presupuestoStats.js (página Presupuesto). */
import assert from "node:assert/strict";
import { linesTotals, missingDueDay, weeklyLinesOf, biggestOverrun, weekStatus } from "../src/presupuestoStats.js";

let t = linesTotals([
  { monthlyAmount: 100, spent: 40 },
  { monthlyAmount: "", spent: 10 },
  { monthlyAmount: 0, spent: 0 },
]);
assert.deepEqual(t, { count: 3, plan: 100, spent: 50, difference: 50, used: 0.5, withoutPlan: 2 });
t = linesTotals(null);
assert.equal(t.count, 0);
assert.equal(t.used, null);

assert.deepEqual(missingDueDay([{ id: 1, dueDay: 5 }, { id: 2, dueDay: "" }, { id: 3 }, { id: 4, dueDay: 0 }]).map((l) => l.id), [2, 3, 4]);

assert.deepEqual(weeklyLinesOf([
  { week: null, monthlyAmount: 50 },
  { week: 2, monthlyAmount: 20 },
  { week: 2, monthlyAmount: 5 },
  { week: 4, monthlyAmount: "" },
]), [{ week: 2, count: 2, plan: 25 }, { week: 4, count: 1, plan: 0 }]);

assert.deepEqual(biggestOverrun({
  ingreso: { lines: [{ id: 9, name: "Sueldo", difference: -500 }] },
  fijo: { lines: [{ id: 1, name: "Luz", difference: -20 }, { id: 2, name: "Renta", difference: 30 }] },
  variable: { lines: [{ id: 3, name: "Comida", difference: -45 }, { id: 4, name: "Sin plan", difference: null }] },
}), { id: 3, name: "Comida", group: "variable", over: 45 });
assert.equal(biggestOverrun({ fijo: { lines: [{ difference: 0 }] } }), null);
assert.equal(biggestOverrun(undefined), null);

assert.equal(weekStatus({ amount: 100, spent: 120 }), "over");
assert.equal(weekStatus({ amount: 100, spent: 100 }), "ok");
assert.equal(weekStatus({ amount: 0, spent: 10 }), null);
assert.equal(weekStatus(null), null);

console.log("PASS presupuesto");
