// AUD-027 (bloque 2): Presupuesto y Organizar/Topes avisan con el mismo
// umbral para el mismo renglón. Decisión de Axcel del 30 de diciembre: un
// solo aviso al 80 %, y un gasto fijo solo avisa cuando se pasa.
import assert from "node:assert/strict";
import { budgetStatus } from "./finance.js";
import { nivelBarra } from "../src/simple/topes.js";

const equivale = { "OK": "bien", "Cuidado": "apretado", "⚠ Te pasaste": "pasado" };
const choques = [];
for (const group of ["variable", "fijo", "ahorro"]) {
  for (let gastado = 0; gastado <= 120; gastado += 1) {
    const presupuesto = budgetStatus(100, gastado, group);
    const topes = nivelBarra({ group, limit: 100, pct: Math.min(100, gastado), over: gastado > 100 });
    if (equivale[presupuesto] !== topes) choques.push(`${group} ${gastado}/100: Presupuesto «${presupuesto}», Topes «${topes}»`);
  }
}
assert.deepEqual(choques.slice(0, 5), [], "los dos semáforos no coinciden");

assert.equal(budgetStatus(100, 79.99, "variable"), "OK");
assert.equal(budgetStatus(100, 80, "variable"), "Cuidado", "el aviso empieza al 80 %");
assert.equal(budgetStatus(100, 95, "fijo"), "OK", "un fijo casi pagado no es «Cuidado»");
assert.equal(budgetStatus(100, 100, "fijo"), "OK", "pagar el fijo completo es lo esperado");
assert.equal(budgetStatus(100, 100.01, "fijo"), "⚠ Te pasaste");
assert.equal(budgetStatus(0.3, 0.1 + 0.2, "variable"), "Cuidado", "en centavos: 0.1 + 0.2 es 0.30");

console.log("PASS bloque 2 umbral de aviso: Presupuesto y Topes avisan igual (80 %, fijos solo al pasarse)");
