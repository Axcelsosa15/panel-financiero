import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

// Toques y letra de Categorías: chips, borrar, mapa y uso del nombre.
const css = readFileSync(new URL("../src/pages/categorias.css", import.meta.url), "utf8");
assert.match(css, /\.tower\.categorias-tower \.tower-eyebrow \{ font-size: \.8rem/, "la migaja de Categorías debe leerse (0.8rem)");
assert.match(css, /\.tower\.categorias-tower \.cat-use \{ font-size: \.8rem/, "el uso de cada categoría debe leerse (0.8rem)");
assert.match(css, /\.tower\.categorias-tower a\.traffic-chip \{[\s\S]*?min-height:\s*44px/, "los chips de Categorías deben poder tocarse (44px)");
assert.match(css, /\.tower\.categorias-tower \.cat-delete,[\s\S]*?min-height:\s*44px/, "borrar y agregar categoría deben poder tocarse (44px)");
assert.match(css, /\.tower\.categorias-tower \.page-map-list a,[\s\S]*?min-height:\s*44px/, "el mapa de páginas debe poder tocarse (44px)");

console.log("PASS categorias");
