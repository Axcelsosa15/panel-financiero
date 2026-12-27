/**
 * Acciones en el buscador (lista 1, punto 21): «anotar 12 comida» y
 * «pagar Discover» abren el + lleno. Solo se llena: guardar sigue siendo
 * tocar Guardar.
 */
import assert from "node:assert/strict";
import { accionDeBusqueda, prefillDeEnlace } from "../src/simple/buscadorAcciones.js";
import { isSimpleRoute, simpleRoute } from "../src/simple/routes.js";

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
// Homónimos exactos son tan ambiguos como un prefijo: no escoger la primera fila.
const ambiguous = { ...state, categories: [...state.categories, { name: "COMIDA", group: "fijo" }], debts: { rows: [{ id: 1, name: "Banco X" }, { id: 2, name: "Banco X" }] } };
assert.equal(accionDeBusqueda("pagar Banco X 25", ambiguous), null);
assert.equal(accionDeBusqueda("anotar 12 comida", ambiguous).prefill.category, null);
assert.equal(accionDeBusqueda("anotar 12 comida", ambiguous).prefill.notes, "comida");


// Enlace del atajo del iPhone (lista 1, punto 22).
{
  assert.equal(prefillDeEnlace("/hoy", state), null, "otra ruta no es el enlace");
  assert.deepEqual(prefillDeEnlace("/anotar", state), { direction: "variable", amount: "", category: null, notes: "" }, "sin datos abre el + vacío");
  const lleno = prefillDeEnlace("/anotar?monto=12.5&categoria=comida&nota=S%C3%BAper", state);
  assert.equal(lleno.amount, "12.5");
  assert.equal(lleno.category.name, "Comida");
  assert.equal(lleno.notes, "Súper");
  assert.equal(prefillDeEnlace("/anotar?monto=$40", state).amount, "40");
  assert.equal(prefillDeEnlace("/anotar?monto=abc", state).amount, "", "un monto raro no se pone");
  assert.equal(prefillDeEnlace("/anotar?monto=0", state).amount, "");
  // Deep links use precisely the same admission rules as manual entry.
  for (const raw of ["1e3", "0x10", "1.005", "100000000.01", "12345678901234567", "1.2.3"]) {
    assert.equal(prefillDeEnlace("/anotar?monto=" + encodeURIComponent(raw), state).amount, "", raw);
  }
  assert.equal(prefillDeEnlace("/anotar?monto=1%2C250.50", state).amount, "1250.5");
  assert.equal(prefillDeEnlace("/anotar?monto=0%2C01", state).amount, "0.01");
  const ambigua = prefillDeEnlace("/anotar?monto=5&categoria=Comida", ambiguous);
  assert.equal(ambigua.category, null);
  assert.equal(ambigua.notes, "Comida");
  const nueva = prefillDeEnlace("/anotar?monto=5&categoria=Panaderia", state);
  assert.equal(nueva.category, null);
  assert.equal(nueva.notes, "Panaderia", "una categoría que no existe queda como nota");
  assert.equal(prefillDeEnlace("/anotar/?monto=3", state).amount, "3");
  // La ruta del enlace pinta Hoy en el diseño nuevo (no cae al panel clásico).
  assert.ok(isSimpleRoute("/anotar?monto=9&categoria=alimentos"));
  assert.equal(simpleRoute("/anotar").page, "hoy/resumen");
  assert.equal(simpleRoute("/anotaron"), null);
}
console.log("verify-buscador-acciones: ok");
