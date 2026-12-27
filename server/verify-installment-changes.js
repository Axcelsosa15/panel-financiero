import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { compute } from "./finance.js";
import { partsFor,validatePlan,normalizeInstallmentHistory,installmentHeads,conflictingInstallmentHeads } from "./installments.js";
import { applyInstallmentChange,installmentKey } from "./installmentChanges.js";
import { initialData } from "./initial.js";
import { clientApi,seedToModel } from "../src/clientStore.js";
import { normalizeImportModel } from "./importModel.js";
import { openDb,loadModel,replaceModel } from "./db.js";
import { mergeModels } from "../src/sync/merge.js";
import { paycheckDefaults,planPaycheck } from "../src/paycheck.js";

const today=new Date(2026,11,17),cycle="2026-12",fail=(s)=>{throw Error(s)};
function fixture(plan=null,paid=100){
  const model=seedToModel(initialData(today));
  model.accounts=[{id:1,kind:"banco",name:"Test",openingBalance:1000}];
  model.budgetLines=[{id:1,group:"fijo",name:"Fixture",monthlyAmount:300,dueDay:28,plan}];
  model.txns=paid?[{id:1,monthId:model.months[0].id,week:3,section:"fijo",name:"Fixture",date:"2026-12-16",amount:paid,accountId:1}]:[];
  model.settings.windowDays=45;
  return model;
}
const rows=m=>compute(m,today).upcoming.rows.filter(r=>r.id===1&&r.source==="fijo"&&r.cycle===cycle);
const request=(r,parts)=>({source:r.source,id:r.id,cycle:r.cycle,index:r.index,expected:installmentKey(r),parts});
const change=(m,r,parts)=>applyInstallmentChange(m,request(r,parts),fail,today);
// Legacy overrides with valid dates can still violate contractual cents or
// installment identities. A read must conserve the whole valid series, not
// silently show a lower amount or mutate the corrupt saved adjustment.
const contract={repeat:false,parts:[{date:"2026-12-20",amount:100.01},{date:"2026-12-28",amount:199.99}]};
const validParts=[{date:"2026-12-20",amount:100.01,origin:0},{date:"2026-12-28",amount:199.99,origin:1}];
for(const override of [
 [{...validParts[0],amount:.01},validParts[1]],
 [{...validParts[0],amount:-1},validParts[1]],
 [{...validParts[0],amount:100.011},validParts[1]],
 [{...validParts[0],origin:1},{...validParts[1],origin:0}],
 [validParts[0],{...validParts[1],origin:0}],
 [validParts[0]],
 [{...validParts[0],origin:null},validParts[1]],
 [{...validParts[0],date:"2026-12-30"},validParts[1]],
]){
 const plan={...contract,cycles:{[cycle]:override}},fixtureModel=fixture(plan,50.01),raw=JSON.stringify(fixtureModel);
 assert.deepEqual(partsFor(plan,cycle).map(p=>[p.date,p.amount,p.origin]),validParts.map(p=>[p.date,p.amount,p.origin]),"usar base contractual completa al fallar el ajuste");
 assert.deepEqual(rows(fixtureModel).map(r=>[r.amount,r.paid,r.remaining]),[[100.01,50.01,50],[199.99,0,199.99]]);
 assert.equal(rows(fixtureModel).reduce((sum,r)=>sum+Math.round(r.remaining*100),0),24999);
 assert.ok(rows(fixtureModel).every(r=>r.adjustmentFallback),"el ajuste inválido no se presenta como fechas elegidas");
 const computed=compute(fixtureModel,today), cheque=planPaycheck(computed,{...paycheckDefaults(computed),net:"0",essentials:"0",weekly:"0",floor:"0",extra:"0"});
 assert.ok(!cheque.error);assert.ok(cheque.warnings.some(x=>x.includes("ajuste guardado")&&x.includes("Fixture")));const projected=cheque.timeline.filter(day=>day.date.startsWith(cycle)).flatMap(day=>day.items).filter(item=>item.name==="Fixture");
 assert.equal(projected.reduce((sum,item)=>sum+Math.round(item.amount*100),0),24999,"Cheque y Próximos reservan los mismos centavos pendientes");
 assert.equal(JSON.stringify(fixtureModel),raw,"la lectura no reescribe los ajustes");
}
const validSplit={...contract,cycles:{[cycle]:[{date:"2026-12-20",amount:50.01,origin:0},{date:"2026-12-22",amount:50,origin:0},{date:"2026-12-28",amount:199.99,origin:1}]}};
assert.deepEqual(rows(fixture(validSplit,50.01)).map(r=>[r.amount,r.paid,r.remaining]),[[50.01,50.01,0],[50,0,50],[199.99,0,199.99]],"conserva división válida");
for(const invalidParts of [[{date:"2026-12-32",amount:300}],[null],[{date:"2026-12-28",amount:0}]]){
 assert.equal(partsFor({repeat:false,parts:invalidParts},cycle),null,"no inventar una plantilla inválida");
}
// A well-formed legacy template can nevertheless disagree with the actual
// parent obligation. Do not use its small amount as confirmed money due.
const wrongTemplate={repeat:false,parts:[{date:"2026-12-28",amount:.01}]};
const wrong=fixture(wrongTemplate,0),rawWrong=JSON.stringify(wrong),computedWrong=compute(wrong,today);
assert.equal(rows(wrong).reduce((t,r)=>t+Math.round(r.remaining*100),0),30000,"the parent contractual total controls the fallback");
assert.ok(rows(wrong).every(r=>r.planIssue),"the fallback must be visible, not a silently repaired plan");
const chequeWrong=planPaycheck(computedWrong,{...paycheckDefaults(computedWrong),net:"0",essentials:"0",weekly:"0",floor:"0",extra:"0"});
assert.equal(chequeWrong.timeline.filter(d=>d.date.startsWith(cycle)).flatMap(d=>d.items).filter(i=>i.name==="Fixture").reduce((t,i)=>t+Math.round(i.amount*100),0),30000);
assert.ok(chequeWrong.warnings.some(x=>x.includes("plan de cuotas")&&x.includes("Fixture")),"Cheque must explain why the configured amounts fell back");
assert.equal(JSON.stringify(wrong),rawWrong);
const m=fixture();
const before=compute(m,today),row=rows(m)[0];
assert.equal(row.remaining,200);
assert.equal(row.contractualDate,"2026-12-28");
assert.equal(row.paid,100);
const originalTxns=structuredClone(m.txns);
change(m,row,[{date:"2026-12-28",amount:80.01,note:"Parte 1"},{date:"2026-12-30",amount:119.99,note:"Parte 2"}]);
assert.deepEqual(rows(m).map(r=>[r.amount,r.paid,r.remaining]),[[100,100,0],[80.01,0,80.01],[119.99,0,119.99]]);
assert.ok(rows(m).every(r=>r.originalDate==="2026-12-28"&&r.contractualDate==="2026-12-28"));
assert.equal(rows(m).reduce((sum,r)=>sum+Math.round(r.remaining*100),0),20000);
assert.equal(m.budgetLines[0].monthlyAmount,300);
assert.equal(m.budgetLines[0].dueDay,28);
assert.deepEqual(compute(m,today).accounts,before.accounts);
assert.deepEqual({...compute(m,today).dashboard,due15Count:before.dashboard.due15Count},before.dashboard);
assert.equal(compute(m,today).dashboard.due15Count,before.dashboard.due15Count+1);
assert.deepEqual(m.txns,originalTxns);
assert.equal(partsFor(m.budgetLines[0].plan,"2027-01"),null,"one-time split cannot alter future template");
assert.equal(Object.keys(m.settings.installmentHistory).length,1);
const backup=normalizeImportModel(JSON.parse(JSON.stringify(m)));
assert.deepEqual(rows(backup).map(r=>[r.amount,r.paid,r.remaining]),rows(m).map(r=>[r.amount,r.paid,r.remaining]));
assert.equal(Object.keys(backup.settings.installmentHistory).length,1);
assert.throws(()=>applyInstallmentChange(m,request(row,[{date:"2026-12-29",amount:200}]),fail,today),/cambiaron/);
assert.throws(()=>change(m,rows(m)[1],[{date:"2027-01-01",amount:80.01}]),/ciclo original/);
assert.throws(()=>change(m,rows(m)[1],[{date:"2026-12-29",amount:79}]),/exactamente/);
assert.throws(()=>change(m,rows(m)[0],[{date:"2026-12-29",amount:100}]),/saldo pendiente/);

