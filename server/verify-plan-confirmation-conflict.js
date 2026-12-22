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
