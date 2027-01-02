/** Editing must not touch another transfer sharing an ambiguous numeric group. */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { once } from "node:events";
const store=new Map();
let writes=0;
globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>{writes++;store.set(k,String(v))},removeItem:k=>{writes++;store.delete(k)},key:i=>[...store.keys()][i]??null,get length(){return store.size}};
globalThis.sessionStorage=globalThis.localStorage;
const { clientApi, seedToModel }=await import("../src/clientStore.js");
const { initialData }=await import("./initial.js");
const { normalizeImportModel }=await import("./importModel.js");
const { openDb, replaceModel }=await import("./db.js");
const make=(bad=false)=>{
  const f=seedToModel(initialData(new Date(2026,11,30)));
  const month=f.months.find(m=>m.year===2026&&m.month===12);
  f.accounts=[{id:1,name:"QA A",kind:"banco",openingBalance:200,sortOrder:1},{id:2,name:"QA B",kind:"banco",openingBalance:200,sortOrder:2}];
  const row=(id,group,leg,accountId,amount)=>({id,creationId:id.toString(16).padStart(32,"0"),monthId:month.id,week:4,section:"transferencia",name:"QA transferencia "+id,date:"2026-12-28",amount,sortOrder:id,accountId,transferGroupId:group,transferLeg:leg});
  f.txns=[row(1,1,"out",1,10),row(2,1,"in",2,10),row(3,bad?1:2,"out",2,12.34),row(4,bad?1:2,"in",1,12.34),{id:5,creationId:"5".padStart(32,"0"),monthId:month.id,week:4,section:"variable",name:"QA gasto",date:"2026-12-28",amount:3.45,sortOrder:5,accountId:1}];
  f.plans=[];f.recurring=[];f.recurringDrafts=[];
  return normalizeImportModel(f);
};
const cases=[];
async function check(label,fn){try{await fn();console.log("ok",label);}catch(e){cases.push(label);console.error("RED",label,e.message);}}
const tuples=model=>model.txns.map(t=>[t.id,t.amount]);
const ambiguity=/identidad de la transferencia es ambigua.*no se cambió nada/i;
async function exercise(label,{reset,read,edit,batch,assertNoWrite}){
  for (const [name,fixture] of [
    ["group reused",make(true)],
    ["duplicate creation",(()=>{const f=make();f.txns[2].creationId=f.txns[0].creationId;return f})()],
    ["ordinary sharing group",(()=>{const f=make();f.txns[2].section="fijo";f.txns[2].transferGroupId=1;return f})()],
  ]){
    for(const [mode,op] of [["single",()=>edit(1,{amount:20})],["batch",()=>batch([5,1],{amount:20})]]){
      await check(label+" "+name+" "+mode, async()=>{
        await reset(fixture);
        const before=await read(),start=assertNoWrite?.();
        await assert.rejects(async()=>op(),ambiguity);
        assert.deepEqual(await read(),before,"no financial mutation");assertNoWrite?.(start);
      });
    }
  }
  await check(label+" exact pair does not edit another pair",async()=>{
    await reset(make());await edit(1,{amount:20.01});
    assert.deepEqual(tuples(await read()),[[1,20.01],[2,20.01],[3,12.34],[4,12.34],[5,3.45]]);
    await batch([1,2,5],{amount:7.89});
    assert.deepEqual(tuples(await read()),[[1,7.89],[2,7.89],[3,12.34],[4,12.34],[5,7.89]]);
  });
  await check(label+" explicit orphan stays isolated",async()=>{
    const f=make();f.txns=f.txns.filter(t=>t.id!==2);await reset(f);await edit(1,{amount:8.76});
    assert.deepEqual(tuples(await read()),[[1,8.76],[3,12.34],[4,12.34],[5,3.45]]);
  });
  await check(label+" exact incomplete pair can be reconciled",async()=>{
    const f=make();f.txns[1].amount=10.01;await reset(f);await edit(1,{amount:10.02});
    assert.deepEqual(tuples(await read()),[[1,10.02],[2,10.02],[3,12.34],[4,12.34],[5,3.45]]);
  });
}
await exercise("Pages",{reset:f=>clientApi.applySyncedModel(f),read:()=>clientApi.exportModel(),edit:(id,b)=>clientApi.patchTxn(id,b),batch:(ids,b)=>clientApi.patchTxns(ids,b),assertNoWrite:(before)=>{if(before===undefined)return writes;assert.equal(writes,before);}});
const dir=mkdtempSync(join(tmpdir(),"pf-edit-identity-"));const file=join(dir,"qa.db");let child;
try{
  const db=openDb(file);replaceModel(db,make());db.close();const sock=createServer();
  await new Promise(r=>sock.listen(0,"127.0.0.1",r));const port=sock.address().port;await new Promise(r=>sock.close(r));
  child=spawn(process.execPath,[new URL("./index.js",import.meta.url).pathname],{env:{...process.env,PORT:String(port),PANEL_HOST:"127.0.0.1",DB_PATH:file,PANEL_BACKUPS_DIR:join(dir,"backups")},stdio:"ignore"});
  const root="http://127.0.0.1:"+port;
  async function call(method,route,body){const res=await fetch(root+route,{method,headers:{"Content-Type":"application/json"},body:body==null?undefined:JSON.stringify(body)});const value=await res.json();if(!res.ok)throw Error(value.error||String(res.status));return value;}
  let ready=false;for(let i=0;i<60;i++){try{await call("GET","/api/health");ready=true;break;}catch{ /* esperando el servidor local */ }await new Promise(r=>setTimeout(r,100));}assert.ok(ready);
  await exercise("SQLite HTTP",{reset:async f=>{const db=openDb(file);replaceModel(db,f);db.close();await call("POST","/api/undo/clear",{});},read:()=>call("GET","/api/export.json"),edit:(id,b)=>call("PATCH","/api/txns/"+id,b),batch:(ids,b)=>call("POST","/api/txns/batch-patch",{ids,patch:b}),assertNoWrite:(before)=>{const backupDir=join(dir,"backups");const now=[readFileSync(file),existsSync(backupDir)?readdirSync(backupDir).sort().map(name=>[name,readFileSync(join(backupDir,name))]):[]];if(before===undefined)return now;assert.deepEqual(now,before,"DB and backup bytes intact");}});
}finally{if(child?.exitCode===null){child.kill();await once(child,"exit");}rmSync(dir,{recursive:true,force:true});}
assert.deepEqual(cases,[],"edit identity");
console.log("PASS transfer edit identity: 18 cases, exact cents, no writes on ambiguity");
