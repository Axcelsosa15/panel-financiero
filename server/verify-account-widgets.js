import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { accountWidgets } from "../src/accountWidgets.js";
import { accountActivityDetails } from "../src/accountActivityDetails.js";
import { buildCalendarEvents } from "../src/financialMap.js";
import { buildBankFlow } from "../src/bankFlow.js";
import { selectedTransferAccount } from "../src/cuentasStats.js";
import { gastoCashProjection } from "../src/simple/gastoLiquidity.js";
import { paycheckDefaults, planPaycheck, liquidCashToday } from "../src/paycheck.js";
const today = new Date(2026,11,24);
const day = d => "2026-12-"+String(d).padStart(2,"0");
const acc = (id,name,kind,openingBalance) => ({id,name,kind,openingBalance,sortOrder:id});
const txn=(id,section,name,amount,date,accountId,extra={})=>({id,monthId:1,week:3,section,name,amount,date,accountId,sortOrder:id,...extra});
const fixture = () => {
 const model=seedToModel(initialData(today));
 model.months=[{id:1,year:2026,month:12,label:"Dic 2026",kind:"plan",sortOrder:1}];
 model.accounts=[
 acc(1,"Banco QA","banco",100.01),acc(2,"Efectivo QA","efectivo",10.02),
 acc(3,"Tarjeta QA","tarjeta",30.04),acc(4,"Otro QA","otro",250.33),
 ];
 model.txns=[
 txn(1,"ingreso","Nómina QA",25.03,day(24),1),
 txn(2,"variable","Comida QA",10.02,day(18),1),
 txn(3,"variable","Compra tarjeta QA",9.03,day(22),3),
 txn(4,"transferencia","Transferencia QA",5.01,day(20),1,{transferGroupId:1,transferLeg:"out"}),
 txn(5,"transferencia","Transferencia QA",5.01,day(20),2,{transferGroupId:1,transferLeg:"in"}),
 txn(6,"ingreso","Depósito futuro QA",50.08,day(25),1),
 txn(7,"variable","Gasto futuro QA",6.05,day(25),1),
 txn(8,"transferencia","Pago tarjeta futuro QA",7.07,day(26),1,{transferGroupId:2,transferLeg:"out"}),
 txn(9,"transferencia","Pago tarjeta futuro QA",7.07,day(26),3,{transferGroupId:2,transferLeg:"in"}),
 ];
 return model;
};
function result(model) {
 const state=compute(model,today);
 const snapshot=JSON.stringify(state);
 const out=accountWidgets(state);
 assert.equal(JSON.stringify(state),snapshot,"Widget selectors never mutate financial state");
 return {state,...out};
}
{
 const {state,cash,distribution,cards,activity,alerts}=result(fixture());
 assert.equal(cash.amount,125.04);
 assert.equal(cash.registered,Number(liquidCashToday(state)));
 assert.equal(cash.count,2);assert.equal(cash.provisional,false);
 assert.deepEqual(distribution.map(({kind,count,registered})=>({kind,count,registered})),[
  {kind:"efectivo",count:1,registered:15.03},{kind:"banco",count:1,registered:146.97},{kind:"otro",count:1,registered:250.33}]);
 assert.equal(cards.count,1);assert.equal(cards.registered,32);
 assert.equal(cards.provisional,false);assert.ok(distribution.every(x=>x.percentage>0&&x.percentage<100));
 assert.ok(Math.abs(distribution.reduce((n,x)=>n+x.percentage,0)-100)<1e-8);
 assert.equal(activity.from,day(18));assert.equal(activity.to,day(24));
 assert.equal(activity.income,25.03);assert.equal(activity.expense,19.05);assert.equal(activity.net,5.98);assert.equal(activity.count,3);
 assert.equal(activity.unknownAmountCount,0);assert.equal(activity.duplicateCount,0);assert.equal(activity.provisional,false);
 assert.ok(alerts.some(x=>x.id==="futureIncome"&&x.count===1));
 assert.ok(!alerts.some(x=>x.id==="transfers"),"Complete transfer pairs must not be flagged");
}
{
 const m=fixture();m.accounts[0].openingBalance=null;
 const {cash,distribution,alerts}=result(m);
 assert.equal(cash.amount,null);assert.equal(cash.registered,25.03);
 assert.equal(cash.provisional,true);assert.ok(cash.reasons.some(r=>r.includes("Saldo inicial")));
 assert.ok(distribution.every(d=>d.percentage===null));assert.ok(alerts.some(a=>a.id==="opening"&&a.href==="#/cuentas#cuenta-1"));
}
{
 const m=fixture();
 m.txns.push(txn(10,"variable","Sin cuenta QA",7.05,day(23),null),
  txn(11,"ingreso","Sin cuenta ingreso QA",3.07,day(20),null),
  txn(12,"variable","Importe ausente QA",null,day(20),1),
  txn(13,"variable","Fecha ausente QA",2.04,null,1),
  txn(14,"variable","Comida QA",10.02,day(18),1));
 const {cash,activity,alerts,distribution}=result(m);
 assert.equal(cash.amount,null);assert.equal(cash.provisional,true);
 assert.equal(activity.unassignedCount,2);assert.equal(activity.unassignedAmount,10.12);
 assert.equal(activity.unknownAmountCount,1);assert.equal(activity.undatedCount,1);assert.equal(activity.duplicateCount,2);
 assert.equal(activity.expense,36.12);assert.equal(activity.income,28.10);assert.equal(activity.provisional,true);
 assert.ok(distribution.every(d=>d.percentage===null));
 for(const id of ["unassigned","undated","unknownAmount","duplicates"]) assert.ok(alerts.find(a=>a.id===id),id);
}
{
 const m=fixture();m.accounts[0].openingBalance=-1000;
 const {cash,distribution,alerts}=result(m);
 assert.ok(cash.amount<0);assert.equal(cash.provisional,false);
 assert.ok(distribution.every(d=>d.percentage===null),"Negative account balances cannot produce misleading shares");
 assert.ok(alerts.find(a=>a.id==="negative"));
}
{
 const m=fixture();m.accounts=[];m.txns=[];
 const {cash,cards,activity,distribution,alerts}=result(m);
 assert.equal(cash.amount,null);assert.equal(cash.registered,null);assert.equal(cash.count,0);assert.equal(cash.provisional,true);
 assert.deepEqual(distribution,[]);assert.equal(cards.count,0);assert.equal(cards.registered,null);
 assert.equal(activity.count,0);assert.equal(activity.income,0);assert.equal(activity.expense,0);
 assert.ok(!alerts.some(a=>a.level==="ok"));
}
{
 const m=fixture();m.accounts=[acc(3,"Tarjeta QA","tarjeta",0),acc(4,"Otro QA","otro",100)];m.txns=[];
 const {cash,distribution,cards}=result(m);
 assert.equal(cash.amount,null);assert.equal(cash.registered,null);assert.equal(distribution[0].percentage,100);assert.equal(cards.registered,0);
}
{
 const m=fixture();m.accounts=[acc(1,"Banco QA","banco",0)];m.txns=[];
 const {cash,distribution}=result(m);
 assert.equal(cash.amount,0);assert.equal(cash.provisional,false);assert.equal(distribution[0].percentage,null);
}
{
 const m=fixture();m.txns=m.txns.filter(t=>t.id!==5);
 const {cash,alerts}=result(m);
 assert.equal(cash.amount,null);assert.ok(cash.reasons.includes("Transferencias por revisar"));
 assert.ok(alerts.some(a=>a.id==="transfers"&&a.count===1));
}
console.log("PASS account widgets: cash today, future ledger/transfer effects, signed balances, exact cents, data gaps, reconciliation, no data");


