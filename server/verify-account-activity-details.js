import assert from "node:assert/strict";
import {compute} from "./finance.js";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {accountActivityDetails} from "../src/accountActivityDetails.js";
const today=new Date(2027,0,3);
const fixture=()=>{
 const m=seedToModel(initialData(today));
 m.months=[{id:1,year:2026,month:12,label:"Dic 2026",kind:"history",sortOrder:1},{id:2,year:2027,month:1,label:"Ene 2027",kind:"plan",sortOrder:2}];
 m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1},{id:2,name:"Efectivo QA",kind:"efectivo",openingBalance:20,sortOrder:2},{id:3,name:"Tarjeta QA",kind:"tarjeta",openingBalance:0,sortOrder:3}];
 const t=(id,section,name,amount,date,accountId,other={})=>({id,monthId:date?.startsWith("2026-")?1:2,section,name,amount,date,accountId,week:1,sortOrder:id,...other});
 m.txns=[
  t(1,"ingreso","Fuera de ventana",999,"2026-12-27",1),
  t(2,"ingreso","Inicio exacto",100.01,"2026-12-28",1),
  t(3,"variable","Comida hoy",10.02,"2027-01-03",2),
  t(4,"variable","Gas repetido",3.03,"2027-01-02",1),
  t(5,"variable","Gas repetido",3.03,"2027-01-02",1),
  t(6,"variable","Compra tarjeta",7.04,"2027-01-02",3),
  t(7,"ingreso","Sin cuenta",1.05,"2027-01-02",null),
  t(8,"variable","Sin monto",null,"2027-01-01",1),
  t(9,"transferencia","Traslado",5.06,"2027-01-01",1,{transferGroupId:1,transferLeg:"out"}),
  t(10,"transferencia","Traslado",5.06,"2027-01-01",2,{transferGroupId:1,transferLeg:"in"}),
  t(11,"variable","Internet",25.01,"2027-01-04",1,{time:"09:00:00"}),
  t(12,"ingreso","Fin horizonte",50.02,"2027-01-17",1),
  t(13,"ingreso","Fuera futuro",999,"2027-01-18",1),
  t(14,"variable","Compra futura tarjeta",7.07,"2027-01-05",3),
  t(15,"transferencia","Pago tarjeta",12.34,"2027-01-06",1,{transferGroupId:2,transferLeg:"out"}),
  t(16,"transferencia","Pago tarjeta",12.34,"2027-01-06",3,{transferGroupId:2,transferLeg:"in"}),
  t(17,"variable","Sin fecha",2.03,null,1),
 ];
 const p=(id,name,section,amount,dueDate,accountId,extra={})=>({id,name,section,amount,dueDate,accountId,saved:0,sortOrder:id,...extra});
 m.plans=[
  p(101,"Ínternet","variable",25.01,"2027-01-04",null), // possible overlap; no inferred account
  p(102,"Futuro banco","ingreso",33.33,"2027-01-17",1),
  p(103,"Tarjeta sin monto","variable",null,"2027-01-05",3),
  p(104,"Confirmado","variable",25.01,"2027-01-04",1,{paidTxnId:11,paidDate:"2027-01-04"}),
  p(105,"Fuera","variable",333,"2027-01-18",1),
  p(106,"Hoy sin pagar","variable",10.01,"2027-01-03",1),
  p(107,"Idea sin fecha","variable",99,null,1),
  p(108,"Internet","variable",25.01,"2027-01-04",2), // different known account is not an overlap
 ];
 return m;
};
const state=compute(fixture(),today);
const snap=JSON.stringify(state);
const recent=accountActivityDetails(state,{period:"recent"});
assert.equal(recent.from,"2026-12-28");assert.equal(recent.to,"2027-01-03");
assert.equal(recent.count,8);assert.equal(recent.rows.length,8);assert.equal(recent.rows.length,recent.count);
assert.equal(recent.rows[0].entityId,3);
assert.deepEqual(recent.totals.ledger,{count:7,knownCount:6,income:101.06,expense:23.12,net:77.94,unknownCount:1});
assert.deepEqual(recent.totals.transfers,{count:1,knownCount:1,amount:5.06,unknownCount:0});
assert.equal(recent.totals.plans.count,0);
assert.equal(recent.unassignedCount,1);assert.equal(recent.unknownCount,1);assert.equal(recent.duplicateCount,2);
assert.equal(recent.undatedCount,1);assert.equal(recent.provisional,true);
const bank=accountActivityDetails(state,{accountId:"1",period:"recent"});
assert.equal(bank.count,5);assert.equal(bank.totals.ledger.income,100.01);
assert.equal(bank.totals.ledger.expense,6.06);
assert.equal(bank.totals.transfers.count,1);assert.equal(bank.totals.transfers.amount,5.06);
assert.equal(bank.rows.find(r=>r.entityId===2).href,"#/mes/1#mov-2");
assert.equal(bank.rows.find(r=>r.source==="transfer").accountIds.length,2);
const card=accountActivityDetails(state,{accountId:3,period:"recent"});
assert.equal(card.totals.ledger.expense,7.04);assert.equal(card.totals.transfers.count,0);assert.equal(card.rows[0].accountKind,"tarjeta");
const unassigned=accountActivityDetails(state,{accountId:"unassigned",period:"recent"});
assert.equal(unassigned.count,1);assert.equal(unassigned.rows[0].entityId,7);
assert.equal(unassigned.totals.ledger.income,1.05);

