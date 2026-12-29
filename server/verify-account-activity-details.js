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
// Legacy malformed amounts or identities are visible review items, never
// rounded into a confirmed subtotal or inferred into a bank account.
{
 const broken=structuredClone(state),month=broken.ledger.find(x=>x.month.id===2);
 const add=(id,name,amount,accountId=1)=>({id,section:"variable",name,amount,accountId,date:"2027-01-02",week:1,monthId:2});
 month.transactions.push(add(201,"Subcent QA",1.005),add(202,"Hex QA","0x10"),add(203,"Boolean QA",true),add(204,"Negative QA",-0.01),add(205,"Zero QA",0),add(206,"Duplicate A QA",2.03),add(206,"Duplicate B QA",4.05),add(207,"Typed reference QA",3.05,"1"));
 const before=JSON.stringify(broken),r=accountActivityDetails(broken,{accountId:1});
 for(const name of ["Subcent QA","Hex QA","Boolean QA","Negative QA","Duplicate A QA","Duplicate B QA"])assert.equal(r.rows.find(x=>x.name===name)?.amount,null,name);
 assert.equal(r.rows.find(x=>x.name==="Zero QA").amount,0);
 assert.equal(r.totals.ledger.expense,6.06);
 assert.equal(r.rows.some(x=>x.name==="Typed reference QA"),false);
 const duplicates=r.rows.filter(x=>x.entityId===206);
 assert.equal(duplicates.length,2);assert.notEqual(duplicates[0].id,duplicates[1].id);
 assert.ok(duplicates.every(x=>x.possibleDuplicate&&x.href==="#/detalle"));
 const unassigned=accountActivityDetails(broken,{accountId:"unassigned"});
 assert.equal(unassigned.rows.find(x=>x.name==="Typed reference QA").amount,3.05);
 assert.equal(JSON.stringify(broken),before);
 broken.accounts.rows.push({...broken.accounts.rows[0],id:"1",name:"Ambiguous QA"});
 const ambiguous=accountActivityDetails(broken,{accountId:1});
 assert.equal(ambiguous.invalidAccount,true);assert.equal(ambiguous.count,0);
 assert.equal(accountActivityDetails(broken,{accountId:2}).totals.ledger.expense,10.02);
 const all=accountActivityDetails(broken);
 assert.equal(all.ambiguousAccountCount,1);assert.equal(all.provisional,true);
 assert.equal(all.rows.find(x=>x.entityId===4).accountId,null);
}
{
 const broken=structuredClone(state);
 broken.plans.pending.push({id:321,section:"variable",name:"Exponente QA",amount:"1e3",dueDate:"2027-01-05",accountId:1},{id:322,section:"variable",name:"Plan colisión A",amount:1.01,dueDate:"2027-01-05",accountId:1},{id:322,section:"variable",name:"Plan colisión B",amount:2.02,dueDate:"2027-01-06",accountId:1});
 const r=accountActivityDetails(broken,{accountId:1,period:"future"});
 assert.equal(r.totals.plans.expense,0);
 assert.ok(r.rows.filter(x=>x.source==="plan"&&x.entityId>=321).every(x=>x.amount===null));
 assert.equal(r.rows.filter(x=>x.source==="plan"&&x.entityId===322).length,2);
 assert.equal(r.provisional,true);
}
console.log("PASS account activity details: 7/14 days across year, account filters, all rows returned, cents, separate ledger/plans/transfers, same-source candidates and cross-source overlaps");

// A corrupt group with different leg dates must remain visible in each
// affected period instead of silently disappearing behind the out-leg date.
// One undated leg still prevents a reliable period even when the other has a
// date. Nothing is posted, duplicated, or added to ordinary flow totals.
{
 const m=fixture();m.plans=[];m.txns=m.txns.filter(t=>[9,10].includes(t.id));
 m.txns[0].date="2027-01-04";m.txns[0].monthId=2;
 const s=compute(m,today),before=JSON.stringify(s);
 for(const period of ["recent","future"]){
  for(const accountId of [null,1,2]){
   const details=accountActivityDetails(s,{period,accountId});
   assert.equal(details.totals.transfers.count,1,period+" "+accountId);
   assert.equal(details.totals.transfers.knownCount,0);
   assert.equal(details.rows[0].amount,null);
   assert.equal(details.rows[0].date,period==="recent"?"2027-01-01":"2027-01-04");
   assert.equal(details.provisional,true);
   assert.equal(details.totals.ledger.count,0);
  }
 }
 assert.equal(JSON.stringify(s),before);
 m.txns[0].date=null;
 const undated=compute(m,today);
 const recent=accountActivityDetails(undated,{accountId:2});
 assert.equal(recent.totals.transfers.count,1);
 assert.equal(recent.undatedCount,1,"dated leg cannot hide unresolved date of the other leg");
 assert.equal(accountActivityDetails(undated,{accountId:2,period:"future"}).undatedCount,1);
}