// One shared definition of a verified transfer across Cuentas, its detail,
// Mapa financiero/bancario and the Cheque warning. Never rewrite original
// records or pretend an equal malformed pair is a confirmed balance.
{
 const make=()=>{
  const m=fixture();m.accounts=m.accounts.slice(0,2);m.accounts[0].openingBalance=100;m.accounts[1].openingBalance=50;
  m.txns=[txn(1,"transferencia","QA",7.25,day(24),1,{transferGroupId:1,transferLeg:"out"}),txn(2,"transferencia","QA",7.25,day(24),2,{transferGroupId:1,transferLeg:"in"})];
  return m;
 };
 const views=m=>{
  const before=JSON.stringify(m),state=compute(m,today),w=accountWidgets(state),a=accountActivityDetails(state),calendar=buildCalendarEvents(state).filter(e=>e.source==="transfer");
  const bank=buildBankFlow(state,{}, {from:day(18),to:day(24)});
  const check=planPaycheck(state,{...paycheckDefaults(state),payday:""});
  assert.equal(JSON.stringify(m),before,"all selectors are read-only");
  return {w,a,calendar,bank,check};
 };
 const good=views(make());
 assert.equal(good.w.cash.amount,150);assert.ok(!good.w.alerts.some(x=>x.id==="transfers"));
 assert.equal(good.a.totals.transfers.amount,7.25);assert.equal(good.a.rows[0].complete,true);
 assert.equal(good.calendar[0].complete,true);assert.equal(good.bank.edges[0].cents,725);
 assert.ok(!good.check.warnings.some(x=>/transferencias? por revisar/.test(x)));
 const cases=[
  ["zero",m=>m.txns.forEach(t=>t.amount=0)],
  ["negative",m=>m.txns.forEach(t=>t.amount=-7.25)],
  ["subcent",m=>m.txns.forEach(t=>t.amount=1.005)],
  ["duplicate id",m=>m.txns[1].id=1],
  ["other row duplicates identity",m=>m.txns.push(txn(1,"variable","Gasto QA",1,day(24),1))],
  ["non-numeric group",m=>m.txns.forEach(t=>t.transferGroupId="x")],
  ["string group",m=>m.txns.forEach(t=>t.transferGroupId="1")],
  ["missing leg",m=>m.txns.pop()],
  ["same account",m=>m.txns[1].accountId=1],
  ["ambiguous account",m=>m.accounts.push(acc(1,"Banco duplicado","banco",40))],
  ["typed mismatch",m=>m.txns[1].accountId="2"],
  ["out leg declares ordinary expense",m=>m.txns[0].section="variable"],
  ["in leg declares ordinary income",m=>m.txns[1].section="ingreso"],
  ["both ordinary sections conflict with transfer evidence",m=>{m.txns[0].section="fijo";m.txns[1].section="ingreso";}],
  ["mixed group",m=>m.txns.push({...m.txns[0],id:3,transferGroupId:"1"},{...m.txns[1],id:4,transferGroupId:"1"})],
 ];
 for(const [label,corrupt] of cases){
  const m=make();corrupt(m);const v=views(m);
  assert.equal(v.w.cash.amount,null,label);assert.equal(v.w.cash.provisional,true,label);
  assert.ok(v.w.alerts.some(x=>x.id==="transfers"),label);
  assert.ok(v.w.distribution.every(x=>x.percentage===null),label);
  assert.equal(v.a.totals.transfers.knownCount,0,label);assert.equal(v.a.totals.transfers.amount,0,label);
  assert.ok(v.a.rows.filter(x=>x.source==="transfer").every(x=>!x.complete&&x.amount===null),label);
  assert.ok(v.calendar.length&&v.calendar.every(x=>!x.complete&&x.amount===null),label);
  assert.equal(v.bank.edges.length,0,label);assert.ok(v.check.warnings.some(x=>/transferencias? por revisar/.test(x)),label);
 }
 // Explicitly verify the safe-to-spend effect for a future $80 debit.
 const m=make();m.accounts[1].openingBalance=0;m.budgetLines=[];m.debts=[];m.plans=[];
 m.txns.forEach(t=>{t.amount=80;t.date=day(25);});
 const pay=()=>{const state=compute(m,today);return planPaycheck(state,{...paycheckDefaults(state),payday:day(26),net:"0",essentials:"0",weekly:"0",floor:"0",extra:"0"});};
 assert.equal(pay().available,100,"verified internal transfer conserves margin");
 m.txns[1].section="ingreso";
 const result=pay();
 assert.equal(result.available,20,"do not credit contradictory $80 inbound leg");
 assert.equal(result.due,80);
 assert.ok(result.warnings.some(w=>w.includes("sin acreditar entradas sin verificar")));
 console.log("PASS 15 malformed transfer types vs verified $7.25, four consistent read-only surfaces plus Cheque warning");
}

