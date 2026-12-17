/** Simulador: escenarios «¿Y si pagas más?» y lectura del pago extra. */
import assert from "node:assert/strict";
import { simulate } from "./finance.js";
import { extraScenarios, parseExtra } from "../src/simuladorScenarios.js";

const debts = [
  { id: 1, name: "Tarjeta", currentBalance: 1000, apr: 0.2, minPayment: 50 },
  { id: 2, name: "Préstamo", currentBalance: 300, apr: 0.1, minPayment: 25 },
];
const state = { today: "2026-12-17", settings: { strategy: "Avalancha", extraPayment: 100 }, debts: { rows: debts } };
const rows = extraScenarios(state);
assert.equal(rows.length, 3);
const direct = simulate({ debts, strategy: "Avalancha", extra: 150, start: new Date(2027, 0, 1) });
assert.equal(rows[0].extra, 150);
assert.equal(rows[0].months, direct.months);
assert.ok(rows[0].monthsSooner >= 0 && rows[2].monthsSooner >= rows[0].monthsSooner, "más extra nunca termina más tarde");
assert.ok(rows[2].interestSaved > rows[0].interestSaved);
assert.deepEqual(extraScenarios({ ...state, debts: { rows: [] } }), []);
assert.equal(parseExtra("$1,250"), "1250");
assert.equal(parseExtra("75,5"), "75.5");
assert.equal(parseExtra(" "), "");
assert.equal(parseExtra("-4"), null);
assert.equal(parseExtra("abc"), null);
console.log("PASS simulador");
