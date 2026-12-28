import "./relojFijo.js";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { applyDuplicateReview, pairKey, resolveExclusions, invalidateDeletedReviews } from "./reconciliationReviews.js";
import { normalizeImportModel } from "./importModel.js";
import { openDb, loadModel, replaceModel } from "./db.js";
import { clientApi } from "../src/clientStore.js";
import { compute } from "./finance.js";
import { reconciliationFindings } from "../src/reconciliation.js";
import { mergeModels } from "../src/sync/merge.js";

const row=(id,patch={})=>({id,monthId:1,week:2,section:"variable",name:"Demo",date:"2026-12-10",amount:25,accountId:1,sortOrder:id,...patch});
const fixture=(txns=[row(1),row(2),row(3)],kind="banco")=>normalizeImportModel({
  household:{id:1,name:"Test only"},settings:{},
  months:[{id:1,label:"Dic-2026",year:2026,month:12,kind:"plan",sortOrder:1}],
  accounts:[{id:1,name:"Demo",kind,openingBalance:100,sortOrder:1}],txns
});
const base=fixture();
const fail=message=>{throw Error(message)};
const today=new Date(2026,11,17);
const state=m=>compute(m,today);
const candidates=m=>reconciliationFindings(state(m)).duplicatePairs;
const body=(m,keepId=1,excludeId=2)=>({action:"exclude",ids:[keepId,excludeId],keepId,excludeId,
  key:pairKey(m.txns.find(t=>t.id===keepId),m.txns.find(t=>t.id===excludeId)),reason:"Same receipt"});
const exclude=(m,a,b)=>applyDuplicateReview(m,body(m,a,b),fail);
const restore=(m,record)=>applyDuplicateReview(m,{action:"restore",eventIds:record.eventIds},fail);

// Offline collision re-IDs a remote transaction, and the exact reviewed
// evidence follows that technical change without making stale reviews valid.
{
  const ancestor=fixture([]), local=structuredClone(ancestor), remote=structuredClone(ancestor);
  local.txns=[row(7,{name:"Independent",amount:13})];
  remote.txns=[row(7,{amount:50}),row(8,{amount:50})];exclude(remote,7,8);
  const merged=mergeModels(ancestor,local,remote,[]);
  const projection=resolveExclusions(merged);
  assert.equal(merged.txns.length,3);
  assert.equal(projection.records[0].status,"active");
  assert.equal(projection.effectiveTxns.reduce((total,t)=>total+t.amount,0),63);
  assert.equal(projection.records[0].keep.name,"Demo");
  assert.equal(projection.records[0].exclude.name,"Demo");
  const edited=structuredClone(remote);edited.txns.find(t=>t.id===7).notes="changed evidence";
  assert.equal(resolveExclusions(mergeModels(ancestor,local,edited,[])).records[0].status,"stale","real evidence edits still invalidate review");
}
{
  const ancestor={...fixture([]),accounts:[],months:[]};
  const local={...structuredClone(ancestor),accounts:[{id:2,name:"Other",kind:"banco"}],months:[{id:2,label:"Dic-2026",kind:"plan",year:2026,month:12}]};
  const remote={...structuredClone(ancestor),accounts:[{id:2,name:"Original",kind:"banco"}],months:[{id:2,label:"Dic-2026",kind:"plan",year:2026,month:12,sortOrder:5}],txns:[row(7,{accountId:2,monthId:2}),row(8,{accountId:2,monthId:2})]};
  exclude(remote,7,8);
  const merged=mergeModels(ancestor,local,remote,[]);
  assert.equal(merged.months.length,1,"equal calendar months deduplicated");
  const projection=resolveExclusions(merged);
  assert.equal(projection.records[0].status,"active","month/account ID remap retains evidence");
  assert.equal(projection.effectiveTxns.length,1);
  assert.equal(merged.accounts.find(a=>a.id===projection.effectiveTxns[0].accountId).name,"Original");
}

