import assert from "node:assert/strict";
import { reconciliationFindings } from "../src/reconciliation.js";
import { makeAssignmentPreview, verifyAssignmentPreview, verifyAssignmentUndo, grossAmount } from "../src/reconciliationBatch.js";
import { assignBatch, signature } from "../src/batch.js";
import { clientApi, seedToModel } from "../src/clientStore.js";
import { initialData } from "./initial.js";
const accounts=[{id:1,name:"Banco QA",kind:"banco"},{id:2,name:"Tarjeta QA",kind:"tarjeta"}];
const row=(id,amount,accountId=null,extra={})=>({id,monthId:1,name:"Compra",date:"2026-12-18",week:3,section:"variable",amount,accountId,transferGroupId:null,...extra});
const txns=[row(1,10.25),row(2,10.25),row(3,20.1,999),row(4,null),row(5,11,null,{transferGroupId:1}),row(6,20.35,1)];
const state=rows=>({accounts:{rows:accounts},ledger:[{month:{id:1,label:"Dic-2026"},transactions:rows}]});
const initial=state(txns),findings=reconciliationFindings(initial),preview=makeAssignmentPreview(findings,accounts[0]);
assert.deepEqual(findings.withoutAccount.map(t=>t.id),[1,2,3],"invalid references remain in individual reconciliation");
assert.deepEqual(preview.rows.map(t=>t.id),[1,2],"invalid references and transfers cannot enter batch");
assert.equal(grossAmount(preview.rows),20.50);
const selected=new Set([1,2]);
const expected=verifyAssignmentPreview(initial,preview,selected);
assert.deepEqual(expected,preview.rows.map(({id,signature})=>({id,signature})));
const afterFirst=structuredClone(txns);afterFirst[0].accountId=1;
assert.doesNotThrow(()=>verifyAssignmentPreview(state(afterFirst),preview,new Set([2]),[1]),"Node fallback tolerates its own confirmed first assignment in duplicate pair");
afterFirst[0].notes="Concurrent change";
assert.throws(()=>verifyAssignmentPreview(state(afterFirst),preview,new Set([2]),[1]),/coincidencias cambiaron/);
const changed=structuredClone(txns);changed[1].mood="otra";
assert.throws(()=>verifyAssignmentPreview(state(changed),preview,selected),/grupo cambió/);
const newDuplicate=[...txns,row(9,10.25,2)];
assert.throws(()=>verifyAssignmentPreview(state(newDuplicate),preview,selected),/coincidencias cambiaron/);
const model={txns:structuredClone(txns),accounts},inverse=assignBatch(model,expected,1);
assert.deepEqual(verifyAssignmentUndo(state(model.txns),inverse),inverse);
assert.throws(()=>verifyAssignmentUndo(state(model.txns.filter(t=>t.id!==1)),inverse),/grupo cambió/,"excluded ledger row cannot be undone");
assert.equal(signature(model.txns[0]),inverse[0].signature);
const subset=makeAssignmentPreview(findings,accounts[0],new Set([1,3,4,5,6]));
assert.deepEqual(subset.rows.map(t=>t.id),[1],"ledger selection excludes ineligible rows and other unselected rows");
assert.ok(subset.rows[0].duplicate,"a duplicate outside the selected scope still requires review");
assert.deepEqual(verifyAssignmentPreview(initial,subset,new Set([1])),[{id:1,signature:subset.rows[0].signature}]);
assert.throws(()=>verifyAssignmentPreview(initial,subset,new Set([1,2])),/selección ya no es válida/);
assert.throws(()=>verifyAssignmentPreview(state(newDuplicate),subset,new Set([1])),/coincidencias cambiaron/);
console.log("PASS eligibility excludes dangling IDs, cents, own sequential writes, full evidence and effective undo");

// A successful scoped assignment must invalidate a prior global deletion
// snapshot in both persisted state and the immediate action response.
const raw=new Map(), key="panel-financiero-model-v1";
globalThis.localStorage={getItem:k=>raw.get(k)??null,setItem:(k,v)=>raw.set(k,String(v)),removeItem:k=>raw.delete(k)};
const fixture=seedToModel(initialData(new Date(2026,11,24)));
fixture.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic 2026",sortOrder:1}];
fixture.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1}];
fixture.txns=[row(1,10.25),row(2,20.5)];
await clientApi.importModel(fixture,{replace:true});
clientApi.beginUndoGroup("delete-qa");
assert.ok((await clientApi.deleteTxn(2)).undo);
clientApi.beginUndoGroup(null);
const before=JSON.parse(raw.get(key)).txns[0];
clientApi.beginUndoGroup("assign-qa");
const result=await clientApi.batchAccount([{id:before.id,signature:signature(before)}],1);
clientApi.beginUndoGroup(null);
assert.equal(result.undo,null,"immediate response does not show obsolete global undo");
assert.equal((await clientApi.state()).undo,null);
assert.deepEqual(JSON.parse(raw.get(key)).txns.map(t=>[t.id,t.accountId]),[[1,1]]);
assert.throws(()=>clientApi.undo(),/nada que deshacer/);
await clientApi.batchAccount(result.inverse,null);
assert.deepEqual(JSON.parse(raw.get(key)).txns.map(t=>[t.id,t.accountId]),[[1,null]],"scoped inverse still restores only the account");
console.log("PASS Pages batch assignment response invalidates global undo; scoped inverse works");

