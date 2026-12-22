/** Independent new records on three offline devices, intentionally overlapping
 * older numeric IDs. All six arrival orders must retain semantic relationships. */
import assert from "node:assert/strict";
import {mergeModels} from "../src/sync/merge.js";
const count=Number(process.env.QA_THREE_DEVICE_SEEDS||64);assert.ok(Number.isSafeInteger(count)&&count>0);
const orderings=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
for(let seed=1;seed<=count;seed++){
 let x=seed>>>0;const r=n=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x%n;}
 const base={household:{name:"QA"},settings:{},accounts:[{id:1,name:"Cuenta base"}],months:[{id:1,label:"Dic-2026",kind:"plan"}],txns:[],plans:[],investmentAccounts:[{id:1,name:"Capital base"}],investments:[],investmentGoals:[],debts:[],journal:[]};
 const expectation=new Map(),transferPairs=new Map(),plans=new Map(),investment=new Map();
 function make(tag){
  const model=structuredClone(base),n=2+r(4);
  for(let i=0;i<n;i++){
   const id=i+2;model.accounts.push({id,name:tag+" cuenta "+i,openingBalance:(i+1)*13.17});model.investmentAccounts.push({id,name:tag+" capital "+i});
   model.debts.push({id:i+1,name:tag+" acreedor "+i,currentBalance:100+i*40});
  }
  model.months.push({id:2,label:r(2)?"Ene-2027":"Feb-2027",kind:"plan"});
  for(let i=0;i<n;i++){
   const account=model.accounts[i+1],other=model.accounts[1+(i+1)%n],month=model.months[r(2)],id=model.txns.length+1,amount=(100+r(2000))/100;
   const txn={id,name:tag+" gasto "+i,monthId:month.id,accountId:account.id,section:"variable",amount};model.txns.push(txn);
   expectation.set(txn.name,[account.name,month.label]);
   model.plans.push({id:i+1,name:tag+" previsto "+i,accountId:account.id,paidTxnId:txn.id});plans.set(tag+" previsto "+i,[account.name,txn.name]);
   const out={id:id+1,name:tag+" transfer "+i+" out",monthId:month.id,accountId:account.id,section:"transferencia",transferGroupId:i+1,transferLeg:"out",amount};
   const into={...out,id:id+2,name:tag+" transfer "+i+" in",accountId:other.id,transferLeg:"in"};
   model.txns.push(out,into);expectation.set(out.name,[account.name,month.label]);expectation.set(into.name,[other.name,month.label]);transferPairs.set(out.name,into.name);
   const ia=model.investmentAccounts[i+1];model.investments.push({id:i+1,name:tag+" activo "+i,investmentAccountId:ia.id});model.investmentGoals.push({id:i+1,name:tag+" meta "+i,investmentAccountId:ia.id});investment.set(tag+" activo "+i,ia.name);investment.set(tag+" meta "+i,ia.name);
  }
  return model;
 }
 const devices=["A","B","C"].map(make);
 for(const order of orderings){
  const first=mergeModels(base,devices[order[0]],devices[order[1]]);
  const merged=mergeModels(base,first,devices[order[2]]);
  const label="seed "+seed+" order "+order.join("");
  for(const collection of ["accounts","months","txns","plans","investmentAccounts","investments","investmentGoals","debts"])assert.equal(new Set(merged[collection].map(t=>String(t.id))).size,merged[collection].length,label+" unique ID "+collection);
  const txnByName=new Map(merged.txns.map(t=>[t.name,t])),txnById=new Map(merged.txns.map(t=>[t.id,t.name])),accountById=new Map(merged.accounts.map(x=>[x.id,x.name])),monthById=new Map(merged.months.map(x=>[x.id,x.label])),invById=new Map(merged.investmentAccounts.map(x=>[x.id,x.name]));
  assert.equal(merged.txns.length,expectation.size,label+" every new txn");
  for(const [name,expected] of expectation){const t=txnByName.get(name);assert.ok(t,label+" "+name);assert.deepEqual([accountById.get(t.accountId),monthById.get(t.monthId)],expected,label+" reference "+name);}
  const groups=new Set();
  for(const [a,b] of transferPairs){const out=txnByName.get(a),into=txnByName.get(b);assert.equal(out.transferGroupId,into.transferGroupId,label);assert.ok(!groups.has(out.transferGroupId),label+" no shared group");groups.add(out.transferGroupId);assert.equal(out.amount,into.amount);assert.notEqual(out.accountId,into.accountId);}
  assert.equal(merged.plans.length,plans.size,label);
  for(const p of merged.plans)assert.deepEqual([accountById.get(p.accountId),txnById.get(p.paidTxnId)],plans.get(p.name),label+" plan "+p.name);
  for(const row of [...merged.investments,...merged.investmentGoals])assert.equal(invById.get(row.investmentAccountId),investment.get(row.name),label+" inv "+row.name);
  assert.equal(merged.debts.length,devices.reduce((sum,d)=>sum+d.debts.length,0),label+" debts");
 }
}
console.log("PASS",count,"three-device fixtures × 6 arrival orders, all semantic links intact");
