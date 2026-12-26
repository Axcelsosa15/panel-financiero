import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {mergeModels} from "../src/sync/merge.js";
import {compute} from "./finance.js";
import {reconciliationFindings} from "../src/reconciliation.js";
import {applyDuplicateReview,pairKey,exclusionBlocker,invalidateDeletedReviews} from "./reconciliationReviews.js";
import {normalizeImportModel} from "./importModel.js";
import {planPaycheck,paycheckDefaults} from "../src/paycheck.js";
const fail=m=>{throw Error(m);};
const today=new Date(2026,11,16),base=seedToModel(initialData(today)),month=base.months[0];
base.accounts=[{id:1,name:"Bank QA",kind:"banco",openingBalance:1000,sortOrder:1}];
base.plans=[{id:1,name:"Compra QA",section:"variable",amount:100,dueDate:"2026-12-16",accountId:1,paidTxnId:null,paidDate:null,sortOrder:1}];
function confirm(id,amount,date){const m=structuredClone(base);m.plans[0].paidTxnId=id;m.plans[0].paidDate=date;m.txns=[{id,monthId:month.id,week:3,name:"Compra QA",section:"variable",date,amount,accountId:1,sortOrder:id}];return m;}
const local=confirm(2,100,"2026-12-16"),remote=confirm(2,99.99,"2026-12-17");
const merged=mergeModels(base,local,remote);
assert.equal(merged.txns.length,2,"both reported payments preserved, even same original ID");
assert.equal(new Set(merged.txns.map(t=>t.id)).size,2);
assert.equal(Object.keys(merged.settings.planConfirmationConflicts).length,1);
const state=()=>compute(merged,today),find=()=>reconciliationFindings(state());
assert.equal(state().planConfirmationConflicts[0].pending,true);assert.equal(find().duplicatePairs.length,1);
const pair=merged.txns,request={ids:pair.map(t=>t.id),key:pairKey(...pair)};
const before=structuredClone(merged.txns);assert.ok(exclusionBlocker(pair[0],pair[1],merged.accounts,merged.plans),"different amounts cannot be silently excluded");
assert.throws(()=>applyDuplicateReview(merged,{...request,action:"exclude",keepId:2,excludeId:3,reason:"QA"},fail),/comparables/);
const scenario=planPaycheck(state(),{...paycheckDefaults(state()),net:"500",essentials:"0",weekly:"0"});assert.ok(scenario.warnings.some(w=>w.includes("confirmaciones simultáneas")));
applyDuplicateReview(merged,{...request,action:"distinct"},fail);
assert.equal(state().planConfirmationConflicts[0].pending,false);assert.equal(find().reviewedPairs.length,1);assert.deepEqual(merged.txns,before);
applyDuplicateReview(merged,{...request,action:"reopen"},fail);assert.equal(find().duplicatePairs.length,1);
const restored=normalizeImportModel(JSON.parse(JSON.stringify(merged)));
assert.deepEqual(restored.settings.planConfirmationConflicts,merged.settings.planConfirmationConflicts);
invalidateDeletedReviews(merged,[3]);merged.txns=merged.txns.filter(t=>t.id!==3);assert.equal(state().planConfirmationConflicts.length,0);assert.equal(merged.settings.planConfirmationConflicts,undefined);
console.log("PASS offline double-confirmation: same-ID collision, different amounts flagged; distinct/reopen, no automatic removal, backup preserved");

const {openDb,replaceModel,loadModel}=await import("./db.js");
const fs=await import("node:fs/promises"),os=await import("node:os"),path=await import("node:path");
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"plan-conflict-qa-"));
try{const db=openDb(path.join(dir,"test.db"));try{replaceModel(db,restored);const back=loadModel(db);assert.deepEqual(back.settings.planConfirmationConflicts,restored.settings.planConfirmationConflicts);assert.deepEqual(back.settings.reconciliationReviews,restored.settings.reconciliationReviews);assert.equal(compute(back,today).planConfirmationConflicts[0].pending,true);}finally{db.close();}}finally{await fs.rm(dir,{recursive:true,force:true});}
console.log("PASS SQLite round-trip with legacy reconciliation JSON");

