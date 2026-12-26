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

// A recorded operation survives a lost acknowledgement. Two independent
// operations with identical fields and clocks each count toward the balance.
{
  const original = { ...txn(3, "Café", 7.25), creationId: "a".repeat(32) };
  const independent = { ...original, creationId: "b".repeat(32) };
  const committed = { ...base, txns: [...base.txns, original] };
  const edited = { ...committed, txns: [...base.txns, { ...original, amount: 8.25 }] };
  const other = { ...base, txns: [...base.txns, independent] };
  assert.deepEqual(mergeModels(base, committed, committed).txns.slice(2), [original]);
  assert.deepEqual(mergeModels(base, edited, committed).txns.slice(2), [{ ...original, amount: 8.25 }]);
  const combined = mergeModels(base, other, committed);
  assert.deepEqual(combined.txns.slice(2), [independent, { ...original, id: 4 }]);
  const editedAfterRekey = mergeModels(committed, edited, combined).txns.slice(2);
  assert.equal(editedAfterRekey.length, 2);
  assert.deepEqual(editedAfterRekey.find(t => t.creationId === original.creationId), { ...original, amount: 8.25 });
  assert.equal(editedAfterRekey.find(t => t.creationId === independent.creationId)?.amount, 7.25);
  assert.equal(mergeModels(committed, base, combined).txns.filter(t => t.creationId === original.creationId).length, 0);
  const oldBackup = { ...original };
  delete oldBackup.creationId;
  assert.deepEqual(mergeModels(base, committed, { ...base, txns: [...base.txns, oldBackup] }).txns.slice(2), [original]);
  console.log("ok  operaciones iguales conservadas, reintento único y edición o borrado después de renumerar");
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

// 7. El mismo mes creado en los dos aparatos sin internet queda uno solo.
{
  const start = { months: [{ id: 1, label: "Dic 2026", year: 2026, month: 12, kind: "plan" }], txns: [] };
  const phone = clone(start);
  phone.months.push({ id: 1767300000000, label: "Ene 2027", year: 2027, month: 1, kind: "plan" });
  phone.txns.push({ id: 1767300000001, monthId: 1767300000000, name: "Café", amount: 4 });
  const pc = clone(start);
  pc.months.push({ id: 1767300500000, label: "Ene 2027", year: 2027, month: 1, kind: "plan" });
  pc.txns.push({ id: 1767300500001, monthId: 1767300500000, name: "Gasolina", amount: 40 });
  const merged = mergeModels(start, phone, pc);
  assert.equal(merged.months.filter((m) => m.label === "Ene 2027").length, 1);
  assert.deepEqual(merged.txns.map((t) => t.monthId), [1767300000000, 1767300000000]);
  console.log("ok  mismo mes creado en los dos aparatos queda uno");
}

console.log("\nPASS sincronización");
