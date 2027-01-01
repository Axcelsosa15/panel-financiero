/** PF-AUDIT-111: en el Excel el APR sale en %, la hora en AM/PM y la decisión de cada exclusión en hora local. */
process.env.TZ = "America/New_York";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { buildWorkbook } from "./export.js";

const state = {
  today: "2026-12-30",
  activeMonth: { label: "Dic-2026" },
  dashboard: { income: 0, expenses: 20, flow: -20, savings: 0, totalBalance: 1000, totalMin: 50, weightedApr: 0.2499, interestMonth: 20.83, freeLabel: "Mar-2029", simulatorInterest: 306.93, due15: 0 },
  debts: { totalPaid: 0, rows: [{ name: "Visa", currentBalance: 1000, apr: 0.2499, minPayment: 50, dueDay: 15, paymentStatus: "Pendiente" }] },
  budget: Object.fromEntries(["ingreso", "fijo", "variable", "ahorro", "deuda"].map(group => [group, { lines: [] }])),
  ledger: [{ month: { label: "Dic-2026", kind: "plan" }, transactions: [
    { week: 4, section: "variable", name: "Comida", date: "2026-12-28", amount: 20, time: "14:30:00" },
    { week: 4, section: "variable", name: "Café", date: "2026-12-28", amount: 3, time: "00:05" },
    { week: 4, section: "variable", name: "Sin hora", date: "2026-12-28", amount: 5, time: null },
  ] }],
  reconciliationExclusions: [{ status: "active", keepId: 1, excludeId: 2, exclude: { name: "Comida", date: "2026-12-28", amount: 20 }, reason: "dup", at: "2026-12-30T15:22:27.564Z" }],
  simulator: { rows: [{ name: "Visa", balance: 1000, apr: 0.2499, minPayment: 50, payoff: 27, payoffLabel: "Mar-2029", interest: 306.93, minimumPayoff: 27, minimumPayoffLabel: "Mar-2029", minimumInterest: 306.93 }] },
  annual: { rows: [], history: [] },
  upcoming: { rows: [] },
  categories: [],
  manualPayments: [],
};

const book = new ExcelJS.Workbook();
await book.xlsx.load(await buildWorkbook(state));
const hoja = name => book.getWorksheet(name);

// APR: el valor sigue siendo la fracción (las fórmulas no cambian), pero se lee «24.99%».
const apr = hoja("Resumen").getRows(2, 20).find(row => row.getCell(1).value === "APR promedio").getCell(2);
assert.deepEqual([apr.value, apr.numFmt], [0.2499, "0.00%"]);
const deuda = hoja("Deudas").getRow(2).getCell(5);
assert.deepEqual([hoja("Deudas").getRow(1).getCell(5).value, deuda.value, deuda.numFmt], ["APR", 0.2499, "0.00%"]);
const sim = hoja("Simulador").getRow(2).getCell(4);
assert.deepEqual([hoja("Simulador").getRow(1).getCell(4).value, sim.value, sim.numFmt], ["APR", 0.2499, "0.00%"]);
// Los montos no cambian ni toman formato de porcentaje.
assert.equal(hoja("Deudas").getRow(2).getCell(4).value, 1000);
assert.notEqual(hoja("Deudas").getRow(2).getCell(4).numFmt, "0.00%");

// Hora en 12 h; sin hora queda vacía.
const mov = hoja("Movimientos");
assert.equal(mov.getRow(1).getCell(11).value, "Hora");
assert.deepEqual([2, 3, 4].map(n => mov.getRow(n).getCell(11).value ?? ""), ["2:30 PM", "12:05 AM", ""]);

// La decisión hecha a las 10:22 AM en Pensilvania no sale como «15:22…Z».
const exc = hoja("Revisión exclusiones");
assert.equal(exc.getRow(1).getCell(8).value, "Registro de decisión");
assert.equal(exc.getRow(2).getCell(8).value, "2026-12-30 10:22 AM");

console.log("verify-bloque2-excel-formatos ok");
