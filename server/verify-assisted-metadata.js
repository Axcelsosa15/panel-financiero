import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {compute} from "./finance.js";
import {mergeModels} from "../src/sync/merge.js";
import {normalizeImportModel} from "./importModel.js";
import {applyAssistedBatch,blankPlannerRow,expandPlannerRows,plannerPeriod,plannerMatchProof,plannerSummary,plannerTrajectory,paycheckPeriods,parsePlannerText} from "./assistedPlanning.js";
import {candidateTransferPairs,linkAssistedTransfer,unlinkAssistedTransfer,invalidateAssistedTransferLinks,retireAssistedRecord,readAssistedMetadata} from "./assistedMetadata.js";
import {paycheckCashConfidence} from "../src/paycheckConfidence.js";
const today=new Date(2026,11,16),day="2026-12-16",base=seedToModel(initialData(today)),fail=m=>{throw Error(m);};
base.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:500,sortOrder:1,notes:null},{id:2,name:"Efectivo QA",kind:"efectivo",openingBalance:50,sortOrder:2,notes:null},{id:3,name:"Tarjeta QA",kind:"tarjeta",openingBalance:0,sortOrder:3,notes:null}];
base.txns=[];base.plans=[];
const period=plannerPeriod({year:2026,month:12});
const transfer={...blankPlannerRow("transferencia","a".repeat(32)),name:"Transferencia QA",amount:"50.01",date:day,accountId:1,toAccountId:2,cadence:"weekly",future:true};
const income={...blankPlannerRow("ingreso","b".repeat(32)),name:"Cobro QA",amount:"600",date:day,cadence:"weekly",future:true,accountId:1};
const entries=expandPlannerRows([transfer,income],period,base.accounts).entries;
assert.equal(entries.length,6);assert.equal(expandPlannerRows([{...transfer,toAccountId:1}],period,base.accounts).issues.size,1);
assert.deepEqual(plannerSummary(entries),{incoming:1800,outgoing:0,unassigned:1800});
const templates=[transfer,income].map(r=>({id:r.id,section:r.section,name:r.name,amount:Number(r.amount),date:r.date,cadence:r.cadence,category:null,accountId:r.accountId,toAccountId:r.toAccountId??null}));
const proof=(rows,model)=>plannerMatchProof(rows,{storedPlans:model.plans,settings:model.settings,accounts:model.accounts,ledger:[{transactions:model.txns}]});
let model=structuredClone(base);const reviewed=proof(entries,model);
model.plans=applyAssistedBatch(model,entries,reviewed,fail,templates);
assert.equal(model.plans.length,3);assert.equal(Object.keys(model.settings.assistedPlanning.transfers).length,3);assert.equal(Object.keys(model.settings.assistedPlanning.templates).length,2);
assert.deepEqual(model.txns,[]);
const state=compute(model,today);
assert.equal(state.plans.totalPlanned,0);assert.equal(state.plans.totalExpectedIncome,1800);assert.equal(state.plans.transfers.pending.length,3);assert.ok(state.plans.transfers.pending.every(t=>t.liquidDelta===0));
assert.deepEqual(state.dashboard,compute({...base,plans:model.plans},today).dashboard);
model.plans=applyAssistedBatch(model,entries,reviewed,fail,templates);assert.equal(model.plans.length,3);assert.equal(Object.keys(model.settings.assistedPlanning.transfers).length,3);
const before=structuredClone(model);
assert.throws(()=>applyAssistedBatch(model,entries,reviewed,fail,[{...templates[0],toAccountId:3}]),/misma identidad/);assert.deepEqual(model,before);
const first=state.plans.transfers.pending[0];
const leg=(id,creationId,transferLeg,accountId)=>({id,creationId,monthId:base.months[0].id,week:3,section:"transferencia",name:"Traspaso QA",amount:50.01,date:day,accountId,transferGroupId:9,transferLeg,sortOrder:id,notes:null,paid:null});
model.txns=[leg(10,"c".repeat(32),"out",1),leg(11,"d".repeat(32),"in",2)];
const candidates=candidateTransferPairs(first,model,day);assert.equal(candidates.length,1);
const request={id:first.id,outId:10,inId:11,date:day,amount:50.01};
const booked=structuredClone(model.txns);model.settings.assistedPlanning=linkAssistedTransfer(model,request,day,()=>"e".repeat(32),fail);
assert.deepEqual(model.txns,booked);assert.equal(compute(model,today).plans.transfers.rows.find(t=>t.id===first.id).paid,true);
assert.deepEqual(linkAssistedTransfer(model,request,day,()=>"f".repeat(32),fail),model.settings.assistedPlanning);
assert.equal(compute({...model,txns:booked.slice(0,1)},today).plans.transfers.rows.find(t=>t.id===first.id).uncertain,true);
const invalid=invalidateAssistedTransferLinks(model.settings.assistedPlanning,[10]);
assert.equal(compute({...model,settings:{...model.settings,assistedPlanning:invalid}},today).plans.transfers.rows.find(t=>t.id===first.id).uncertain,true);
model.settings.assistedPlanning=unlinkAssistedTransfer(model.settings.assistedPlanning,first.id,"e".repeat(32),10,11,fail);
assert.equal(compute(model,today).plans.transfers.rows.find(t=>t.id===first.id).paid,false);
assert.deepEqual(model.txns,booked);
assert.deepEqual(normalizeImportModel(model).settings.assistedPlanning,model.settings.assistedPlanning);
assert.equal(readAssistedMetadata({version:2,transfers:{},templates:{}}),null);
const retired=retireAssistedRecord(model.settings.assistedPlanning,"templates",income.id);
assert.equal(retired.templates[income.id].deleted,true);
const next={...model,settings:{...model.settings,assistedPlanning:retired}};
assert.throws(()=>applyAssistedBatch(next,entries,proof(entries,next),fail,templates),/retirada/);
// Separate devices add distinct templates/transfers; neither is dropped.
const left=structuredClone(base),right=structuredClone(base);
const e1=expandPlannerRows([{...transfer,id:"1".repeat(32),cadence:"once",future:false}],period,left.accounts).entries;
const e2=expandPlannerRows([{...transfer,id:"2".repeat(32),cadence:"once",future:false,toAccountId:3}],period,right.accounts).entries;
left.plans=applyAssistedBatch(left,e1,proof(e1,left),fail);right.plans=applyAssistedBatch(right,e2,proof(e2,right),fail);
const merged=mergeModels(base,left,right),computed=compute(merged,today);
assert.equal(computed.plans.transfers.pending.length,2);
assert.equal(computed.plans.transfers.pending.find(t=>t.toAccountId===3).liquidDelta,-50.01);assert.equal(computed.plans.totalPlanned,0);
assert.ok(paycheckCashConfidence(computed).projectionReasons.some(s=>s.includes("Transferencias previstas")));
const traj=plannerTrajectory([{...e2[0],liquidDelta:-50.01}],period,"100");assert.equal(traj.closing,49.99);
assert.equal(plannerSummary(e2).unassigned,0);
const pay=paycheckPeriods({year:2027,month:12});assert.equal(pay.filter(p=>p.from.startsWith("2027-12")).length,5);assert.equal(pay.at(-1).to,"2028-01-06");
const cross=plannerPeriod({year:2027,month:12},pay.at(-1).key);
assert.equal(parsePlannerText("renta 900 el día 1",cross)[0].date,"2028-01-01");
assert.equal(parsePlannerText("Cobro 600 cada viernes",cross)[0].date,"2027-12-31");
assert.equal(plannerPeriod({year:2027,month:12},4).from,"2027-12-22","legacy ledger weeks unchanged");
console.log("PASS planned transfers/templates: atomic retry, no expense/ledger mutation, exact two-leg linkage, invalidation, sync/import, liquid boundary, Friday–Thursday year crossing");