// The weekly summary and its detail must not claim different subtotals for
// malformed retained rows. Neither may select an account by ambiguous ID.
{
 const state=compute(fixture(),today),month=state.ledger[0];
 const add=(id,name,amount,accountId=1)=>txn(id,"variable",name,amount,day(24),accountId);
 month.transactions.push(add(201,"Texto no numérico QA","0x10"),add(202,"Fracción de centavo QA",1.005),add(203,"Booleano QA",true),add(204,"Reversión inválida QA",-0.01),add(205,"Cero conocido QA",0),add(206,"ID repetido A QA",2.03),add(206,"ID repetido B QA",4.05),add(207,"Referencia ambigua QA",3.05,"1"),add("legacy-id","ID no numérico QA",9.99),add(0,"ID cero QA",8.88));
 const before=JSON.stringify(state),w=accountWidgets(state);
 const details=accountActivityDetails(state);
 assert.equal(w.activity.expense,details.totals.ledger.expense,"weekly summary must equal the known subtotal of its detailed rows");
 assert.equal(w.activity.knownCount,details.totals.ledger.knownCount);
 assert.equal(w.activity.unknownAmountCount,details.totals.ledger.unknownCount);
 assert.equal(w.activity.duplicateCount,details.duplicateCount);
 assert.equal(w.activity.unassignedCount,details.unassignedCount);
 assert.equal(w.activity.expense,22.10);
 for(const id of ["legacy-id",0]) {
  const row=details.rows.find(r=>r.entityId===id);
  assert.ok(row && row.amount===null && row.possibleDuplicate && row.href==="#/detalle", "invalid IDs remain visible without an ambiguous deep link");
 }
 assert.equal(w.activity.provisional,true);
 assert.equal(w.cash.amount,null);
 assert.ok(w.alerts.some(a=>a.id==="duplicateTxnIds"));
 assert.equal(JSON.stringify(state),before);
}
{
 const state=compute(fixture(),today);
 state.accounts.rows.push({...state.accounts.rows[0],id:"1",name:"Identidad repetida QA"});
 const w=accountWidgets(state);
 assert.equal(w.cash.amount,null,"ambiguous account aliases cannot certify cash");
 assert.ok(w.distribution.every(d=>d.percentage===null));
 assert.ok(w.alerts.some(a=>a.id==="ambiguousAccountIds"));
 assert.ok(w.activity.unassignedCount>0);
}

