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
