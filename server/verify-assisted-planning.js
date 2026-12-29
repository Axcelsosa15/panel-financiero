import assert from "node:assert/strict";
import {compute} from "./finance.js";
import { addAssistedPlans, applyAssistedBatch, amountCents, blankPlannerRow, configuredPlannerRows, expandPlannerRows, linkAssistedExisting, parsePlannerText, plannerMatches, plannerMatchProof, plannerPeriod, plannerSummary, plannerTrajectory } from "./assistedPlanning.js";
let n=1;const id=()=>String(n++).padStart(32,"0");
const jan={year:2027,month:1},period=plannerPeriod(jan);
const rows=parsePlannerText("Cobro 600 cada viernes, renta 900 el día 1 y gasolina 40 por semana",period,id);
assert.equal(rows.length,3);assert.equal(rows[0].section,"ingreso");assert.equal(rows[0].date,"2027-01-01");assert.equal(rows[1].date,"2027-01-01");assert.equal(rows[2].date,"");
const first=expandPlannerRows(rows,period);assert.equal(first.entries.length,6);assert.equal(first.issues.size,1);
assert.deepEqual(first.entries.filter(e=>e.section==="ingreso").map(e=>e.dueDate),["2027-01-01","2027-01-08","2027-01-15","2027-01-22","2027-01-29"]);
assert.deepEqual(plannerSummary(first.entries),{incoming:3000,outgoing:900,unassigned:2100});
rows[2].date="2027-01-07";const full=expandPlannerRows(rows,period);assert.equal(full.entries.length,10);assert.equal(full.issues.size,0);
assert.deepEqual(plannerSummary(full.entries),{incoming:3000,outgoing:1060,unassigned:1940});
assert.equal(new Set(full.entries.map(e=>e.creationId)).size,10);
assert.equal(expandPlannerRows(rows,plannerPeriod(jan,4)).entries.filter(e=>e.section==="ingreso").length,2);
const decimal=parsePlannerText("Comida 1,234.56 el día 2; gasolina 1,50 el día 3",period,id);assert.equal(amountCents(decimal[0].amount),123456);assert.equal(amountCents(decimal[1].amount),150);
const bad=[{...blankPlannerRow("variable",id()),name:"QA",amount:"1e3",date:"2027-01-02"},{...blankPlannerRow("variable",id()),name:"QA2",amount:"0.001",date:"2027-01-02"},{...blankPlannerRow("variable",id()),name:"QA3",amount:"0",date:"2027-01-32"}];
assert.equal(expandPlannerRows(bad,period).issues.size,3);
const future=[{...blankPlannerRow("fijo",id()),name:"Mensual",amount:"10.01",date:"2026-12-31",cadence:"monthly",future:true}];
const feb=plannerPeriod({year:2027,month:2});assert.equal(expandPlannerRows(future,feb).entries[0].dueDate,"2027-02-28");
assert.equal(expandPlannerRows(future,plannerPeriod({year:2028,month:2})).entries[0].dueDate,"2028-02-29");
assert.equal(plannerPeriod(jan,4).to,"2027-01-31");
const original=[];
let plans=addAssistedPlans(original,full.entries);
assert.equal(original.length,0);assert.equal(plans.length,10);assert.ok(plans.every(p=>p.paidTxnId==null));
assert.deepEqual(addAssistedPlans(plans,full.entries),plans);
assert.throws(()=>addAssistedPlans(plans,[{...full.entries[0],amount:999}]),/ya fue guardada/);
assert.throws(()=>addAssistedPlans(original,[full.entries[0],{...full.entries[1],amount:0.001}]),/no válida/);
assert.equal(original.length,0);
const same={...rows[1],id:id()},sameEntries=expandPlannerRows([rows[1],same],period).entries;
assert.equal(addAssistedPlans([],sameEntries).length,2,"independent identical rows survive");
assert.equal(plannerMatches(sameEntries,{storedPlans:[],ledger:[]}).size,2);
const proof=plannerMatchProof(sameEntries,{storedPlans:[],ledger:[]});
assert.equal(plannerMatchProof(sameEntries,{storedPlans:addAssistedPlans([],sameEntries),ledger:[]}),proof,"lost acknowledgement preserves duplicate proof for same batch");
assert.notEqual(plannerMatchProof(sameEntries,{storedPlans:[{...sameEntries[0],creationId:id(),id:9}],ledger:[]}),proof,"new external candidate forces re-review");
const known=[{creationId:"a",name:"Compra flexible",section:"variable",amount:180,dueDate:"2027-01-07"},
 {creationId:"b",name:"Cobro",section:"ingreso",amount:380,dueDate:"2027-01-08"}];
