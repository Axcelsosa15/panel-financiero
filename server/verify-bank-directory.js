import assert from "node:assert/strict";
import { initialData } from "./initial.js";
import { normalizeBankDirectory, bankDirectorySignature, saveBankDirectory } from "./bankDirectory.js";
import { normalizeImportModel } from "./importModel.js";
import { compute } from "./finance.js";
import { clientApi, seedToModel, isBlankHousehold } from "../src/clientStore.js";
import { mergeModels } from "../src/sync/merge.js";
import { guardarChoques, leerChoques } from "../src/sync/choques.js";
import { STORAGE_KEY } from "../src/storageSafety.js";

const now=new Date(2026,11,24,12);
const fresh=()=>seedToModel(initialData(now));
const account=(id,name)=>({id,name,kind:"banco",openingBalance:123.45,sortOrder:id});
const empty=normalizeBankDirectory();
const mk=(institutions=[],assignments=[],cards=[])=>({version:1,institutions,assignments,cards});
const A={id:"inst-a",name:"Banco A"}, B={id:"inst-b",name:"Banco B"};
const card={id:"card-a",name:"Uso diario",accountId:1};
const original=mk([A,B],[{accountId:1,institutionId:A.id}],[card]);
const raw=()=>JSON.stringify(clientApi.exportModel());
const store=new Map();
Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{
  getItem:key=>store.has(key)?store.get(key):null,setItem:(key,value)=>store.set(key,String(value)),removeItem:key=>store.delete(key),
}});
const fixture=fresh();fixture.accounts=[account(1,"Checking"),account(2,"Ahorro")];
const month=fixture.months[0];fixture.txns.push({id:1,monthId:month.id,section:"variable",name:"Compra QA",amount:3.21,date:`${month.year}-${String(month.month).padStart(2,"0")}-02`,week:1,accountId:1,sortOrder:1});
localStorage.setItem(STORAGE_KEY,JSON.stringify(fixture));
const previous=clientApi.exportModel();
assert.deepEqual(normalizeBankDirectory(undefined),empty);
assert.equal(bankDirectorySignature(mk([B,A],original.assignments,original.cards)),bankDirectorySignature(original));
for (const label of ["Tarjeta 1","Tarjeta 360","Capital 360"]) assert.equal(normalizeBankDirectory(mk([A],[],[{...card,name:label}])).cards[0].name,label);
assert.equal(normalizeBankDirectory(mk([{...A,name:"Banco 2026"}])).institutions[0].name,"Banco 2026");
for (const label of ["Visa 1234","Visa 12 34","Visa 1-2-3-4","Visa １２３４","Visa ١٢٣٤","1234"]) assert.throws(()=>normalizeBankDirectory(mk([A],[],[{...card,name:label}])),/no guardes números ni últimos cuatro/i);
assert.equal(isBlankHousehold(fresh()),true);
const onlyBank=fresh();onlyBank.settings.bankDirectory=mk([A]);assert.equal(isBlankHousehold(onlyBank),false);
for(const invalid of [
  {...original,version:2},
  mk([A,A]), mk([A],[{accountId:1,institutionId:"missing"}]),mk([A],[{accountId:1,institutionId:A.id},{accountId:1,institutionId:A.id}]),
  mk([A],[],[{...card,accountId:99}]),mk([A],[],[{...card,number:"4111111111111111"}]),
  mk([A],[],[{...card,id:"card-4111-1111-1111-1111"}]),
  mk([A],[],[{...card,name:"Visa 4111 1111 1111 1111"}]),
  mk([A],[],[{...card,name:"Visa 1234"}]),mk([A],[],[{...card,name:"Visa 12 34"}]),mk([A],[],[{...card,name:"Visa １２３４"}]),
  mk([A],[],[{...card,name:"CVV 123"}]),mk([A],[],[{...card,name:"PIN 1234"}]),
  mk([{...A,name:"Banco ４１１１ １１１１ １１１１ １１１１"}]),mk([A],[],[{...card,name:"1234"}]),
]){
  const before=raw();
  assert.throws(()=>clientApi.saveBankDirectory({expected:bankDirectorySignature(),directory:invalid}));
  assert.equal(raw(),before);
  assert.throws(()=>normalizeImportModel({...fixture,settings:{...fixture.settings,bankDirectory:invalid}}));
}
const saved=await clientApi.saveBankDirectory({expected:bankDirectorySignature(),directory:original});
assert.deepEqual(saved.settings.bankDirectory,normalizeBankDirectory(original));
const after=clientApi.exportModel();
assert.deepEqual(after.accounts,previous.accounts);
assert.deepEqual(after.txns,previous.txns);
const financial=model=>{const {settings,...rest}=compute(model,now);return rest};
assert.deepEqual(financial(after),financial(previous),"metadata never changes finance");
assert.throws(()=>clientApi.saveBankDirectory({expected:bankDirectorySignature(),directory:empty}),/cambió/);
assert.throws(()=>clientApi.patchSettings({bankDirectory:empty}),/editor/);
assert.deepEqual(normalizeImportModel(after).settings.bankDirectory,after.settings.bankDirectory);
assert.deepEqual((await clientApi.importModel(after,{replace:true})).settings.bankDirectory,after.settings.bankDirectory);
assert.throws(()=>clientApi.deleteAccount(1),/movimientos/);
await clientApi.saveBankDirectory({expected:bankDirectorySignature(original),directory:mk([A],[],[{id:"card-b",name:"Compras",accountId:2}])});
await clientApi.deleteAccount(2);
assert.deepEqual(clientApi.exportModel().settings.bankDirectory,mk([A]));
await clientApi.undo();
assert.equal(clientApi.exportModel().settings.bankDirectory.cards[0].accountId,2);
const beforeUnlink=clientApi.exportModel();
await clientApi.saveBankDirectory({expected:bankDirectorySignature(beforeUnlink.settings.bankDirectory),directory:empty});
assert.deepEqual(clientApi.exportModel().accounts,beforeUnlink.accounts);
assert.deepEqual(clientApi.exportModel().txns,beforeUnlink.txns);

