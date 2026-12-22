/** Real Node/SQLite and browser-local client API: identical synthetic
 * weekly actions must produce identical account/ledger/debt projections. */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import {openDb,replaceModel} from "./db.js";
import {initialData} from "./initial.js";
import {seedToModel,clientApi} from "../src/clientStore.js";
import {STORAGE_KEY} from "../src/storageSafety.js";
import {normalizeImportModel} from "./importModel.js";
const root=fileURLToPath(new URL("..",import.meta.url)),port=Number(process.env.QA_HTTP_PARITY_PORT||8798),url="http://127.0.0.1:"+port;
const count=Number(process.env.QA_HTTP_YEARS||1),format=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
const sections=["ingreso","fijo","variable","ahorro","deuda"];
assert.ok(Number.isSafeInteger(count)&&count>0,"QA_HTTP_YEARS positivo");
let actions=0;
function view(s){
 return {
  accounts:s.accounts.rows.map(r=>[r.id,r.kind,r.balance]).sort((a,b)=>a[0]-b[0]),
  balance:s.balance,
  debts:s.debts.rows.map(r=>[r.id,r.currentBalance,r.totalPaid,r.paidInDueMonth,r.paymentStatus,r.overdue,r.overdueAmount]),
  annual:Object.fromEntries(sections.map(k=>[k,s.annual.totals[k]])),
  ledger:s.ledger.map(r=>[r.month.id,...sections.map(k=>r[k]),r.flow]),
  transferCount:s.transfers.length,
 };
}
for(let seed=1;seed<=count;seed++){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pfinance-parity-")),dbPath=path.join(dir,"temp.db"),backupDir=path.join(dir,"backups");
 const start=new Date(2026+seed%2,seed%12,1),model=seedToModel(initialData(start));model.household.name="QA parity "+seed;
 model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000.01,sortOrder:1},{id:2,name:"Efectivo QA",kind:"efectivo",openingBalance:200,sortOrder:2},{id:3,name:"Tarjeta QA",kind:"tarjeta",openingBalance:400,sortOrder:3}];
 model.debts=[{id:1,name:"Deuda QA",currentBalance:2500,originalBalance:3000,minPayment:120,apr:.1,dueDay:28,sortOrder:1}];
 const map=new Map();globalThis.localStorage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};map.set(STORAGE_KEY,JSON.stringify(model));await clientApi.clearUndo();
 let server;
 try{
  const db=openDb(dbPath);try{replaceModel(db,normalizeImportModel(model));}finally{db.close();}
  server=spawn(process.execPath,[path.join(root,"server/index.js")],{env:{...process.env,DB_PATH:dbPath,PANEL_BACKUPS_DIR:backupDir,PORT:String(port)},stdio:["ignore","ignore","pipe"]});
  let stderr="";server.stderr.on("data",b=>stderr+=b.toString());
  async function http(method,route,body){
   const r=await fetch(url+route,{method,headers:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});
   const data=await r.json();assert.equal(r.status,200,method+" "+route+" "+JSON.stringify(data.error||data.message));return data;
  }
  let ready=false;for(let i=0;i<60;i++){try{await http("GET","/api/state");ready=true;break;}catch{}await new Promise(r=>setTimeout(r,100));}assert.ok(ready,stderr);
  assert.deepEqual(view(await clientApi.state()),view(await http("GET","/api/state")),"initial parity");
  let rng=seed*3947;const amount=(n)=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return (100+rng%n)/100;};
  async function action(method,route,body,client){
   const [a,b]=await Promise.all([client(),http(method,route,body)]);actions++;return [a,b];
  }
  for(let w=0;w<52;w++){
   const day=new Date(start.getFullYear(),start.getMonth(),1+w*7+seed%4),date=format(day),m=model.months.find(m=>m.year===day.getFullYear()&&m.month===day.getMonth()+1);
   const week=day.getDate()<=7?1:day.getDate()<=14?2:day.getDate()<=21?3:4,common={monthId:m.id,week,date};
   for(const [section,accountId,name,n] of [["ingreso",1,"Cheque QA "+w,75000],["variable",2,"Efectivo QA "+w,10000],["fijo",3,"Compra QA "+w,15000],["deuda",1,"Deuda QA",10000]]){
    const body={...common,section,accountId,name,amount:amount(n)};await action("POST","/api/txns",body,()=>clientApi.createTxn(body));
   }
   for(const toAccountId of [2,3]){
    const body={...common,fromAccountId:1,toAccountId,amount:amount(8000),notes:"QA "+w};await action("POST","/api/transfers",body,()=>clientApi.createTransfer(body));
   }
   const body={name:"Previsto QA "+w,section:"variable",dueDate:date,amount:amount(4000),accountId:1};
   await action("POST","/api/plans",body,()=>clientApi.createPlan(body));
   const local=clientApi.exportModel().plans.find(x=>x.name===body.name),remote=(await http("GET","/api/export.json")).plans.find(x=>x.name===body.name);
   const confirm={date,amount:body.amount,accountId:1};
   await action("POST","/api/plans/"+remote.id+"/pay",confirm,()=>clientApi.payPlan(local.id,confirm));
   if(w%8===0){
    const name="Efectivo QA "+w,l=clientApi.exportModel().txns.find(t=>t.name===name),r=(await http("GET","/api/export.json")).txns.find(t=>t.name===name);
    const edit={amount:amount(12500)};await action("PATCH","/api/txns/"+r.id,edit,()=>clientApi.patchTxn(l.id,edit));
    await action("DELETE","/api/txns/"+r.id,undefined,()=>clientApi.deleteTxn(l.id));await action("POST","/api/undo",undefined,()=>clientApi.undo());
   }
   if(w%4===3)assert.deepEqual(view(await clientApi.state()),view(await http("GET","/api/state")),"seed "+seed+" week "+(w+1));
  }
  const local=clientApi.exportModel(),remote=await http("GET","/api/export.json");
  assert.equal(local.txns.length,remote.txns.length);assert.equal(local.plans.length,remote.plans.length);
  assert.deepEqual(local.txns.map(t=>[t.name,t.amount,t.section,t.date,t.accountId]).sort(),remote.txns.map(t=>[t.name,t.amount,t.section,t.date,t.accountId]).sort());
  console.log("PASS HTTP parity seed",seed,"of",count,"52 weeks",local.txns.length,"txns",actions,"paired CRUD actions");
 }finally{if(server&&server.exitCode===null){server.kill();await new Promise(r=>server.once("exit",r));}await fs.rm(dir,{recursive:true,force:true});}
}
console.log("PASS",count,"annual HTTP/SQLite vs client scenarios",count*52,"weeks",actions,"paired actions");
