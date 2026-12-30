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
// An account can acquire a new debt-card association while another device
// deletes the card. Preserve that exact card, like a new plan reference.
const cardBase={...structuredClone(base),accounts:[{id:1,name:"Tarjeta QA",kind:"tarjeta",openingBalance:20.03,creationId:"card-qa"}],debts:[{id:1,name:"Deuda QA",balance:10.02,accountId:null}]};
const linkCard=structuredClone(cardBase),deleteCard=structuredClone(cardBase);
linkCard.debts[0].accountId=1;deleteCard.accounts=[];
for(const [left,right] of [[linkCard,deleteCard],[deleteCard,linkCard]]){
 const m=mergeModels(cardBase,left,right);
 assert.equal(m.accounts.find(a=>a.id===m.debts[0].accountId)?.name,"Tarjeta QA","a concurrently linked debt retains its card");
 assert.equal(m.accounts[0].openingBalance,20.03);assert.equal(m.debts[0].balance,10.02);
}
// The deleted card's numeric ID may already have been reused by a new
// account. The concurrent link must follow the original creation identity.
const reused=structuredClone(deleteCard);
reused.accounts.push({id:1,name:"Otra tarjeta QA",kind:"tarjeta",openingBalance:3.04,creationId:"other-card-qa"});
for(const [left,right] of [[linkCard,reused],[reused,linkCard]]){
 const m=mergeModels(cardBase,left,right);
 assert.equal(m.accounts.length,2);
 assert.equal(m.accounts.find(a=>a.id===m.debts[0].accountId)?.creationId,"card-qa");
 assert.notEqual(m.accounts.find(a=>a.creationId==="other-card-qa").id,m.debts[0].accountId);
 assert.equal(Math.round(m.accounts.reduce((sum,a)=>sum+a.openingBalance,0)*100),2307);
}
const linkedBase=structuredClone(linkCard),unlink=structuredClone(linkCard);unlink.accounts=[];unlink.debts[0].accountId=null;
for(const [left,right] of [[linkedBase,unlink],[unlink,linkedBase]]){
 const m=mergeModels(linkedBase,left,right);assert.deepEqual(m.accounts,[]);assert.equal(m.debts[0].accountId,null,"deliberate deletion unlinks");
}
// Payment transaction deletion is still allowed; restoring references is not restoring payments.
const paid={...structuredClone(base),txns:[newTxn],plans:[{id:3,paidTxnId:7}]};
const a=structuredClone(paid),b=structuredClone(paid);b.txns=[];
assert.deepEqual(mergeModels(paid,a,b).txns,[]);
console.log("PASS offline conflicts: new records retain referenced parent accounts/months; intentional deletes stay deleted; no fabricated rows or payment resurrection");
