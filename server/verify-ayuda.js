import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { collectGaps, importBlocker } from "../src/ayudaStats.js";

const full = {
  debts: { rows: [{ name: "Tarjeta", incomplete: false }] },
  budget: {
    ingreso: { lines: [{ name: "Sueldo" }] },
    fijo: { lines: [{ name: "Luz", dueDay: 5 }] },
    variable: { lines: [{ name: "Comida" }] },
    ahorro: { lines: [{ name: "Fondo" }] },
    deuda: { lines: [{ name: "Tarjeta" }] },
  },
  settings: { emergencyFund: 100 },
  dashboard: { income: 1000 },
  activeMonth: { label: "Diciembre" },
};
assert.deepEqual(collectGaps(full), []);

const empty = {
  debts: { rows: [{ name: "Tarjeta", incomplete: true }, { name: "Carro", incomplete: true }] },
  budget: { ingreso: { lines: [] }, fijo: { lines: [{ name: "Luz" }] }, variable: { lines: [] }, ahorro: { lines: [] }, deuda: { lines: [] } },
  settings: {},
  dashboard: { income: 0 },
  activeMonth: { label: "Enero" },
};
const gaps = collectGaps(empty);
assert.equal(gaps.length, 8);
assert.equal(gaps[0].text, "Pasivos incompletos: Tarjeta, Carro. Les falta saldo, interés, pago mínimo o día límite.");
assert.equal(gaps[0].href, "#/deudas");
assert.equal(gaps[1].text, "Gastos fijos sin día de pago: Luz.");
assert.ok(gaps.every((gap) => gap.href.startsWith("#/") && gap.link));
assert.equal(new Set(gaps.map((gap) => gap.key)).size, gaps.length);
assert.equal(gaps.at(-1).text, "El mes en uso (Enero) todavía no tiene ingresos.");
assert.deepEqual(collectGaps({}).map((gap) => gap.key), ["vacio-ingreso", "vacio-variable", "vacio-ahorro", "vacio-deuda", "emergencia", "ingresos"]);

assert.equal(importBlocker({ replaceAll: true, fileName: "" }), "Primero elige el archivo JSON.");
assert.equal(importBlocker({ replaceAll: false, fileName: "a.json" }), "Marca «Reemplazar todo» para poder importar.");
assert.equal(importBlocker({ replaceAll: true, fileName: "a.json" }), null);

// Toques y letra de Guía: faltantes, importar y atajos de teclado.
const css = readFileSync(new URL("../src/pages/ayuda.css", import.meta.url), "utf8");
assert.match(css, /\.tower\.ayuda-tower \.tower-eyebrow \{ font-size: \.8rem/, "la migaja de Guía debe leerse (0.8rem)");
assert.match(css, /\.tower\.ayuda-tower kbd\.kbd \{ font-size: \.8rem/, "los atajos de teclado de Guía deben leerse (0.8rem)");
assert.match(css, /\.tower\.ayuda-tower \.ayuda-gap-link \{[\s\S]*?min-height:\s*44px/, "los enlaces de «Qué falta» deben poder tocarse (44px)");
assert.match(css, /\.tower\.ayuda-tower \.ayuda-file/, "el archivo JSON debe poder tocarse (44px)");
assert.match(css, /\.tower\.ayuda-tower \.check \{[\s\S]*?min-height:\s*44px/, "«Reemplazar todo» debe poder tocarse (44px)");
assert.match(css, /\.tower\.ayuda-tower ol a,[\s\S]*?min-height:\s*44px/, "los enlaces de Cómo usar deben poder tocarse (44px)");

console.log("PASS ayuda");