// Bank linkage may add only provenance to a previously assigned, dated row.
// A historical inverse must not remove the account and break statement dedupe.
const bank={ref:"b1:abc123:1",text:"Movimiento QA"};
const linked={...model.txns[0],bank};
const linkedModel={...model,txns:model.txns.map(t=>t.id===linked.id?linked:t)};
const linkedBefore=structuredClone(linkedModel);
assert.notEqual(signature(linked),inverse[0].signature);
assert.notEqual(signature(linked),signature({...linked,bank:{...bank,ref:"b1:abc123:2"}}));
assert.notEqual(signature(linked),signature({...linked,bank:{...bank,text:"Descripción corregida"}}));
assert.throws(()=>assignBatch(linkedModel,inverse,null),/grupo cambió/);
assert.deepEqual(linkedModel,linkedBefore,"no row is detached, including the other valid inverse");
assert.throws(()=>verifyAssignmentUndo(state(linkedModel.txns),inverse),/grupo cambió/);
// Even a freshly constructed matching signature cannot mutate a bank row.
assert.throws(()=>assignBatch(linkedModel,[{id:linked.id,signature:signature(linked)}],null),/grupo cambió/);
assert.throws(()=>verifyAssignmentUndo(state(linkedModel.txns),[{id:linked.id,signature:signature(linked)}]),/grupo cambió/);
const orphanBank=row(11,17.25,null,{bank}),badBank=row(12,19.5,null,{bank:{ref:"malformed",text:"QA"}});
const bankRows=[...txns,orphanBank,badBank];
const bankFindings=reconciliationFindings(state(bankRows));
assert.ok(bankFindings.withoutAccount.some(t=>t.id===11) && bankFindings.withoutAccount.some(t=>t.id===12),"orphan and malformed bank records remain visible for individual repair");
assert.deepEqual(makeAssignmentPreview(bankFindings,accounts[0]).rows.map(t=>t.id),[1,2]);
const orphanModel={txns:structuredClone(bankRows),accounts};
for(const bankRow of [orphanBank,badBank]) {
 const old=structuredClone(orphanModel);
 assert.throws(()=>assignBatch(orphanModel,[expected[0],{id:bankRow.id,signature:signature(bankRow)}],1),/grupo cambió/);
 assert.deepEqual(orphanModel,old);
}
const newlyBanked=txns.map(t=>t.id===2?{...t,bank}:t);
assert.throws(()=>verifyAssignmentPreview(state(newlyBanked),preview,selected),/grupo cambió/);
console.log("PASS bank provenance: stale inverse, fresh inverse rejection, orphan/malformed exclusion, atomic group, individual visibility");

