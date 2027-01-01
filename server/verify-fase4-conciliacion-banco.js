/**
 * PF-AUDIT-085 (resto): un gasto anotado a mano y el mismo cargo importado
 * del banco días después, con otro concepto, no salían en Conciliación: la
 * coincidencia pedía fecha y concepto exactos. Ahora un cargo del banco y un
 * gasto anotado a mano con el mismo importe, hasta 7 días de diferencia y en
 * la misma cuenta (o una sin cuenta), salen como posible duplicado. «Son
 * distintos» los saca de la lista; nada se excluye solo.
 */
import assert from "node:assert/strict";
import { applyDuplicateReview, pairKey, exclusionBlocker, isBankManualPair, bankManualPairs } from "./reconciliationReviews.js";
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

// Los datos históricos pueden retener fechas imposibles; no normalizarlas
// silenciosamente al día siguiente ni generar una coincidencia falsa.
const knownAccounts = new Set([1]);
for (const invalid of ["2026-02-29","2026-02-30","2026-13-01","2026-00-15","2026-04-31"]) {
  const a = row(11, {date:invalid});
  const b = row(12, {date:new Date(Date.UTC(+invalid.slice(0,4),+invalid.slice(5,7)-1,+invalid.slice(8))).toISOString().slice(0,10),name:"CARGO",bank:banco("b1:legacy:1")});
  assert.equal(isBankManualPair(a,b,knownAccounts),false,`fecha imposible ${invalid}`);
  assert.deepEqual(bankManualPairs([a,b],knownAccounts),[]);
  n++;
}
const leapManual = row(13,{date:"2028-02-29"});
const leapBank = row(14,{date:"2028-03-02",name:"CARGO",bank:banco("b1:leap:1")});
assert.equal(isBankManualPair(leapManual,leapBank,knownAccounts),true,"día bisiesto legal");
n++;

// Oráculo exhaustivo pequeño independiente de la búsqueda por ventana:
// conserva todos los empates de mínima distancia mutua, sin inferir identidad.
const ids = pairs => pairs.map(([a,b])=>[a.id,b.id]);
const reference = rows => {
  const candidates=[];
  for (const b of rows.filter(x=>x.bank)) for (const a of rows.filter(x=>!x.bank)) {
    if (!isBankManualPair(b,a,knownAccounts)) continue;
    candidates.push({a,b,d:Math.abs(Date.parse(a.date)-Date.parse(b.date))/86400000});
  }
  return candidates.filter(p=>!candidates.some(q=>(q.a.id===p.a.id||q.b.id===p.b.id)&&q.d<p.d))
    .map(({a,b})=>a.id<b.id?[a,b]:[b,a])
    .sort((x,y)=>x[0].date.localeCompare(y[0].date)||x[0].id-y[0].id||x[1].id-y[1].id);
};
let random=417;
const rng=mod=>{random=(Math.imul(random,1664525)+1013904223)>>>0;return (random>>>8)%mod;};
const day=d=>new Date(Date.UTC(2024,0,1)+d*86400000).toISOString().slice(0,10);
for(let sample=0;sample<64;sample++){
  const rows=Array.from({length:44},(_,index)=>row(index+1,{date:day(rng(60)),amount:1+rng(4),accountId:rng(3)||null,name:"R"+rng(4),bank:index%2?banco("b1:r:"+index):undefined}));
  assert.deepEqual(ids(bankManualPairs(rows,knownAccounts)),ids(reference(rows)),`ventana equivalente ${sample}`);
}
const large=Array.from({length:1200},(_,index)=>[
  row(index*2+1,{date:day(index*2),name:"MANUAL",amount:5}),
  row(index*2+2,{date:day(index*2),name:"BANCO",amount:5,bank:banco("b1:long:"+index)})
]).flat();
assert.deepEqual(ids(bankManualPairs(large,knownAccounts)),Array.from({length:1200},(_,i)=>[i*2+1,i*2+2]),"2,400 movimientos repetidos a lo largo de años; cercanos exactos");
console.log("PASS 64 oráculos diferenciales y 2,400 filas repetidas");

console.log(`PASS fase4 conciliación banco contra manual: ${n} casos (4 días y otro concepto, lo que no es el mismo cargo, sin cuenta, el más cercano, sin repetir la exacta, son distintos, excluir)`);