const recurring=validatePlan({repeat:true,parts:[{date:"2026-12-18",amount:150},{date:"2026-12-28",amount:150}]},300);
const r=fixture(recurring);
const pending=rows(r)[0];
change(r,pending,[{date:"2026-12-19",amount:20},{date:"2026-12-21",amount:30}]);
assert.deepEqual(rows(r).map(t=>[t.date,t.amount,t.remaining]),[
  ["2026-12-18",100,0],["2026-12-19",20,20],["2026-12-21",30,30],["2026-12-28",150,150]
]);
assert.deepEqual(partsFor(r.budgetLines[0].plan,"2027-01").map(p=>[p.date,p.amount]),[["2027-01-18",150],["2027-01-28",150]]);
const legacy=validatePlan({...recurring,cycles:{[cycle]:[{date:"2026-12-20",amount:150},{date:"2026-12-28",amount:150}]}},300);
assert.equal(partsFor(legacy,cycle)[0].originalDate,"2026-12-18");
assert.throws(()=>validatePlan({...recurring,cycles:{[cycle]:[{date:"2026-12-20",amount:151,origin:0},{date:"2026-12-28",amount:149,origin:1}]}},300),/importe/);

// Concurrent same-cycle choices cannot silently replace each other.
const shared=fixture(recurring),local=structuredClone(shared),remote=structuredClone(shared);
change(local,rows(local)[0],[{date:"2026-12-20",amount:50}]);
change(remote,rows(remote)[0],[{date:"2026-12-21",amount:50}]);
const merged=mergeModels(shared,local,remote);
let heads=installmentHeads(merged.settings.installmentHistory,"fijo",1,cycle);
assert.equal(heads.length,2);
assert.ok(conflictingInstallmentHeads(heads));
const pendingMerged=rows(merged).find(r=>r.remaining===50);
assert.throws(()=>change(merged,pendingMerged,[{date:"2026-12-22",amount:50}]),/conflicto/);
applyInstallmentChange(merged,{...request(pendingMerged,[]),action:"resolve",expectedHeads:heads.map(h=>h.key)},fail,today);
heads=installmentHeads(merged.settings.installmentHistory,"fijo",1,cycle);
assert.equal(heads.length,1);
assert.equal(Object.keys(merged.settings.installmentHistory).length,3);
assert.throws(()=>normalizeInstallmentHistory({bad:{}},fail),/Evento/);

