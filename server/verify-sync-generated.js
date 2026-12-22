/** Deterministic adversarial offline collisions. No live services or user data.
 * Each iteration creates distinct local/remote records with overlapping IDs.
 * References must follow the originating device's row, not the colliding ID.
 */
import assert from "node:assert/strict";
import {mergeModels,sameValue} from "../src/sync/merge.js";
function rng(seed){let x=seed>>>0;return n=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x%n;};}
function fixture(seed){
 const r=rng(seed),base={household:{name:"QA"},settings:{},months:[{id:1,label:"Dic-2026",kind:"plan"}],accounts:[{id:1,name:"Base"}],txns:[],plans:[],investmentAccounts:[{id:1,name:"Base Inv"}],investments:[],investmentGoals:[],journal:[]};
 const expectations=new Map(),transferExpectations=new Map(),planExpectations=new Map(),invExpectations=new Map();
 function side(tag){
  const m=structuredClone(base),count=2+r(5);
  for(let i=0;i<count;i++){
   m.accounts.push({id:i+2,name:tag+" account "+i,openingBalance:r(5000)/100});
   m.investmentAccounts.push({id:i+2,name:tag+" investment account "+i});
  }
  // Sometimes both devices independently create the same month label.
  m.months.push({id:2,label:r(2)===0?"Ene-2027":"Feb-2027",kind:"plan"});
  for(let i=0;i<count*2;i++){
   const account=m.accounts[1+r(count)],month=m.months[r(2)],txn={id:i+1,monthId:month.id,accountId:account.id,name:tag+" expense "+i,amount:(1+r(100000))/100,section:"variable"};
   m.txns.push(txn);expectations.set(txn.name,{account:account.name,month:month.label});
   if(i%2===0){const plan={id:i+1,name:tag+" plan "+i,accountId:account.id,paidTxnId:txn.id};m.plans.push(plan);planExpectations.set(plan.name,{account:account.name,txn:txn.name});}
  }
  for(let i=0;i<count;i++){
   const a=m.accounts[1+i],b=m.accounts[1+(i+1)%count],amount=(10+r(10000))/100,month=m.months[r(2)],gid=i+1;
   const out={id:m.txns.length+1,transferGroupId:gid,transferLeg:"out",name:tag+" transfer "+i+" out",section:"transferencia",amount,accountId:a.id,monthId:month.id};
   const inside={...out,id:out.id+1,transferLeg:"in",name:tag+" transfer "+i+" in",accountId:b.id};
   m.txns.push(out,inside);expectations.set(out.name,{account:a.name,month:month.label});expectations.set(inside.name,{account:b.name,month:month.label});
   transferExpectations.set(out.name,inside.name);
   const ia=m.investmentAccounts[i+1];const inv={id:i+1,name:tag+" asset "+i,investmentAccountId:ia.id};const goal={id:i+1,name:tag+" goal "+i,investmentAccountId:ia.id};m.investments.push(inv);m.investmentGoals.push(goal);invExpectations.set(inv.name,ia.name);invExpectations.set(goal.name,ia.name);
  }
  return m;
 }
 const local=side("L"),remote=side("R"),m=mergeModels(base,local,remote);
 const reverse=mergeModels(base,remote,local);
 for(const z of [m,reverse]){
  for(const list of ["months","accounts","txns","plans","investmentAccounts","investments","investmentGoals"])assert.equal(new Set(z[list].map(t=>String(t.id))).size,z[list].length,seed+" distinct "+list);
  const byTxn=new Map(z.txns.map(t=>[t.name,t])),byAccount=new Map(z.accounts.map(a=>[a.id,a.name])),byMonth=new Map(z.months.map(a=>[a.id,a.label])),byInv=new Map(z.investmentAccounts.map(a=>[a.id,a.name])),txnIdName=new Map(z.txns.map(t=>[t.id,t.name]));
  assert.equal(byTxn.size,expectations.size,seed+" no missing transactions");
  for(const [name,expected] of expectations){const t=byTxn.get(name);assert.ok(t,seed+" txn "+name);assert.equal(byAccount.get(t.accountId),expected.account,seed+" account "+name);assert.equal(byMonth.get(t.monthId),expected.month,seed+" month "+name);}
  const seen=new Set();
  for(const [left,right] of transferExpectations){const a=byTxn.get(left),b=byTxn.get(right);assert.equal(a.transferGroupId,b.transferGroupId,seed+" pair");assert.ok(!seen.has(a.transferGroupId),seed+" group reuse");seen.add(a.transferGroupId);assert.equal(a.amount,b.amount);assert.notEqual(a.accountId,b.accountId);}
  for(const p of z.plans){const expected=planExpectations.get(p.name);assert.ok(expected);assert.equal(byAccount.get(p.accountId),expected.account);assert.equal(txnIdName.get(p.paidTxnId),expected.txn);}
  for(const p of [...z.investments,...z.investmentGoals])assert.equal(byInv.get(p.investmentAccountId),invExpectations.get(p.name));
  assert.equal(new Set(z.months.map(x=>x.kind+"|"+x.label)).size,z.months.length,"month dedupe");
 }
 assert.ok(sameValue(mergeModels(base,local,base),local));
 assert.ok(sameValue(mergeModels(base,base,remote),remote));
}
const count=Number(process.env.QA_SEEDS||300);
for(let seed=1;seed<=count;seed++)fixture(seed);
console.log("PASS",count,"deterministic collision fixtures × 2 merge directions, no orphan/missing records");
