import assert from "node:assert/strict";
import { mkdtempSync,rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { openDb, replaceModel } from "./db.js";
import { applySubscriptionAction } from "./subscriptionActions.js";
import { subscriptionForecast } from "./subscriptionSchedule.js";
import { seedToModel } from "../src/clientModel.js";
import { initialData } from "./initial.js";
import { compute, isoDate } from "./finance.js";

const id="a".repeat(32),accountId="b".repeat(32),now="2027-01-01";
const contract=(date=now)=>({
 creationId:id,currency:"USD",name:"QA internet",calendarPolicy:"last-day",anchorDate:date,
 intervalUnit:"month",intervalCount:1,terms:[{effectiveFrom:date,amountMinor:1234}],pauses:[],priority:"esencial",accountCreationId:accountId
});
const fixture=()=>({settings:{householdName:"QA"},accounts:[{id:1,creationId:accountId,name:"QA account"}]});
export async function verifySubscriptionActions(){
 const m=fixture();const untouched=structuredClone(m);
 const create={action:"create",contract:contract()};
 let result=applySubscriptionAction(m,create,now);
 assert.deepEqual(m,untouched,"no runtime effects");
 const save=r=>{m.settings.subscriptionsV1=r.book;return structuredClone(r.book.contracts[id]);};
 let current=save(result);
 assert.equal(applySubscriptionAction(m,create,now).changed,false);
 assert.throws(()=>applySubscriptionAction(m,{...create,contract:{...create.contract,name:"other"}},now),/identidad ya existe/);
 for(const accounts of [[],[{creationId:accountId.toUpperCase()}],[{creationId:accountId},{creationId:accountId.toUpperCase()}]])
  assert.throws(()=>applySubscriptionAction({...fixture(),accounts},create,now),/cuenta/);
 assert.throws(()=>applySubscriptionAction(fixture(),{...create,contract:{...contract(),terms:[{effectiveFrom:"2026-12-31",amountMinor:1234}]}},now),/precio inicial/);
 assert.throws(()=>applySubscriptionAction(fixture(),{...create,contract:{...contract(),terms:[{effectiveFrom:now,amountMinor:1.5}]}},now),/terminos/);
 const stale=structuredClone(current);
 const price={action:"price",id,expected:current,term:{effectiveFrom:"2027-02-01",amountMinor:1235}};
 current=save(applySubscriptionAction(m,price,now));
 const meta={action:"metadata",id,expected:current,patch:{name:"QA internet 2"}};
 current=save(applySubscriptionAction(m,meta,now));
 assert.equal(applySubscriptionAction(m,price,now).changed,false,"exact replay does not revert independently edited metadata");
 assert.throws(()=>applySubscriptionAction(m,{...meta,expected:stale,patch:{name:"stale"}},now),/cambió/);
 assert.throws(()=>applySubscriptionAction(m,{...meta,expected:current,patch:{creationId:"c".repeat(32)}},now),/metadatos/);
 assert.throws(()=>applySubscriptionAction(m,{action:"price",id,expected:current,term:{effectiveFrom:"2027-01-15",amountMinor:12}},now),/posterior/);
 const pause={action:"pause",id,expected:current,pause:{from:"2027-03-01",until:"2027-04-01"}};
 current=save(applySubscriptionAction(m,pause,now));
 for(const pause of [{from:"2026-12-30",until:"2027-01-03"},{from:"2027-03-15",until:"2027-04-15"},{from:"2027-05-01",until:null}]){
  assert.throws(()=>applySubscriptionAction(m,{action:"pause",id,expected:current,pause},now),/pausa/);
 }
 const cancel={action:"cancel",id,expected:current,cancelAt:"2027-05-01"};
 current=save(applySubscriptionAction(m,cancel,now));
 assert.equal(applySubscriptionAction(m,cancel,now).changed,false);
 assert.throws(()=>applySubscriptionAction(m,{...cancel,expected:current,cancelAt:"2027-06-01"},now),/cancelación/);
 assert.throws(()=>applySubscriptionAction(m,{action:"archive",id,expected:current,archivedAt:now},now),/archiva/);
 current=save(applySubscriptionAction(m,{action:"archive",id,expected:current,archivedAt:"2027-05-02"},"2027-05-02"));
 assert.equal(current.archivedAt,"2027-05-02");
 assert.throws(()=>applySubscriptionAction(m,{action:"metadata",id,expected:current,patch:{name:"Changed"}},now),/archivado/);
 const result2=subscriptionForecast(current,{from:now,to:"2027-06-01"});
 assert.deepEqual(result2.occurrences.map(o=>[o.date,o.amountMinor]),[[now,1234],["2027-02-01",1235],["2027-04-01",1235]]);
 assert.throws(()=>applySubscriptionAction(m,{action:"delete",id,expected:current},now),/acción/);
 assert.deepEqual(m.accounts,untouched.accounts);
 // Client runtime: preserve exact non-book data; invalid/replayed requests
 // never trigger persistence in the synthetic store.
 const map=new Map();let modelWrites=0;globalThis.localStorage={get length(){return map.size;},getItem:k=>map.get(k)??null,setItem:(k,v)=>{if(k==="panel-financiero-model-v1")modelWrites++;map.set(k,String(v));},removeItem:k=>{map.delete(k);},key:i=>[...map.keys()][i]??null,clear:()=>{map.clear();}};
 const {clientApi,getHouseholdGeneration,noteRemoteHouseholdReplacement}=await import("../src/clientStore.js");
 const seed=seedToModel(initialData());seed.accounts=[{id:1,creationId:accountId,name:"QA account",kind:"banco",openingBalance:12.34,sortOrder:1}];
 await clientApi.importModel(seed,{replace:true});
 const before=clientApi.exportModel();const realDate=isoDate(new Date());
 const command={action:"create",contract:contract(realDate)};
 const oldGeneration=getHouseholdGeneration();noteRemoteHouseholdReplacement();
 await assert.rejects(async()=>clientApi.changeSubscription(command,oldGeneration),/hogar cambió/);
 assert.deepEqual(clientApi.exportModel(),before);
 await clientApi.changeSubscription(command);
 const after=clientApi.exportModel(),comparison=structuredClone(after);
 delete comparison.settings.subscriptionsV1;
 assert.deepEqual(comparison,before,"metadata action does not change other model collections");
 const beforeReplayWrites=modelWrites;
 await clientApi.changeSubscription(command);
 assert.deepEqual(clientApi.exportModel(),after);
 // Daily housekeeping may touch non-model keys, but a replay never rewrites the model.
 assert.equal(modelWrites,beforeReplayWrites);
 await assert.rejects(async()=>clientApi.changeSubscription({...command,contract:{...command.contract,name:"collision"}}),/identidad/);
 await assert.rejects(async()=>clientApi.patchSettings({subscriptionsV1:{version:1,contracts:{}}}),/acciones/);
 assert.deepEqual(clientApi.exportModel(),after);
 assert.deepEqual(compute(before,new Date()),compute(after,new Date()),"no finance math mutation");

 // HTTP/SQLite route: one metadata column changes on successful writes;
 // invalid/stale operations and exact retries do not alter exported model.
 const dir=mkdtempSync(join(tmpdir(),"pf-subscription-actions-"));
 const file=join(dir,"qa.db"),db=openDb(file);replaceModel(db,seed);db.close();
 const socket=createServer();await new Promise(resolve=>socket.listen(0,"127.0.0.1",()=>resolve(undefined)));
 const address=socket.address();assert.ok(address&&typeof address==="object");
 const port=address.port;await new Promise(resolve=>socket.close(resolve));
 const processServer=spawn(process.execPath,[fileURLToPath(new URL("./index.js",import.meta.url))],{env:{...process.env,DB_PATH:file,PANEL_BACKUPS_DIR:join(dir,"backup"),PORT:String(port),PANEL_HOST:"127.0.0.1"},stdio:"ignore"});
 const request=async(method,path,body)=>{const r=await fetch(`http://127.0.0.1:${port}${path}`,{method,headers:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()};};
 try{
  let ready=false;for(let i=0;i<50;i++){try{if((await request("GET","/api/export.json")).status===200){ready=true;break;}}catch{/* servidor iniciando */}await new Promise(r=>setTimeout(r,100));}
  assert.equal(ready,true);
  const httpBefore=(await request("GET","/api/export.json")).data;
  const endpoint="/api/subscriptions/action";
  // SQLite currently has no stable creationId column for ordinary accounts.
  // Never guess by numeric identity or account name: reject the link, then
  // allow an intentional unlinked contract.
  assert.equal((await request("POST",endpoint,command)).status,400);
  assert.deepEqual((await request("GET","/api/export.json")).data,httpBefore);
  const httpCommand={...command,contract:{...command.contract,accountCreationId:null}};
  {const res=await request("POST",endpoint,httpCommand);assert.equal(res.status,200,JSON.stringify(res.data));}
  const httpAfter=(await request("GET","/api/export.json")).data;
  const compare=structuredClone(httpAfter);compare.formatVersion=httpBefore.formatVersion;delete compare.settings.subscriptionsV1;
  assert.deepEqual(compare,httpBefore);
  assert.equal((await request("POST",endpoint,httpCommand)).status,200);
  const httpPrice={action:"price",id,expected:httpAfter.settings.subscriptionsV1.contracts[id],term:{effectiveFrom:"2099-01-01",amountMinor:1235}};
  assert.equal((await request("POST",endpoint,httpPrice)).status,200);
  const httpPriced=(await request("GET","/api/export.json")).data;
  assert.equal((await request("POST",endpoint,{...httpPrice,term:{effectiveFrom:"2099-02-01",amountMinor:1236}})).status,400);
  assert.equal((await request("PATCH","/api/settings",{subscriptionsV1:{version:1,contracts:{}}})).status,400);
  assert.deepEqual((await request("GET","/api/export.json")).data,httpPriced);
 }finally{if(processServer.exitCode===null){processServer.kill();await new Promise(r=>processServer.once("exit",r));}rmSync(dir,{recursive:true,force:true});}
 console.log("PASS subscription action HTTP/SQLite: stale writes blocked, exact replay, no financial model changes");
 console.log("PASS subscription actions: metadata only, cas, exact retries, invalid amounts, account ambiguity, append price, finite pauses, cancel/archive, client store");
}
if(import.meta.url===new URL(process.argv[1],"file:").href)await verifySubscriptionActions();
