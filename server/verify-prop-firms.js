/** Fondeo: por firma, tasa de aprobación de las terminadas y pagos que no cuentan. */
import assert from "node:assert/strict";
import "./verify-cuentas.js"; // Cuentas: actividad, totales y transferencias (va aquí para no tocar package.json).
import { byFirm, daysSince, passRate, unpaidPayouts } from "../src/propFirmsStats.js";

const rows = [
  { id: 1, firmName: "Lucid", cost: 100, status: "quemada" },
  { id: 2, firmName: "lucid ", cost: 100, status: "pagada", payoutAmount: 500 },
  { id: 3, firmName: "Alpha", cost: "80", status: "aprobada", payoutAmount: 300 },
  { id: 4, firmName: "Alpha", cost: 80, status: "activa" },
  { id: 5, firmName: "", cost: null, status: "activa" },
];
assert.equal(passRate(rows), 2 / 3, "activas no cuentan en la tasa");
assert.equal(passRate([{ status: "activa" }]), null);
assert.deepEqual(unpaidPayouts(rows).map((row) => row.id), [3]);
const firms = byFirm(rows);
assert.equal(firms[0].name, "Lucid");
assert.equal(firms[0].count, 2, "mismo nombre con otra mayúscula o espacio es la misma firma");
assert.equal(firms[0].net, 300);
assert.equal(firms[0].rate, 0.5);
assert.equal(firms[1].name, "Alpha");
assert.equal(firms[1].payouts, 0, "pago de una aprobada no cuenta hasta marcarla pagada");
assert.equal(firms[1].activa, 1);
assert.equal(firms[2].name, "Sin nombre");
assert.equal(firms[2].rate, null);
assert.equal(daysSince("2026-12-01", "2026-12-17"), 16);
assert.equal(daysSince(null, "2026-12-17"), null);
console.log("PASS prop-firms");