const m=structuredClone(base);
const prior=state(m);
exclude(m);
let result=state(m);
assert.equal(prior.dashboard.variable,75);
assert.equal(result.dashboard.variable,50);
assert.equal(result.dashboard.flow,prior.dashboard.flow+25);
assert.equal(result.accounts.rows[0].balance,prior.accounts.rows[0].balance+25);
assert.equal(result.balance.netWorth,prior.balance.netWorth+25);
assert.equal(result.annual.rows.find(r=>r.monthId===1).variable,50);
assert.deepEqual(result.ledger[0].transactions.map(t=>t.id),[1,3]);
assert.deepEqual(m.txns,base.txns,"raw evidence must never change");
assert.equal(candidates(m).length,1);
assert.equal(result.reconciliationExclusions[0].excludeId,2);
assert.equal(result.reconciliationExclusions[0].status,"active");
assert.equal(result.reconciliationExclusions[0].reason,"Same receipt");
exclude(m); // idempotent
assert.equal(Object.keys(m.settings.reconciliationReviews).length,1);
const backup=normalizeImportModel(JSON.parse(JSON.stringify(m)));
assert.deepEqual(state(backup).dashboard,result.dashboard);
assert.deepEqual(backup.txns,base.txns);
restore(m,result.reconciliationExclusions[0]);
assert.deepEqual(state(m).dashboard,prior.dashboard);
assert.deepEqual(state(m).accounts,prior.accounts);
assert.equal(Object.keys(m.settings.reconciliationReviews).length,2,"restoration appends evidence");
assert.equal(candidates(m).length,3);

const unassigned=fixture([row(1),row(2,{accountId:null})]);
assert.throws(()=>exclude(unassigned,2,1),/cuenta válida/);
const original=state(unassigned);
exclude(unassigned);
assert.equal(state(unassigned).accounts.withoutAccount,0);
assert.equal(state(unassigned).accounts.totalLiquid,original.accounts.totalLiquid);
assert.equal(state(unassigned).dashboard.variable,25);

const income=fixture([row(1,{section:"ingreso"}),row(2,{section:"ingreso"})]);
exclude(income);
assert.equal(state(income).dashboard.income,25);
assert.equal(state(income).accounts.rows[0].balance,125);
const card=fixture([row(1),row(2)],"tarjeta");
exclude(card);
assert.equal(state(card).accounts.rows[0].balance,125,"card liability is reduced by one purchase");
assert.equal(state(card).dashboard.variable,25);

const linked=structuredClone(base);
linked.plans=[{id:1,name:"Linked",paidTxnId:2}];
assert.throws(()=>exclude(linked),/confirma el pago/);
exclude(linked,2,1);
assert.equal(resolveExclusions(linked).excludedIds.has(1),true);
assert.equal(resolveExclusions(linked).excludedIds.has(2),false);
const period=structuredClone(base);period.txns[1].week=3;
assert.throws(()=>exclude(period),/periodos distintos/);
const differentName=fixture([row(1),row(2,{name:"DEMO"})]);
assert.throws(()=>exclude(differentName),/concepto/);
const paid=fixture([row(1),row(2,{paid:1})]);
assert.throws(()=>exclude(paid),/marcado como pagado/);
exclude(paid,2,1);
assert.equal(resolveExclusions(paid).excludedIds.has(1),true);
const invalid=structuredClone(base);
assert.throws(()=>applyDuplicateReview(invalid,{...body(invalid),reason:" "},fail),/motivo/);
assert.throws(()=>applyDuplicateReview(invalid,{...body(invalid),key:"bad"},fail),/cambió/);

const edited=structuredClone(backup);
edited.txns[0].notes="Edited after review";
assert.equal(state(edited).reconciliationExclusions[0].status,"stale");
assert.equal(state(edited).dashboard.variable,75);
restore(edited,state(edited).reconciliationExclusions[0]);
assert.equal(state(edited).reconciliationExclusions.length,0);
const removed=structuredClone(backup);
invalidateDeletedReviews(removed,[2]);removed.txns=removed.txns.filter(t=>t.id!==2);
removed.txns.push({...base.txns[1]});
assert.equal(resolveExclusions(removed).excludedIds.size,0,"reused ID must never inherit an exclusion");
const newLink=structuredClone(backup);newLink.plans=[{id:1,paidTxnId:2}];
assert.equal(resolveExclusions(newLink).excludedIds.size,0,"sync cannot orphan a newly linked payment");

