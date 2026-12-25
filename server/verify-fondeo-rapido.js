/**
 * Fondeo desde el + (lista 1, punto 26): qué evaluaciones pueden recibir un
 * payout y en qué orden.
 */
import assert from "node:assert/strict";
import { opcionesPayout } from "../src/simple/fondeoRapido.js";

assert.deepEqual(opcionesPayout([]), []);
assert.deepEqual(opcionesPayout(null), []);
const rows = [
  { id: 1, firmName: "Apex", label: "50K", status: "activa", purchaseDate: "2026-12-01" },
  { id: 2, firmName: "Apex", label: "100K", status: "aprobada", purchaseDate: "2026-11-01" },
  { id: 3, firmName: "Lucid", status: "pagada", purchaseDate: "2026-10-01" },
  { id: 4, firmName: "Alpha", status: "quemada", purchaseDate: "2026-12-10" },
  { id: 5, firmName: "Lucid", label: "Flex", status: "activa", purchaseDate: "2026-12-20" },
];
const opciones = opcionesPayout(rows);
assert.deepEqual(opciones.map((row) => row.id), [2, 5, 1], "aprobadas primero, luego la compra más nueva; ni pagadas ni quemadas");
assert.equal(opciones[0].nombre, "Apex · 100K (aprobada)");
assert.equal(opciones[0].titulo, "Apex · 100K", "el mensaje de guardado no lleva el estado");
assert.equal(opcionesPayout([{ id: 9, status: "activa" }])[0].titulo, "Sin nombre");
console.log("verify-fondeo-rapido: ok");