// Real client write path: two independent intended plans may coincide in all
// visible fields and the clock. The forecast must not silently drop one.
{
 const {clientApi}=await import("../src/clientStore.js"),{setIdFloor}=await import("./plansJournal.js");
 const storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)};
 setIdFloor(()=>1900000000000);
 const start=structuredClone(base);start.plans=[];start.txns=[];start.accounts[0].openingBalance=50;
 const fields={name:"Cuota QA",section:"variable",amount:7.25,dueDate:"2026-12-16",accountId:1};
 clientApi.applySyncedModel(start);await clientApi.createPlan(fields);const phone=clientApi.exportModel();
 clientApi.applySyncedModel(start);await clientApi.createPlan(fields);const pc=clientApi.exportModel();
 assert.equal(phone.plans[0].id,pc.plans[0].id,"fixed clock produces the same numeric ref");
 const mergedPlans=mergeModels(start,pc,phone);
 assert.equal(mergedPlans.plans.length,2,"independently created identical plans both survive");
 assert.equal(mergedPlans.plans.reduce((sum,p)=>sum+Math.round(p.amount*100),0),1450);
 assert.equal(mergeModels(start,phone,phone).plans.length,1,"retry same creation is idempotent");
 assert.equal(normalizeImportModel(phone).plans[0].creationId,phone.plans[0].creationId,"identity survives backup");
 clientApi.applySyncedModel(phone);await clientApi.patchPlan(phone.plans[0].id,{amount:"8.25"});
 const edited=mergeModels(phone,clientApi.exportModel(),mergedPlans);
 assert.equal(edited.plans.length,2);assert.deepEqual(edited.plans.map(p=>p.amount).sort(),[7.25,8.25]);
 clientApi.applySyncedModel(phone);await clientApi.deletePlan(phone.plans[0].id);
 assert.equal(mergeModels(phone,clientApi.exportModel(),mergedPlans).plans.length,1);

 // Both devices confirm the very same known plan at the same millisecond.
 // Do not infer duplicate exclusion: preserve both reported payments and mark
 // them for explicit review, unlike a retry of the same operation.
 clientApi.applySyncedModel(phone);await clientApi.payPlan(phone.plans[0].id,{date:"2026-12-16"});const confirmedA=clientApi.exportModel();
 clientApi.applySyncedModel(phone);await clientApi.payPlan(phone.plans[0].id,{date:"2026-12-16"});const confirmedB=clientApi.exportModel();
 assert.equal(confirmedA.txns[0].id,confirmedB.txns[0].id);
 assert.equal(mergeModels(phone,confirmedA,confirmedA).txns.length,1);
 const settled=mergeModels(phone,confirmedA,confirmedB);
 assert.equal(settled.txns.length,2,"both independent confirmations are evidence");
 assert.equal(Object.keys(settled.settings.planConfirmationConflicts).length,1);
 assert.equal(compute(settled,today).accounts.totalLiquidToday,35.50);
 assert.equal(compute(settled,today).planConfirmationConflicts[0].pending,true);
 assert.equal(new Set(settled.txns.map(t=>t.creationId)).size,2);

 // Distinct planned purchases (same numerical id) are not a duplicate
 // confirmation for one obligation even when both are paid offline.
 clientApi.applySyncedModel(pc);await clientApi.payPlan(pc.plans[0].id,{date:"2026-12-16"});
 const paidPc=clientApi.exportModel();
 const independent=mergeModels(start,paidPc,confirmedA);
 assert.equal(independent.plans.length,2);
 assert.equal(independent.txns.length,2);
 assert.equal(new Set(independent.plans.map(p=>p.paidTxnId)).size,2);
 assert.ok(independent.plans.every(p=>independent.txns.some(t=>t.id===p.paidTxnId)));
 assert.ok(!Object.keys(independent.settings.planConfirmationConflicts||{}).length);
 // A pre-existing reconciliation record must follow a plan renumbering.
 const withConflict=mergeModels(start,pc,settled);
 const original=withConflict.plans.find(p=>p.creationId===phone.plans[0].creationId);
 assert.equal(Object.values(withConflict.settings.planConfirmationConflicts)[0].planId,original.id);
 assert.ok(Object.values(withConflict.settings.planConfirmationConflicts)[0].ids.every(id=>withConflict.txns.some(t=>t.id===id)));
 console.log("PASS identical plans/confirmations, exact $14.50 planned and $35.50 balance, retries and explicit review");
}