// Opposite and chained exclusions from two offline devices cannot remove records.
for(const [a,b] of [[2,1],[2,3],[3,2]]) {
  const left=structuredClone(base),right=structuredClone(base);
  exclude(left);exclude(right,a,b);
  const merged=mergeModels(base,left,right);
  assert.equal(state(merged).dashboard.variable,75);
  assert.equal(state(merged).reconciliationExclusions.filter(e=>e.status==="conflict").length,2);
  restore(merged,state(merged).reconciliationExclusions[0]);
  assert.equal(state(merged).reconciliationExclusions.length,0);
  assert.equal(state(merged).dashboard.variable,75);
}
const sameKeeper=structuredClone(base);
exclude(sameKeeper,1,2);exclude(sameKeeper,1,3);
assert.equal(state(sameKeeper).dashboard.variable,25,"one legitimate record may explain two duplicate imports");
const distinct=structuredClone(base);
applyDuplicateReview(distinct,{...body(distinct),action:"distinct"},fail);
assert.throws(()=>exclude(distinct),/reabre/);
const both=mergeModels(base,backup,distinct);
assert.equal(state(both).dashboard.variable,75);
assert.equal(state(both).reconciliationExclusions[0].status,"conflict");
assert.equal(candidates(both).length,3,"conflicting distinct decision cannot conceal candidate");
assert.throws(()=>applyDuplicateReview(both,{...body(both),action:"reopen"},fail),/Cancela/);

const mem=new Map();
globalThis.localStorage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:k=>mem.delete(k)};
await clientApi.importModel(base,{replace:true});
let persisted=await clientApi.reviewDuplicate(body(clientApi.exportModel()));
assert.equal(persisted.dashboard.variable,50);
assert.equal(clientApi.exportModel().txns.length,3);
assert.equal((await clientApi.state()).reconciliationExclusions[0].status,"active");
await clientApi.reviewDuplicate({action:"restore",eventIds:persisted.reconciliationExclusions[0].eventIds});
assert.equal((await clientApi.state()).dashboard.variable,75);
delete globalThis.localStorage;

const dir=fs.mkdtempSync(path.join(os.tmpdir(),"panel-exclude-")),dbPath=path.join(dir,"test.db");
try {
  let db=openDb(dbPath);
  try {replaceModel(db,backup);} finally {db.close();}
  db=openDb(dbPath);
  try {
    const raw=loadModel(db);
    assert.equal(raw.txns.length,3);
    assert.equal(state(raw).dashboard.variable,50);
    restore(raw,state(raw).reconciliationExclusions[0]);
    replaceModel(db,raw);
    assert.equal(state(loadModel(db)).dashboard.variable,75);
  } finally {db.close();}
} finally {fs.rmSync(dir,{recursive:true,force:true});}
console.log("PASS reversible exclusions: ledger, balance, budget flow, backup, link guards, concurrent conflicts, browser and SQLite");

// A review's old fingerprint does not encode transfer metadata. If a row
// acquires legacy transfer evidence during restore or sync, the exclusion
// must stop applying (even when all compared ordinary fields still match).
for(const id of [1,2]){
 const legacy=fixture([row(1,{amount:7.25}),row(2,{amount:7.25})]);
 exclude(legacy);
 legacy.txns.find(t=>t.id===id).transfer_group_id=91;
 const before=JSON.stringify(legacy);
 const projection=resolveExclusions(legacy);
 assert.equal(projection.records[0].status,"stale");
 assert.equal(projection.excludedIds.size,0);
 assert.equal(projection.effectiveTxns.length,2);
 assert.equal(state(legacy).ledger[0].transactions.length,2);
 assert.equal(candidates(legacy).length,0);
 assert.throws(()=>exclude(legacy),/cambió/);
 assert.equal(JSON.stringify(legacy),before);
}

