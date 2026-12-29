import assert from "node:assert/strict";
import {reviewBankStatements} from "../src/bankStatementReview.js";
import {seedToModel} from "../src/clientStore.js";
import {initialData} from "./initial.js";
import {compute} from "./finance.js";
const now=new Date("2026-12-24T12:00:00");
const fresh=()=>seedToModel(initialData(now));
const model=fresh();
model.accounts=[
  {id:1,name:"Banco",kind:"banco",openingBalance:100.01,sortOrder:1},
  {id:2,name:"Efectivo",kind:"efectivo",openingBalance:0,sortOrder:2},
  {id:3,name:"Tarjeta",kind:"tarjeta",openingBalance:25.50,sortOrder:3},
  {id:4,name:"Otro",kind:"otro",openingBalance:10,sortOrder:4}
];
const month=model.months.find(m=>m.year===2026&&m.month===12);
const t=(id,section,amount,accountId,date,extra={})=>({id,monthId:month.id,week:3,name:"QA "+id,section,amount,accountId,date,sortOrder:id,...extra});
model.txns=[
 t(1,"ingreso",10.25,1,"2026-12-20"),
 t(2,"variable",3.21,1,"2026-12-22"),
 t(3,"transferencia",5.06,1,"2026-12-23",{transferGroupId:1,transferLeg:"out"}),
 t(4,"transferencia",5.06,2,"2026-12-23",{transferGroupId:1,transferLeg:"in"}),
 t(5,"variable",4.44,3,"2026-12-21"),
 t(6,"transferencia",2.22,1,"2026-12-24",{transferGroupId:2,transferLeg:"out"}),
 t(7,"transferencia",2.22,3,"2026-12-24",{transferGroupId:2,transferLeg:"in"}),
 t(8,"variable",99,1,"2026-12-25"),
 t(9,"deuda",0.01,3,"2026-12-24"),
 t(10,"variable",-0.02,1,"2026-12-24"),
];
const state=()=>compute(model,now);
const obs=(amountCents,date="2026-12-24")=>({date,amountCents});
const get=(result,id)=>result.accounts.find(a=>a.accountId===id);
const inspect=(observations,source=state())=>reviewBankStatements(source,observations);
const before=JSON.stringify(state());
let result=inspect({1:obs(9979),2:obs(506),3:obs(2771),4:obs(1000)});
assert.deepEqual([get(result,1).expectedCents,get(result,2).expectedCents,get(result,3).expectedCents],[9979,506,2771]);
assert.equal(result.comparableCount,4);assert.ok(result.accounts.every(a=>a.status==="matched"));
assert.deepEqual(result.totals.cash,{count:2,totalCount:2,date:"2026-12-24",observedCents:10485,expectedCents:10485,differenceCents:0});
assert.equal(result.totals.cards.expectedCents,2771);
assert.equal(JSON.stringify(state()),before);
const snapshot=state();const snapshotBefore=JSON.stringify(snapshot);Object.freeze(snapshot);
assert.equal(get(inspect({1:obs(10000)},snapshot),1).differenceCents,21);
assert.equal(JSON.stringify(snapshot),snapshotBefore);
result=inspect({1:obs(11026,"2026-12-20"),2:obs(0,"2026-12-20"),3:obs(2550,"2026-12-20")});
assert.deepEqual(result.accounts.slice(0,3).map(a=>a.status),["matched","matched","matched"]);
assert.equal(result.totals.cash.expectedCents,11026);
assert.equal(get(result,4).status,"unobserved");
result=inspect({1:obs(0)});
assert.equal(get(result,1).observedCents,0);assert.equal(get(result,1).differenceCents,-9979);assert.equal(result.totals.cash.differenceCents,null);
result=inspect({1:obs(11026,"2026-12-20"),2:obs(506)});
assert.equal(result.comparableCount,2);assert.equal(result.totals.cash.observedCents,null);
for(const bad of [obs(100,"2026-12-25"),obs(100,"2026-02-30"),obs(NaN),obs(12.3),obs("100"),obs(Number.MAX_SAFE_INTEGER+1)])assert.equal(get(inspect({1:bad}),1).status,"invalid");

