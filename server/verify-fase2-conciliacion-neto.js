/**
 * PF-AUDIT-108 · Revisar › Conciliación: el aviso «El disponible es
 * provisional hasta que asignes cuenta a N movimientos (…)» sumaba todos los
 * importes sin cuenta como si tuvieran el mismo signo. Un ingreso de $1,000 y
 * un gasto de $200 daban $1,200; al asignarlos a tu banco, el saldo cambia
 * +$800. Ahora dice cuánto entra y cuánto sale. Datos inventados.
 */
import assert from "node:assert/strict";
import { efectoSinCuenta, textoSinCuenta } from "../src/reconciliation.js";

const fila = (id, section, amount) => ({ id, section, amount, name: "QA " + id, date: "2026-12-20", accountId: null });

const mezcla = [fila(1, "ingreso", 1000), fila(2, "variable", 200)];
assert.deepEqual(efectoSinCuenta(mezcla), { entran: 1000, salen: 200, neto: 800 });
assert.equal(textoSinCuenta(mezcla), "entran $1,000 · salen $200");

// Gasto, ahorro y pago de deuda salen; centavos exactos.
const salidas = [fila(1, "fijo", 100.1), fila(2, "ahorro", 50.2), fila(3, "deuda", 0.7)];
assert.deepEqual(efectoSinCuenta(salidas), { entran: 0, salen: 151, neto: -151 });
assert.equal(textoSinCuenta(salidas), "salen $151");

assert.equal(textoSinCuenta([fila(1, "ingreso", 25.5)]), "entran $25.50");
assert.equal(textoSinCuenta([]), "");

console.log("PASS conciliación: el aviso sin cuenta separa lo que entra de lo que sale (PF-AUDIT-108)");
