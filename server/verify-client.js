import assert from "node:assert/strict";
import { clientApi as api, connectStore, findDuplicates, validateModel, previewBackup } from "../src/clientStore.js";
import seed from "./seed-data.json" with {type:"json"};
import { initialData } from "./initial.js";

for (const key of ["debts","budget","transactions","manualPayments"]) assert.deepEqual(seed[key], []);
assert.equal(initialData(new Date(2026,11,31)).months[1].label,"Ene-2027");
const storage = new Map();
globalThis.localStorage = {
  getItem: k => storage.get(k) ?? null,
  setItem: (k,v) => storage.set(k,v)
};
const key = "panel-financiero-model-v1";
for (const raw of ["{", "{}", ""]) {
  storage.set(key, raw);
  assert.throws(() => api.exportModel());
  assert.equal(storage.get(key), raw);
}
storage.clear();
const blank = api.exportModel();
assert.equal(blank.months.length,12);
assert.equal((await api.state()).debts.totalBalance,0);
const txn = {monthId:1,week:1,section:"fijo",name:"Test",date:"2026-12-03",amount:20};
await api.createTxn(txn);
const previous = storage.get(key);
await api.createTxn(txn);
assert.equal(storage.get(key + "-previous"), previous);
const old = api.exportModel();
assert.equal(findDuplicates(old.txns).length,1);
assert.equal(findDuplicates([...old.txns.slice(0,1), {...old.txns[1],accountId:2}]).length,0);
assert.equal(findDuplicates(old.txns.map(t=>({...t,section:"transferencia"}))).length,0);
assert.throws(()=>validateModel({...old,txns:[old.txns[0],old.txns[0]]}));
assert.throws(()=>validateModel({...old,months:[]}));
assert.throws(()=>validateModel({...old,accounts:"invalid"}));
const writes = [];
let reject = false;
const adapter = {async insert(revision,model) {
  if (reject) throw new Error("conflict");
  writes.push({revision,model:structuredClone(model)});
}};
connectStore(adapter,null);
assert.equal(api.exportModel().txns.length,0);
await api.restore(old);
assert.deepEqual(writes[0],{revision:1,model:old});
reject = true;
await assert.rejects(api.patchSettings({householdName:"Never saved"}),/conflict/);
assert.deepEqual(api.exportModel(),old);
reject = false;
await api.patchSettings({householdName:"Saved"});
assert.equal(writes[1].revision,2);
connectStore(adapter,writes[1]);
assert.equal(api.exportModel().household.name,"Saved");
await api.restore(writes[0].model);
assert.equal(writes[2].revision,3);
assert.deepEqual(api.exportModel(),old);
assert.deepEqual(JSON.parse(storage.get(key)),old);
assert.throws(()=>api.restore({}),/Hogar/);
assert.equal(writes.length,3);
console.log("OK: empty start, damaged storage, backups, duplicates, conflict, reload and restore");
const proposal = previewBackup({...old, debts:[{id:1,name:"Demo",currentBalance:200}], accounts:[{id:1,name:"Test",kind:"banco",openingBalance:500}]});
assert.deepEqual(proposal.counts,[1,1,2,1]);
assert.deepEqual(proposal.amounts,[200,500,0,0,300]);
assert.equal(writes.length,3);
await api.patchSettings({householdName:"Changed during preview"});
assert.throws(()=>api.restore(proposal.model, proposal.revision), /vista previa/);
assert.equal(writes.length,4);
console.log("OK: preview totals, zero writes during review and stale preview protection");
