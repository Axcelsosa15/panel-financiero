import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import {openDb,replaceModel} from "./db.js";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {pairKey} from "./reconciliationReviews.js";
import {normalizeImportModel} from "./importModel.js";
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pfinance-http-qa-")),dbPath=path.join(dir,"temp.db"),backupDir=path.join(dir,"backups");
const root=fileURLToPath(new URL("..",import.meta.url)),port=Number(process.env.QA_HTTP_PORT||8797),url="http://127.0.0.1:"+port;
const model=seedToModel(initialData(new Date(2026,11,16)));model.household.name="HTTP QA";
model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000,sortOrder:1}];
model.investmentAccounts=[{id:1,name:"Broker QA",sortOrder:1}];
const month=model.months[0];
model.txns=[{id:1,monthId:month.id,week:3,section:"variable",name:"Previsto QA",amount:100,date:"2026-12-16",accountId:1,sortOrder:1},{id:2,monthId:month.id,week:3,section:"variable",name:"Previsto QA",amount:99.99,date:"2026-12-17",accountId:1,sortOrder:2}];
model.plans=[{id:1,name:"Previsto QA",section:"variable",amount:100,dueDate:"2026-12-16",paidTxnId:1,paidDate:"2026-12-16",accountId:1,sortOrder:1},{id:2,name:"Pendiente QA",section:"variable",amount:50,dueDate:"2026-12-20",accountId:1,sortOrder:2}];
model.settings.planConfirmationConflicts={"1:1-2":{planId:1,ids:[1,2]}};
const partialTxn={id:3,creationId:"d".repeat(32),monthId:month.id,week:3,section:"variable",name:"Pago parcial QA",amount:40.01,date:"2026-12-16",accountId:1,sortOrder:3,notes:"",paid:1};
model.txns.push(partialTxn);
model.plans.push({id:3,creationId:"e".repeat(32),name:partialTxn.name,section:"variable",amount:100.01,dueDate:"2026-12-21",accountId:1,sortOrder:3,partialLinks:{["f".repeat(32)]:{txnId:3,txnCreationId:partialTxn.creationId,cents:4001,date:partialTxn.date,section:partialTxn.section,accountId:1,name:partialTxn.name,notes:"",paid:1,reviewedRemaining:10001,acceptExcess:false}}});