// An exact review of two original IDs cannot authorize dropping another
// independent row when a corrupt legacy snapshot later reuses an ID.
for (const [id,alias] of [[2,2],[2,"2"],[2,"02"],[2,"2e0"],[1,1],[1,"1"],[1,"01"]]) {
 const model=fixture([row(1,{amount:7.25}),row(2,{amount:7.25})]);
 exclude(model);
 model.txns.splice(id-1,0,{...row(alias,{amount:.01,name:"Independiente QA"})});
 const before=JSON.stringify(model);
 const projection=resolveExclusions(model);
 assert.equal(projection.records[0].status,"stale","ambiguous row identity cannot inherit exclusion");
 assert.equal(projection.excludedIds.size,0);
 assert.equal(projection.effectiveTxns.length,3);
 assert.equal(projection.effectiveTxns.reduce((n,t)=>n+Math.round(t.amount*100),0),1451);
 assert.throws(()=>applyDuplicateReview(model,{action:"distinct",ids:[1,2],key:pairKey(...model.txns.filter(t=>t.name==="Demo"))},fail),/cambió|identidad/);
 assert.equal(JSON.stringify(model),before);
}
// A cent-exact or civil-date repair is required before a malformed movement
// can be authorized for exclusion from financial totals.
for (const [label,fields] of [
 ["importe fuera de centavo",{amount:7.251}],
 ["importe fuera de límite",{amount:100000000.01}],
 ["fecha civil inválida",{date:"2026-11-31"}],
 ["marca textual de pago",{paid:"0"}],
]) {
 const model=fixture([row(1),row(2)]);
 Object.assign(model.txns[0],fields);Object.assign(model.txns[1],fields);
 const before=JSON.stringify(model);
 assert.throws(()=>exclude(model),/importe|fecha|pago/i,label);
 assert.equal(JSON.stringify(model),before,label+" no modifica datos");
}
// Account alias and plan-payment references must not be bypassed by
// representation changes after a reviewed pair was excluded.
for (const update of [
 m=>m.accounts.push({...m.accounts[0],id:1,name:"Cuenta independiente"}),
 m=>m.accounts.push({...m.accounts[0],id:"1",name:"Cuenta alias"}),
 m=>m.accounts.push({...m.accounts[0],id:"01",name:"Cuenta alias numérica"}),
 m=>m.plans=[{id:1,name:"Pago ambiguo",paidTxnId:"2"}],
 m=>m.plans=[{id:1,name:"Pago alias numérico",paidTxnId:"02"}],
 m=>m.plans=[{id:1,name:"Pago alias legado",paid_txn_id:"2e0"}],
 m=>m.plans=[{id:1,name:"Pago legacy",paid_txn_id:2}],
]) {
 const model=fixture([row(1),row(2)]);exclude(model);update(model);
 const before=JSON.stringify(model),projection=resolveExclusions(model);
 assert.equal(projection.excludedIds.size,0,"referencia ambigua o nueva vinculación no permite excluir");
 assert.equal(projection.records[0].status,"stale");assert.equal(projection.effectiveTxns.length,2);
 assert.equal(JSON.stringify(model),before);
}
console.log("PASS excluded IDs with aliases, malformed evidence and linked payment aliases preserve all movement cents");

// A later immutable creation-ID collision invalidates a previously accepted
// exclusion, even if all numerical IDs are still unique.
{
 const repeated="a".repeat(32),model=fixture([row(1,{amount:7.25,creationId:repeated}),row(2,{amount:7.25,creationId:"b".repeat(32)})]);
 exclude(model);model.txns.push(row(9,{amount:.01,name:"Independiente QA",creationId:repeated}));
 const before=JSON.stringify(model),projection=resolveExclusions(model);
 assert.equal(projection.records[0].status,"stale");assert.equal(projection.excludedIds.size,0);
 assert.equal(projection.effectiveTxns.reduce((n,t)=>n+Math.round(t.amount*100),0),1451);
 assert.throws(()=>applyDuplicateReview(model,{action:"distinct",ids:[1,2],key:pairKey(...model.txns.slice(0,2))},fail),/cambió|identidad/);
 assert.equal(JSON.stringify(model),before);
}
