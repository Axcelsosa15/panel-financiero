/**
 * PF-AUDIT-031: el ajuste «Semana: Lunes a domingo» cambia la cifra de la
 * semana en el héroe de Hoy, la misma que usa Gasto rápido. Con «Próximos
 * 7 días» la cifra no cambia.
 * Caso de la auditoría: límite variable $1,500, jueves 17 dic 2026, gastos
 * lun $200, mar $100, mié $100 y hoy $20.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { semanaRitmo, veredictoGasto } from "../src/simple/controlDiario.js";
import { presupuestoRitmo, ritmoDisponible } from "../src/simple/hoyResumen.js";

const txns = [
  { id: 1, section: "variable", name: "Comida", amount: 200, date: "2026-12-14" },
  { id: 2, section: "variable", name: "Comida", amount: 100, date: "2026-12-15" },
  { id: 3, section: "variable", name: "Comida", amount: 100, date: "2026-12-16" },
  { id: 4, section: "variable", name: "Comida", amount: 20, date: "2026-12-17" },
];
const state = {
  today: "2026-12-17", budgetTotal: 1500, budget: {},
  ledger: [{ month: { kind: "plan", year: 2026, month: 12 }, fijo: 0, deuda: 0, ahorro: 0, variable: 420, transactions: txns }],
  investments: { goals: { rows: [] } },
};

const lunes = semanaRitmo(state, { semana: "lunes-domingo" });
const rapido = veredictoGasto(state, 0, { semana: "lunes-domingo" });
assert.equal(lunes.modo, "lunes-domingo");
assert.equal(lunes.dias, 4, "de jueves a domingo");
assert.equal(lunes.gastado, 420);
assert.equal(lunes.etiqueta, "Presupuesto de la semana (lun–dom)");
const barra = rapido.barras.find(b => b.id === "semana");
assert.equal(barra.etiqueta, "Semana (lun–dom)");
assert.equal(Math.round((lunes.presupuesto - lunes.gastado) * 100), Math.round(rapido.quedaSemana * 100), "Hoy y Gasto rápido dicen la misma semana");
assert.equal(rapido.quedaSemana, 273.33, "queda de la semana, como en la auditoría");

// Con «Próximos 7 días», la cifra es la de siempre.
const datos = ritmoDisponible(state);
const siete = semanaRitmo(state, { semana: "proximos7" });
const antes = presupuestoRitmo({ budget: datos.budget, left: datos.left }, 15, datos.gastadoHoy);
assert.equal(siete.presupuesto, antes.porSemana);
assert.equal(siete.etiqueta, "Presupuesto por semana");
assert.notEqual(lunes.presupuesto, siete.presupuesto, "el ajuste cambia la cifra");

const hoy = readFileSync(new URL("../src/simple/Hoy.jsx", import.meta.url), "utf8");
assert.match(hoy, /semanaRitmo\(state, prefsControl\)/, "el héroe de Hoy lee el ajuste «Semana»");

console.log("PASS PF-AUDIT-031: el ajuste «Semana» cambia la cifra del héroe de Hoy");
