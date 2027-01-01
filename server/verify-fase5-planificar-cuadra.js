/**
 * PF-AUDIT-055: Futuro › Planificar. «Previsto», «Ya apartado» y «Falta
 * apartar» miden el mismo conjunto (los previstos con fecha) y cuadran:
 * Previsto − Ya apartado = Falta apartar. Lo apartado de más y lo apartado
 * para previstos sin fecha se ven aparte.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildPlans } from "./plansJournal.js";

const raw = [
  { id: 1, name: "Regalos", amount: 100, saved: 150, dueDate: "2026-12-24", section: "variable", sortOrder: 1 },
  { id: 2, name: "Viaje", amount: 500, saved: 200, dueDate: null, section: "variable", sortOrder: 2 },
  { id: 3, name: "Llantas", amount: 300, saved: 50, dueDate: "2027-01-10", section: "variable", sortOrder: 3 },
];
const block = buildPlans(raw, new Date(2026, 11, 20));
assert.equal(block.totalPlanned, 400);
assert.equal(block.totalSaved, 150, "Regalos acotado a $100 + Llantas $50");
assert.equal(block.totalMissing, 250);
assert.equal(Math.round((block.totalPlanned - block.totalSaved) * 100), Math.round(block.totalMissing * 100), "las tres cifras cuadran");
assert.equal(block.savedExtra, 50, "lo apartado de más en Regalos");
assert.equal(block.savedUndated, 200, "lo apartado para el viaje sin fecha");

// Una reserva real sin objetivo cuantificado no certifica cobertura.
const provisional = buildPlans([...raw,
  { id: 4, name: "Sin cotizar", amount: null, saved: 31.07, dueDate: "2027-01-11", section: "variable" },
  { id: 5, name: "Sin fecha", amount: 50, saved: 5.02, dueDate: null, section: "variable" },
], new Date(2026, 11, 20));
assert.equal(provisional.totalSaved, 150, "solo cobertura demostrable");
assert.equal(provisional.savedUnallocated, 31.07, "la reserva real no se pierde");
assert.equal(provisional.unknownSavedCoverage, 1);
assert.equal(provisional.savedUndated, 205.02);
assert.equal(provisional.unknownDatedAmounts, 1);
assert.equal(provisional.unknownDatedMissing, 1);
assert.equal(provisional.rows.find(row=>row.id===4).saved, 31.07);

const futuro = readFileSync(new URL("../src/simple/Futuro.jsx", import.meta.url), "utf8");
assert.match(futuro, /savedUndated/, "Planificar enseña lo apartado sin fecha");
assert.match(futuro, /savedExtra/, "Planificar enseña lo apartado de más");

console.log("PASS PF-AUDIT-055: Previsto, Ya apartado y Falta apartar cuadran");