function withChanges(fn,verify){
 const before=structuredClone(model);fn();try{verify()}finally{Object.assign(model,before)}
}
withChanges(()=>model.accounts[0].openingBalance=null,()=>{const row=get(inspect({1:obs(0)}),1);assert.equal(row.status,"incomplete");assert.equal(row.expectedCents,null);assert.ok(row.issues.some(e=>e.code==="unknown-opening-balance"));});
withChanges(()=>model.txns.push(t(11,"variable",0.01,1,null)),()=>{const row=get(inspect({1:obs(9979)}),1);assert.equal(row.status,"incomplete");assert.equal(row.differenceCents,null);assert.ok(row.issues.some(e=>e.code==="missing-date"));});
withChanges(()=>model.txns.push(t(11,"variable",null,1,"2026-12-23")),()=>{assert.equal(get(inspect({1:obs(9979)}),1).status,"incomplete");assert.equal(get(inspect({1:obs(11026,"2026-12-20")}),1).status,"matched");});
withChanges(()=>model.txns.push(t(11,"variable",2,99,"2026-12-23")),()=>{assert.equal(get(inspect({1:obs(9979)}),1).status,"incomplete");assert.equal(get(inspect({3:obs(2771)}),3).status,"incomplete");});
withChanges(()=>model.txns=model.txns.filter(row=>row.id!==4),()=>{const row=get(inspect({1:obs(9979)}),1);assert.equal(row.status,"incomplete");assert.ok(row.issues.some(e=>e.code==="invalid-transfer"));assert.equal(row.differenceCents,null);});
withChanges(()=>{model.txns.find(row=>row.id===4).date="2026-12-25";},()=>{const source=state();const row=get(inspect({2:obs(0)},source),2);assert.equal(row.status,"incomplete");assert.ok(row.issues.some(e=>e.code==="invalid-transfer"));});
withChanges(()=>model.txns.push({...model.txns[1],id:11}),()=>{const row=get(inspect({1:obs(9658)}),1);assert.equal(row.status,"incomplete");assert.ok(row.issues.some(e=>e.code==="possible-duplicate"));});
withChanges(()=>model.accounts[2].openingBalance=-100,()=>{const row=get(inspect({3:obs(-9779)}),3);assert.equal(row.status,"matched");assert.equal(row.observedCents,-9779);});
const broken=state();broken.accounts.rows[0].balanceToday+=1;assert.equal(get(inspect({1:obs(9979)},broken),1).status,"incomplete");
const incomplete=state();delete incomplete.ledger;assert.equal(get(inspect({1:obs(9979)},incomplete),1).status,"incomplete");
// Numeric and string aliases share the same observation key and bank-map
// identity. Neither can claim a matched statement until identity is resolved.
for(const duplicateId of [1,"1"]){
 const aliases={today:"2026-12-24",ledger:[],accounts:{rows:[
  {id:1,name:"Banco A",kind:"banco",openingBalance:10,balanceToday:10},
  {id:duplicateId,name:"Banco B",kind:"banco",openingBalance:30,balanceToday:30},
  {id:2,name:"Banco independiente",kind:"banco",openingBalance:5,balanceToday:5}
 ]}};
 const checked=inspect({1:obs(1000),2:obs(500)},aliases);
 const collided=get(checked,1);
 assert.equal(collided.status,"incomplete","aliases cannot certify the first account");
 assert.ok(collided.issues.some(e=>e.code==="duplicate-account-id"));
 assert.equal(collided.differenceCents,null);
 assert.equal(collided.expectedCents,null,"do not invent which aliased opening balance applies");
 assert.equal(checked.accounts.length,2,"same canonical identity as bank map");
 assert.equal(checked.comparableCount,1);
 assert.equal(get(checked,2).status,"matched");
 assert.equal(checked.totals.cash.expectedCents,null);
}
console.log("PASS statement reconciliation: exact cents, date cutoff, observed zero, cards/credits, full comparable totals, unknowns, transfers, duplicates, no model writes");

{
 const corrupted={today:"2026-12-24",accounts:{rows:[
  {id:1,name:"Banco sano",kind:"banco",openingBalance:10,balanceToday:9},
  {id:"legacy-account",name:"Cuenta con identidad desconocida",kind:"banco",openingBalance:20,balanceToday:20}
 ]},ledger:[{month:{id:1,year:2026,month:12},transactions:[{id:"legacy-txn",accountId:1,section:"variable",date:"2026-12-24",amount:1}]}]};
 const checked=inspect({1:obs(900),"legacy-account":obs(2000)},corrupted);
 assert.equal(get(checked,1).status,"incomplete");
 assert.ok(get(checked,1).issues.some(e=>e.code==="invalid-transaction-id"));
 assert.equal(get(checked,1).differenceCents,null);
 assert.equal(get(checked,"legacy-account").status,"incomplete");
 assert.ok(get(checked,"legacy-account").issues.some(e=>e.code==="invalid-account-id"));
 assert.equal(get(checked,"legacy-account").differenceCents,null);
}
