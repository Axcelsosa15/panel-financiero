/** Disposable SQLite/API contract; never uses the user's DB. */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { openDb, loadModel, replaceModel } from "./db.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { plannerMatchProof } from "./assistedPlanning.js";
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"p17-sqlite-")),file=path.join(dir,"test.db"),port=Number(process.env.PF_P17_PORT||8799),base="http://127.0.0.1:"+port;
const seed=seedToModel(initialData(new Date(2026,11,1)));
seed.household.name="Prueba sintética P17";
seed.txns=[{id:1,monthId:seed.months[0].id,week:1,section:"variable",name:"Compra",amount:20.01,date:"2026-12-01",sortOrder:1,paid:1,notes:null,method:null,accountId:null,transferGroupId:null,transferLeg:null}];
seed.investmentGoals=[{id:1,name:"Meta sintética",targetAmount:1000,targetDate:null,investmentAccountId:null,notes:null,sortOrder:1}];
const db=openDb(file);replaceModel(db,seed);db.close();
let server,log="";
async function start(){
  server=spawn(process.execPath,[new URL("./index.js",import.meta.url).pathname],{env:{...process.env,DB_PATH:file,PORT:String(port)},stdio:["ignore","pipe","pipe"]});
  server.stdout.on("data",v=>log+=v);server.stderr.on("data",v=>log+=v);
  for(let i=0;i<60;i++){try{if((await fetch(base+"/api/health")).ok)return;}catch{ /* startup */ }await new Promise(r=>setTimeout(r,100));}
  throw Error("No arrancó: "+log);
}
async function stop(){if(server&&server.exitCode==null){server.kill();await once(server,"exit");}}
async function call(route,body,method=body==null?"GET":"POST"){
  const response=await fetch(base+route,{method,headers:{"Content-Type":"application/json"},body:body==null?undefined:JSON.stringify(body)});
  return {status:response.status,data:await response.json()};
}
const snapshot=async()=>{const r=await call("/api/export.json");assert.equal(r.status,200);return r.data;};
const proof=(entries,model)=>plannerMatchProof(entries,{storedPlans:model.plans,ledger:[{transactions:model.txns}]});
const p={creationId:"a".repeat(32),name:"Compra",amount:20.01,section:"variable",dueDate:"2026-12-01",accountId:null,category:null,investmentGoalId:1};
try{
  await start();
  const initial=await snapshot(),reviewedProof=proof([p],initial);
  // Stale candidate evidence and invalid goal/amount reject all rows.
  assert.equal((await call("/api/plans/assisted",{entries:[p],reviewedProof:"[]"})).status,400);
  assert.equal((await call("/api/plans/assisted",{entries:[p,{...p,creationId:"b".repeat(32),amount:.005}],reviewedProof:"[]"})).status,400);
  assert.equal((await call("/api/plans/assisted",{entries:[{...p,investmentGoalId:99}],reviewedProof})).status,400);
  assert.equal((await snapshot()).plans.length,0);
  // Two concurrent identical requests + restart/lost acknowledgement.
  const first=await Promise.all([1,2].map(()=>call("/api/plans/assisted",{entries:[p],reviewedProof})));
  assert.ok(first.every(x=>x.status===200),JSON.stringify(first.map(x=>x.status)));
  let model=await snapshot();assert.equal(model.plans.length,1);assert.equal(model.plans[0].creationId,p.creationId);assert.equal(model.plans[0].investmentGoalId,1);assert.deepEqual(model.txns,initial.txns);
  await stop();await start();
  assert.equal((await call("/api/plans/assisted",{entries:[p],reviewedProof})).status,200);
  model=await snapshot();assert.equal(model.plans.length,1);assert.deepEqual(model.txns,initial.txns);
  const pid=model.plans[0].id;
  assert.equal((await call("/api/plans/"+pid,{investmentGoalId:null},"PATCH")).status,200);
  assert.equal((await snapshot()).plans[0].investmentGoalId??null,null);
  const linked=await call("/api/plans/"+pid+"/link-existing",{txnId:1});assert.equal(linked.status,200,JSON.stringify(linked.data));
  model=await snapshot();assert.equal(model.plans[0].paidTxnId,1);assert.deepEqual(model.txns,initial.txns);
  const reloaded=openDb(file);assert.equal(loadModel(reloaded).plans[0].creationId,p.creationId);reloaded.close();
  console.log("PASS SQLite assisted batch: transactional concurrency/restart/retry, stale review fence, goal validation, exact link; no ledger writes");
}finally{await stop();fs.rmSync(dir,{recursive:true,force:true});}