const common=fresh(), local=structuredClone(common), remote=structuredClone(common);
local.accounts=[account(1,"Cuenta local")];remote.accounts=[account(1,"Cuenta remota")];
local.settings.bankDirectory=mk([A],[{accountId:1,institutionId:A.id}],[card]);
remote.settings.bankDirectory=mk([{...A,name:"Banco remoto"}],[{accountId:1,institutionId:A.id}],[{...card,name:"Remota"}]);
for(const [here,there] of [[local,remote],[remote,local]]) {
  const united=mergeModels(common,here,there);
  const dir=normalizeBankDirectory(united.settings.bankDirectory,united.accounts);
  assert.equal(dir.institutions.length,2);
  assert.equal(dir.assignments.length,2);assert.equal(dir.cards.length,2);
  for(const acc of united.accounts){
    const link=dir.assignments.find(row=>row.accountId===acc.id);
    const alias=dir.cards.find(row=>row.accountId===acc.id);
    const expected=acc.name==="Cuenta local"?["Banco A","Uso diario"]:["Banco remoto","Remota"];
    assert.deepEqual([dir.institutions.find(row=>row.id===link.institutionId).name,alias.name],expected);
  }
}
const base=structuredClone(fixture);base.settings.bankDirectory=mk([A,B],[],[card]);
const mine=structuredClone(base), theirs=structuredClone(base);
mine.settings.bankDirectory.assignments=[{accountId:1,institutionId:A.id}];
theirs.settings.bankDirectory.assignments=[{accountId:1,institutionId:B.id},{accountId:2,institutionId:B.id}];
mine.settings.bankDirectory.cards[0].name="Compras mías";theirs.settings.bankDirectory.cards[0].accountId=2;
const conflicts=[];
const merged=mergeModels(base,mine,theirs,conflicts);
assert.equal(conflicts.length,1);
assert.deepEqual(merged.settings.bankDirectory.cards,[{...card,name:"Compras mías",accountId:2}]);
assert.equal(merged.settings.bankDirectory.assignments.length,2);
assert.equal(conflicts[0].descartado.assignments.find(row=>row.accountId===1).institutionId,B.id);
assert.equal(conflicts[0].descartado.assignments.length,2);
localStorage.setItem(STORAGE_KEY,JSON.stringify(guardarChoques(merged,conflicts)));
const conflict=leerChoques(clientApi.exportModel().settings)[0];
assert.ok(conflict);
assert.ok(await clientApi.resolveSyncConflict(conflict.id,{usar:true}));
assert.equal(clientApi.exportModel().settings.bankDirectory.assignments[0].institutionId,B.id);
// Deleting an account while the other device creates a dependent card preserves
// the remote edited relationship and account, not a reference to a new account.
const dbase=fresh();dbase.accounts=[account(1,"A")];dbase.settings.bankDirectory=mk([A]);
const deleted=structuredClone(dbase), added=structuredClone(dbase);deleted.accounts=[];added.settings.bankDirectory.cards=[card];
const retained=mergeModels(dbase,deleted,added);assert.equal(retained.accounts[0].id,1);assert.equal(retained.settings.bankDirectory.cards[0].accountId,1);
// Removing an institution concurrently with linking a previously unlinked
// account preserves the institution and the valid new link.
const removed=structuredClone(dbase), linked=structuredClone(dbase);removed.settings.bankDirectory.institutions=[];linked.settings.bankDirectory.assignments=[{accountId:1,institutionId:A.id}];
assert.deepEqual(mergeModels(dbase,removed,linked).settings.bankDirectory,linked.settings.bankDirectory);
const malformed=structuredClone(after);malformed.settings.bankDirectory.cards[0].name="4111111111111111";
const currentRaw=raw();assert.throws(()=>clientApi.applySyncedModel(malformed));assert.equal(raw(),currentRaw);
console.log("PASS bank directory: validation, stale guards, finance parity, round-trip, delete/undo, collisions, concurrent edits and invalid sync");

