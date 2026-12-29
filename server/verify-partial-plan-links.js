import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {compute} from "./finance.js";
import {mergeModels} from "../src/sync/merge.js";
import {normalizeImportModel} from "./importModel.js";
import {applyPartialLink,projectPartialPlans,revokePartialLink,partialTxnIds,ensureActualIdentity,invalidatePartialTxnLinks} from "./partialPlanLinks.js";
import {planPayment,updatePlan} from "./plansJournal.js";
const today=new Date(2026,11,16),day="2026-12-16",base=seedToModel(initialData(today)),fail=m=>{throw Error(m);};
const plan={id:1,creationId:"a".repeat(32),name:"QA compra",amount:100.01,section:"variable",dueDate:day,accountId:1,saved:0,paidTxnId:null,sortOrder:1};
const txn=(id,amount,creationId,date="2026-12-15")=>({id,creationId,monthId:base.months[0].id,week:3,section:"variable",name:plan.name,amount,date,accountId:1,sortOrder:id,notes:null,paid:1});
base.accounts=[{id:1,name:"QA Cuenta",kind:"banco",openingBalance:1000,sortOrder:1}];base.plans=[plan];base.txns=[];
const request=(p,t,remaining=p.amount,acceptExcess=false)=>({planId:p.id,txnId:t.id,reviewedRemaining:Math.round(remaining*100),reviewedActual:Math.round(t.amount*100),reviewedDate:t.date,reviewedDueDate:p.dueDate,acceptExcess});
const apply=(model,p,t,remaining,operation,excess=false)=>({...model,plans:applyPartialLink(model,request(p,t,remaining,excess),day,()=>operation,fail)});
let model={...structuredClone(base),txns:[txn(9,40.01,"b".repeat(32))]};
const before=structuredClone(model.txns),r=request(plan,model.txns[0]);
model=apply(model,plan,model.txns[0],100.01,"c".repeat(32));
assert.equal(model.plans[0].amount,100.01);assert.deepEqual(model.txns,before);
let state=compute(model,today);assert.equal(state.plans.pending[0].amount,60);assert.equal(state.plans.pending[0].partialPaid,40.01);
assert.equal(state.plans.totalPlanned,60);assert.equal(state.ledger[0].variable,40.01,"actual is counted once");
assert.deepEqual(applyPartialLink(model,r,day,()=>"d".repeat(32),fail),model.plans,"lost ack");
assert.throws(()=>planPayment(model.plans,1,{date:day},fail),/pagos vinculados/);
assert.throws(()=>updatePlan(model.plans,1,{amount:60},fail),/vínculos de pago/);
assert.equal(updatePlan(model.plans,1,{dueDate:"2026-12-20"},fail)[0].dueDate,"2026-12-20");
let changed={...model,txns:[{...model.txns[0],amount:41}]};
assert.equal(compute(changed,today).plans.pending[0].amount,null);
assert.equal(compute({...model,txns:[]},today).plans.pending[0].partialUncertain,true);
assert.equal(compute({...model,txns:[{...model.txns[0],section:"fijo"}]},today).plans.pending[0].amount,null);
assert.equal(compute({...model,txns:[...model.txns,{...model.txns[0],id:"9"}]},today).plans.pending[0].amount,null);
const revoked=revokePartialLink(changed.plans,1,"c".repeat(32),9,fail);
assert.equal(compute({...changed,plans:revoked},today).plans.pending[0].amount,100.01);
assert.equal(revoked[0].partialLinks["c".repeat(32)].revoked,true);
assert.deepEqual(partialTxnIds(revoked[0]),[]);
assert.deepEqual(normalizeImportModel(model).plans[0].partialLinks,model.plans[0].partialLinks);
assert.throws(()=>normalizeImportModel({...model,plans:[{...model.plans[0],partialLinks:{bad:{}}}]}),/Evidencia/);
// Explicit difference / delayed date. Extra real outflow remains in ledger.
const extra=txn(10,61,"d".repeat(32),day);model={...model,txns:[...model.txns,extra]};
assert.throws(()=>apply(model,plan,extra,60,"e".repeat(32)),/diferencia/);
let complete=apply(model,plan,extra,60,"e".repeat(32),true);
state=compute(complete,today);assert.equal(state.plans.pending.length,0);assert.equal(state.plans.paid[0].partialOverage,1);assert.equal(state.ledger[0].variable,101.01);
assert.deepEqual(complete.txns,model.txns);
assert.throws(()=>apply({...base,plans:[{...plan,saved:20}],txns:[before[0]]},plan,before[0],100.01,"f".repeat(32)),/apartado/);
// Concurrent distinct actuals originally share numeric ID. Both evidence
// records must survive a rekey and derive only their exact combined credit.
const ta=txn(11,30.01,"1".repeat(32)),tb=txn(11,20,"2".repeat(32));
const local=apply({...structuredClone(base),txns:[ta]},plan,ta,100.01,"3".repeat(32));
const remote=apply({...structuredClone(base),txns:[tb]},plan,tb,100.01,"4".repeat(32));
const merged=mergeModels(base,local,remote);
assert.equal(merged.txns.length,2);
assert.equal(new Set(partialTxnIds(merged.plans[0])).size,2);
assert.equal(compute(merged,today).plans.pending[0].amount,50);
assert.equal(mergeModels(base,local,local).plans[0].partialLinks["3".repeat(32)].cents,3001);
// Same actual assigned to different plans concurrently is not evidence of
// two payments (no automatic choice of plan).
const shared={...structuredClone(base),txns:[ta],plans:[plan,{...plan,id:2,creationId:"5".repeat(32)}]};
const l=apply(shared,shared.plans[0],ta,100.01,"6".repeat(32)),q=apply(shared,shared.plans[1],ta,100.01,"7".repeat(32));
const conflicting=mergeModels(shared,l,q);assert.ok(compute(conflicting,today).plans.pending.every(p=>p.amount==null&&p.partialUncertain));
assert.equal(compute(conflicting,today).ledger[0].variable,30.01);
const highA=txn(21,70,"8".repeat(32)),highB=txn(22,70,"9".repeat(32));
const high=mergeModels(base,apply({...base,txns:[highA]},plan,highA,100.01,"a1".repeat(16)),apply({...base,txns:[highB]},plan,highB,100.01,"a2".repeat(16)));
assert.equal(projectPartialPlans(high.plans,high.txns,day)[0].partialUncertain,true,"unreviewed concurrent excess is not confirmed");
const legacy={...before[0]};delete legacy.creationId;
const legacyBase={...structuredClone(base),txns:[legacy]};
const identified=ensureActualIdentity([legacy],[legacy.id],()=>"d1".repeat(16),fail);
const legacyLinked=apply({...legacyBase,txns:identified},plan,identified[0],100.01,"d2".repeat(16));
assert.equal(compute(legacyLinked,today).plans.pending[0].amount,60);
assert.equal(compute({...legacyLinked,txns:[legacy]},today).plans.pending[0].amount,null,"lost token is not evidence");
const invalidated=invalidatePartialTxnLinks(legacyLinked.plans,[legacy.id]);
assert.equal(compute({...legacyLinked,plans:invalidated},today).plans.pending[0].amount,null,"deleted actual cannot revive even with original token");
const deleted=mergeModels(legacyBase,{...legacyBase,txns:[]},legacyLinked);
assert.equal(deleted.txns.length,0,"identity-only metadata must not defeat offline deletion");
assert.equal(compute(deleted,today).plans.pending[0].amount,null);
console.log("PASS partial plan evidence: cents, exact remaining, explicit overage, no ledger writes, invalid/changed/deleted evidence, revocation, import, concurrent rekey/cross-plan reuse");

// Older clients may omit metadata, but only explicit revocation removes it.
{
 const old=structuredClone(local);delete old.plans[0].partialLinks;
 const kept=mergeModels(local,old,local);
 assert.deepEqual(kept.plans[0].partialLinks,local.plans[0].partialLinks);
 const tampered=structuredClone(local);tampered.plans[0].partialLinks["3".repeat(32)].cents=3002;
 assert.throws(()=>mergeModels(local,tampered,tampered),/Identidad de evidencia/);
 const tombstone=structuredClone(local);tombstone.plans[0].partialLinks["3".repeat(32)].revoked=true;
 assert.equal(mergeModels(local,old,tombstone).plans[0].partialLinks["3".repeat(32)].revoked,true);
}
