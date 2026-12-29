import assert from "node:assert/strict";
import { reconciliationFindings } from "../src/reconciliation.js";

const base = { name: "Pago demo", section: "variable", date: "2026-12-17", amount: 75, accountId: 1 };
const row = (id, patch = {}) => ({ ...base, id, ...patch });
const found = (transactions, more = []) => reconciliationFindings({
  ledger: [{ month: { id: 1 }, transactions }, ...more],
  accounts: { rows: [{ id: 1, name: "A" }, { id: 2, name: "B" }] }
});
const pairs = result => result.duplicatePairs.map(pair => pair.map(t => t.id));

assert.deepEqual(pairs(found([row(1), row(2, { name: " pago DEMO " })])), [[1, 2]]);
assert.deepEqual(pairs(found([row(1), row(2, { time: "11:00" })])), [[1, 2]]);
assert.deepEqual(pairs(found([row(1), row(2, { accountId: 2 })])), []);
assert.deepEqual(pairs(found([row(1), row(2, { accountId: null })])), [[1, 2]]);
assert.deepEqual(pairs(found([row(1), row(2, { accountId: 999 })])), [[1, 2]]);
assert.deepEqual(pairs(found([row(1), row(2, { accountId: 2 }), row(3, { accountId: null })])), [[1, 3], [2, 3]]);
assert.deepEqual(pairs(found([row(1), row(2), row(3)])), [[1, 2], [1, 3], [2, 3]]);
assert.deepEqual(pairs(found([row(1), row(2, { date: "2026-12-18" }), row(3, { amount: 76 }), row(4, { section: "ingreso" })])), []);
assert.equal(found([row(1, { accountId: null, section: "transferencia" }), row(2, { accountId: null, transferGroupId: 4 })]).withoutAccount.length, 0);
assert.equal(found([row(1), row(2, { transferGroupId: 4 })]).duplicatePairs.length, 0);
const mixed = found([row(1), row(2, { accountId: null }), row(3, { accountId: 999, date: null }), row(4, { amount: null, accountId: null })]);
assert.deepEqual(mixed.withoutAccount.map(t => t.id), [2, 3]);
assert.deepEqual(mixed.withoutDate.map(t => t.id), [3]);
assert.deepEqual([...mixed.duplicateIds], [1, 2]);
const crossMonth = found([row(1)], [{ month: { id: 2 }, transactions: [row(2, { accountId: null })] }]);
assert.equal(crossMonth.duplicatePairs[0][1].monthId, 2);
const raw = [row(1), row(2, { accountId: null })];
const snapshot = JSON.stringify(raw);
found(raw);
assert.equal(JSON.stringify(raw), snapshot, "review never mutates ledger rows");
console.log("PASS reconciliation: exact and unresolved-account matches, distinct accounts, invalid refs, transfers, cross-month provenance, nonmutation");
const transferAlias=row(9,{transfer_group_id:42});
assert.equal(found([row(8),transferAlias]).duplicatePairs.length,0,"a legacy transfer is ineligible for duplicate actions");
assert.equal(found([row(9,{transfer_group_id:42,accountId:null})]).withoutAccount.length,0,"do not offer a transfer as an unassigned ordinary movement");

// Cuentas summary/detail share the same canonical transfer classifier.
{
 const {accountWidgets}=await import("../src/accountWidgets.js");
 const {accountActivityDetails}=await import("../src/accountActivityDetails.js");
 const state={today:"2026-12-17",accounts:{rows:[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,balance:100,balanceToday:100}]},
  ledger:[{month:{id:1,year:2026,month:12},transactions:[row(1,{amount:7.25}),row(2,{amount:7.25,transfer_group_id:42})]}],plans:{pending:[]}};
 const w=accountWidgets(state),detail=accountActivityDetails(state);
 assert.equal(w.activity.expense,7.25);
 assert.equal(detail.totals.ledger.expense,7.25);
 assert.equal(detail.totals.transfers.count,1);
 assert.equal(detail.totals.transfers.knownCount,0);
 assert.equal(w.cash.amount,null);
 assert.ok(w.alerts.some(a=>a.id==="transfers"));
 assert.equal(detail.provisional,true);
}
