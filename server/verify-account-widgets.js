import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { accountWidgets } from "../src/accountWidgets.js";
import { liquidCashToday } from "../src/paycheck.js";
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
