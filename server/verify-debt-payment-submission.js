import assert from "node:assert/strict";
import {submitDebtPayment} from "../src/debtPaymentSubmission.js";
const txn={name:"QA",amount:10},created={ledger:[{id:2}],debts:{overdueMonths:4}},updated={...created,debts:{overdueMonths:3}};
let calls=[];
const api={createTxn:async x=>{calls.push(["create",x]);return created;},patchDebt:async (id,b)=>{calls.push(["patch",id,b]);return updated;},state:async()=>{calls.push(["read"]);return created;}};
let result=await submitDebtPayment(api,{txn,debtId:10,overdueMonths:3});assert.equal(result.state,updated);assert.equal(result.overdueError,null);assert.deepEqual(calls,[["create",txn],["patch",10,{overdueMonths:3}]]);
calls=[];result=await submitDebtPayment(api,{txn,debtId:10,overdueMonths:null});assert.equal(result.state,created);assert.deepEqual(calls,[["create",txn]]);
calls=[];const failPatch={...api,patchDebt:async()=>{calls.push(["patch"]);throw Error("falló segundo paso");}};
result=await submitDebtPayment(failPatch,{txn,debtId:10,overdueMonths:3});assert.equal(result.state,created);assert.match(result.overdueError.message,/segundo paso/);assert.deepEqual(calls,[["create",txn],["patch"],["read"]]);
calls=[];result=await submitDebtPayment({...failPatch,state:async()=>{calls.push(["read"]);throw Error("sin red");}},{txn,debtId:10,overdueMonths:3});assert.equal(result.state,created);assert.equal(calls.filter(x=>x[0]==="create").length,1);
calls=[];await assert.rejects(submitDebtPayment({...api,createTxn:async()=>{calls.push(["create"]);throw Error("sin escritura confirmada");}},{txn,debtId:10,overdueMonths:3}),/sin escritura/);assert.deepEqual(calls,[["create"]]);
console.log("PASS payment submission: once-only create, optional overdue update, partial failure state recovery, no patch after rejected create");

// A GET may resolve to stale state after a failed PATCH. The new payment
// has already been acknowledged, even if an identical older one exists.
const exactTxn={monthId:12,week:3,section:"deuda",name:"QA",amount:7.25,date:"2026-12-20",accountId:3};
const older={...exactTxn,id:10,creationId:"a".repeat(32),sortOrder:1};
const fresh={...exactTxn,id:11,creationId:"b".repeat(32),sortOrder:2};
const stateWith=(rows,overdueMonths=4)=>({ledger:[{month:{id:12},transactions:rows}],debts:{rows:[{id:10,overdueMonths}]},accounts:{rows:[{id:3,balanceToday:50-rows.length*7.25}]}});
const acknowledged=stateWith([older,fresh]);
const stale=stateWith([older]);
const readAfter=(read)=>({createTxn:async()=>acknowledged,patchDebt:async()=>{throw Error("lost response");},state:async()=>read});
const failedResult=await submitDebtPayment(readAfter(stale),{txn:exactTxn,debtId:10,overdueMonths:3});
assert.equal(failedResult.state,acknowledged,"stale read must not erase the acknowledged second payment");
assert.equal(failedResult.state.accounts.rows[0].balanceToday,35.50);
assert.ok(failedResult.overdueError);
for (const read of [null,{},stateWith([older,{...fresh,creationId:"c".repeat(32)}]),stateWith([older,{...fresh,amount:7.24}])]) {
  const outcome=await submitDebtPayment(readAfter(read),{txn:exactTxn,debtId:10,overdueMonths:3});
  assert.equal(outcome.state,acknowledged,"unverified or mismatched read cannot certify the newer state");
}
const remapped=stateWith([older,{...fresh,id:99}],3);
assert.equal((await submitDebtPayment(readAfter(remapped),{txn:exactTxn,debtId:10,overdueMonths:3})).state,remapped,"same immutable creation identity survives numeric remap");

// Older SQLite rows lack creationId; explicit ID plus unchanged payment
// fields distinguish another same-amount movement.
const sqliteAck=stateWith([{...fresh,creationId:undefined}]);
const sqliteRead=stateWith([{...fresh,creationId:undefined}],3);
const runSqlite=read=>submitDebtPayment({...readAfter(read),createTxn:async()=>sqliteAck},{txn:exactTxn,debtId:10,overdueMonths:3});
assert.equal((await runSqlite(sqliteRead)).state,sqliteRead);
assert.equal((await runSqlite(stateWith([{...fresh,creationId:undefined,id:55}],3))).state,sqliteAck);
console.log("PASS payment submission: stale or mismatched re-read never hides the acknowledged payment");
