/**
 * Transferencias creadas en dos aparatos antes de sincronizar no comparten grupo.
 * Antes el grupo era «el mayor + 1»: el móvil y la computadora sacaban el mismo
 * número, y al unir, borrar o editar una transferencia tocaba la otra.
 */
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};
const { clientApi } = await import("../src/clientStore.js");
const { setIdFloor } = await import("./plansJournal.js");
const { mergeModels } = await import("../src/sync/merge.js");

const legsOf = (model) => model.txns.filter((t) => t.transferGroupId != null);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let clock = 1_800_000_000_000;
setIdFloor(() => (clock += 7)); // como con sesión: ids con hora

await clientApi.createAccount({ name: "Banco", kind: "banco" });
await clientApi.createAccount({ name: "Efectivo", kind: "efectivo" });
const base = clientApi.exportModel();
const [bank, cash] = base.accounts;
const monthId = base.months[0].id;

// 1. Cada aparato crea una transferencia sin haber visto la del otro.
await clientApi.createTransfer({ fromAccountId: bank.id, toAccountId: cash.id, amount: "100", monthId, week: 1 });
const phone = clientApi.exportModel();
clientApi.applySyncedModel(base);
await wait(2);
await clientApi.createTransfer({ fromAccountId: cash.id, toAccountId: bank.id, amount: "25", monthId, week: 1 });
const laptop = clientApi.exportModel();
{
  const merged = mergeModels(base, laptop, phone);
  const groups = new Set(legsOf(merged).map((t) => t.transferGroupId));
  assert.equal(legsOf(merged).length, 4);
  assert.equal(groups.size, 2, "dos transferencias, dos grupos");
  clientApi.applySyncedModel(merged);
  await clientApi.deleteTransfer(legsOf(merged)[0].transferGroupId);
  assert.equal(legsOf(clientApi.exportModel()).length, 2, "borrar una deja la otra");
  console.log("ok  transferencias de dos aparatos quedan separadas");
}

// 2. Aunque los dos aparatos saquen el mismo número (datos viejos sin hora), la unión los separa.
{
  const leg = (id, groupId, transferLeg, accountId, amount) => ({ id, monthId, week: 1, section: "transferencia", name: "t", amount, accountId, transferGroupId: groupId, transferLeg });
  const shared = { household: {}, settings: {}, txns: [] };
  const mine = { ...shared, txns: [leg(10, 1, "out", 1, 100), leg(11, 1, "in", 2, 100)] };
  const theirs = { ...shared, txns: [leg(20, 1, "out", 2, 25), leg(21, 1, "in", 1, 25)] };
  const merged = mergeModels(shared, mine, theirs);
  const byGroup = Map.groupBy(merged.txns, (t) => t.transferGroupId);
  assert.equal(byGroup.size, 2);
  for (const legs of byGroup.values()) assert.deepEqual(legs.map((t) => t.transferLeg).sort(), ["in", "out"]);
  console.log("ok  grupos repetidos se renumeran al unir");
}

// 3. La misma transferencia editada en los dos lados sigue siendo un grupo.
{
  const leg = (id, transferLeg, amount) => ({ id, monthId, week: 1, section: "transferencia", name: "t", amount, accountId: 1, transferGroupId: 5, transferLeg, notes: null });
  const shared = { household: {}, settings: {}, txns: [leg(1, "out", 50), leg(2, "in", 50)] };
  const mine = structuredClone(shared); mine.txns.forEach((t) => { t.amount = 60; });
  const theirs = structuredClone(shared); theirs.txns.forEach((t) => { t.notes = "renta"; });
  const merged = mergeModels(shared, mine, theirs);
  assert.deepEqual(merged.txns.map((t) => [t.transferGroupId, t.amount, t.notes]), [[5, 60, "renta"], [5, 60, "renta"]]);
  console.log("ok  la misma transferencia editada en dos lados no se separa");
}
