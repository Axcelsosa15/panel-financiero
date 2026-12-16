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

const { refreshStore, currentRevision, previewLegacy } = await import("../src/clientStore.js");
assert.deepEqual(previewLegacy().model,old);
assert.equal(writes.length,4);
storage.set(key,"{");
assert.throws(previewLegacy,/intacta/);
assert.equal(storage.get(key),"{");
const before = api.exportModel();
adapter.read = async () => null;
await assert.rejects(refreshStore(),/inválida/);
adapter.read = async () => ({revision:3,model:old});
await assert.rejects(refreshStore(),/inválida/);
adapter.read = async () => ({revision:5,model:{}});
await assert.rejects(refreshStore(),/Hogar/);
assert.deepEqual(api.exportModel(),before);
assert.equal(currentRevision(),4);
let finish;
adapter.read = () => new Promise(resolve => { finish = resolve; });
const loading = refreshStore();
await api.patchSettings({householdName:"Local edit"});
finish({revision:6,model:old});
await assert.rejects(loading,/cambió/);
assert.equal(api.exportModel().household.name,"Local edit");
adapter.read = async () => ({revision:6,model:old});
assert.equal(await refreshStore(),true);
assert.equal(currentRevision(),6);
assert.deepEqual(api.exportModel(),old);
assert.equal(await refreshStore(),false);
assert.equal(writes.length,5);
console.log("OK: local preview, invalid and stale versions, concurrent sync, refresh without extra writes");

const { panelRemote } = await import("../src/panelRemote.js");
const { createClient } = await import("@supabase/supabase-js");
const calls = [];
let status = 200, rows = [{revision:7,model:before}];
const mock = createClient("https://example.invalid","test-key",{
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
  global:{fetch:async(url,init)=>{
    calls.push({url:new URL(url),init});
    return new Response(status===201?null:JSON.stringify(rows),{status,headers:{"Content-Type":"application/json"}});
  }}
});
const simulated = panelRemote(mock);
assert.deepEqual(await simulated.read(7),rows[0]);
assert.equal(calls.at(-1).url.searchParams.get("revision"),"eq.7");
assert.equal(calls.at(-1).url.pathname,"/rest/v1/panel_revisions");
await simulated.list(1);
assert.equal(calls.at(-1).url.searchParams.get("select"),"revision,saved_at");
assert.equal(calls.at(-1).url.searchParams.get("limit"),"1");
assert.equal(calls.at(-1).url.searchParams.get("order"),"revision.desc");
status=201;
await simulated.insert(8,before);
assert.deepEqual(JSON.parse(calls.at(-1).init.body),{revision:8,model:before});
status=409;
rows={code:"23505",message:"conflict"};
await assert.rejects(simulated.insert(8,before),/Sincronizar/);
status=401;
rows={message:"Unauthorized"};
await assert.rejects(simulated.read(),/No se pudo cargar/);
await assert.rejects(simulated.list(),/No se pudo consultar/);
await assert.rejects(simulated.insert(9,before),/sin confirmar/);
console.log("OK: Supabase SDK with simulated REST responses, conflict and expired session");
