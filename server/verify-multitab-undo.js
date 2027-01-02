import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel,clientApi as api} from "../src/clientStore.js";
import {STORAGE_KEY as key} from "../src/storageSafety.js";
const map=new Map();globalThis.localStorage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};
const m=seedToModel(initialData());const month=m.months[0];
m.txns=[{id:1,monthId:month.id,week:1,section:"variable",name:"QA A",amount:10,sortOrder:1},{id:2,monthId:month.id,week:1,section:"variable",name:"QA B",amount:20,sortOrder:2},{id:3,monthId:month.id,week:1,section:"variable",name:"QA C",amount:30,sortOrder:3}];
map.set(key,JSON.stringify(m));
const externalWrite=(amount)=>{const external=JSON.parse(map.get(key));external.txns.find(x=>x.id===2).amount=amount;const raw=JSON.stringify(external);map.set(key,raw);return raw;};
await api.deleteTxn(1);
const changed=externalWrite(22.22);
// No state reload or storage event yet: undo must reject before replacing.
assert.throws(()=>api.undo(),/otra pestaña/);
assert.equal(map.get(key),changed);
assert.equal((await api.state()).undo,null);
await api.deleteTxn(3);
assert.ok((await api.state()).undo);
await api.undo();
assert.deepEqual(api.exportModel().txns.map(x=>[x.id,x.amount]),[[2,22.22],[3,30]]);
// External write invalidates visible undo after reload, then new gesture works.
await api.deleteTxn(3);
const changedAgain=externalWrite(33.33);
assert.equal((await api.state()).undo,null);
assert.throws(()=>api.undo(),/No hay nada/);
assert.equal(map.get(key),changedAgain);
console.log("PASS stale whole-model undo cannot overwrite another tab's confirmed write");

// Every read parses a new household from the current storage bytes. A second
// deep clone of that private object is redundant, even on the undo path.
const large=seedToModel(initialData()),book=large.months[0];
large.txns=Array.from({length:5000},(_,i)=>({id:i+1,monthId:book.id,week:1,section:"variable",name:"QA snapshot "+i,amount:10.01,date:`${book.year}-${String(book.month).padStart(2,"0")}-01`,sortOrder:i+1}));
large.settings.patrimonioMensual={mes:`${book.year}-${String(book.month).padStart(2,"0")}`,meses:{}};
const raw=JSON.stringify(large);map.set(key,raw);
await api.clearUndo();
const nativeClone=globalThis.structuredClone;let clones=0;globalThis.structuredClone=(...args)=>{clones++;return nativeClone(...args);};
let exportClones,undoClones;
try{
 const first=api.exportModel(),second=api.exportModel();
 assert.notEqual(first,second);assert.notEqual(first.txns,second.txns);assert.notEqual(first.txns[0],second.txns[0]);assert.notEqual(first.settings,second.settings);
 first.txns[0].amount=999;first.txns.pop();first.settings.monthChoice="QA no persistir";
 assert.equal(map.get(key),raw);assert.equal(second.txns[0].amount,10.01);assert.equal(second.txns.length,5000);
 const fresh=api.exportModel();assert.equal(fresh.txns[0].amount,10.01);assert.equal(fresh.settings.monthChoice,second.settings.monthChoice);
 exportClones=clones;clones=0;
 await api.deleteTxn(1);undoClones=clones;
 // A consumer can freely mutate its own exported snapshot; this must not
 // contaminate the private undo photo.
 const after=api.exportModel();after.txns[0].amount=777;after.settings.monthChoice="Otro QA";
 await api.undo();const restored=api.exportModel();assert.equal(restored.txns.length,5000);assert.equal(restored.txns[0].amount,10.01);assert.equal(restored.txns[1].amount,10.01);
 assert.equal(restored.settings.monthChoice,second.settings.monthChoice);
 const external=JSON.parse(map.get(key));external.txns[0].amount=22.22;map.set(key,JSON.stringify(external));
 assert.equal(api.exportModel().txns[0].amount,22.22,"no cache can hide another tab");
}finally{globalThis.structuredClone=nativeClone;}
console.log("large household redundant deep clones",{exportClones,undoClones});
assert.equal(exportClones,0,"fresh parse exports must not deep clone again");
assert.equal(undoClones,0,"private parsed undo photo must not deep clone again");