// No device can drop or rewrite a template/transfer identity by omitting or
// reusing its key; tombstones win, independent edits remain.
{
 const old=structuredClone(left);delete old.settings.assistedPlanning;
 assert.deepEqual(mergeModels(left,old,left).settings.assistedPlanning,left.settings.assistedPlanning);
 const transferId=Object.keys(left.settings.assistedPlanning.transfers)[0];
 const tampered=structuredClone(left);tampered.settings.assistedPlanning.transfers[transferId].amount=50.02;
 assert.throws(()=>mergeModels(left,tampered,tampered),/Identidad de evidencia/);
 const retired=structuredClone(left);retired.settings.assistedPlanning.transfers[transferId].deleted=true;
 assert.equal(mergeModels(left,old,retired).settings.assistedPlanning.transfers[transferId].deleted,true);
}

// Persisted planner drafts and pre-sync local templates must keep the full
// transfer section so that they remain actionable after a page reload.
{
 const {plannerDraftKey,readPlannerDraft,writePlannerDraft,savePlannerTemplates,readPlannerTemplates}=await import("../src/simple/plannerDraftStorage.js");
 const {expandPlannerRows}=await import("./assistedPlanning.js");
 const storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)};
 const scope="qa-transfer-recovery",key=plannerDraftKey(scope,1,"all");
 const rows=[{id:"5".repeat(32),section:"transferencia",name:"QA recuperación",amount:"50.01",date:"2027-01-01",cadence:"weekly",future:true,category:"",accountId:1,toAccountId:2,source:"",sourceKey:""}];
 const doc={version:1,rows,input:"",opening:""};
 assert.ok(writePlannerDraft(key,doc,null).ok);
 const recovered=readPlannerDraft(key);
 assert.equal(recovered.error,"");assert.deepEqual(recovered.document.rows,rows,"preserve full transfer section");
 assert.ok(savePlannerTemplates(scope,rows));
 assert.deepEqual(readPlannerTemplates(scope).document.rows,rows,"preserve transfer template");
 const per=plannerPeriod({year:2027,month:1},"all");
 const expanded=expandPlannerRows(recovered.document.rows,per,[{id:1,kind:"banco"},{id:2,kind:"banco"}]);
 assert.equal(expanded.issues.size,0);assert.ok(expanded.entries.length>0);
 console.log("PASS transfer draft and local template recovery, intact section and expansion");
}