// Real Pages import links the existing dated, assigned row without changing
// any of its previous fields. Losing the old inverse would be OK; applying it
// while the bank reference is attached is not. Global import undo remains valid
// after the rejected scoped undo, and the original scoped undo works again
// only once the bank import was explicitly reversed.
const RealDate=Date,fixed=new RealDate(2026,11,24,12).getTime();
globalThis.Date=class extends RealDate {constructor(...args){super(...(args.length?args:[fixed]));}static now(){return fixed;}};
const testStorage=()=>{const raw=new Map();return {getItem:k=>raw.get(k)??null,setItem:(k,v)=>raw.set(k,String(v)),removeItem:k=>raw.delete(k)};};
globalThis.localStorage=testStorage();globalThis.sessionStorage=testStorage();
try {
 const {clientApi:api,seedToModel}=await import("../src/clientStore.js");
 const {initialData}=await import("./initial.js");
 const fixture=seedToModel(initialData());
 fixture.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic 2026",sortOrder:1}];
 fixture.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1}];
 fixture.txns=[row(1,10.25,null,{sortOrder:1})];
 await api.importModel(fixture,{replace:true});
 const stored=()=>api.exportModel().txns[0];
 const assigned=await api.batchAccount([{id:1,signature:signature(stored())}],1);
 const beforeBank=structuredClone(stored());
 const imported=await api.importBank({accountId:1,rows:[{fecha:beforeBank.date,centavos:-1025,ref:bank.ref,texto:bank.text,accion:"enlazar:1",antes:null}]});
 assert.deepEqual(stored(),{...beforeBank,bank});
 assert.equal(imported.importado.enlazados,1);
 assert.equal(imported.undo.alta,true);
 await assert.rejects(async()=>api.batchAccount(assigned.inverse,null),/grupo cambió/);
 assert.deepEqual(stored(),{...beforeBank,bank},"failed scoped undo preserves the bank linkage and account");
 assert.equal((await api.state()).undo.label,imported.undo.label,"rejected edit leaves whole import undo available");
 await api.undo();
 assert.deepEqual(stored(),beforeBank,"global import undo restores the assigned non-bank row");
 await api.batchAccount(assigned.inverse,null);
 assert.equal(stored().accountId,null,"scoped inverse is now safe again");
 assert.equal((await api.state()).undo,null);
 console.log("PASS Pages actual bank link prevents stale account inverse, global import undo preserved, safe inverse after explicit rollback");
} finally {globalThis.Date=RealDate;}

// Legacy records can persist even when modern imports reject them. A matching
// preview signature is not authorization to edit an ambiguous or transfer row.
for(const suspect of [
 row(1,10.25,null,{name:"Duplicate ID"}),
 row("1",10.25,null,{name:"Alias ID"}),
 row("01",10.25,null,{name:"Another alias"}),
]){
 const duplicateModel={accounts,txns:[row(1,10.25),suspect,row(99,7.25)]};
 const expected=[{id:99,signature:signature(duplicateModel.txns[2])},{id:1,signature:signature(duplicateModel.txns[0])}];
 const old=structuredClone(duplicateModel);
 assert.throws(()=>assignBatch(duplicateModel,expected,1),/grupo cambió/,"cannot assign ambiguous transaction");
 assert.deepEqual(duplicateModel,old,"unambiguous rows cannot be partially assigned");
}
for(const suspect of [
 row(9,5,null,{transfer_group_id:22}), row(9,5,null,{transfer_leg:"out"}),
 row(9,"7.25"),row(9,1.005),row(9,7.25,null,{account_id:2})
]){
 const malformed={accounts,txns:[row(1,10.25),suspect]};
 const old=structuredClone(malformed);
 assert.throws(()=>assignBatch(malformed,malformed.txns.map(t=>({id:t.id,signature:signature(t)})),1),/grupo cambió/);
 assert.deepEqual(malformed,old);
}
for(const alias of [1,"1","01"]){
 const malformed={accounts:[...accounts,{id:alias,name:"Ambiguous"}],txns:[row(1,10.25)]};
 const old=structuredClone(malformed);
 assert.throws(()=>assignBatch(malformed,[{id:1,signature:signature(malformed.txns[0])}],1),/cuenta inválida/);
 assert.deepEqual(malformed,old);
}
console.log("PASS no batch assignment to ambiguous IDs, account aliases, uncertain amounts or legacy transfers");
const suspectRows=[row(1,7.25),row("01",7.25,null,{name:"Alias"}),row(2,5,null,{transfer_leg:"out"}),row(3,"10"),row(4,1.005),row(7,2.5)];
const safePreview=makeAssignmentPreview(reconciliationFindings(state(suspectRows)),accounts[0]);
assert.deepEqual(safePreview.rows.map(t=>t.id),[7]);
assert.throws(()=>verifyAssignmentPreview(state([...suspectRows,row(7,2.5,null,{name:"Duplicate"})]),safePreview,new Set([7])),/grupo cambió/);
const badAccountState={...state(suspectRows),accounts:{rows:[...accounts,{...accounts[0],id:"01"}]}};
assert.throws(()=>makeAssignmentPreview(reconciliationFindings(badAccountState),accounts[0]),/cuenta cambió/);
console.log("PASS preview, stale confirmation and account selection reject ambiguous evidence before fallback");

{
 const shared="a".repeat(32),m={accounts,txns:[row(1,10.25,null,{creationId:shared}),row(2,10.25,null,{creationId:shared}),row(3,.01)]};
 const before=JSON.stringify(m),expected=[m.txns[0],m.txns[2]].map(t=>({id:t.id,signature:signature(t)}));
 assert.throws(()=>assignBatch(m,expected,1),/grupo cambió/);
 assert.equal(JSON.stringify(m),before);
}