// Unique legacy IDs are not safe record identities either; do not offer an
// apparently editable record or add an amount that cannot be attributed.
{
 const broken=structuredClone(state),month=broken.ledger.find(x=>x.month.id===2);
 for(const id of ["legacy-id",0,-4,1.5])month.transactions.push({id,section:"variable",name:"ID no válido",amount:9.99,accountId:1,date:"2027-01-02",monthId:2});
 for(const invalid of [{},[null,{pending:true,ids:null}]]){
  broken.planConfirmationConflicts=invalid;
  const recent=accountActivityDetails(broken,{accountId:1});
  assert.equal(recent.totals.ledger.expense,6.06);
  assert.ok(recent.rows.filter(r=>r.name==="ID no válido").every(r=>r.amount===null&&r.possibleDuplicate&&r.href==="#/detalle"));
 }
 broken.plans.pending.push({id:"legacy-plan",section:"variable",name:"ID plan no válido",amount:5.05,dueDate:"2027-01-05",accountId:1});
 const planned=accountActivityDetails(broken,{accountId:1,period:"future"}).rows.find(r=>r.name==="ID plan no válido");
 assert.equal(planned.amount,null);assert.equal(planned.href,"#/metas");
}

// Numeric aliases of a plan remain ambiguous across the full/pending views;
// an invalid in-window transfer leg must not link to a different future leg.
{
 const broken=structuredClone(state);
 broken.plans.pending.push({id:330,name:"Plan número QA",section:"variable",amount:2.01,dueDate:"2027-01-05",accountId:1},{id:"0330",name:"Plan alias QA",section:"variable",amount:3.02,dueDate:"2027-01-05",accountId:1});
 broken.plans.rows.push({id:"0102",name:"Plan antiguo QA",section:"ingreso",amount:1,paid:true,dueDate:"2027-01-17",accountId:1});
 const r=accountActivityDetails(broken,{accountId:1,period:"future"});
 assert.ok(r.rows.filter(x=>[330,"0330",102].includes(x.entityId)).every(x=>x.amount===null&&x.href==="#/metas"));
 assert.equal(r.rows.filter(x=>[330,"0330",102].includes(x.entityId)).length,3);
}
{
 const broken=structuredClone(state),january=broken.ledger.find(x=>x.month.id===2);
 january.transactions.find(x=>x.id===10).date="2027-01-04";
 january.transactions.push({...january.transactions.find(x=>x.id===9),id:"09",name:"Legado independiente",section:"variable",transferGroupId:null,transferLeg:null});
 const r=accountActivityDetails(broken,{accountId:1,period:"recent"});
 const transfer=r.rows.find(x=>x.source==="transfer"&&x.entityId===1);
 assert.equal(transfer.date,"2027-01-01");assert.equal(transfer.href,"#/cuentas#transferencia","no link to an unrelated period when the in-window leg is ambiguous");
}

// A paid or pending record with the same immutable operation identity
// makes the other record uncertain even when their numeric IDs differ.
{
 const broken=structuredClone(state),op="000000000000000000000000000000a1";
 const prior={id:601,creationId:op,name:"Antiguo QA",section:"variable",amount:7.25,dueDate:"2027-01-04",accountId:1,paid:true};
 const pending={id:602,creationId:op.toUpperCase(),name:"Previsto identidad QA",section:"variable",amount:7.25,dueDate:"2027-01-05",accountId:1};
 const clean={id:603,creationId:"000000000000000000000000000000a2",name:"Previsto independiente QA",section:"variable",amount:.01,dueDate:"2027-01-05",accountId:1};
 broken.plans.rows.push(prior,pending,clean);
 broken.plans.pending.push(pending,clean);
 const r=accountActivityDetails(broken,{accountId:1,period:"future"});
 const ambiguous=r.rows.find(x=>x.entityId===602),independent=r.rows.find(x=>x.entityId===603);
 assert.equal(ambiguous.amount,null);assert.equal(ambiguous.href,"#/metas");
 assert.equal(independent.amount,.01);assert.equal(independent.href,"#/metas#plan-603");
 assert.equal(r.provisional,true);
}

{
 const broken=structuredClone(state);
 const pending={id:701,name:"Plan numérico QA",section:"variable",amount:5.01,dueDate:"2027-01-05",accountId:1};
 broken.plans.pending.push(pending);broken.plans.rows.push({...pending,id:"0701"});
 const row=accountActivityDetails(broken,{accountId:1,period:"future"}).rows.find(x=>x.entityId===701);
 assert.equal(row.amount,null);assert.equal(row.href,"#/metas");
 console.log("PASS immutable plan and cross-view alias evidence distinct, no ambiguous edit");
}