let trajectory=plannerTrajectory(known,period,"100");assert.equal(trajectory.first.date,"2027-01-07");assert.equal(trajectory.first.shortfall,80);assert.equal(trajectory.closing,300);
trajectory=plannerTrajectory(known.map(e=>e.creationId==="a"?{...e,dueDate:"2027-01-08"}:e),period,"100");
// Unknown intraday order remains conservative: same-day outflows before payday.
assert.equal(trajectory.first.date,"2027-01-08");assert.equal(trajectory.first.shortfall,80);assert.equal(trajectory.closing,300);
trajectory=plannerTrajectory(known.map(e=>e.creationId==="a"?{...e,dueDate:"2027-01-08",scenarioAfterIncome:true}:e),period,"100");assert.equal(trajectory.first,null);assert.equal(trajectory.minimum,100);assert.equal(trajectory.closing,300);
trajectory=plannerTrajectory(known.map(e=>e.creationId==="a"?{...e,dueDate:"2027-01-09"}:e),period,"100");assert.equal(trajectory.first,null);assert.equal(trajectory.minimum,100);assert.equal(trajectory.closing,300);
assert.equal(plannerTrajectory(known,period,"").closing,null);
assert.equal(plannerTrajectory([],period,"0").closing,0);
assert.equal(plannerTrajectory(known,period,"100",{uncertain:1}).uncertain,1);
const pending=plans.find(p=>p.name==="renta");
const actual={id:91,section:"fijo",name:"renta",date:pending.dueDate,amount:pending.amount,paid:1,accountId:null};
assert.throws(()=>linkAssistedExisting(plans,[{...actual,amount:100}],pending.id,91),/no coinciden/);
assert.throws(()=>linkAssistedExisting(plans,[{...actual,paid:0}],pending.id,91),/no coinciden/);
assert.throws(()=>linkAssistedExisting(plans,[actual,{...actual,id:"91"}],pending.id,91),/Identidad/);
const linked=linkAssistedExisting(plans,[actual],pending.id,91);
assert.equal(linked.find(p=>p.id===pending.id).paidTxnId,91);assert.deepEqual(linkAssistedExisting(linked,[actual],pending.id,91),linked);
assert.equal(plans.find(p=>p.id===pending.id).paidTxnId,null);
const rule={id:1,creationId:"a".repeat(32),kind:"recurring",cadence:"weekly",name:"Cobro recurrente",section:"ingreso",amount:200,startDate:"2027-01-01",active:true};
let suggestion=configuredPlannerRows({recurring:[rule],ledger:[],recurringDrafts:[]},period,id);
assert.equal(suggestion.length,5);assert.equal(new Set(suggestion.map(r=>r.id)).size,5);
const recurringPlans=addAssistedPlans([],expandPlannerRows(suggestion,period).entries);
assert.equal(configuredPlannerRows({recurring:[rule],ledger:[],storedPlans:recurringPlans},period,id).length,0);
assert.equal(configuredPlannerRows({recurring:[rule],ledger:[],recurringDrafts:[{recurringId:1,status:"confirmed",date:"2027-01-01"}]},period,id).length,4);
console.log("OK assisted planning — five-Friday month, exact cents, partial input, date rollover, scenario, idempotent operations, independent coincidences, explicit full link");

