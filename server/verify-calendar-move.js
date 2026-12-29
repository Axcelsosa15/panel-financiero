import assert from "node:assert/strict";
import {updatePlan} from "./plansJournal.js";
import {initialData} from "./initial.js";
import {seedToModel,clientApi as api} from "../src/clientStore.js";
const fail=m=>{throw Error(m);};
const original={id:1,name:"QA previsto",section:"variable",amount:100.01,dueDate:"2026-12-21",saved:17,accountId:null,category:null,paidTxnId:null,paidDate:null,sortOrder:1};
const request={dueDate:"2026-12-29",expectedDueDate:original.dueDate,expectedAmount:original.amount};
const changed=updatePlan([original],1,request,fail)[0];
assert.deepEqual({...changed,dueDate:original.dueDate,dueTime:null,notes:null}, {...original,dueTime:null,notes:null});
assert.equal(changed.dueDate,"2026-12-29");assert.equal(original.dueDate,"2026-12-21");
assert.throws(()=>updatePlan([changed],1,request,fail),/fecha del previsto cambió/);
assert.throws(()=>updatePlan([{...original,amount:110}],1,request,fail),/importe del previsto cambió/);
assert.throws(()=>updatePlan([{...original,paidTxnId:2,paidDate:"2026-12-21"}],1,request,fail),/ya fue confirmado/);
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k),get length(){return store.size;},key:i=>[...store.keys()][i]};
const model=seedToModel(initialData(new Date(2026,11,16)));model.plans=[original];
await api.importModel(model,{replace:true});const before=api.exportModel();
await api.patchPlan(1,request);const after=api.exportModel();
assert.equal(after.plans[0].dueDate,"2026-12-29");assert.deepEqual(after.txns,before.txns);assert.deepEqual(after.accounts,before.accounts);
assert.throws(()=>api.patchPlan(1,request),/fecha del previsto cambió/);assert.deepEqual(api.exportModel(),after);
console.log("PASS calendar guarded move, stale date/amount, paid plan rejected, no ledger mutation");
const {compute}=await import("./finance.js");
const {buildCalendarEvents}=await import("../src/financialMap.js");
const {calendarDueContext,calendarMoveRequest}=await import("../src/calendarMove.js");
const dueModel=seedToModel(initialData(new Date(2026,11,16)));
dueModel.debts=[{id:1,name:"QA cuota",currentBalance:500,apr:.1,minPayment:100.01,dueDay:25,sortOrder:1,plan:{repeat:true,parts:[{date:"2026-12-25",amount:100.01,note:"QA"}]}}];
const state=compute(dueModel,new Date(2026,11,16)),dueEvent=buildCalendarEvents(state).find(e=>e.kind==="due");
const ctx=calendarDueContext(state,dueEvent);assert.ok(ctx);
const dueMove=calendarMoveRequest(state,dueEvent,"2026-12-27",ctx.expected);
assert.equal(dueMove.kind,"due");assert.equal(dueMove.body.parts[0].amount,100.01);
assert.throws(()=>calendarMoveRequest(state,dueEvent,"2027-01-01",ctx.expected),/mismo ciclo/);
assert.throws(()=>calendarMoveRequest(state,dueEvent,"2026-12-27","stale"),/cambiaron/);

// A retained duplicate can make an event look uniquely editable while its
// action resolves to a different obligation. Never issue a calendar mutation
// on an ambiguous identity, even when both dates and amounts happen to match.
const {applyInstallmentChange}=await import("./installmentChanges.js");
for(const duplicateId of [1,"1","01"]){
 const ambiguous=structuredClone(dueModel);
 ambiguous.debts.push({...structuredClone(ambiguous.debts[0]),id:duplicateId,name:"Otra deuda",sortOrder:2});
 const duplicateState=compute(ambiguous,new Date(2026,11,16));
 const event=buildCalendarEvents(duplicateState).find(e=>e.kind==="due"&&e.name==="QA cuota");
 assert.ok(event);
 assert.equal(calendarDueContext(duplicateState,event),null,"ambiguous debt should not expose calendar move");
 const raw=JSON.stringify(ambiguous);
 assert.throws(()=>applyInstallmentChange(ambiguous,dueMove.body,fail,new Date(2026,11,16)),/identificación|identidad|ambigu/i);
 assert.equal(JSON.stringify(ambiguous),raw,"ambiguous operation cannot write either obligation");
}
const plannedState={plans:{rows:[original,{...original,name:"Otra cosa"}],pending:[original,{...original,name:"Otra cosa"}]}};
const plannedEvent={kind:"planned",entityId:1,date:original.dueDate,amount:original.amount};
assert.throws(()=>calendarMoveRequest(plannedState,plannedEvent,"2026-12-29"),/identidad|ambigu/i);
assert.throws(()=>calendarMoveRequest({plans:{rows:[original,{...original,id:"01",paidTxnId:99}],pending:[original]}},plannedEvent,"2026-12-29"),/identidad|ambigu/i);
assert.deepEqual(calendarMoveRequest({plans:{rows:[original],pending:[original]}},plannedEvent,"2026-12-29").body,request);
console.log("PASS calendar rejects ambiguous obligation and plan identities without any financial writes");