// Valid opaque imported aliases may already contain 11 digits. Reusing that
// identity on two devices cannot append another digit and abort the entire sync.
for(const id of ["alias-12345678901", "a".repeat(69)+"12345678901", "12345678-1234-1234-1234-123456789012"]){
 const common=structuredClone(fixture);
 common.settings.bankDirectory=mk([{id:"remote-1",name:"Banco preservado"}],[],[{id:"remote-1",name:"Alias preservado",accountId:1}]);
 const left=structuredClone(common),right=structuredClone(common);
 left.settings.bankDirectory.institutions.push({id,name:"Banco local"});
 right.settings.bankDirectory.institutions.push({id,name:"Banco remoto"});
 left.settings.bankDirectory.assignments.push({accountId:1,institutionId:id});
 right.settings.bankDirectory.assignments.push({accountId:2,institutionId:id});
 left.settings.bankDirectory.cards.push({id,name:"Alias local",accountId:1});
 right.settings.bankDirectory.cards.push({id,name:"Alias remoto",accountId:2});
 const inputs=[common,left,right].map(m=>JSON.stringify(m));
 for(const [here,there] of [[left,right],[right,left]]){
  const united=mergeModels(common,here,there),dir=normalizeBankDirectory(united.settings.bankDirectory,united.accounts);
  assert.equal(dir.institutions.length,3);assert.equal(dir.cards.length,3);assert.equal(dir.assignments.length,2);
  assert.ok(dir.institutions.some(x=>x.id==="remote-1"&&x.name==="Banco preservado"));
  assert.ok(dir.cards.some(x=>x.id==="remote-1"&&x.name==="Alias preservado"));
  for(const [accountId,suffix] of [[1,"local"],[2,"remoto"]]){
   const assigned=dir.assignments.find(x=>x.accountId===accountId);
   assert.equal(dir.institutions.find(x=>x.id===assigned.institutionId)?.name,"Banco "+suffix);
   assert.ok(dir.cards.some(x=>x.accountId===accountId&&x.name==="Alias "+suffix));
  }
  assert.deepEqual(financial(united),financial(common),"merging opaque labels cannot alter any financial result");
  assert.deepEqual(mergeModels(united,united,united,[]),united,"sync retry remains idempotent");
 }
 assert.deepEqual([common,left,right].map(m=>JSON.stringify(m)),inputs,"input snapshots remain unchanged");
}
console.log("PASS opaque bank/card ID collisions preserve all links, in both device orders, and sync retry");

// A typed numerical alias may make a valid numeric-looking bank link unsafe.
// Preserve previous links, but never create or change a link to that identity.
{
 const accounts=[account(1,"Banco QA"),account("01","Alias QA"),account(2,"Independiente QA")];
 const write=(from,to)=>saveBankDirectory(from,{expected:bankDirectorySignature(from),directory:to},accounts);
 assert.throws(()=>write(empty,original),/identidad/i);
 const unchanged={...original,institutions:[{...A,name:"Banco A actualizado"},B]};
 assert.deepEqual(write(original,unchanged),normalizeBankDirectory(unchanged));
 assert.throws(()=>write(original,{...original,assignments:[{accountId:1,institutionId:B.id}]}),/identidad/i);
 assert.throws(()=>write(original,{...original,cards:[{...card,name:"Alias cambiado"}]}),/identidad/i);
 const safe={...original,assignments:[...original.assignments,{accountId:2,institutionId:B.id}],cards:[...original.cards,{id:"card-b",name:"Independiente",accountId:2}]};
 assert.deepEqual(write(original,safe),normalizeBankDirectory(safe));
 assert.deepEqual(write(original,{...original,cards:[],assignments:[]}),normalizeBankDirectory({...original,cards:[],assignments:[]}));
}

{
 const op="000000000000000000000000000000a1";
 const accounts=[{...account(1,"Banco identidad QA"),creationId:op},{...account(2,"Renombrado QA"),creationId:op},{...account(3,"Banco único QA"),creationId:"000000000000000000000000000000a2"}];
 const write=(from,to)=>saveBankDirectory(from,{expected:bankDirectorySignature(from),directory:to},accounts);
 assert.throws(()=>write(empty,original),/identidad/i,"raw immutable account conflict blocks a new link");
 assert.deepEqual(write(original,{...original,institutions:[A,{...B,name:"Otro banco"}]}).assignments,original.assignments,"preserve old disputed links");
 const valid=mk([A,B],[{accountId:3,institutionId:A.id}],[{id:"card-unique",name:"Cuenta válida",accountId:3}]);
 assert.deepEqual(write(empty,valid),normalizeBankDirectory(valid));
 console.log("PASS same immutable account identity cannot acquire new directory metadata");
}
