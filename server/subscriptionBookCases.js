import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initialData } from "./initial.js";
import { withFormatVersion } from "../src/backupHistory.js";
import { seedToModel, isBlankHousehold } from "../src/clientModel.js";
import { compute } from "./finance.js";
import { normalizeImportModel } from "./importModel.js";
import { openDb, loadModel, replaceModel } from "./db.js";
import { addSubscription, appendSubscriptionPrice, assertSubscriptionBookPreserved, normalizeSubscriptionBook, readSubscriptionBook } from "./subscriptionBook.js";
import { subscriptionForecast } from "./subscriptionSchedule.js";

const id="a".repeat(32),other="b".repeat(32);
const contract={creationId:id,currency:"USD",name:"QA Suscripción",provider:"QA Proveedor",anchorDate:"2027-01-31",
  intervalUnit:"month",intervalCount:1,calendarPolicy:"last-day",cancelAt:null,trialUntil:null,pauses:[],
  terms:[{effectiveFrom:"2027-01-31",amountMinor:1234}],priority:"esencial",accountCreationId:null};
const now=new Date("2027-01-01T12:00:00-05:00");
export async function verifySubscriptionBook(){
 const empty=readSubscriptionBook({});assert.ok(empty.ok&&empty.absent);
 const old=addSubscription(empty.book,contract);
 assert.deepEqual(empty.book.contracts,{});
 const price=appendSubscriptionPrice(old,id,{effectiveFrom:"2027-03-01",amountMinor:1235},"2027-02-01");
 assert.equal(old.contracts[id].terms.length,1);
 assert.deepEqual(subscriptionForecast(price.contracts[id],{from:"2027-01-01",to:"2027-05-01"}).occurrences.map(x=>x.amountMinor),[1234,1234,1235,1235]);
 assert.throws(()=>addSubscription(old,contract),/identidad repetida/);
 assert.throws(()=>appendSubscriptionPrice(old,id,{effectiveFrom:"2027-01-01",amountMinor:1},"2027-02-01"),/retroactivo/);
 assert.throws(()=>appendSubscriptionPrice(old,id,{effectiveFrom:"2027-01-31",amountMinor:5},"2027-01-01"),/posterior/);
 assert.throws(()=>normalizeSubscriptionBook({version:2,contracts:{}}),/versión/);
 for(const patch of [{name:" "},{name:"a".repeat(101)},{creationId:other},{accountCreationId:1},{priority:"bad"},
    {archivedAt:"2027-03-01"},{terms:[{effectiveFrom:"2027-01-31",amountMinor:"100"}]},{extra:1}]){
   assert.throws(()=>normalizeSubscriptionBook({version:1,contracts:{[id]:{...contract,...patch}}}),/Suscripciones/);
 }
 for(const bad of [null,{},[]]){
   assert.equal(readSubscriptionBook({subscriptionsV1:bad}).ok,false);
 }
 const prior={subscriptionsV1:old},next={subscriptionsV1:price};
 assert.doesNotThrow(()=>assertSubscriptionBookPreserved(prior,next));
 // Match SQL JSONB's Unicode scalar domain. An old client must not create
 // a locally accepted label that hosted PostgreSQL cannot represent.
 for(const name of ["QA\u0000name","QA\uD800","\u00a0QA","QA\uFEFF","😀".repeat(101)]){
  assert.throws(()=>normalizeSubscriptionBook({version:1,contracts:{[id]:{...contract,name}}}),/Suscripciones/);
 }
 assert.equal(normalizeSubscriptionBook({version:1,contracts:{[id]:{...contract,name:"😀".repeat(100)}}}).contracts[id].name,"😀".repeat(100));
 const pauseOriginal={...contract,pauses:[{from:"2027-04-01",until:"2027-05-01"}]};
 const pauseSettings=c=>({subscriptionsV1:{version:1,contracts:{[id]:c}}});
 assert.doesNotThrow(()=>assertSubscriptionBookPreserved(pauseSettings(pauseOriginal),pauseSettings({...pauseOriginal,pauses:[...pauseOriginal.pauses,{from:"2027-06-01",until:null}]})));
 assert.throws(()=>assertSubscriptionBookPreserved(pauseSettings(pauseOriginal),pauseSettings({...pauseOriginal,pauses:[{from:"2027-02-01",until:"2027-03-01"},...pauseOriginal.pauses]})),/evidencia histórica/);
 assert.throws(()=>assertSubscriptionBookPreserved(prior,pauseSettings({...contract,trialUntil:"2027-02-01"})),/evidencia histórica/);
 const archived={...contract,cancelAt:"2027-05-01",archivedAt:"2027-05-02"};
 assert.throws(()=>assertSubscriptionBookPreserved(pauseSettings(archived),pauseSettings({...archived,archivedAt:null})),/evidencia histórica/);
 const retroactive={subscriptionsV1:{version:1,contracts:{[id]:{...price.contracts[id],terms:[
   price.contracts[id].terms[0],{effectiveFrom:"2027-02-01",amountMinor:1},price.contracts[id].terms[1]
 ]}}}};
 assert.throws(()=>assertSubscriptionBookPreserved(next,retroactive),/evidencia histórica/);
 for(const changed of [{}, {subscriptionsV1:{version:1,contracts:{}}},
   {subscriptionsV1:{version:1,contracts:{[id]:{...contract,anchorDate:"2027-02-01"}}}},
   {subscriptionsV1:{version:1,contracts:{[id]:{...contract,terms:[{effectiveFrom:"2027-01-31",amountMinor:1235}]}}}},
 ])assert.throws(()=>assertSubscriptionBookPreserved(prior,changed),/no se reemplazaron/i);
 const model=seedToModel(initialData(now)),stored={...model,settings:{...model.settings,subscriptionsV1:price}};
 assert.equal(isBlankHousehold(model),true);
 assert.equal(isBlankHousehold(stored),false,"subscription-only household is personal data, not a blank replacement");
 assert.equal(isBlankHousehold({...model,settings:{...model.settings,subscriptionsV1:null}}),false,"unreadable evidence is not disposable");
 assert.equal(withFormatVersion(model).formatVersion,1);
 const exported=withFormatVersion(stored);
 assert.equal(exported.formatVersion,2);
 const restored=normalizeImportModel(exported);
 assert.deepEqual(restored.settings.subscriptionsV1,price);
 assert.throws(()=>normalizeImportModel({...model,formatVersion:2}),/falta el libro/);
 assert.throws(()=>normalizeImportModel({...model,subscriptionsV1:price}),/debe estar en Ajustes/);
 assert.throws(()=>normalizeImportModel({...model,settings:{...model.settings,subscriptionsV1:null}}),/Suscripciones/);
 assert.deepEqual(compute(stored,now),compute(model,now),"metadata not a second financial ledger");
 // Local SQLite only, temporary and disposable. Replacement must be atomic.
 const dir=mkdtempSync(join(tmpdir(),"pf-subscription-book-")),db=openDb(join(dir,"qa.db"));
 try{
   replaceModel(db,restored);const persisted=loadModel(db);
   assert.deepEqual(persisted.settings.subscriptionsV1,price);
   const bad={...restored,settings:{...restored.settings,subscriptionsV1:{version:1,contracts:{}}}};
   for(const value of [normalizeImportModel(model),bad]){
     assert.throws(()=>replaceModel(db,value),/omite contratos/);
     assert.deepEqual(loadModel(db),persisted);
   }
   const valid2=addSubscription(price,{...contract,name:"QA Segunda",creationId:other});
   replaceModel(db,{...persisted,settings:{...persisted.settings,subscriptionsV1:valid2}});
   assert.deepEqual(loadModel(db).settings.subscriptionsV1,valid2);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}

 const cache=new Map();globalThis.localStorage={
   get length(){return cache.size;},key:i=>[...cache.keys()][i]??null,
   getItem:k=>cache.get(k)??null,setItem:(k,v)=>{cache.set(k,String(v));},
   removeItem:k=>{cache.delete(k);},clear:()=>{cache.clear();},
 };
 const {clientApi}=await import("../src/clientStore.js");
 await clientApi.importModel(stored,{replace:true});
 const current=clientApi.exportModel();
 assert.deepEqual(current.settings.subscriptionsV1,price);
 await assert.rejects(async()=>clientApi.importModel(model,{replace:true}),/omite contratos/);
 assert.deepEqual(clientApi.exportModel(),current);
 // Ordinary backup copy + round-trip from a current export retains evidence.
 await clientApi.importModel(clientApi.exportModel(),{replace:true});
 assert.deepEqual(clientApi.exportModel().settings.subscriptionsV1,price);
 console.log("PASS subscription book: exact import/SQLite/client round-trip, stale replacement blocked, validated terms, legacy finance unchanged");
}