// Real browser store uses today's clock; plan the next standard due date.
const mem=new Map();
globalThis.localStorage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:k=>mem.delete(k)};
const liveToday=new Date(),live=seedToModel(initialData(liveToday));
live.budgetLines=[{id:1,group:"fijo",name:"Live test",monthlyAmount:300,dueDay:liveToday.getDate(),plan:null}];
await clientApi.importModel(live,{replace:true});
const liveRow=(await clientApi.state()).upcoming.rows.find(r=>r.name==="Live test");
await clientApi.editInstallment(request(liveRow,[{date:liveRow.date,amount:100},{date:liveRow.date,amount:200}]));
assert.equal((await clientApi.state()).upcoming.rows.filter(r=>r.name==="Live test").length,2);
assert.equal(Object.keys(clientApi.exportModel().settings.installmentHistory).length,1);
delete globalThis.localStorage;

const dir=fs.mkdtempSync(path.join(os.tmpdir(),"panel-cycle-test-")),dbPath=path.join(dir,"temp.db");
try{
  let db=openDb(dbPath);
  try{replaceModel(db,backup);}finally{db.close();}
  db=openDb(dbPath);
  try{
    const loaded=loadModel(db);
    assert.deepEqual(rows(loaded).map(r=>[r.amount,r.paid,r.remaining]),rows(backup).map(r=>[r.amount,r.paid,r.remaining]));
    assert.equal(Object.keys(loaded.settings.installmentHistory).length,1);
  }finally{db.close();}
}finally{fs.rmSync(dir,{recursive:true,force:true});}
console.log("PASS individual installments: paid portion, exact cents, contractual schedule, stale guard, conflict proposals, browser storage and SQLite");
