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
