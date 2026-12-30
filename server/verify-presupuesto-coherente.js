/**
 * Hoy y Presupuesto dicen la misma cifra. Cada gasto del mes cuenta una vez:
 * en su línea o, si ninguna lo cubre, en «sin línea».
 */
import assert from "node:assert/strict";
import { assignToBudget, compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { simpleSummary } from "../src/simple/simpleModel.js";
import { sameNameElsewhere, unplannedNote } from "../src/presupuestoStats.js";

const today = new Date(2026, 11, 24);
const base = seedToModel(initialData(today));
const mes = base.months[0];

/** lines: [group, name, plan, week]; txns: [section, name, amount, week] */
function estado(lines, txns) {
  const m = structuredClone(base);
  m.debts = [];
  m.budgetLines = lines.map(([group, name, monthlyAmount, week = null], i) => ({ id: i + 1, group, name, monthlyAmount, week, dueDay: null, sortOrder: i + 1 }));
  m.txns = txns.map(([section, name, amount, week = 1], i) => ({
    id: i + 1, monthId: mes.id, week, section, name, amount, date: `2026-12-0${week}`, paid: 1, sortOrder: i + 1,
    accountId: null, transferGroupId: null, transferLeg: null,
  }));
  const snapshot = structuredClone({ lines: m.budgetLines, txns: m.txns });
  const assigned = assignToBudget(m.budgetLines, m.txns);
  assert.deepEqual({ lines: m.budgetLines, txns: m.txns }, snapshot, "la asignación es pura");
  const s = compute(m, today);
  for (const line of Object.values(s.budget).flatMap((g) => g.lines)) {
    assert.equal((assigned.spentByLine.get(line.id) || 0) / 100, line.spent, `misma asignación por línea ${line.id}`);
  }
  assert.deepEqual(assigned.budgetUnplanned, s.budgetUnplanned, "misma regla para gastos sin línea");
  return s;
}
const linea = (s, id) => Object.values(s.budget).flatMap((g) => g.lines).find((l) => l.id === id);
function coherente(s) {
  const hoy = simpleSummary(s);
  assert.equal(s.budgetSpent, hoy.spent, "Presupuesto y Hoy gastan lo mismo");
  assert.equal(s.kpis.budgetLeft, hoy.left, "Presupuesto y Hoy dejan lo mismo");
  const enLineas = Object.entries(s.budget).filter(([g]) => g !== "ingreso").reduce((t, [, g]) => t + Math.round(g.spent * 100), 0);
  assert.equal(enLineas + Math.round(s.budgetUnplanned.total * 100), Math.round(s.budgetSpent * 100), "líneas + sin línea = gastado");
}

// Gasto sin línea: antes Presupuesto decía $100 gastado y Hoy $400.
{
  const s = estado([["variable", "Comida", 500]], [["variable", "Comida", 100], ["variable", "Ropa", 300]]);
  assert.equal(s.budgetSpent, 400);
  assert.equal(s.kpis.budgetLeft, 100);
  assert.deepEqual(s.budgetUnplanned, { total: 300, rows: [{ name: "Ropa", amount: 300 }] });
  coherente(s);
}
// Mismo nombre en dos grupos: cuenta en el de su sección, una vez.
{
  const s = estado([["fijo", "Seguro", 100], ["variable", "Seguro", 100]], [["variable", "Seguro", 100]]);
  assert.equal(s.budgetSpent, 100);
  assert.equal(linea(s, 1).spent, 0);
  assert.equal(linea(s, 2).spent, 100);
  coherente(s);
}
// Una sola línea, en otro grupo: sigue contando ahí (fijo con nombre de deuda).
{
  const s = estado([["fijo", "Carro", 455]], [["deuda", "Carro", 455]]);
  assert.equal(linea(s, 1).spent, 455);
  assert.equal(s.budgetUnplanned.total, 0);
  coherente(s);
}
// L2-28: el nombre de un fijo también cubre una línea variable; $0.01 nunca se pierde.
{
  const s = estado([["variable", "Seguro", 60], ["variable", "Seguro", 60]], [["fijo", "Seguro", 60.01], ["variable", "Seguro", 0.01]]);
  assert.deepEqual([linea(s, 1).spent, linea(s, 2).spent], [60, 0.02]);
  assert.equal(s.budgetUnplanned.total, 0);
  coherente(s);
}
// Línea de mes y línea de semana: la semana 1 va a la suya; el resto, al mes.
{
  const s = estado([["variable", "Comida", 300], ["variable", "Comida", 100, 1]], [["variable", "Comida", 90, 1], ["variable", "Comida", 40, 2]]);
  assert.equal(linea(s, 2).spent, 90);
  assert.equal(linea(s, 1).spent, 40);
  assert.equal(s.budgetSpent, 130);
  coherente(s);
}
// Solo hay línea de la semana 1: lo de la semana 2 queda a la vista como sin línea.
{
  const s = estado([["variable", "Comida", 100, 1]], [["variable", "Comida", 40, 2]]);
  assert.equal(linea(s, 1).spent, 0);
  assert.equal(s.budgetUnplanned.total, 40);
  coherente(s);
}
// Duplicado aceptado a propósito: se llena la primera y el resto va a la última.
{
  const s = estado([["fijo", "Seguro", 60], ["fijo", "Seguro", 60]], [["fijo", "Seguro", 100]]);
  assert.deepEqual([linea(s, 1).spent, linea(s, 2).spent], [60, 40]);
  coherente(s);
}
// Un ingreso no es gasto aunque se llame igual, ni al revés.
{
  const s = estado([["ingreso", "Bono", 200], ["variable", "Bono", 50]], [["ingreso", "Bono", 200], ["variable", "Bono", 30]]);
  assert.equal(s.budgetIncomeActual, 200);
  assert.equal(linea(s, 2).spent, 30);
  coherente(s);
}
// Sin categoría, y transferencias fuera.
{
  const s = estado([], [["variable", "", 12.5]]);
  assert.deepEqual(s.budgetUnplanned.rows, [{ name: "", amount: 12.5 }]);
  coherente(s);
}
// Barrido: nombres, grupos y semanas mezclados; montos con centavos.
let casos = 0;
const G = ["fijo", "variable", "ahorro", "deuda"], N = ["A", "B", "C", ""];
for (let i = 0; i < 300; i += 1) {
  const lines = Array.from({ length: i % 7 }, (_, j) => [G[(i + j * 3) % 4], N[(i * 5 + j) % 3], ((i * 37 + j * 11) % 900) / 10, (i + j) % 5 || null]);
  const txns = Array.from({ length: 1 + (i % 9) }, (_, j) => [G[(i * 3 + j) % 4], N[(i + j * 7) % 4], (1 + ((i * 131 + j * 77) % 9999)) / 100, 1 + ((i + j) % 4)]);
  coherente(estado(lines, txns));
  casos += 1;
}

// Textos de la página.
assert.equal(unplannedNote({ total: 0, rows: [] }), null);
assert.match(unplannedNote({ total: 312.5, rows: [{ name: "Ropa", amount: 300 }, { name: "", amount: 12.5 }] }), /Ropa.*Sin categoría/);
const lines = [{ id: 1, group: "fijo", name: "Seguro" }, { id: 2, group: "ingreso", name: "Bono" }];
assert.equal(sameNameElsewhere(lines, { name: " Seguro ", group: "variable" })?.id, 1);
assert.equal(sameNameElsewhere(lines, { name: "Seguro", group: "fijo" }), null);
assert.equal(sameNameElsewhere(lines, { name: "Bono", group: "variable" }), null, "ingreso y gasto no suman en el mismo plan");
assert.equal(sameNameElsewhere(lines, { name: "Seguro", group: "variable", excludeId: 1 }), null);

console.log(`PASS presupuesto coherente: Hoy y Presupuesto iguales en ${casos} casos mezclados`);

// El dinero recibido no desaparece por no tener una línea de ingreso.
{
  const s = estado([["ingreso", "Sueldo", 500], ["ingreso", "Extra", 50, 2]], [
    ["ingreso", "Sueldo", 300.01, 1], ["ingreso", "Bono", 75.03, 1],
    ["ingreso", "Extra", 10.02, 2], ["ingreso", "Otro", 0.01, 2],
  ]);
  assert.equal(s.budgetIncomeActual, 385.07, "todo el ingreso recibido del mes, incluso sin línea");
  assert.equal(s.budget.ingreso.spent, 310.03, "las líneas conservan el importe asignado");
  assert.equal(s.budgetWeeks.find(w => w.week === 1).incomeActual, 375.04, "ingreso real semana 1");
  assert.equal(s.budgetWeeks.find(w => w.week === 2).incomeActual, 10.03, "ingreso real semana 2");
  assert.equal(s.budgetWeeks.find(w => w.week === 2).groups.ingreso.spent, 10.02);
}
