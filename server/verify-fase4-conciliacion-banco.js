/**
 * PF-AUDIT-085 (resto): un gasto anotado a mano y el mismo cargo importado
 * del banco días después, con otro concepto, no salían en Conciliación: la
 * coincidencia pedía fecha y concepto exactos. Ahora un cargo del banco y un
 * gasto anotado a mano con el mismo importe, hasta 7 días de diferencia y en
 * la misma cuenta (o una sin cuenta), salen como posible duplicado. «Son
 * distintos» los saca de la lista; nada se excluye solo.
 */
import assert from "node:assert/strict";
import { applyDuplicateReview, pairKey, exclusionBlocker } from "./reconciliationReviews.js";
import { normalizeImportModel } from "./importModel.js";
import { compute } from "./finance.js";
import { reconciliationFindings } from "../src/reconciliation.js";

const row = (id, patch = {}) => ({ id, monthId: 1, week: 2, section: "variable", name: "Comida",
  date: "2026-12-10", amount: 25, accountId: 1, sortOrder: id, ...patch });
const banco = (ref) => ({ ref, text: "RESTAURANTE X" });
const modelo = (txns) => normalizeImportModel({
  household: { id: 1, name: "Test only" }, settings: {},
  months: [{ id: 1, label: "Dic-2026", year: 2026, month: 12, kind: "plan", sortOrder: 1 }],
  accounts: [
    { id: 1, name: "Cheques", kind: "banco", openingBalance: 100, sortOrder: 1 },
    { id: 2, name: "Otra", kind: "banco", openingBalance: 0, sortOrder: 2 },
  ],
  txns,
});
const hoy = new Date(2026, 11, 20);
const pares = (m) => reconciliationFindings(compute(m, hoy)).duplicatePairs.map((p) => p.map((t) => t.id).sort((a, b) => a - b).join("-"));
const fail = (message) => { throw Error(message); };
let n = 0;

// Anotado a mano el 10, el banco lo asentó el 14 con otro concepto.
const caso = modelo([row(1), row(2, { date: "2026-12-14", name: "RESTAURANTE X", bank: banco("b1:b1:1") })]);
assert.ok(caso.txns[1].bank, "el importador conserva la marca del banco");
assert.deepEqual(pares(caso), ["1-2"], "sale como posible duplicado");
n++;

// Lo que no es el mismo cargo no sale.
assert.deepEqual(pares(modelo([row(1), row(2, { date: "2026-12-18", name: "RESTAURANTE X", bank: banco("b1:b1:1") })])), [], "8 días: no");
assert.deepEqual(pares(modelo([row(1), row(2, { date: "2026-12-14", amount: 26, bank: banco("b1:b1:1") })])), [], "otro importe: no");
assert.deepEqual(pares(modelo([row(1), row(2, { date: "2026-12-14", accountId: 2, bank: banco("b1:b1:1") })])), [], "otra cuenta: no");
assert.deepEqual(pares(modelo([row(1, { bank: banco("b1:a0:1") }), row(2, { date: "2026-12-14", name: "RESTAURANTE X", bank: banco("b1:b1:1") })])), [], "dos del banco con otra referencia: no");
assert.deepEqual(pares(modelo([row(1), row(2, { date: "2026-12-14", name: "Comida" })])), [], "dos anotados a mano en días distintos: no");
assert.deepEqual(pares(modelo([row(1, { section: "ingreso" }), row(2, { date: "2026-12-14", bank: banco("b1:b1:1") })])), [], "un ingreso y un gasto: no");
n += 6;

// Sin cuenta en el anotado a mano: también puede ser el mismo.
assert.deepEqual(pares(modelo([row(1, { accountId: null }), row(2, { date: "2026-12-14", name: "RESTAURANTE X", bank: banco("b1:b1:1") })])), ["1-2"], "el anotado sin cuenta");
n++;

// Un gasto que se repite (dos anotados iguales): solo se junta el más cercano.
assert.deepEqual(pares(modelo([row(1), row(3, { date: "2026-12-12", name: "Comida otra vez" }), row(2, { date: "2026-12-14", name: "RESTAURANTE X", bank: banco("b1:b1:1") })])), ["2-3"], "el anotado más cercano");
n++;

// Mismo día y mismo concepto sigue siendo la coincidencia de siempre, una sola vez.
assert.deepEqual(pares(modelo([row(1), row(2, { bank: banco("b1:b1:1") })])), ["1-2"], "la coincidencia exacta no se repite");
n++;

// «Son distintos» se acepta y lo saca de la lista.
const a = caso.txns[0], b = caso.txns[1];
applyDuplicateReview(caso, { action: "distinct", ids: [1, 2], key: pairKey(a, b) }, fail);
const visto = reconciliationFindings(compute(caso, hoy));
assert.equal(visto.duplicatePairs.length, 0, "ya no está pendiente");
assert.equal(visto.reviewedPairs.length, 1, "queda como revisado");
n++;

// Excluir pide igualar primero fecha y concepto, con un motivo claro.
assert.match(exclusionBlocker(a, b, caso.accounts, []), /banco y el anotado a mano/, "excluir explica qué falta");
n++;

console.log(`PASS fase4 conciliación banco contra manual: ${n} casos (4 días y otro concepto, lo que no es el mismo cargo, sin cuenta, el más cercano, sin repetir la exacta, son distintos, excluir)`);
