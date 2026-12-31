import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { categoryUsage, categoryUseCount, isDuplicateName } from "../src/categoriasStats.js";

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
assert.deepEqual(usage.of("fijo", "Renta"), { txns: 1, budget: 1, plans: 0, limits: 0, rules: 0, challenges: 0 });
// PF-AUDIT-100: el uso va por nombre exacto (sin espacios), como Presupuesto:
// «comida» no suma a «Comida» y sale aparte entre los nombres fuera de la lista.
assert.deepEqual(usage.of("variable", "Comida"), { txns: 0, budget: 0, plans: 0, limits: 0, rules: 0, challenges: 0 });
assert.deepEqual(usage.of("variable", "comida"), { txns: 1, budget: 0, plans: 0, limits: 0, rules: 0, challenges: 0 });
assert.deepEqual(usage.of("metodo", "Débito"), { txns: 2, budget: 0, plans: 0, limits: 0, rules: 0, challenges: 0 });
assert.deepEqual(usage.of("variable", "Ropa"), { txns: 0, budget: 0, plans: 0, limits: 0, rules: 0, challenges: 0 });
assert.deepEqual(usage.missing.map((row) => `${row.group}:${row.name}`).sort(), ["fijo:Internet", "metodo:Efectivo", "variable:Gasolina", "variable:comida"]);
assert.ok(!usage.missing.some((row) => row.name === "Tarjeta"), "las deudas no son categorías");
assert.equal(usage.missing.find((row) => row.name === "comida")?.variante, "Comida", "la variante de mayúsculas se marca, sin ofrecer agregarla aparte");
assert.equal(usage.missing.find((row) => row.name === "Gasolina")?.variante, undefined);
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

// The actual category can be in use without any posted ledger row or budget.
const dependencies = {
  categories: [{id:9,group:"variable",name:"Mantenimiento QA"},{id:10,group:"fijo",name:"Mantenimiento QA"}],
  plans: { rows: [
    {id:1,section:"variable",category:"Mantenimiento QA",name:"Filtro nuevo"},
    {id:2,section:"fijo",category:"Mantenimiento QA",name:"Otra cuenta"},
    {id:3,section:"variable",category:null,name:"No es categoría QA"},
    {id:4,section:"variable",category:"Solo plan QA",name:"Compra pendiente"},
  ] },
  settings: {
    topes:[{categoria:"Mantenimiento QA",seccion:"variable",dia:15,semana:30,cuentaId:1}],
    reglas:[{texto:"Taller",seccion:"variable",categoria:"Mantenimiento QA"},{texto:"Otra sucursal",seccion:"variable",categoria:"Solo regla QA"}],
    retos:{retos:[{id:1,tipo:"categoria",inicio:"2026-12-22",dias:7,categoria:"Mantenimiento QA",seccion:"variable",limite:5}],espera:[]},
  },
};
const before=JSON.stringify(dependencies);
const references=categoryUsage(dependencies);
assert.equal(categoryUseCount(references.of("variable","Mantenimiento QA")),4);
assert.deepEqual(references.of("variable","Mantenimiento QA"),{txns:0,budget:0,plans:1,limits:1,rules:1,challenges:1});
assert.deepEqual(references.of("fijo","Mantenimiento QA"),{txns:0,budget:0,plans:1,limits:0,rules:0,challenges:0});
assert.deepEqual(references.missing.map(r=>r.name).sort(),["Solo plan QA","Solo regla QA"]);
assert.equal(JSON.stringify(dependencies),before,"read-only evidence");
console.log("PASS categorias");
