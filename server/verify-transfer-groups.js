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
const { normalizeImportModel } = await import("./importModel.js");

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

// 4. Two independent identical cash transfers in the exact same clock tick.
// Capture through the store, not invented rows. Each moves $7.25 separately.
{
  setIdFloor(() => 1_900_000_000_000);
  const start = structuredClone(base);
  start.accounts.find(a => a.id === bank.id).openingBalance = 50;
  start.accounts.find(a => a.id === cash.id).openingBalance = 0;
  const fields = { fromAccountId: bank.id, toAccountId: cash.id, amount: "7.25", monthId, week: 1, date: start.months[0].year + "-" + String(start.months[0].month).padStart(2, "0") + "-01", notes: "QA" };
  clientApi.applySyncedModel(start);
  await clientApi.createTransfer(fields);
  const phone = clientApi.exportModel();
  clientApi.applySyncedModel(start);
  await clientApi.createTransfer(fields);
  const laptop = clientApi.exportModel();
  const restored = normalizeImportModel(phone);
  assert.deepEqual(legsOf(restored).map(t=>t.creationId),legsOf(phone).map(t=>t.creationId),"JSON backup preserves transfer identity");
  assert.deepEqual(legsOf(phone).map(t => [t.id, t.transferGroupId]), legsOf(laptop).map(t => [t.id, t.transferGroupId]), "reproduce exact numeric collision");
  const groups = m => Map.groupBy(legsOf(m), t => t.transferGroupId);
  const assertCents = (m, debit, credit, count) => {
    const pairs = groups(m);
    assert.equal(pairs.size, count);
    for (const rows of pairs.values()) {
      assert.equal(rows.length, 2);
      assert.deepEqual(rows.map(t => t.transferLeg).sort(), ["in", "out"]);
      assert.equal(rows[0].amount, rows[1].amount);
    }
    clientApi.applySyncedModel(m);
    // Exact account balances as shown to the user.
    return clientApi.state().then(state => {
      assert.equal(Math.round(state.accounts.rows.find(a => a.id === bank.id).balanceToday * 100), debit);
      assert.equal(Math.round(state.accounts.rows.find(a => a.id === cash.id).balanceToday * 100), credit);
    });
  };
  await assertCents(mergeModels(start, phone, phone), 4275, 725, 1);
  const merged = mergeModels(start, laptop, phone);
  await assertCents(merged, 3550, 1450, 2);
  // Phone later edits its original transfer after the laptop rekeyed it.
  clientApi.applySyncedModel(phone);
  await clientApi.patchTxn(legsOf(phone)[0].id, { amount: "8.25" });
  const edited = clientApi.exportModel();
  const rejoined = mergeModels(phone, edited, merged);
  await assertCents(rejoined, 3450, 1550, 2);
  // A deletion after renumbering is not treated as a new edit / resurrection.
  clientApi.applySyncedModel(phone);
  await clientApi.deleteTransfer(legsOf(phone)[0].transferGroupId);
  const removed = clientApi.exportModel();
  await assertCents(mergeModels(phone, removed, merged), 4275, 725, 1);
  console.log("ok  mismo reloj y mismo importe: dos transferencias, reintento único, edición y borrado tras renumeración");
}

// 5. A third device can merge the same numeric references again. Exercise
// both merge orderings, different directions and amounts, and repeated retry.
{
  const shared = { household: {}, settings: {}, txns: [] };
  const make = (n, reverse, cents) => ({ ...shared, txns: [
    {id: 10, creationId: (n * 2).toString(16).padStart(32, "0"), monthId, week: 1, section: "transferencia", date: "2026-12-01", name:"T", amount:cents/100, accountId: reverse ? 2 : 1, transferGroupId:10, transferLeg:"out"},
    {id: 11, creationId: (n * 2 + 1).toString(16).padStart(32, "0"), monthId, week: 1, section: "transferencia", date: "2026-12-01", name:"T", amount:cents/100, accountId: reverse ? 1 : 2, transferGroupId:10, transferLeg:"in"},
  ]});
  for (let i = 0; i < 64; i++) {
    const devices = [make(1, i % 2, i+1), make(2, i % 3 === 0, i+1), make(3, i%5===0, 725)];
    const assertThree = result => {
      assert.equal(result.txns.length, 6);
      assert.equal(new Set(result.txns.map(t=>t.creationId)).size, 6);
      assert.equal(new Set(result.txns.map(t=>t.id)).size, 6);
      const groups=Map.groupBy(result.txns,t=>t.transferGroupId);
      assert.equal(groups.size,3);
      for(const rows of groups.values()){
        assert.equal(rows.length,2);
        assert.equal(rows[0].amount,rows[1].amount);
        assert.notEqual(rows[0].accountId,rows[1].accountId);
        assert.deepEqual(rows.map(t=>t.transferLeg).sort(),["in","out"]);
      }
      const cents = (rows, id) => rows.filter(t=>t.accountId===id).reduce((sum,t)=>sum+(t.transferLeg==="in"?1:-1)*Math.round(t.amount*100),0);
      const expected = devices.flatMap(d=>d.txns);
      for (const id of [1,2]) assert.equal(cents(result.txns,id),cents(expected,id));
    };
    for(const order of [[0,1,2],[2,1,0]]){
      const [a,b,c]=order.map(n=>devices[n]);
      const two=mergeModels(shared,b,a);
      const three=mergeModels(shared,c,two);
      assertThree(three);
      assertThree(mergeModels(a,a,three));
      assertThree(mergeModels(b,b,three));
      assertThree(mergeModels(c,c,three));
    }
  }
  console.log("ok  64 escenarios / 128 órdenes de tres aparatos, 512 verificaciones exactas de transferencia y saldo");
}
