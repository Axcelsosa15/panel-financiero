import assert from "node:assert/strict";
import { categoryUsage, isDuplicateName } from "../src/categoriasStats.js";

const state = {
  categories: [
    { id: 1, group: "fijo", name: "Renta" },
    { id: 2, group: "variable", name: "Comida" },
    { id: 3, group: "metodo", name: "Débito" },
    { id: 4, group: "variable", name: "Ropa" },
  ],
  ledger: [
    { month: { id: 1 }, transactions: [
      { section: "fijo", name: "Renta", method: "Débito" },
      { section: "variable", name: "comida ", method: "Efectivo" },
      { section: "variable", name: "Gasolina", method: "Débito" },
      { section: "deuda", name: "Tarjeta", method: "" },
    ] },
  ],
  budget: { fijo: { lines: [{ name: "Renta" }, { name: "Internet" }] }, variable: { lines: [] } },
};

const usage = categoryUsage(state);
assert.deepEqual(usage.of("fijo", "Renta"), { txns: 1, budget: 1 });
assert.deepEqual(usage.of("variable", "Comida"), { txns: 1, budget: 0 });
assert.deepEqual(usage.of("metodo", "Débito"), { txns: 2, budget: 0 });
assert.deepEqual(usage.of("variable", "Ropa"), { txns: 0, budget: 0 });
assert.deepEqual(usage.missing.map((row) => `${row.group}:${row.name}`).sort(), ["fijo:Internet", "metodo:Efectivo", "variable:Gasolina"]);
assert.ok(!usage.missing.some((row) => row.name === "Tarjeta"), "las deudas no son categorías");
assert.equal(isDuplicateName(state.categories, "variable", " comida"), true);
assert.equal(isDuplicateName(state.categories, "fijo", "Comida"), false);
assert.equal(isDuplicateName(state.categories, "variable", "Comida", 2), false);
assert.deepEqual(categoryUsage({}).missing, []);
console.log("PASS categorias");
