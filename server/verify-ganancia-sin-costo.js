/** Una inversión sin costo (o sin valor de hoy) no cuenta como ganancia ni como pérdida. */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const today = new Date(2026, 11, 24);
const base = seedToModel(initialData(today));
function inversiones(rows) {
  const m = structuredClone(base);
  m.investments = rows.map(([currentValue, costBasis], i) => ({ id: i + 1, name: `P${i}`, assetClass: "acciones", currentValue, costBasis, sortOrder: i + 1 }));
  return compute(m, today);
}
const sinCosto = inversiones([[1000, 900], [5000, null]]);
assert.equal(sinCosto.investments.totalGain, 100);
assert.equal(sinCosto.equity.gain, 100);
assert.equal(sinCosto.investments.gainCost, 900, "el % se saca del costo de las que sí cuentan");
assert.equal(sinCosto.investments.withoutGain, 1);
assert.equal(sinCosto.investments.totalValue, 6000, "el valor total no cambia");

const sinValor = inversiones([[1000, 900], [null, 400]]);
assert.equal(sinValor.investments.totalGain, 100, "falta el valor de hoy: no es pérdida de $400");
assert.equal(sinValor.investments.totalCost, 1300, "la columna Costo sigue sumando todo");
assert.equal(sinValor.investments.gainCost, 900);

const completas = inversiones([[0.3, 0.1], [0.3, 0.2]]);
assert.equal(completas.investments.totalGain, 0.3);
assert.equal(completas.investments.withoutGain, 0);
const ninguna = inversiones([[500, null]]);
assert.equal(ninguna.investments.totalGain, null);
assert.equal(ninguna.investments.gainCost, null);
console.log("PASS ganancia: solo posiciones con valor y costo");

// Legacy valuation/cost entries must not certify invented gains or losses.
const invalid = inversiones([[99.995, 0], [100, 99.995], [100, "bad"], [100, -1], [0, 0], [100.01,100], [null,500]]);
assert.deepEqual(invalid.investments.rows.map(row=>row.gain),[null,null,null,null,0,.01,null]);
assert.equal(invalid.investments.totalGain,.01);
assert.equal(invalid.investments.gainCost,100);
assert.equal(invalid.investments.withoutGain,5);
assert.equal(invalid.investments.totalCost,600,"sum only trustworthy recorded costs, even when current value is missing");
assert.equal(inversiones([[null,500]]).investments.totalCost,500);
assert.equal(inversiones([[100,null]]).investments.totalCost,null);
assert.equal(inversiones([[null,0]]).investments.totalCost,0);

// Differential oracle over exact cent positions; unknown rows stay separate.
for(let i=0;i<300;i++){
  const rows=Array.from({length:8},(_,j)=>{
    const v=(i*127+j*409)%100001,c=(i*283+j*103)%100001;
    return [j===4?null:j===5?v/100+.005:v/100,j===6?null:j===7?c/100+.005:c/100];
  });
  const state=inversiones(rows).investments;
  const valid=rows.slice(0,4).map(([v,c])=>Math.round(v*100)-Math.round(c*100));
  assert.deepEqual(state.rows.map(r=>r.gain),[...valid.map(v=>v/100),null,null,null,null]);
  assert.equal(state.totalGain,valid.reduce((a,c)=>a+c,0)/100);
  assert.equal(state.gainCost,rows.slice(0,4).reduce((a,r)=>a+Math.round(r[1]*100),0)/100);
  assert.equal(state.totalCost,rows.slice(0,6).reduce((a,r)=>a+Math.round(r[1]*100),0)/100);
  assert.equal(state.withoutGain,4);
  assert.equal(state.withoutCost,2);
}
console.log("PASS 300 capital gain exact-cent oracles with incomplete legacy positions");