for(const invalid of [{},[null,{pending:true,ids:null}]]){
 const state=compute(fixture(),today);state.planConfirmationConflicts=invalid;
 assert.equal(accountWidgets(state).activity.expense,19.05);
}

// Numeric-looking legacy account aliases contaminate the canonical account
// for both the weekly summary and its detailed/filterable activity.
for(const alias of ["1","01","1e0"," 1"]){
 const state=compute(fixture(),today);
 state.accounts.rows.push({...state.accounts.rows[0],id:alias,name:"Alias cuenta QA"});
 const before=JSON.stringify(state),summary=accountWidgets(state),detail=accountActivityDetails(state),unassigned=accountActivityDetails(state,{accountId:"unassigned"}),selected=accountActivityDetails(state,{accountId:"1"});
 assert.equal(summary.activity.unassignedCount,detail.rows.filter(r=>r.source==="ledger"&&r.unassigned).length,"same canonical account resolution");
 assert.deepEqual(unassigned.rows.filter(r=>r.source==="ledger").map(r=>r.entityId).sort(),[1,2]);
 assert.ok(detail.provisional&&detail.ambiguousAccountCount>0);
 assert.ok(selected.invalidAccount&&selected.rows.length===0,"cannot select a contaminated canonical account");
 assert.equal(JSON.stringify(state),before);
}

