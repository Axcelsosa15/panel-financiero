/**
 * Sincronización: la unión de tres vías no pierde datos.
 *  - Gasto anotado en el móvil + gasto anotado en la compu → quedan los dos.
 *  - Borrar en un lado algo que el otro no tocó → se borra.
 *  - Borrar en un lado algo que el otro cambió → se queda.
 *  - Mismo id nuevo en los dos lados → entran los dos con ids distintos.
 *  - Ajustes cambiados en lados distintos → se unen campo por campo.
 */
import assert from "node:assert/strict";
import { mergeModels, modelCounts, sameValue } from "../src/sync/merge.js";

const txn = (id, name, amount = 10) => ({ id, date: "2026-12-17", section: "gastos", name, amount, accountId: null });
const base = {
  household: { name: "Casa" },
  settings: { strategy: "Avalancha", extraPayment: 0, windowDays: 30 },
  txns: [txn(1, "Gas"), txn(2, "Comida")],
  plans: [],
  debts: [{ id: 1, name: "Tarjeta", balance: 500 }],
};
const clone = (value) => structuredClone(value);

// 1. Cada lado agrega algo distinto.
{
  const local = clone(base);
  local.txns.push(txn(3, "Café"));
  const remote = clone(base);
  remote.txns.push(txn(4, "Uber"));
  const merged = mergeModels(base, local, remote);
  assert.deepEqual(merged.txns.map((t) => t.name).sort(), ["Café", "Comida", "Gas", "Uber"]);
  console.log("ok  lo anotado en cada aparato queda");
}

// 2. Mismo id nuevo en los dos lados (anotados sin conexión).
{
  const local = clone(base);
  local.txns.push(txn(3, "Café"));
  const remote = clone(base);
  remote.txns.push(txn(3, "Uber"));
  const merged = mergeModels(base, local, remote);
  const names = merged.txns.map((t) => t.name).sort();
  assert.deepEqual(names, ["Café", "Comida", "Gas", "Uber"]);
  assert.equal(new Set(merged.txns.map((t) => t.id)).size, merged.txns.length, "ids únicos");
  console.log("ok  mismo id en los dos lados: entran los dos");
}

// 3. Borrado sin cambios del otro lado → se borra; borrado vs cambiado → se queda.
{
  const local = clone(base);
  local.txns = local.txns.filter((t) => t.id !== 1);
  const remote = clone(base);
  assert.deepEqual(mergeModels(base, local, remote).txns.map((t) => t.id), [2]);
  const changed = clone(base);
  changed.txns[0].amount = 99;
  assert.deepEqual(mergeModels(base, local, changed).txns.map((t) => t.id).sort(), [1, 2]);
  console.log("ok  borrar respeta cambios del otro lado");
}

// 4. Cambios en campos distintos del mismo registro y de ajustes se unen.
{
  const local = clone(base);
  local.debts[0].balance = 400;
  local.settings.strategy = "Bola de nieve";
  const remote = clone(base);
  remote.debts[0].name = "Tarjeta Chase";
  remote.settings.windowDays = 60;
  const merged = mergeModels(base, local, remote);
  assert.deepEqual(merged.debts[0], { id: 1, name: "Tarjeta Chase", balance: 400 });
  assert.equal(merged.settings.strategy, "Bola de nieve");
  assert.equal(merged.settings.windowDays, 60);
  console.log("ok  cambios en campos distintos se unen");
}

// 5. Choque en el mismo campo: gana este aparato. Sin cambios: igual a la nube.
{
  const local = clone(base);
  local.settings.extraPayment = 50;
  const remote = clone(base);
  remote.settings.extraPayment = 80;
  assert.equal(mergeModels(base, local, remote).settings.extraPayment, 50);
  const untouched = clone(base);
  const remote2 = clone(base);
  remote2.plans.push({ id: 1, name: "Seguro", amount: 300 });
  assert.ok(sameValue(mergeModels(base, untouched, remote2), remote2));
  console.log("ok  choque: gana este aparato; sin cambios: la nube");
}

// 6. Sin base (primera vez) no se pierde nada.
{
  const merged = mergeModels(null, { txns: [txn(1, "A")] }, { txns: [txn(2, "B")] });
  assert.deepEqual(merged.txns.map((t) => t.name).sort(), ["A", "B"]);
  assert.deepEqual(modelCounts(base), { movimientos: 2, planes: 0, deudas: 1, cuentas: 0 });
  console.log("ok  sin base no se pierde nada");
}

console.log("\nPASS sincronización");