let server;
try{
 const db=openDb(dbPath);try{replaceModel(db,normalizeImportModel(model));}finally{db.close();}
 // File at the backup-directory path simulates an unavailable backup destination,
 // without changing permissions or touching any actual user DB/backups.
 await fs.writeFile(backupDir,"blocked synthetic");
 server=spawn(process.execPath,[path.join(root,"server/index.js")],{env:{...process.env,DB_PATH:dbPath,PANEL_BACKUPS_DIR:backupDir,PORT:String(port)},stdio:["ignore","pipe","pipe"]});
 let stderr="";server.stderr.on("data",b=>stderr+=b.toString());
 async function call(method,route,body){
  const r=await fetch(url+route,{method,headers:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});
  return {status:r.status,data:await r.json()};
 }
 for(let i=0;i<60;i++){try{if((await call("GET","/api/export.json")).status===200)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 const raw=(method,route,headers)=>new Promise((resolve,reject)=>{
  const request=http.request({hostname:"127.0.0.1",port,method,path:route,headers},response=>{response.resume();response.on("end",()=>resolve(response.statusCode));});
  request.on("error",reject);request.end();
 });
 assert.equal(await raw("GET","/api/export.json",{Host:"rebind.example.invalid"}),403);
 assert.equal(await raw("POST","/api/undo/clear",{Host:"127.0.0.1:"+port,Origin:"https://foreign.example.invalid","Sec-Fetch-Site":"cross-site","Content-Length":"0"}),403);
 assert.equal(await raw("GET","/api/export.json",{Host:"127.0.0.1:"+port,"Sec-Fetch-Site":"cross-site"}),403);
 assert.equal(await raw("GET","/api/export.json",{Host:"127.0.0.1:"+port,"Sec-Fetch-Site":"same-origin"}),200);
 const before=(await call("GET","/api/export.json")).data;
 const desired={...before,household:{...before.household,name:"No debe reemplazar sin respaldo"}};
 const failed=await call("POST","/api/import",{replace:true,model:desired});
 assert.equal(failed.status,400);assert.match(failed.data.error||failed.data.message,/respaldo/);
 assert.deepEqual((await call("GET","/api/export.json")).data,before);
 await fs.rm(backupDir);await fs.mkdir(backupDir);
 const good=await call("POST","/api/import",{replace:true,model:desired});assert.equal(good.status,200);assert.ok(good.data.backupPath);
 const written=JSON.parse(await fs.readFile(path.resolve(root,good.data.backupPath),"utf8"));assert.deepEqual(written,before);
 const after=(await call("GET","/api/export.json")).data;assert.equal(after.household.name,desired.household.name);
 const partial={...after};delete partial.txns;assert.equal((await call("POST","/api/import",{replace:true,model:partial})).status,400);assert.deepEqual((await call("GET","/api/export.json")).data,after);
 // A structured account name is not a usable label. Fail before writing
 // either the household or a new automatic backup.
 const snapshotBackups=async()=>Promise.all((await fs.readdir(backupDir)).sort().map(async name=>[name,await fs.readFile(path.join(backupDir,name),"utf8")]));
 const backupFilesBefore=await snapshotBackups();
 for(const collection of ["accounts","investmentAccounts"]){
  for(const invalid of [{label:"Cuenta QA"},["Cuenta QA","Otra"]]){
   const malformed=structuredClone(after);malformed[collection][0].name=invalid;
   const rejected=await call("POST","/api/import",{replace:true,model:malformed});
   assert.equal(rejected.status,400);
   assert.match(rejected.data.error||rejected.data.message,/Cuenta.*1.*nombre.*no es texto/i);
   assert.deepEqual((await call("GET","/api/export.json")).data,after);
   assert.deepEqual(await snapshotBackups(),backupFilesBefore);
  }
 }
 console.log("PASS four malformed account names rejected; existing household and backup bytes preserved");
 const move={dueDate:"2026-12-23",expectedDueDate:"2026-12-20",expectedAmount:50};
 assert.equal((await call("PATCH","/api/plans/2",move)).status,200);
 assert.equal((await call("PATCH","/api/plans/2",move)).status,400);
 assert.equal((await call("PATCH","/api/plans/1",{dueDate:"2026-12-24",expectedDueDate:"2026-12-16",expectedAmount:100})).status,400);
 const partialMove={dueDate:"2026-12-29",expectedDueDate:"2026-12-21",expectedAmount:100.01,expectedProjectedAmount:60};
 const rawBeforePartial=(await call("GET","/api/export.json")).data;
 assert.equal((await call("PATCH","/api/plans/3",{...partialMove,expectedProjectedAmount:59.99})).status,400);
 assert.deepEqual((await call("GET","/api/export.json")).data,rawBeforePartial);
 assert.equal((await call("PATCH","/api/plans/3",partialMove)).status,200);
 const rawAfterPartial=(await call("GET","/api/export.json")).data;
 assert.equal(rawAfterPartial.plans.find(p=>p.id===3).dueDate,"2026-12-29");
 assert.equal(rawAfterPartial.plans.find(p=>p.id===3).amount,100.01);
 assert.deepEqual(rawAfterPartial.plans.find(p=>p.id===3).partialLinks,rawBeforePartial.plans.find(p=>p.id===3).partialLinks);
 assert.deepEqual(rawAfterPartial.txns,rawBeforePartial.txns);
 const moved=(await call("GET","/api/export.json")).data;assert.equal(moved.plans.find(p=>p.id===2).dueDate,"2026-12-23");assert.deepEqual(moved.txns,after.txns);
 const reviews={ids:[1,2],key:pairKey(...moved.txns)};
 assert.equal((await call("POST","/api/reconciliation/reviews",{...reviews,action:"distinct"})).status,200);
 assert.equal((await call("GET","/api/state")).data.planConfirmationConflicts[0].pending,false);
 assert.equal((await call("POST","/api/reconciliation/reviews",{...reviews,action:"reopen"})).status,200);
 assert.equal((await call("GET","/api/state")).data.planConfirmationConflicts[0].pending,true);
 assert.deepEqual((await call("GET","/api/export.json")).data.txns,moved.txns);
 assert.equal((await call("DELETE","/api/txns/2")).status,200);assert.equal((await call("GET","/api/state")).data.planConfirmationConflicts.length,0);
 assert.equal((await call("POST","/api/undo")).status,200);assert.equal((await call("GET","/api/state")).data.planConfirmationConflicts.length,1);
 console.log("PASS real HTTP/SQLite: failed backup blocks import, exact saved backup, truncated import rejection, stale move, explicit offline confirmation review, delete/undo recovery");
}finally{if(server&&server.exitCode===null){server.kill();await new Promise(r=>server.once("exit",r));}await fs.rm(dir,{recursive:true,force:true});}