const future=accountActivityDetails(state,{period:"future"});
assert.equal(future.from,"2027-01-04");assert.equal(future.to,"2027-01-17");
assert.equal(future.count,8);assert.equal(future.rows.length,8);assert.equal(future.rows.length,future.count);
assert.deepEqual(future.totals.ledger,{count:3,knownCount:3,income:50.02,expense:32.08,net:17.94,unknownCount:0});
assert.deepEqual(future.totals.plans,{count:4,knownCount:3,income:33.33,expense:50.02,net:-16.69,unknownCount:1});
assert.deepEqual(future.totals.transfers,{count:1,knownCount:1,amount:12.34,unknownCount:0});
assert.equal(future.overlapCount,1);assert.equal(future.unknownCount,1);assert.equal(future.unassignedCount,1);
assert.equal(future.rows.find(r=>r.entityId===11).possibleOverlap,true);
const pending=future.rows.find(r=>r.entityId===101);
assert.equal(pending.possibleOverlap,true);assert.equal(pending.accountId,null);assert.equal(pending.href,"#/metas#plan-101");
assert.ok(!future.rows.some(r=>r.entityId===104),"Paid plan does not count twice");
const fBank=accountActivityDetails(state,{accountId:1,period:"future"});
assert.equal(fBank.totals.ledger.count,2);assert.equal(fBank.totals.plans.count,1);assert.equal(fBank.overlapCount,1);
assert.equal(fBank.totals.plans.income,33.33);assert.equal(fBank.totals.plans.expense,0);assert.ok(!fBank.rows.some(r=>r.entityId===101));
const fCash=accountActivityDetails(state,{accountId:2,period:"future"});
assert.equal(fCash.totals.plans.expense,25.01);assert.equal(fCash.overlapCount,0);
const fUndefined=accountActivityDetails(state,{accountId:"unassigned",period:"future"});
assert.equal(fUndefined.count,1);assert.equal(fUndefined.totals.plans.expense,25.01);assert.equal(fUndefined.totals.ledger.count,0);
assert.equal(fUndefined.overlapCount,1);
const stale=accountActivityDetails(state,{accountId:999,period:"future"});
assert.equal(stale.count,0);assert.equal(stale.invalidAccount,true);assert.equal(stale.provisional,true);
assert.equal(JSON.stringify(state),snap,"Selectors never write to financial state");

{
 const m=fixture();m.txns=m.txns.filter(t=>t.id!==10);const s=compute(m,today);
 const r=accountActivityDetails(s,{accountId:1,period:"recent"});
 assert.equal(r.totals.transfers.count,1);assert.equal(r.totals.transfers.knownCount,0);assert.equal(r.totals.transfers.amount,0);
 assert.equal(r.rows.find(row=>row.source==="transfer").complete,false);
 assert.equal(r.totals.ledger.expense,6.06,"Malformed transfer is never a spend event");
}
{
 const m=fixture();m.accounts=[];m.txns=[];m.plans=[];const s=compute(m,today);
 const empty=accountActivityDetails(s);
 assert.equal(empty.count,0);assert.equal(empty.totals.ledger.knownCount,0);assert.equal(empty.totals.plans.knownCount,0);
 assert.deepEqual(empty.rows,[]);
}
console.log("PASS account activity details: 7/14 days across year, account filters, all rows returned, cents, separate ledger/plans/transfers, same-source candidates and cross-source overlaps");
