/** All rows remain present: a stale ID or amount must not silently alter a batch. */
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,readFileSync,existsSync,readdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawn} from "node:child_process";
import {createServer} from "node:net";
import {once} from "node:events";
import {batchSnapshotIndex,selectedTxnEvidence,expectedTxnEvidence,selectionStillCurrent,requireBatchTxnEvidence,reviewedPatchExpectation} from "../src/batchTxnEvidence.js";
import {txnDeletionIdentity,txnDeletionPlan} from "../src/transferEvidence.js";
import {pairKey} from "./reconciliationReviews.js";
import {overdueKey} from "../src/overdueApplied.js";
import {linkAssistedTransfer,unlinkAssistedTransfer} from "./assistedMetadata.js";
const store=new Map();let writes=0;
globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>{writes++;store.set(k,String(v))},removeItem:k=>{writes++;store.delete(k)},key:i=>[...store.keys()][i]??null,get length(){return store.size}};
globalThis.sessionStorage=globalThis.localStorage;
const {clientApi,seedToModel,HOUSEHOLD_GENERATION_KEY}=await import("../src/clientStore.js");
const {captureTxnDeletion}=await import("../src/singleTxnDeletion.js");
const {initialData}=await import("./initial.js");
const {normalizeImportModel}=await import("./importModel.js");
const {openDb,replaceModel}=await import("./db.js");
const fixture=()=>{
 const m=seedToModel(initialData(new Date(2026,11,30))),month=m.months.find(x=>x.year===2026&&x.month===12&&x.kind==="plan");
 m.accounts=[{id:1,name:"QA A",kind:"banco",openingBalance:200,sortOrder:1},{id:2,name:"QA B",kind:"banco",openingBalance:200,sortOrder:2}];
 const row=(id,extra={})=>({id,creationId:id.toString(16).padStart(32,"0"),monthId:month.id,week:4,section:"fijo",name:"QA "+id,amount:10,date:"2026-12-28",accountId:1,sortOrder:id,...extra});
 m.txns=[row(1),row(2),row(3),row(4,{section:"transferencia",transferGroupId:1,transferLeg:"out"}),row(5,{section:"transferencia",transferGroupId:1,transferLeg:"in",accountId:2})];
 m.plans=[];m.recurring=[];m.recurringDrafts=[];return normalizeImportModel(m);
};
const proof=(model,ids)=>{
 const index=batchSnapshotIndex(model.txns,model.settings,model),records=new Map(ids.map(id=>[id,selectedTxnEvidence(index,id)]));
 return expectedTxnEvidence(records,ids);
};
const reject=/movimientos cambiaron.*no se cambió nada/i;
const variants=[
 ["reused id",m=>{m.txns[2].creationId="a".repeat(32);m.txns[2].amount=99;}],
 ["same identity changed amount",m=>{m.txns[2].amount=99;}],
 ["same identity changed note",m=>{m.txns[2].notes="Edición QA";}],
 ["same identity moved account",m=>{m.txns[2].accountId=2;}]
];
const cases=[];
async function check(label,fn){try{await fn();console.log("PASS",label)}catch(e){cases.push(label);console.error("FAIL",label,e.message)}}
async function exercise(label,{reset,read,mutate,erase,eraseOne,mark,patchOne,storage}){
 for(const [name,alter] of variants)for(const [action,op] of [["delete",(ids,exp)=>erase(ids,exp)],["paid",(ids,exp)=>mark(ids,exp)]]){
  await check(label+" "+name+" "+action,async()=>{
   await reset(fixture());const base=await read(),ids=[1,2,3],expected=proof(base,ids);
   const changed=structuredClone(base);alter(changed);await mutate(changed);
   const before=await read(),bytes=storage();await assert.rejects(()=>op(ids,expected),reject);assert.deepEqual(await read(),before);assert.deepEqual(storage(),bytes,"no storage/DB/backup writes on rejection");
   await op([1,2],proof(before,[1,2]));assert.deepEqual((await read()).txns.find(r=>r.id===3),before.txns.find(r=>r.id===3));
  });
 }
 // The same proof must protect a single destructive gesture, even on
 // the original DELETE endpoint (not merely when checkboxes are selected).
 for(const [name,alter] of variants)await check(label+" single "+name,async()=>{
   await reset(fixture());const base=await read(),expected=proof(base,[3]),newer=structuredClone(base);alter(newer);await mutate(newer);
   const before=await read(),bytes=storage();await assert.rejects(()=>eraseOne(3,expected),reject);
   assert.deepEqual(await read(),before);assert.deepEqual(storage(),bytes,"single rejection writes nothing");
   await eraseOne(3,proof(before,[3]));assert.deepEqual((await read()).txns,before.txns.filter(t=>t.id!==3));
 });
 await check(label+" single opposite transfer leg changed",async()=>{
   await reset(fixture());const base=await read(),expected=proof(base,[4]),newer=structuredClone(base);newer.txns.find(t=>t.id===5).notes="QA changed opposite";await mutate(newer);
   const before=await read(),bytes=storage();await assert.rejects(()=>eraseOne(4,expected),reject);assert.deepEqual(await read(),before);assert.deepEqual(storage(),bytes);
   await eraseOne(4,proof(before,[4]));assert.deepEqual((await read()).txns,before.txns.filter(t=>![4,5].includes(t.id)));
 });
 await check(label+" single linked plan after confirmation",async()=>{
   const seed=fixture(),t=seed.txns[2];t.paid=1;seed.plans=[{id:41,creationId:"aa".repeat(16),name:t.name,amount:t.amount,section:"fijo",dueDate:t.date,accountId:1,saved:0,paidTxnId:null,paidDate:null,sortOrder:1}];
   await reset(seed);const base=await read(),expected=proof(base,[3]),changed=structuredClone(base);Object.assign(changed.plans[0],{paidTxnId:3,paidDate:t.date});await mutate(changed);
   const before=await read(),bytes=storage();await assert.rejects(()=>eraseOne(3,expected),reject);assert.deepEqual(await read(),before);assert.deepEqual(storage(),bytes);
   await eraseOne(1,proof(before,[1]));assert.deepEqual((await read()).plans,before.plans);
 });
 await check(label+" single malformed expected and old client",async()=>{
   await reset(fixture());const before=await read(),bytes=storage();
   await assert.rejects(()=>eraseOne(3,null),reject);assert.deepEqual(await read(),before);assert.deepEqual(storage(),bytes);
   await eraseOne(3,undefined);assert.deepEqual((await read()).txns,before.txns.filter(t=>t.id!==3));
 });
 // A reviewed PATCH must validate within its own write, not only on the UI.
 for(const [name,alter] of variants)await check(label+" single patch "+name,async()=>{
   await reset(fixture());const base=await read(),expected=proof(base,[3]),newer=structuredClone(base);alter(newer);await mutate(newer);
   const before=await read(),bytes=storage();await assert.rejects(()=>patchOne(3,{method:"QA reviewed"},expected),reject);
   assert.deepEqual(await read(),before);assert.deepEqual(storage(),bytes);
   await patchOne(3,{method:"QA reviewed"},proof(before,[3]));assert.equal((await read()).txns.find(t=>t.id===3).method,"QA reviewed");
 });
 await check(label+" single patch malformed expected and old client",async()=>{
   await reset(fixture());const before=await read(),bytes=storage();await assert.rejects(()=>patchOne(3,{method:"QA"},null),reject);
   assert.deepEqual(await read(),before);assert.deepEqual(storage(),bytes);
   await patchOne(3,{method:"QA old"},undefined);assert.equal((await read()).txns.find(t=>t.id===3).method,"QA old");
 });
 // Only explicitly independent fields of the same modern ordinary row
 // can retain a prior confirmed edit. All other financial evidence stays strict.
 for(const [name,first,second] of [
  ["amount then notes",{amount:99.01},{notes:"QA segundo"}],
  ["notes then amount",{notes:"QA primero"},{amount:44.55}],
  ["method then time",{method:"QA ACH"},{time:"10:30:00"}]
 ])await check(label+" independent "+name,async()=>{
  await reset(fixture());const base=await read(),prior=proof(base,[3]),changed=structuredClone(base);
  Object.assign(changed.txns[2],first);await mutate(changed);
  const before=await read();await patchOne(3,second,reviewedPatchExpectation(second,prior));
  const after=await read();for(const [key,value] of Object.entries({...first,...second}))assert.equal(after.txns[2][key],value);
  assert.deepEqual(after.txns.filter(t=>t.id!==3),before.txns.filter(t=>t.id!==3));
 });
 for(const [name,alter,body] of [
  ["same edited field",m=>{m.txns[2].notes="QA otro";},{notes:"QA nuevo"}],
  ["identity reuse",m=>{m.txns[2].creationId="b".repeat(32);},{notes:"QA nuevo"}],
  ["account changed",m=>{m.txns[2].accountId=2;},{notes:"QA nuevo"}],
  ["date changed",m=>{m.txns[2].date="2026-12-27";},{notes:"QA nuevo"}],
  ["paid status changed",m=>{m.txns[2].paid=1;},{notes:"QA nuevo"}]
 ])await check(label+" independent reject "+name,async()=>{
  await reset(fixture());const base=await read(),prior=proof(base,[3]),changed=structuredClone(base);alter(changed);await mutate(changed);
  const before=await read(),bytes=storage();await assert.rejects(()=>patchOne(3,body,reviewedPatchExpectation(body,prior)),reject);assert.deepEqual(await read(),before);assert.deepEqual(storage(),bytes);
 });
 await check(label+" independent legacy and transfer remain strict",async()=>{
  const legacy=fixture();legacy.txns[2].creationId=null;await reset(legacy);let base=await read(),prior=proof(base,[3]),changed=structuredClone(base);changed.txns[2].amount=99.01;await mutate(changed);
  let before=await read(),bytes=storage();await assert.rejects(()=>patchOne(3,{notes:"QA nuevo"},reviewedPatchExpectation({notes:"QA nuevo"},prior)),reject);assert.deepEqual(await read(),before);assert.deepEqual(storage(),bytes);
  await reset(fixture());base=await read();prior=proof(base,[4]);changed=structuredClone(base);changed.txns[4].notes="QA otra pata";await mutate(changed);
  before=await read();bytes=storage();await assert.rejects(()=>patchOne(4,{amount:40},reviewedPatchExpectation({amount:40},prior)),reject);assert.deepEqual(await read(),before);assert.deepEqual(storage(),bytes);
 });
 await check(label+" independent linked plan remains strict",async()=>{
  const seed=fixture(),t=seed.txns[2];t.paid=1;seed.plans=[{id:41,creationId:"aa".repeat(16),name:t.name,amount:t.amount,section:"fijo",dueDate:t.date,accountId:1,saved:0,paidTxnId:null,paidDate:null,sortOrder:1}];
  await reset(seed);const base=await read(),prior=proof(base,[3]),changed=structuredClone(base);Object.assign(changed.plans[0],{paidTxnId:3,paidDate:t.date});await mutate(changed);
  const before=await read(),bytes=storage();await assert.rejects(()=>patchOne(3,{notes:"QA nuevo"},reviewedPatchExpectation({notes:"QA nuevo"},prior)),reject);assert.deepEqual(await read(),before);assert.deepEqual(storage(),bytes);
 });
 await check(label+" independent malformed or unsupported envelope rejects",async()=>{
  await reset(fixture());const before=await read(),bytes=storage(),prior=proof(before,[3]);
  for(const [body,envelope] of [[{notes:"QA"},{mode:"other",snapshot:prior}],[{notes:"QA"},{mode:"independent-field",snapshot:[]}],[{accountId:2},{mode:"independent-field",snapshot:prior}],[{notes:"QA",amount:99},{mode:"independent-field",snapshot:prior}]])await assert.rejects(()=>patchOne(3,body,envelope),reject);
  assert.deepEqual(await read(),before);assert.deepEqual(storage(),bytes);
 });
 const reviewId="12345678-1234-4321-8765-123456789abc",reopenId="12345678-1234-4321-8765-123456789abd";
 const decision=m=>({action:"distinct",ids:[2,3],key:pairKey(m.txns[1],m.txns[2]),at:"2026-12-29T12:00:00Z"});
 const reviewFixture=()=>{const m=fixture();m.txns[1].name=m.txns[2].name="QA conciliación";return m;};
 for(const mode of ["added","reopened"])for(const [action,op] of [["delete",(ids,e)=>erase(ids,e)],["paid",(ids,e)=>mark(ids,e)]]){
  await check(label+" review "+mode+" "+action,async()=>{
   const seed=reviewFixture();
   if(mode==="reopened")seed.settings.reconciliationReviews={[reviewId]:decision(seed)};
   await reset(seed);const base=await read(),expected=proof(base,[1,2,3]);
   const changed=structuredClone(base);
   changed.settings.reconciliationReviews=mode==="added"?{[reviewId]:decision(changed)}:{...changed.settings.reconciliationReviews,[reopenId]:{action:"reopen",targets:[reviewId],at:"2026-12-30T12:00:00Z"}};
   await mutate(changed);
   const before=await read(),bytes=storage();
   assert.equal(Object.keys(before.settings.reconciliationReviews).length,mode==="added"?1:2,"review was persisted");
   await assert.rejects(()=>op([1,2,3],expected),reject);assert.deepEqual(await read(),before);assert.deepEqual(storage(),bytes);
   await op([1],proof(before,[1]));const after=await read();assert.deepEqual(after.settings.reconciliationReviews,before.settings.reconciliationReviews);
   assert.deepEqual(after.txns.filter(t=>[2,3].includes(t.id)),before.txns.filter(t=>[2,3].includes(t.id)));
  });
 }
 await check(label+" unrelated review does not invalidate selected movement",async()=>{
  await reset(reviewFixture());const base=await read(),expected=proof(base,[1]);
  const changed=structuredClone(base);changed.settings.reconciliationReviews={[reviewId]:decision(changed)};await mutate(changed);
  const before=await read();await mark([1],expected);const after=await read();
  assert.deepEqual(after.settings.reconciliationReviews,before.settings.reconciliationReviews);assert.equal(after.txns.find(t=>t.id===1).paid,1);
 });
 // Existing links are separate from the ledger row. A newly linked actual
 // must not be removed by a selection from before that confirmation.
 for(const type of ["direct","partial","recurring"])for(const [action,op] of [["delete",(ids,e)=>erase(ids,e)],["paid",(ids,e)=>mark(ids,e)]]){
  await check(label+" newly linked "+type+" "+action,async()=>{
   const seed=fixture(),t=seed.txns[2];t.paid=1;
   seed.plans=[{id:41,creationId:"a1".repeat(16),name:t.name,amount:type==="partial"?20:10,section:"fijo",dueDate:t.date,accountId:1,saved:0,paidTxnId:null,paidDate:null,sortOrder:1}];
   if(type==="recurring")seed.recurring=[{id:42,creationId:"a2".repeat(16),kind:"recurring",cadence:"monthly",name:t.name,section:t.section,amount:t.amount,accountId:1,startDate:t.date,dayOfMonth:28,active:true,sortOrder:1}];
   await reset(seed);const base=await read(),expected=proof(base,[1,2,3]),changed=structuredClone(base),actual=changed.txns.find(t=>t.id===3);
   if(type==="direct")Object.assign(changed.plans[0],{paidTxnId:actual.id,paidDate:actual.date});
   else if(type==="partial")changed.plans[0].partialLinks={["a3".repeat(16)]:{txnId:actual.id,txnCreationId:actual.creationId,cents:1000,date:actual.date,section:actual.section,accountId:actual.accountId,name:actual.name,notes:String(actual.notes??""),paid:1,reviewedRemaining:2000,acceptExcess:false}};
   else changed.recurringDrafts=[{id:43,creationId:"a4".repeat(16),recurringId:42,monthId:actual.monthId,txnId:actual.id,date:actual.date,amount:actual.amount,section:actual.section,name:actual.name,accountId:actual.accountId,status:"confirmed",sortOrder:1}];
   await mutate(changed);
   const before=await read(),bytes=storage();
   if(type==="direct")assert.equal(before.plans[0].paidTxnId,3);
   else if(type==="partial")assert.equal(Object.values(before.plans[0].partialLinks)[0].txnId,3);
   else assert.equal(before.recurringDrafts[0].txnId,3);
   await assert.rejects(()=>op([1,2,3],expected),reject);assert.deepEqual(await read(),before);assert.deepEqual(storage(),bytes);
   await op([1,2],proof(before,[1,2]));const after=await read();assert.deepEqual(after.plans,before.plans);assert.deepEqual(after.recurringDrafts,before.recurringDrafts);assert.deepEqual(after.txns.find(t=>t.id===3),before.txns.find(t=>t.id===3));
  });
 }
 await check(label+" removing an observed plan link invalidates selection",async()=>{
  const seed=fixture(),t=seed.txns[2];t.paid=1;
  seed.plans=[{id:41,creationId:"a1".repeat(16),name:t.name,amount:10,section:"fijo",dueDate:t.date,accountId:1,saved:0,paidTxnId:3,paidDate:t.date,sortOrder:1}];
  await reset(seed);const base=await read(),expected=proof(base,[3]),changed=structuredClone(base);
  Object.assign(changed.plans[0],{paidTxnId:null,paidDate:null});await mutate(changed);
  const before=await read(),bytes=storage();await assert.rejects(()=>erase([3],expected),reject);assert.deepEqual(await read(),before);assert.deepEqual(storage(),bytes);
  await erase([3],proof(before,[3]));assert.ok(!(await read()).txns.some(t=>t.id===3));
 });
 await check(label+" unrelated plan link does not invalidate selection",async()=>{
  const seed=fixture(),t=seed.txns[2];t.paid=1;await reset(seed);const base=await read(),expected=proof(base,[1]),changed=structuredClone(base);
  changed.plans=[{id:41,creationId:"a1".repeat(16),name:t.name,amount:10,section:"fijo",dueDate:t.date,accountId:1,saved:0,paidTxnId:3,paidDate:t.date,sortOrder:1}];await mutate(changed);
  const before=await read();await mark([1],expected);const after=await read();
  assert.deepEqual(after.plans,before.plans);assert.equal(after.txns.find(t=>t.id===1).paid,1);
 });
 // A debt payment can gain evidence of overdue months applied without any
 // ledger-row edit. Keep that evidence until the person reselects knowingly.
 for(const legacy of [false,true]){
  await check(label+" newly marked overdue payment "+(legacy?"legacy":"modern"),async()=>{
   const seed=fixture(),t=seed.txns[2];t.section="deuda";t.name="Deuda QA marcada";if(legacy)delete t.creationId;
   seed.debts=[{id:1,name:t.name,currentBalance:1000,minPayment:10,apr:.24,dueDay:28,overdueMonths:2,sortOrder:1}];
   await reset(normalizeImportModel(seed));const base=await read(),expected=proof(base,[1,2,3]),changed=structuredClone(base),actual=changed.txns.find(t=>t.id===3);
   changed.debts[0].overdueMonths=1;changed.debts[0].overdueApplied=[{key:overdueKey(actual),amount:10}];await mutate(changed);
   const before=await read(),bytes=storage();assert.equal(before.debts[0].overdueApplied[0].key,overdueKey(actual));assert.equal(before.debts[0].overdueMonths,1);
   await assert.rejects(()=>erase([1,2,3],expected),reject);assert.deepEqual(await read(),before);assert.deepEqual(storage(),bytes);
   await erase([1,2],proof(before,[1,2]));const after=await read();assert.deepEqual(after.debts,before.debts);assert.deepEqual(after.txns.find(t=>t.id===3),before.txns.find(t=>t.id===3));
  });
 }
 await check(label+" unrelated overdue evidence does not invalidate selection",async()=>{
  const seed=fixture(),t=seed.txns[2];t.section="deuda";t.name="Deuda QA marcada";
  seed.debts=[{id:1,name:t.name,currentBalance:1000,minPayment:10,apr:.24,dueDay:28,overdueMonths:2,sortOrder:1}];
  await reset(normalizeImportModel(seed));const base=await read(),expected=proof(base,[1]),changed=structuredClone(base);
  changed.debts[0].overdueMonths=1;changed.debts[0].overdueApplied=[{key:overdueKey(changed.txns[2]),amount:10}];await mutate(changed);
  const before=await read();await erase([1],expected);assert.deepEqual((await read()).debts,before.debts);
 });
 // A pair separately confirmed as a planned transfer is a real obligation.
 // Its confirmation can change with no changes to the selected ledger legs.
 const transferPlanId="b1".repeat(16),transferEventId="b2".repeat(16),transferDate="2026-12-28";
 const transferFixture=()=>{
  const seed=fixture();seed.txns.filter(t=>[4,5].includes(t.id)).forEach(t=>t.name="Traspaso QA");
  seed.settings.assistedPlanning={version:1,transfers:{[transferPlanId]:{name:"Traspaso QA",section:"transferencia",amount:10,accountId:1,toAccountId:2,dueDate:transferDate,category:null}},templates:{}};
  return normalizeImportModel(seed);
 };
 const confirmTransfer=m=>linkAssistedTransfer(m,{id:transferPlanId,outId:4,inId:5,date:transferDate,amount:10},"2026-12-30",()=>transferEventId);
 for(const mode of ["linked","revoked"]){
  await check(label+" assisted transfer "+mode+" after selection",async()=>{
   const seed=transferFixture();if(mode==="revoked")seed.settings.assistedPlanning=confirmTransfer(seed);
   await reset(seed);const base=await read(),expected=proof(base,[4]),changed=structuredClone(base);
   changed.settings.assistedPlanning=mode==="linked"?confirmTransfer(changed):unlinkAssistedTransfer(changed.settings.assistedPlanning,transferPlanId,transferEventId,4,5);
   await mutate(changed);const before=await read(),bytes=storage();assert.ok(before.settings.assistedPlanning.transfers[transferPlanId].links[transferEventId]);
   await assert.rejects(()=>erase([4],expected),reject);assert.deepEqual(await read(),before);assert.deepEqual(storage(),bytes);
   await erase([1],proof(before,[1]));const after=await read();assert.deepEqual(after.settings.assistedPlanning,before.settings.assistedPlanning);assert.deepEqual(after.txns.filter(t=>[4,5].includes(t.id)),before.txns.filter(t=>[4,5].includes(t.id)));
  });
 }
 await check(label+" unrelated assisted transfer link does not invalidate selection",async()=>{
  await reset(transferFixture());const base=await read(),expected=proof(base,[1]),changed=structuredClone(base);changed.settings.assistedPlanning=confirmTransfer(changed);await mutate(changed);
  const before=await read();await erase([1],expected);assert.deepEqual((await read()).settings.assistedPlanning,before.settings.assistedPlanning);
 });
 await check(label+" other transfer leg changed",async()=>{
  await reset(fixture());const base=await read(),expected=proof(base,[4]);assert.deepEqual(expected.map(x=>x[0]),[4,5]);
  const changed=structuredClone(base);changed.txns.find(t=>t.id===5).notes="Otro dispositivo";await mutate(changed);
  const before=await read(),bytes=storage();await assert.rejects(()=>erase([4],expected),reject);assert.deepEqual(await read(),before);assert.deepEqual(storage(),bytes);
  await erase([4],proof(before,[4]));assert.deepEqual((await read()).txns.map(t=>t.id),[1,2,3]);
 });
 await check(label+" incomplete and forged expectation fail",async()=>{
  await reset(fixture());const before=await read(),bytes=storage();
  for(const expected of [[],null,proof(before,[1]),[...proof(before,[1,2]),proof(before,[3])[0]]]){
   await assert.rejects(()=>mark([1,2],expected),reject);assert.deepEqual(await read(),before);assert.deepEqual(storage(),bytes);
  }
  await mark([1,2],proof(before,[1,2]));assert.ok((await read()).txns.filter(t=>[1,2].includes(t.id)).every(t=>t.paid===1));
 });
 await check(label+" legacy exact fields and old-client compatible",async()=>{
  const m=fixture();delete m.txns[0].creationId;await reset(m);const before=await read();
  await mark([1],proof(before,[1]));assert.equal((await read()).txns.find(t=>t.id===1).paid,1);
  await erase([2],undefined);assert.ok(!(await read()).txns.some(t=>t.id===2));
 });
}
const localStorageSnapshot=()=>[writes,[...store]];
await exercise("Pages",{reset:f=>clientApi.applySyncedModel(f),read:()=>clientApi.exportModel(),mutate:f=>clientApi.applySyncedModel(f),erase:(ids,e)=>Promise.resolve().then(()=>clientApi.deleteTxns(ids,e)),eraseOne:(id,e)=>Promise.resolve().then(()=>clientApi.deleteTxn(id,e)),mark:(ids,e)=>Promise.resolve().then(()=>clientApi.patchTxns(ids,{paid:true},e)),patchOne:(id,body,e)=>Promise.resolve().then(()=>clientApi.patchTxn(id,body,e)),storage:localStorageSnapshot});
// A bank confirmation written by another tab changes the selected transaction
// even if all scalar ledger fields remain byte-for-byte identical. The bank
// metadata contract is Pages-only (SQLite has no bank import column).
for(const [action,op] of [["delete",(ids,e)=>clientApi.deleteTxns(ids,e)],["paid",(ids,e)=>clientApi.patchTxns(ids,{paid:true},e)]]){
 for(const [name,previous,next] of [
  ["bank confirmation added",null,{ref:"b1:a:1",text:"QA settled"}],
  ["bank confirmation changed",{ref:"b1:a:1",text:"QA settled"},{ref:"b1:b:1",text:"QA posted"}],
  ["bank confirmation removed",{ref:"b1:a:1",text:"QA settled"},null],
 ]){
  await check("Pages "+name+" "+action,async()=>{
   const seed=fixture();if(previous)seed.txns[2].bank=previous;await clientApi.applySyncedModel(seed);
   const base=await clientApi.exportModel(),ids=[1,2,3],expected=proof(base,ids);
   const newer=structuredClone(base);if(next)newer.txns[2].bank=next;else delete newer.txns[2].bank;
   await clientApi.applySyncedModel(newer);
   const before=await clientApi.exportModel(),bytes=localStorageSnapshot();
   await assert.rejects(()=>Promise.resolve().then(()=>op(ids,expected)),reject);
   assert.deepEqual(await clientApi.exportModel(),before);assert.deepEqual(localStorageSnapshot(),bytes);
   await op([1,2],proof(before,[1,2]));assert.deepEqual((await clientApi.exportModel()).txns.find(t=>t.id===3),before.txns.find(t=>t.id===3));
  });
 }
}
await check("Pages bank confirmation on other transfer leg",async()=>{
 await clientApi.applySyncedModel(fixture());
 const base=await clientApi.exportModel(),expected=proof(base,[4]);
 const newer=structuredClone(base);newer.txns.find(t=>t.id===5).bank={ref:"b1:c:1",text:"QA transfer"};
 await clientApi.applySyncedModel(newer);
 const before=await clientApi.exportModel(),bytes=localStorageSnapshot();
 await assert.rejects(()=>Promise.resolve().then(()=>clientApi.deleteTxns([4],expected)),reject);
 assert.deepEqual(await clientApi.exportModel(),before);assert.deepEqual(localStorageSnapshot(),bytes);
 await clientApi.deleteTxns([4],proof(before,[4]));
 assert.deepEqual((await clientApi.exportModel()).txns.map(t=>t.id),[1,2,3]);
});
const dir=mkdtempSync(join(tmpdir(),"pf-stale-batch-")),file=join(dir,"test.db");let child;
try{
 const sock=createServer();await new Promise(r=>sock.listen(0,"127.0.0.1",r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 child=spawn(process.execPath,[new URL("./index.js",import.meta.url).pathname],{env:{...process.env,PORT:String(port),PANEL_HOST:"127.0.0.1",DB_PATH:file,PANEL_BACKUPS_DIR:join(dir,"backups")},stdio:"ignore"});
 const root="http://127.0.0.1:"+port;
 async function call(method,route,body){const res=await fetch(root+route,{method,headers:{"Content-Type":"application/json"},body:body==null?undefined:JSON.stringify(body)});const value=await res.json();if(!res.ok)throw Error(value.error||String(res.status));return value;}
 let ready=false;for(let i=0;i<60;i++){try{await call("GET","/api/health");ready=true;break;}catch{/* wait local */}await new Promise(r=>setTimeout(r,100));}assert.ok(ready);
 const reset=async f=>{const db=openDb(file);replaceModel(db,f);db.close();await call("POST","/api/undo/clear",{});};
 await exercise("HTTP SQLite",{reset,read:()=>call("GET","/api/export.json"),mutate:reset,erase:(ids,e)=>call("POST","/api/txns/batch-delete",{ids,expected:e}),eraseOne:(id,e)=>call("DELETE","/api/txns/"+id,e===undefined?undefined:{expected:e}),mark:(ids,e)=>call("POST","/api/txns/batch-patch",{ids,patch:{paid:true},expected:e}),patchOne:(id,body,e)=>call("PATCH","/api/txns/"+id,e===undefined?body:{...body,expected:e}),storage:()=>[readFileSync(file),existsSync(join(dir,"backups"))?readdirSync(join(dir,"backups")).sort().map(n=>[n,readFileSync(join(dir,"backups",n))]):[]]});
}finally{if(child?.exitCode===null){child.kill();await once(child,"exit");}rmSync(dir,{recursive:true,force:true});}
const original=fixture(),index=batchSnapshotIndex(original.txns),records=new Map([[1,selectedTxnEvidence(index,1)],[2,selectedTxnEvidence(index,2)]]);
const changed=structuredClone(original);changed.txns[1].creationId="b".repeat(32);
assert.deepEqual([...selectionStillCurrent(records,batchSnapshotIndex(changed.txns)).keys()],[1]);
const dup=structuredClone(original);dup.txns.push({...dup.txns[0],id:6,creationId:dup.txns[0].creationId.toUpperCase()});
assert.equal(selectedTxnEvidence(batchSnapshotIndex(dup.txns),1),null);
assert.throws(()=>requireBatchTxnEvidence(dup.txns,[1],proof(original,[1])),reject);
const bankOriginal=fixture();bankOriginal.txns[0].bank={ref:"b1:a:1",text:"QA"};
const bankIndex=batchSnapshotIndex(bankOriginal.txns),bankRecords=new Map([[1,selectedTxnEvidence(bankIndex,1)]]);
const reordered=structuredClone(bankOriginal);reordered.txns[0].bank={text:"QA",ref:"b1:a:1"};
assert.deepEqual([...selectionStillCurrent(bankRecords,batchSnapshotIndex(reordered.txns)).keys()],[1],"bank field order is irrelevant");
reordered.txns[0].bank.text="Changed QA";
assert.deepEqual([...selectionStillCurrent(bankRecords,batchSnapshotIndex(reordered.txns)).keys()],[],"bank evidence changes selection");
bankOriginal.txns[0].bank.text="Mutated in place QA";
assert.deepEqual([...selectionStillCurrent(bankRecords,batchSnapshotIndex(bankOriginal.txns)).keys()],[],"snapshot owns immutable bank evidence");
// Legacy textual months are displayed canonically by compute. The proof must
// be identical to the raw household and must not make the row impossible to delete.
const rawLegacy=fixture(),marked=rawLegacy.txns[2];marked.section="deuda";marked.name="Deuda QA";
rawLegacy.debts=[{id:1,name:marked.name,overdueMonths:"2",minPayment:10,overdueApplied:[{key:overdueKey(marked),amount:10}]}];
const viewLegacy={...rawLegacy,debts:rawLegacy.debts.map(d=>({...d,overdueMonths:2}))},legacyProof=proof(viewLegacy,[marked.id]);
assert.doesNotThrow(()=>requireBatchTxnEvidence(rawLegacy.txns,[marked.id],legacyProof,undefined,rawLegacy.settings,rawLegacy));
const alias=structuredClone(rawLegacy);alias.debts[0].overdueApplied=[{key:`i:${marked.id}|${marked.date}`,amount:10}];
assert.throws(()=>requireBatchTxnEvidence(alias.txns,[marked.id],legacyProof,undefined,alias.settings,alias),reject);
// Preflight must retain the standalone identity contract, including malformed
// aliases, exact object membership and ambiguous creations. The original
// single-target resolver remains the independent oracle.
const resolveFailure=(message,status)=>{throw Object.assign(Error(message),{status});};
const resultOf=fn=>{try{return {result:fn()};}catch(error){return {message:error.message,status:error.status};}};
const oraclePlan=(rows,selected)=>{
 const unique=new Map();
 for(const row of selected){
  const result=txnDeletionIdentity(rows,row,resolveFailure),key=JSON.stringify(result.ids.slice().sort((a,b)=>a-b));
  if(!unique.has(key))unique.set(key,result);
 }
 return [...unique.values()];
};
const seedRows=()=>fixture().txns.map(t=>({...t}));
const transforms=[
 rows=>rows,
 rows=>{rows[4].transfer_group_id="1";return rows;},
 rows=>{rows[4].transfer_group_id=2;return rows;},
 rows=>{rows.push({...rows[4],id:9,transferGroupId:2,transfer_group_id:3});return rows;},
 rows=>{rows.push({...rows[4],id:"5",transferGroupId:1});return rows;},
 rows=>{rows.push({...rows[0],id:"4",creationId:"ef".repeat(16)});return rows;},
 rows=>{rows[1].id="4";return rows;},
 rows=>{rows[1].transfer_group_id=1;return rows;},
 rows=>{rows[1].creationId=rows[4].creationId.toUpperCase();return rows;},
 rows=>{rows[4].transferGroupId="1";return rows;},
 rows=>{rows[4].transferGroupId=[1];return rows;},
 rows=>{rows[4].transferGroupId=null;return rows;},
 rows=>{rows[4].transferLeg="out";return rows;},
 rows=>{rows[4].id=rows[3].id;return rows;},
 rows=>{rows.splice(4,1);return rows;},
 rows=>{rows.push(rows[4]);return rows;},
 rows=>{rows.push({...rows[4],id:8,transferGroupId:2,transfer_group_id:3,creationId:"ff".repeat(16)});rows.push({...rows[3],id:10,transferGroupId:3,transfer_group_id:1,creationId:"ee".repeat(16)});return rows;},
];
let equivalence=0;
for(const [mode,alter] of transforms.entries()){
 const input=alter(seedRows());
 for(const rows of [input,input.slice().reverse()]){
  const before=JSON.stringify(rows);
  for(const a of rows)for(const b of rows){
   const selected=[a,b,a];
   assert.deepEqual(resultOf(()=>txnDeletionPlan(rows,selected,resolveFailure)),resultOf(()=>oraclePlan(rows,selected)),"identity parity "+mode);
   equivalence++;
  }
  assert.equal(JSON.stringify(rows),before);
 }
}
console.log("PASS batch resolver equivalence",equivalence,"ordered selections including aliases/orphans/duplicate identities");
// Count actual indexed reads, rather than use a timing threshold dependent on
// CPU/network conditions. 80 selected transfers should reuse one ledger
// scan instead of repeatedly traversing every row for each selection.
const large=Array.from({length:2000},(_,i)=>({id:i+1,creationId:(i+1).toString(16).padStart(32,"0"),section:i<160?"transferencia":"fijo",transferGroupId:i<160?1+Math.floor(i/2):null,transferLeg:i<160?(i%2?"in":"out"):null,amount:10,accountId:1+i%2,date:"2026-12-28"}));
let indexedReads=0;
const tracked=new Proxy(large,{get(target,key,receiver){if(typeof key==="string"&&/^\d+$/.test(key))indexedReads++;return Reflect.get(target,key,receiver);}});
const picked=large.filter((_,i)=>i<160&&i%2===0);
const plan=txnDeletionPlan(tracked,picked,resolveFailure);
assert.equal(plan.length,80);assert.deepEqual(plan.flatMap(p=>p.ids),large.slice(0,160).map(t=>t.id));
const preflightReads=indexedReads;indexedReads=0;
const largeIndex=batchSnapshotIndex(tracked);
const largeRecords=new Map(picked.map(row=>[row.id,selectedTxnEvidence(largeIndex,row.id)]));
assert.equal(selectionStillCurrent(largeRecords,largeIndex),largeRecords);
assert.equal(expectedTxnEvidence(largeRecords,picked.map(row=>row.id)).length,160);
console.log("batch ledger indexed reads",JSON.stringify({rows:large.length,selected:picked.length,preflightReads,selectionReads:indexedReads}));
assert.ok(preflightReads<=large.length*8,"preflight repeatedly scans whole ledger");
assert.ok(indexedReads<=large.length*8,"selection repeatedly scans whole ledger");
const reversed=large.slice().reverse();
let writeReads=0;
const writeRows=new Proxy(reversed,{get(target,key,receiver){if(typeof key==="string"&&/^\d+$/.test(key))writeReads++;return Reflect.get(target,key,receiver);}});
const ids=picked.map(row=>row.id),expected=expectedTxnEvidence(largeRecords,ids);
assert.doesNotThrow(()=>requireBatchTxnEvidence(writeRows,ids,expected));
console.log("batch write proof indexed reads",writeReads);
assert.ok(writeReads<=large.length*8,"write proof repeatedly searches whole ledger");
// The UI closure owns the proof rather than refreshing it at confirmation.
await clientApi.applySyncedModel(fixture());
const rendered=await clientApi.state(),displayed=rendered.ledger.flatMap(b=>b.transactions).find(t=>t.id===3);
const captured=captureTxnDeletion(rendered,displayed),rawBefore=clientApi.exportModel();
assert.deepEqual(await captured(),proof(rawBefore,[3]));
const wrong={...displayed,creationId:"ff".repeat(16)};
await assert.rejects(captureTxnDeletion(rendered,wrong),reject);
const priorGeneration=localStorage.getItem(HOUSEHOLD_GENERATION_KEY);
localStorage.setItem(HOUSEHOLD_GENERATION_KEY,"qa-new-household");
await assert.rejects(captured,/El hogar cambió/);
if(priorGeneration===null)localStorage.removeItem(HOUSEHOLD_GENERATION_KEY);else localStorage.setItem(HOUSEHOLD_GENERATION_KEY,priorGeneration);
assert.deepEqual(clientApi.exportModel(),rawBefore);
console.log("PASS single gesture captures displayed identity and rejects changed household");
assert.deepEqual(cases,[]);console.log("PASS batch selection proof: both stores, 67 batch, 14 single deletion, 10 strict single patch and independent field directed write cases, no write on stale evidence");
