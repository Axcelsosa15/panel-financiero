import assert from "node:assert/strict";
import { mergeModels } from "../src/sync/merge.js";
const base={months:[{id:1,label:"Dic-2026",kind:"plan"}],accounts:[{id:1,name:"Cuenta QA"}],txns:[],plans:[],investmentAccounts:[{id:1,name:"Inv QA"}],investments:[],investmentGoals:[]};
const newTxn={id:7,monthId:1,accountId:1,name:"Gasto QA",amount:9.25,date:"2026-12-19",section:"variable"};
const local=structuredClone(base),remote=structuredClone(base);
local.txns.push(newTxn);local.investments.push({id:8,investmentAccountId:1,name:"Activo QA"});remote.accounts=[];remote.months=[];remote.investmentAccounts=[];
for(const [a,b] of [[local,remote],[remote,local]]){
 const m=mergeModels(base,a,b);
 assert.equal(m.accounts[0].name,"Cuenta QA");assert.equal(m.months[0].label,"Dic-2026");assert.equal(m.investmentAccounts[0].name,"Inv QA");assert.deepEqual(m.txns,[newTxn]);
}
const deleted=mergeModels(base,structuredClone(base),remote);
assert.deepEqual(deleted.accounts,[]);assert.deepEqual(deleted.months,[]);assert.deepEqual(deleted.investmentAccounts,[]);
const both=structuredClone(remote);both.txns.push(newTxn);const absent=mergeModels(base,both,remote);assert.deepEqual(absent.accounts,[]);assert.deepEqual(absent.months,[]);
const withPlan=structuredClone(base);withPlan.plans.push({id:3,accountId:1,name:"Pago programado"});assert.equal(mergeModels(base,withPlan,remote).accounts[0].id,1);
const withGoal=structuredClone(base);withGoal.investmentGoals.push({id:4,investmentAccountId:1,name:"Meta"});assert.equal(mergeModels(base,withGoal,remote).investmentAccounts[0].id,1);
// Payment transaction deletion is still allowed; restoring references is not restoring payments.
const paid={...structuredClone(base),txns:[newTxn],plans:[{id:3,paidTxnId:7}]};
const a=structuredClone(paid),b=structuredClone(paid);b.txns=[];
assert.deepEqual(mergeModels(paid,a,b).txns,[]);
console.log("PASS offline conflicts: new records retain referenced parent accounts/months; intentional deletes stay deleted; no fabricated rows or payment resurrection");
