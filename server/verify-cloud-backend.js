import assert from "node:assert/strict";
import { commitPanelModel, restorePanelRevision } from "../src/sync/backend.js";

const owner = "a-test-owner";
const model = { settings: {}, txns: [] };
let rpcCall, legacyCalls = [];
let rpcResponse = { data: { applied: true, revision: 8 }, error: null };
let insertError = null;
let legacyReturned = [{rev:8}];
const fake = {
  async rpc(name, body) { rpcCall = { name, body }; return rpcResponse; },
  from(table) {
    legacyCalls.push(["from", table]);
    const chain = {
      update(body) { legacyCalls.push(["update", body]); return chain; },
      eq(key, value) { legacyCalls.push(["eq", key, value]); return chain; },
      async select(key) { legacyCalls.push(["select", key]); return { data: legacyReturned, error: null }; },
      async insert(body) { legacyCalls.push(["insert", body]); return { error: insertError }; },
    };
    return chain;
  },
};
assert.equal(await commitPanelModel(fake,owner,model,7,"test"),true);
assert.deepEqual(rpcCall,{ name:"panel_commit", body:{ p_owner_id:owner,p_expected_rev:7,p_model:model,p_device:"test" }});
assert.equal(legacyCalls.length,0);

rpcResponse = { data:{ applied:false, revision:9 },error:null };
assert.equal(await commitPanelModel(fake,owner,model,7,"test"),false);
assert.equal(legacyCalls.length,0);

for (const code of ["42501","23514","503",""]) {
  rpcResponse = { data:null,error:{code,message:"failure"} };
  await assert.rejects(commitPanelModel(fake,owner,model,7,"test"), (e)=>e.code===code);
  assert.equal(legacyCalls.length,0);
}

rpcResponse = { data:{ applied:true,revision:99 },error:null };
await assert.rejects(commitPanelModel(fake,owner,model,7,"test"),/Respuesta inválida/);
assert.equal(legacyCalls.length,0);

rpcResponse = { data:null,error:{code:"PGRST202"} };
assert.equal(await commitPanelModel(fake,owner,model,7,"test"),true);
assert.deepEqual(legacyCalls,[["from","panel_state"],["update",{model,rev:8,device:"test"}],
  ["eq","user_id",owner],["eq","rev",7],["select","rev"]]);
legacyCalls=[];
assert.equal(await commitPanelModel(fake,owner,model,0,"test"),true);
assert.deepEqual(legacyCalls,[["from","panel_state"],["insert",{user_id:owner,model,rev:1,device:"test"}]]);
insertError={code:"23505"};
assert.equal(await commitPanelModel(fake,owner,model,0,"test"),false);

legacyCalls=[];
rpcResponse={data:{applied:true,revision:8},error:null};
assert.equal((await restorePanelRevision(fake,owner,7,3,"test")).applied,true);
assert.deepEqual(rpcCall,{name:"panel_restore_revision",body:{p_owner_id:owner,p_expected_rev:7,p_source_rev:3,p_device:"test"}});
rpcResponse={data:null,error:{code:"PGRST202"}};
await assert.rejects(restorePanelRevision(fake,owner,7,3,"test"), (e)=>e.code==="PGRST202");
assert.equal(legacyCalls.length,0);
// The legacy fallback must prove one exact revision; "some returned rows"
// is not proof that the expected household version was persisted.
rpcResponse = { data:null,error:{code:"PGRST202"} };
for (const result of [null,{},[{rev:7}],[{rev:9}],[{}],[{rev:8},{rev:8}],[{rev:"8e0"}]]) {
  legacyReturned = result;
  await assert.rejects(commitPanelModel(fake,owner,model,7,"test"),/Respuesta inválida.*guardado/);
}
legacyReturned = [];
assert.equal(await commitPanelModel(fake,owner,model,7,"test"),false,"cero filas es una revisión obsoleta legítima");
legacyReturned = [{rev:"8"}];
assert.equal(await commitPanelModel(fake,owner,model,7,"test"),true,"bigint serializado canónicamente está permitido");

// A cast from booleans or noncanonical text must not certify a write/restore.
for (const wrong of [true,"1e0"," 1",null,1.5,{},[1]]) {
  rpcResponse = { data:{applied:true,revision:wrong},error:null };
  await assert.rejects(commitPanelModel(fake,owner,model,0,"test"),/Respuesta inválida/);
  await assert.rejects(restorePanelRevision(fake,owner,0,3,"test"),/Respuesta inválida/);
}
rpcResponse = {data:{applied:true,revision:"1"},error:null};
assert.equal(await commitPanelModel(fake,owner,model,0,"test"),true);
assert.equal((await restorePanelRevision(fake,owner,0,3,"test")).applied,true);
console.log("PASS: authenticated RPC contract, stale revisions, strict fallback, account assertion, restore");
