import assert from "node:assert/strict";
import {compute} from "./finance.js";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {senalesHoy,senalesCheque} from "../src/simple/senales.js";
import {noticeForSignal,buildNoticeCatalog,buildNoticeSnapshot,buildFinancialNoticeSnapshot,overlaySyncNotice,createNoticeStore,makeNotice} from "../src/noticeCenter.js";
import {paycheckDefaults,planPaycheck} from "../src/paycheck.js";
const today=new Date(2026,11,16,12),model=seedToModel(initialData(today));
model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:500,sortOrder:1}];
model.budgetLines=[{id:1,name:"Obligación QA",group:"fijo",monthlyAmount:600,dueDay:18,sortOrder:1}];
model.plans=[{id:1,name:"Previsto QA",section:"variable",amount:20,saved:0,dueDate:"2026-12-17",accountId:1,sortOrder:1}];
model.settings.paycheck={net:500,hourlyNet:0,essentials:0,weekly:0,floor:0};
const s=compute(model,today),plan=planPaycheck(s,{...paycheckDefaults(s),net:"500",essentials:"0",weekly:"0"});
assert.equal(s.upcoming.sum7,600);assert.equal(plan.pendingPlans.knownAmount,20);assert.ok(plan.warnings.length);
const fromHoy=state=>noticeForSignal(senalesHoy(state).find(n=>n.id==="payday"),state);
const fromCheque=state=>noticeForSignal(senalesCheque(state,{incomplete:true,floor:0}).find(n=>n.id==="payday"),state);
const fromCatalog=state=>buildNoticeCatalog(state).find(n=>n.id==="signal:payday");
const a=fromHoy(s),b=fromCheque(s),c=fromCatalog(s);console.log("revisions",a?.revision,b?.revision,c?.revision,a?.detail,b?.detail);assert.equal(a.revision,b.revision);assert.equal(b.revision,c.revision);assert.equal(a.level,"warn");assert.match(a.detail,/Datos incompletos/);
const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
const store=createNoticeStore({local:memory(),session:memory(),scope:"payday-QA"});assert.equal(store.hide(b,"day"),true);assert.equal(store.visibility(c).hidden,true);store.reconcile([c]);assert.equal(store.visibility(a).hidden,true);
for(const patch of [{amount:20.01},{id:2},{dueDate:"2026-12-18"},{amount:null}]){const changed=structuredClone(model);Object.assign(changed.plans[0],patch);const n=fromCatalog(compute(changed,today));assert.notEqual(n.revision,c.revision);assert.equal(store.visibility(n).hidden,false);}
// The alert is based on recorded seven-day obligations, not on private drafts
// or on manually pending plans outside the fixed horizon.
for(const patch of [{dueDate:"2026-12-24"},{section:"ingreso"},{dueDate:null}]){const changed=structuredClone(model);Object.assign(changed.plans[0],patch);const state=compute(changed,today);assert.doesNotMatch(fromCatalog(state).detail,/Datos incompletos/);assert.equal(fromHoy(state).revision,fromCheque(state).revision);}
const edge=structuredClone(model);edge.plans[0].dueDate="2026-12-23";assert.match(fromCatalog(compute(edge,today)).detail,/Datos incompletos/);
const critical=makeNotice({id:"critical",title:"QA",level:"critical",policy:"never",evidence:1});assert.equal(store.hide(critical,"day"),false);
// Use the actual financial model: fixing an overdue pressure makes the
// signal explicitly healthy, and restoring the original inputs must not
// resurrect the original pause. A partial state must not claim resolution.
const resolvedModel=structuredClone(model);resolvedModel.budgetLines[0].monthlyAmount=10;resolvedModel.plans=[];
const resolvedSnapshot=buildNoticeSnapshot(compute(resolvedModel,today));
assert.ok(resolvedSnapshot.resolvedIds.has("signal:payday"));
assert.ok(!resolvedSnapshot.notices.some(n=>n.id==="signal:payday"));
store.reconcile(resolvedSnapshot.notices,resolvedSnapshot.resolvedIds);
assert.equal(store.visibility(c).hidden,false);
const partial=buildNoticeSnapshot({today:s.today,accounts:{withoutAccount:0}});
assert.equal(partial.resolvedIds.size,0,"partial state is never evidence of resolution");
// Connectivity is a lightweight overlay independent of immutable financial
// snapshots. New state payloads must still rebuild evidence, and critical
// sync statuses must appear/disappear immediately without stale notices.
const deepFreeze=value=>{if(value&&typeof value==="object"&&!Object.isFrozen(value)){Object.freeze(value);Object.values(value).forEach(deepFreeze);}return value;};
const frozen=deepFreeze(structuredClone(s)),financial=buildFinancialNoticeSnapshot(frozen);
for(const [status,bankReview] of [["ok",false],["syncing",false],["offline",false],["error",false],["choose",false],["ok",true],["ok",false]]){
 const overlay=overlaySyncNotice(financial,status,bankReview);
 assert.equal(overlay.resolvedIds,financial.resolvedIds);
 const expectedBlocked=bankReview||status==="error"||status==="choose";
 const blocked=overlay.notices.find(n=>n.id==="sync:blocked");
 assert.equal(Boolean(blocked),expectedBlocked);
 if(blocked){assert.equal(blocked.level,"critical");assert.equal(blocked.policy,"never");assert.equal(store.hide(blocked,"day"),false);}
 else assert.equal(overlay.notices,financial.notices,"neutral stamps reuse financial notice array");
 assert.deepEqual(overlay.notices.filter(n=>n.id!=="sync:blocked"),financial.notices);
 assert.deepEqual(overlay,buildNoticeSnapshot(frozen,{state:status,bankReview}));
}
assert.deepEqual(buildNoticeSnapshot(null,{state:"error"}).notices,[]);
const changedModel=structuredClone(model);changedModel.plans[0].amount=20.01;
const changedSnapshot=buildFinancialNoticeSnapshot(deepFreeze(compute(changedModel,today)));
assert.notEqual(changedSnapshot.notices.find(n=>n.id==="signal:payday").revision,financial.notices.find(n=>n.id==="signal:payday").revision);
assert.ok(buildFinancialNoticeSnapshot(deepFreeze(compute(resolvedModel,today))).resolvedIds.has("signal:payday"));
console.log("PASS canonical shared payday revision, exact cent/new ID/date/unknown changes visible, critical protection");