// Concurrent edits must invalidate a previously reviewed coincidence even
// when nominal plan amount/date and the actual movement list remain unchanged.
{
 const draft={creationId:"b".repeat(32),section:"variable",name:"QA reserva",dueDate:"2027-01-05",amount:100,accountId:1};
 const candidate={...draft,creationId:"c".repeat(32),id:1,saved:0,paidTxnId:null,paidDate:null};
 const state=p=>({storedPlans:[p],settings:{},accounts:[{id:1,name:"QA",kind:"banco"}],ledger:[]});
 const proof=plannerMatchProof([draft],state(candidate));
 const changed={...candidate,saved:40};
 assert.notEqual(plannerMatchProof([draft],state(changed)),proof,"reserve changes require review");
 const model={accounts:state(candidate).accounts,plans:[changed],settings:{},txns:[]};
 const before=structuredClone(model);
 assert.throws(()=>applyAssistedBatch(model,[draft],proof),/coincidencias.*cambiaron/);
 assert.deepEqual(model,before,"rejection leaves model unchanged");
 const nextProof=plannerMatchProof([draft],state(changed));
 assert.equal(applyAssistedBatch(model,[draft],nextProof).length,2,"re-reviewed independent plan may be accepted");
 const event={txnId:2,txnCreationId:"d".repeat(32),cents:4000,date:"2027-01-04",section:"variable",accountId:1,name:"QA reserva",notes:"",paid:1,reviewedRemaining:10000,acceptExcess:false};
 const linked={...candidate,partialLinks:{["e".repeat(32)]:event}};
 const withEvidence=plannerMatchProof([draft],state(linked));
 assert.notEqual(withEvidence,proof,"new partial evidence requires review");
 assert.notEqual(plannerMatchProof([draft],state({...linked,partialLinks:{["e".repeat(32)]:{...event,revoked:true}}})),withEvidence,"revocation requires review");
 const reversed=Object.fromEntries(Object.entries(event).reverse());
 assert.equal(plannerMatchProof([draft],state({...linked,partialLinks:{["e".repeat(32)]:reversed}})),withEvidence,"property order alone is not a financial change");
 assert.notEqual(plannerMatchProof([draft],state({...candidate,paidDate:"2027-01-05"})),proof,"payment evidence date requires review");
 assert.notEqual(plannerMatchProof([draft],state({...candidate,investmentGoalId:2})),proof,"changed goal attribution requires review");
 const actual={id:2,creationId:event.txnCreationId,section:event.section,name:event.name,notes:event.notes,date:event.date,amount:40,accountId:1,paid:1};
 const actualState=txn=>({...state(linked),ledger:[{transactions:txn?[txn]:[]}]});
 const reviewed=plannerMatchProof([draft],actualState(actual));
 assert.notEqual(plannerMatchProof([draft],actualState({...actual,amount:40.01})),reviewed,"off-date linked actual changes require review");
 assert.notEqual(plannerMatchProof([draft],actualState(null)),reviewed,"excluded or missing actual requires review");
 const household={household:{id:1,name:"QA"},settings:{monthChoice:"AUTO",strategy:"Avalancha",windowDays:30},categories:[],debts:[],budgetLines:[],months:[{id:1,year:2027,month:1,label:"Ene-2027",kind:"plan"}],accounts:state(candidate).accounts,propEvals:[],investmentAccounts:[],investments:[],investmentGoals:[],savings:[],manualPayments:[],txns:[{...actual,monthId:1,week:1}],plans:[linked]};
 const computed={...compute(household,"2027-01-05"),storedPlans:household.plans,settings:household.settings};
 const uiProof=plannerMatchProof([draft],computed);
 assert.equal(uiProof,plannerMatchProof([draft],actualState({...actual,monthId:1,week:1})),"projected and raw review proof agree");
 assert.equal(applyAssistedBatch(household,[draft],uiProof).length,2,"the actual UI proof permits reviewed commit");

 const other={...linked,id:3,creationId:"f".repeat(32),name:"QA otra",dueDate:"2027-01-07"};
 const rawActual={...actual,monthId:1,week:1};
 const duplicate={...rawActual,id:3,date:"2027-01-02",name:"QA no coincidente"};
 for(const [label,plans,txns] of [
   ["legacy transfer classification",[linked],[{...rawActual,transfer_group_id:"qa"}]],
   ["duplicate creation identity",[linked],[rawActual,duplicate]],
   ["competing off-date claim",[linked,other],[rawActual]],
 ]){
   const changedModel={...household,plans,txns};
   const projection={...compute(changedModel,"2027-01-05"),storedPlans:plans,settings:changedModel.settings};
   const freshProof=plannerMatchProof([draft],projection);
   assert.notEqual(freshProof,uiProof,label+" invalidates the review");
   const unchanged=structuredClone(changedModel);
   assert.throws(()=>applyAssistedBatch(changedModel,[draft],uiProof),/coincidencias.*cambiaron/,label+" rejects stale confirmation");
   assert.deepEqual(changedModel,unchanged,label+" preserves all data");
   assert.equal(applyAssistedBatch(changedModel,[draft],freshProof).length,plans.length+1,label+" UI and write proof agree");
 }
 const independent={...duplicate,creationId:"a".repeat(32)};
 const unchangedModel={...household,txns:[rawActual,independent],plans:[linked]};
 assert.equal(plannerMatchProof([draft],{...compute(unchangedModel,"2027-01-05"),storedPlans:unchangedModel.plans,settings:unchangedModel.settings}),uiProof,"unrelated movement does not invalidate review");



 console.log("PASS assisted review fence: saved amount, partial evidence, revocation, canonical order, paid date, goal and atomic rejection");
}
