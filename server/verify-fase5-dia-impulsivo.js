/**
 * PF-AUDIT-051: Patrones y Hábito usan la misma regla de día registrado e
 * impulsivo. La marca de Cierre manda sobre su día (decisión de #143); un día
 * sin marca con un gasto con emoción (Feliz incluida, regla del 18 dic 2026)
 * cuenta como impulsivo en las dos tarjetas. Un gasto con emoción en un día
 * «planeado» no entra en el promedio de los días planeados.
 */
import assert from "node:assert/strict";
import { habito, patrones, sumaDias } from "../src/simple/conducta.js";

const TODAY = "2026-12-31";
const month = (transactions) => ({ month: { id: 1, year: 2026, month: 12 }, transactions });
let id = 0;
const txn = (date, name, amount, extra = {}) => ({ id: ++id, date, section: "variable", name, amount, time: "12:00", ...extra });
const cierres = (desde, n) => Array.from({ length: n }, (_, i) => ({ date: sumaDias(desde, i), mood: "planeado" }));

// Caso 1: 14 días cerrados «planeado» (17–30 dic); «Ropa» $80 con emoción feliz el 20 dic.
{
  const transactions = cierres("2026-12-17", 14).map(c => txn(c.date, "Super", 10));
  transactions.push(txn("2026-12-20", "Ropa", 80, { mood: "feliz" }));
  const state = { today: TODAY, journal: { streak: 14, history: cierres("2026-12-17", 14) }, ledger: [month(transactions)], settings: {} };
  const p = patrones(state), h = habito(state);
  assert.deepEqual([h.registrados, h.impulsivos], [p.dias, p.impulsivos], "mismos días en las dos tarjetas");
  assert.equal(p.promedio.planeado, 10, "el promedio planeado no incluye el gasto con emoción");
  assert.deepEqual(p.categorias.map(c => c.name), ["Ropa"], "el gasto con emoción sigue contando como impulso");
}

// Caso 2: 14 cierres «planeado» (3–16 dic); gasto feliz el 20 dic sin cierre y otro el 10 dic con cierre.
{
  const history = cierres("2026-12-03", 14);
  const transactions = [txn("2026-12-20", "Ropa", 50, { mood: "feliz" }), txn("2026-12-10", "Cine", 40, { mood: "feliz" })];
  const state = { today: TODAY, journal: { streak: 0, history }, ledger: [month(transactions)], settings: {} };
  const p = patrones(state), h = habito(state);
  assert.equal(p.dias, 15);
  assert.equal(p.impulsivos, 1);
  assert.deepEqual([h.registrados, h.impulsivos, h.planeados], [15, 1, 14], "Hábito ve el día con emoción y sin Cierre");
}

console.log("PASS PF-AUDIT-051: Patrones y Hábito cuentan los mismos días");
