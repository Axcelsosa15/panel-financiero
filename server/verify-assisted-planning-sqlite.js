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
import { plannerMatchProof, expandPlannerRows, blankPlannerRow, plannerPeriod } from "./assistedPlanning.js";
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"p17-sqlite-")),file=path.join(dir,"test.db"),port=Number(process.env.PF_P17_PORT||8799),base="http://127.0.0.1:"+port;
const seed=seedToModel(initialData(new Date(2026,11,1)));
seed.household.name="Prueba sintética P17";
seed.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:500,notes:null,sortOrder:1},{id:2,name:"Caja QA",kind:"efectivo",openingBalance:100,notes:null,sortOrder:2}];
seed.txns=[{id:1,monthId:seed.months[0].id,week:1,section:"variable",name:"Compra",amount:20.01,date:"2026-12-01",sortOrder:1,paid:1,notes:null,method:null,accountId:null,transferGroupId:null,transferLeg:null}];
seed.txns.push({...seed.txns[0],id:2,name:"Cuota parcial",amount:15.01,sortOrder:2});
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
const proof=(entries,model)=>plannerMatchProof(entries,{storedPlans:model.plans,settings:model.settings,accounts:model.accounts,ledger:[{transactions:model.txns}]});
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
  assert.equal((await call("/api/plans/"+pid,{investmentGoalId:null,expectedInvestmentGoalId:99},"PATCH")).status,400);
  assert.equal((await call("/api/plans/"+pid,{investmentGoalId:null,expectedInvestmentGoalId:1},"PATCH")).status,200);
  assert.equal((await snapshot()).plans[0].investmentGoalId??null,null);
  const linked=await call("/api/plans/"+pid+"/link-existing",{txnId:1});assert.equal(linked.status,200,JSON.stringify(linked.data));
  model=await snapshot();assert.equal(model.plans[0].paidTxnId,1);assert.deepEqual(model.txns,initial.txns);
  const p2={...p,creationId:"b".repeat(32),name:"Cuota parcial",amount:40.01,investmentGoalId:null};
  assert.equal((await call("/api/plans/assisted",{entries:[p2],reviewedProof:proof([p2],model)})).status,200);
  model=await snapshot();const partialId=model.plans.find(row=>row.creationId===p2.creationId).id;
  const request={planId:partialId,txnId:2,reviewedRemaining:4001,reviewedActual:1501,reviewedDate:"2026-12-01",reviewedDueDate:p2.dueDate,acceptExcess:false};
  assert.equal((await call("/api/plans/link-partial",request)).status,200);
  await stop();await start();
  assert.equal((await call("/api/plans/link-partial",request)).status,200);
  model=await snapshot();const partial=model.plans.find(row=>row.id===partialId);
  assert.equal(partial.amount,40.01);assert.equal(Object.keys(partial.partialLinks).length,1);
  const token=model.txns.find(t=>t.id===2).creationId;assert.match(token,/^[a-f0-9]{32}$/);
  assert.equal(Object.values(partial.partialLinks)[0].txnCreationId,token);
  assert.deepEqual(model.txns.map(row=>Object.fromEntries(Object.entries(row).filter(([key])=>key!=="creationId"))),initial.txns);

  assert.equal((await call("/api/state")).data.plans.pending.find(row=>row.id===partialId).amount,25);
  assert.equal((await call("/api/txns/2",null,"DELETE")).status,200);
  const recreated=await call("/api/txns",{monthId:seed.months[0].id,week:1,section:"variable",name:"Cuota parcial",amount:15.01,date:"2026-12-01",paid:true});
  assert.equal(recreated.status,200);const afterReuse=await snapshot();
  assert.equal(afterReuse.txns.find(t=>t.name==="Cuota parcial").id,2);
  assert.notEqual(afterReuse.txns.find(t=>t.id===2).creationId,token);
  assert.equal((await call("/api/state")).data.plans.pending.find(row=>row.id===partialId).amount,null,"reused identical ID cannot revive link");
  assert.equal(Object.values(afterReuse.plans.find(row=>row.id===partialId).partialLinks)[0].invalidated,true);
  assert.equal((await call("/api/plans/unlink-partial",{planId:partialId,operation:Object.keys(partial.partialLinks)[0],expectedTxnId:2})).status,200);
  assert.equal((await call("/api/state")).data.plans.pending.find(row=>row.id===partialId).amount,40.01);
  const trow={...blankPlannerRow("transferencia","f".repeat(32)),name:"Traspaso QA",amount:"11.01",date:"2026-12-01",accountId:1,toAccountId:2,cadence:"monthly",future:true};
  const te=expandPlannerRows([trow],plannerPeriod({year:2026,month:12}),seed.accounts).entries;
  const tt=[{id:trow.id,name:trow.name,amount:11.01,section:trow.section,accountId:1,toAccountId:2,date:trow.date,cadence:trow.cadence,category:null}];
  const past=await snapshot(),tp=proof(te,past);
  assert.equal((await call("/api/plans/assisted",{entries:te,reviewedProof:tp,templates:tt})).status,200);
  const tm=await snapshot();assert.equal(tm.plans.length,past.plans.length);assert.deepEqual(tm.txns,past.txns);
  await stop();await start();
  assert.equal((await call("/api/plans/assisted",{entries:te,reviewedProof:tp,templates:tt})).status,200);
  const transferred=await call("/api/transfers",{fromAccountId:1,toAccountId:2,monthId:seed.months[0].id,week:1,amount:11.01,date:"2026-12-01"});assert.equal(transferred.status,200,JSON.stringify(transferred.data));
  const bookedT=await snapshot(),legs=bookedT.txns.filter(t=>t.section==="transferencia"),out=legs.find(t=>t.transferLeg==="out"),inn=legs.find(t=>t.transferLeg==="in");
  assert.equal(legs.length,2);
  assert.equal((await call("/api/plans/link-transfer",{id:te[0].creationId,outId:out.id,inId:inn.id,date:out.date,amount:out.amount})).status,200);
  const linkedT=await snapshot();assert.equal(linkedT.txns.length,bookedT.txns.length);assert.deepEqual(linkedT.txns.map(row=>Object.fromEntries(Object.entries(row).filter(([key])=>key!=="creationId"))),bookedT.txns.map(row=>Object.fromEntries(Object.entries(row).filter(([key])=>key!=="creationId"))));
  assert.equal((await call("/api/state")).data.plans.transfers.rows[0].paid,true);
  assert.equal((await call("/api/transfers/"+out.transferGroupId,null,"DELETE")).status,200);
  assert.equal((await call("/api/state")).data.plans.transfers.rows[0].uncertain,true,"deleted transfer legs invalidate evidence");
  const persistedT=await snapshot();assert.equal(persistedT.settings.assistedPlanning.templates[trow.id].name,trow.name);assert.equal(Object.values(persistedT.settings.assistedPlanning.transfers[te[0].creationId].links)[0].invalidated,true);
  const reloaded=openDb(file);assert.equal(loadModel(reloaded).plans[0].creationId,p.creationId);reloaded.close();
  console.log("PASS SQLite assisted batch: transactional concurrency/restart/retry, stale review fence, goal validation, exact link; no ledger writes");
}finally{await stop();fs.rmSync(dir,{recursive:true,force:true});}
