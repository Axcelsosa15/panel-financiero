/**
 * Acciones en el buscador (lista 1, punto 21): «anotar 12 comida» y
 * «pagar Discover» abren el + lleno. Solo se llena: guardar sigue siendo
 * tocar Guardar.
 */
import assert from "node:assert/strict";
import { accionDeBusqueda } from "../src/simple/buscadorAcciones.js";

const state = {
  categories: [
    { name: "Comida", group: "variable" },
    { name: "Gasolina", group: "variable" },
    { name: "Gastos médicos", group: "variable" },
    { name: "Renta", group: "fijo" },
  ],
  debts: { rows: [{ name: "Discover" }, { name: "Capital One" }, { name: "Chase Freedom" }, { name: "Chase Sapphire" }] },
};
const a = (q) => accionDeBusqueda(q, state);

assert.equal(a(""), null);
assert.equal(a("comida"), null, "una búsqueda normal no es acción");
assert.equal(a("anotar comida"), null, "anotar sin monto no es acción");
assert.equal(a("anotar 0 comida"), null, "$0 no se anota");
assert.equal(accionDeBusqueda("anotar 12 comida", null), null, "sin estado no hay acción");

const comida = a("anotar 12 comida");
assert.equal(comida.label, "Anotar $12 en Comida");
assert.deepEqual(comida.prefill, { direction: "variable", amount: "12", category: { name: "Comida", group: "variable" }, notes: "" });

const gasolina = a("Gasté 12,50 en gasolina");
assert.equal(gasolina.prefill.amount, "12.5");
assert.equal(gasolina.prefill.category.name, "Gasolina");
assert.equal(a("gaste 5 medicos").prefill.category.name, "Gastos médicos", "sin acentos y por parte del nombre");
assert.equal(a("anotar 900 renta").prefill.category.group, "fijo");

const nota = a("gasto 8 Café de la mañana");
assert.equal(nota.prefill.category, null);
assert.equal(nota.prefill.notes, "Café de la mañana", "la nota queda como la escribiste");

const discover = a("pagar discover");
assert.equal(discover.label, "Pagar Discover");
assert.deepEqual(discover.prefill, { direction: "deuda", amount: "", category: { name: "Discover", group: "deuda" }, notes: "" });
assert.equal(a("Pagué capital 25").prefill.amount, "25");
assert.equal(a("pagar chase"), null, "si dos deudas encajan, no adivina");
assert.equal(a("pagar chase sapphire 40").prefill.category.name, "Chase Sapphire");
assert.equal(a("pagar nadie"), null);

console.log("verify-buscador-acciones: ok");