// Same amount/date/text on two accounts becomes a review candidate when one
// account's canonical identity is contaminated. Both views must flag it.
{
 const model=fixture();model.txns=[txn(71,"variable","Coincidencia QA",10.01,day(24),1),txn(72,"variable","Coincidencia QA",10.01,day(24),2)];
 const state=compute(model,today);state.accounts.rows.push({...state.accounts.rows[0],id:"01",name:"Alias banco QA"});
 const before=JSON.stringify(state),summary=accountWidgets(state),detail=accountActivityDetails(state);
 assert.equal(summary.activity.duplicateCount,detail.duplicateCount);
 assert.equal(summary.activity.duplicateCount,2);
 assert.ok(summary.alerts.some(a=>a.id==="duplicates"));
 assert.ok(detail.rows.every(r=>r.possibleDuplicate));
 assert.equal(summary.activity.expense,20.02,"both original amounts remain");
 assert.equal(detail.totals.ledger.expense,20.02);
 assert.equal(JSON.stringify(state),before);
}

// Same immutable creation identity may have received different numeric IDs
// and names on two devices. Preserve registered cash but withhold certainty.
{
 const m=fixture(),op="000000000000000000000000000000a1";
 m.accounts=[{...acc(1,"Banco QA","banco",100.01),creationId:op},{...acc(2,"Cambio de nombre QA","banco",10.01),creationId:op},{...acc(3,"Independiente QA","efectivo",50),creationId:"000000000000000000000000000000a2"}];
 m.txns=[txn(1,"transferencia","Salida QA",.01,day(24),1,{transferGroupId:1,transferLeg:"out"}),txn(2,"transferencia","Entrada QA",.01,day(24),2,{transferGroupId:1,transferLeg:"in"})];
 const state=compute(m,today),before=JSON.stringify(state),widgets=accountWidgets(state);
 assert.equal(widgets.cash.registered,160.02);
 assert.equal(widgets.cash.amount,null,"ambiguous account creation identity cannot certify money");
 assert.equal(state.transfers[0].complete,false);
 const calendar=buildCalendarEvents(state).filter(e=>e.source==="transfer");assert.ok(calendar.length&&calendar.every(e=>!e.complete&&e.amount===null),"shared calendar transfer evidence respects derived account identity");
 assert.ok(accountActivityDetails(state,{accountId:1}).invalidAccount);
 assert.ok(accountActivityDetails(state,{accountId:2}).invalidAccount);
 assert.equal(accountActivityDetails(state,{accountId:3}).invalidAccount,false);
 const bank=buildBankFlow(state,{version:1,institutions:[],assignments:[],cards:[]},{from:day(1),to:day(24)});
 assert.equal(bank.accounts.find(a=>a.id===1).balanceKnown,false);
 assert.equal(bank.accounts.find(a=>a.id===2).balanceKnown,false);
 assert.equal(bank.accounts.find(a=>a.id===3).balanceKnown,true);
 assert.equal(selectedTransferAccount(state.accounts.rows,"1"),null);assert.equal(selectedTransferAccount(state.accounts.rows,"2"),null);
 assert.equal(selectedTransferAccount(state.accounts.rows,"3").id,3);
 assert.equal(gastoCashProjection(state,"1").rows,null);
 assert.ok(state.accounts.rows[0].identityUncertain&&!Object.hasOwn(state.accounts.rows[0],"creationId"),"derive flag without exposing raw identity");
 assert.equal(JSON.stringify(state),before);
 m.accounts[1].creationId="000000000000000000000000000000a3";
 const clean=compute(m,today);
 assert.equal(accountWidgets(clean).cash.amount,160.02);assert.equal(clean.transfers[0].complete,true);
 assert.equal(selectedTransferAccount(clean.accounts.rows,"1").id,1);
 console.log("PASS immutable account identity ambiguous, raw cents retained, independent account confirmed");
}
