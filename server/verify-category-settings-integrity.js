/** Regression for linked category/account references and setting money inputs.
 * Both Pages store and real SQLite/HTTP; imported fixtures are synthetic. */
import assert from "node:assert/strict";
import {mkdtemp,mkdir,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawn} from "node:child_process";
import {createServer as createTcpServer} from "node:net";
import {createServer as createViteServer} from "vite";
import {initialData} from "./initial.js";
import {seedToModel,clientApi} from "../src/clientStore.js";
import {compute} from "./finance.js";
import {mergeModels} from "../src/sync/merge.js";
import {normalizeImportModel} from "./importModel.js";
import {openDb,replaceModel} from "./db.js";
import {normalizeTopes} from "./topesSettings.js";
import {normalizeRetos} from "./retosSettings.js";
import {normalizePaycheck} from "./paycheckSettings.js";
import {progresoReto} from "../src/simple/conducta.js";
import {cuentaDeCategoria} from "../src/simple/topes.js";

const date="2026-12-24",today=new Date(2026,11,24,12),cat="Comida QA",newCat="Alimentos QA",cid=101,key="panel-financiero-model-v1";
const fail=m=>{throw Error(m)};
const reto=(id=1,limite=20,seccion="variable")=>({id,tipo:"categoria",inicio:"2026-12-23",dias:7,categoria:cat,seccion,limite});
const fixture=()=>{
 const m=seedToModel(initialData(today));
 m.months=[{id:1,year:2026,month:12,label:"Dic 2026",kind:"plan",sortOrder:1}];
 m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000,sortOrder:1},{id:2,name:"Cuenta vinculada QA",kind:"efectivo",openingBalance:100,sortOrder:2}];
 m.categories.push({id:cid,name:cat,group:"variable",sortOrder:cid},{id:cid+1,name:cat,group:"fijo",sortOrder:cid+1});
 m.budgetLines=[{id:1,name:cat,group:"variable",monthlyAmount:100,sortOrder:1},{id:2,name:cat,group:"fijo",monthlyAmount:60,dueDay:25,sortOrder:2}];
 m.txns=[{id:1,monthId:1,week:4,name:cat,section:"variable",amount:40,date,accountId:1,sortOrder:1},
  {id:2,monthId:1,week:4,name:cat,section:"fijo",amount:10,date,accountId:1,sortOrder:2}];
 m.plans=[{id:1,name:cat,amount:15,section:"variable",category:cat,dueDate:"2026-12-26",accountId:1,saved:0,sortOrder:1},
  {id:2,name:"Plan fijo QA",amount:8,section:"fijo",category:cat,dueDate:"2026-12-26",accountId:1,saved:0,sortOrder:2},
  {id:3,name:cat,amount:7,section:"variable",category:null,dueDate:"2026-12-27",accountId:1,saved:0,sortOrder:3}];
 m.settings.retos={retos:[reto(),reto(2,30,"fijo")],espera:[]};
 m.settings.topes=[{categoria:cat,seccion:"variable",dia:20,semana:100,cuentaId:2}];
 return m;
};
const raw=new Map();let storageWrites=0;
globalThis.localStorage={getItem:k=>raw.get(k)??null,setItem:(k,v)=>{storageWrites++;raw.set(k,String(v));},removeItem:k=>{storageWrites++;raw.delete(k);}};
const reset=async()=>{raw.clear();await clientApi.importModel(fixture(),{replace:true});};
const data=()=>JSON.parse(raw.get(key));
const progress=(m,id=1)=>progresoReto(m.settings.retos.retos.find(r=>r.id===id),compute(m,today),date);
function checkRename(m){
 assert.equal(m.txns.find(t=>t.id===1).name,newCat);assert.equal(m.txns.find(t=>t.id===2).name,cat);
 assert.equal(m.budgetLines.find(t=>t.id===1).name,newCat);assert.equal(m.budgetLines.find(t=>t.id===2).name,cat);
 assert.equal(m.settings.topes[0].categoria,newCat);
 assert.equal(m.settings.retos.retos[0].categoria,newCat);assert.equal(m.settings.retos.retos[1].categoria,cat);
 assert.equal(progress(m).estado,"roto");assert.equal(progress(m).gastado,40);assert.equal(progress(m,2).gastado,10);
 assert.equal(m.plans[0].category,newCat);assert.equal(m.plans[0].name,cat,"Free plan label is not renamed");
 assert.equal(m.plans[1].category,cat);assert.equal(m.plans[2].category,null);assert.equal(m.plans[2].name,cat);
}
function checkPaid(m){
 const paid=m.txns.find(t=>t.id===m.plans.find(p=>p.id===1).paidTxnId);
 assert.equal(paid.name,newCat);assert.equal(compute(m,today).budget.variable.lines.find(l=>l.id===1).spent,55);
}
// Legacy orphan import remains recoverable, clears only bad account link.
const orphan=fixture();orphan.accounts=orphan.accounts.filter(a=>a.id!==2);
const recovered=normalizeImportModel(orphan);assert.equal(recovered.settings.topes[0].cuentaId,null);
assert.equal(recovered.settings.topes[0].dia,20);assert.equal(recovered.settings.topes[0].semana,100);
assert.equal(cuentaDeCategoria({...compute(orphan,today),settings:orphan.settings},"variable",cat),null);
assert.equal(cuentaDeCategoria({...compute(fixture(),today),settings:fixture().settings},"variable",cat),2);
// Legacy numeric rounding stays supported, strings/new writes follow strict money.
assert.equal(normalizeTopes([{categoria:cat,dia:100.456}],fail)[0].dia,100.46);
assert.equal(normalizeRetos({retos:[reto(1,50.555)]},fail).retos[0].limite,50.56);
assert.equal(normalizePaycheck({net:1.234},fail,{legacy:true}).net,1.234);
const legacyLong="Comida  fuera "+"x".repeat(120);assert.equal(normalizeRetos({retos:[{...reto(),categoria:legacyLong}]},fail).retos[0].categoria,legacyLong);
for(const parser of [
 value=>normalizeTopes([{categoria:cat,dia:value}],fail,{strict:true}),
 value=>normalizeRetos({retos:[reto(1,value)]},fail,{strict:true}),
 value=>normalizePaycheck({net:value},fail)
])for(const value of ["1.250",[],[null],false,1e308,12.345])assert.throws(()=>parser(value));
assert.equal(normalizeTopes([{categoria:cat,dia:" " ,semana:0}],fail,{strict:true})[0].dia,null);
assert.equal(normalizeRetos({retos:[reto(1,0)]},fail,{strict:true}).retos[0].limite,0);
assert.deepEqual(normalizePaycheck({net:0,essentials:"",weekly:"0",floor:null},fail),{net:0,hourlyNet:null,essentials:null,weekly:0,floor:null});
console.log("PASS pure validators: 18 malformed, legacy numeric rounding and category/account references");
const badValues=["1.250",[],[null],false,1e308,12.345];
const badPatches=badValues.flatMap(value=>[
 {topes:[{categoria:cat,dia:value,cuentaId:2}]},
 {retos:{retos:[reto(),reto(3,value)],espera:[]}},
 {paycheck:{net:value}}
]);badPatches.push({topes:[{categoria:cat,dia:20,cuentaId:99999}]});
await reset();assert.equal(progress(data()).estado,"roto");
await clientApi.patchCategory(cid,{name:newCat});checkRename(data());
await clientApi.payPlan(1,{date});checkPaid(data());
await reset();const old=raw.get(key);
await assert.rejects(async()=>clientApi.deleteAccount(2),/Desvincula/);assert.equal(raw.get(key),old);
for(const patch of badPatches){
 await assert.rejects(async()=>clientApi.patchSettings({...patch,strategy:"Bola de nieve"}));
 assert.equal(raw.get(key),old,"A rejected setting cannot write its siblings or drop prior challenges");
}
await clientApi.patchSettings({topes:[{categoria:cat,dia:20,semana:100,cuentaId:null}],paycheck:{net:"1250.50",essentials:0,weekly:"0"}});
await clientApi.deleteAccount(2);
assert.equal(data().accounts.length,1);assert.equal(data().settings.topes[0].dia,20);assert.equal(data().settings.paycheck.net,1250.5);assert.equal(data().settings.paycheck.essentials,0);
assert.equal(data().settings.retos.retos.length,2);
console.log("PASS Pages: rename + payment, linked account guard, "+badPatches.length+" atomic setting rejections, legitimate user updates");

// PF-AUDIT-058: two independently-created categories lack immutable identity.
const cinema = "Cine QA", gym = "Gym QA", theater = "Teatro QA";
const cinemas = m => m.categories.filter(row => row.group === "variable" && row.name === cinema);
const idOf = (m, name, group="variable") => m.categories.find(row=>row.group===group && row.name===name).id;
const names = m => m.categories.filter(row=>[cinema,gym,theater].includes(row.name)).map(row=>[row.id,row.group,row.name]);
const refs = m => Object.fromEntries(["txns","budgetLines","plans","recurring","recurringDrafts","settings"].map(k=>[k,m[k]]));
const newTxn = (name,amount,section="variable") => clientApi.createTxn({monthId:1,week:4,name,section,amount,date,accountId:1});
await reset();
const categoryBase = data();
await clientApi.createCategory({group:"variable",name:gym});
await clientApi.createCategory({group:"variable",name:cinema});
await newTxn(cinema,12.34);
const deviceA = data();
await clientApi.applySyncedModel(categoryBase);
await clientApi.createCategory({group:"variable",name:cinema});
await newTxn(cinema,56.78);
const deviceB = data();
assert.notEqual(idOf(deviceA,cinema),idOf(deviceB,cinema));
assert.equal(idOf(deviceA,gym),idOf(deviceB,cinema),"numeric ID collision");
const unionA = mergeModels(categoryBase,deviceA,deviceB);
const unionB = mergeModels(categoryBase,deviceB,deviceA);
for(const union of [unionA,unionB]){
 assert.equal(cinemas(union).length,2);
 assert.equal(union.categories.filter(c=>c.name===gym).length,1);
 assert.deepEqual(union.txns.filter(t=>t.name===cinema).map(t=>t.amount).sort(),[12.34,56.78]);
 const affected=compute(union,today).categories.filter(c=>c.duplicateCategoryIds?.length);
 assert.deepEqual(affected.map(c=>c.id).sort((a,b)=>a-b),cinemas(union).map(c=>c.id).sort((a,b)=>a-b));
 assert.ok(affected.every(c=>c.duplicateCategoryIds.length===2));
 assert.equal(union.categories.some(c=>Object.hasOwn(c,"duplicateCategoryIds")),false,"diagnostic is not financial model metadata");
 const staleDiagnostic=structuredClone(union);
 const unique=staleDiagnostic.categories.find(c=>c.name===gym);
 unique.duplicateCategoryIds=[unique.id,999999];
 const derived=compute(staleDiagnostic,today).categories.find(c=>c.id===unique.id);
 assert.equal(Object.hasOwn(derived,"duplicateCategoryIds"),false,"derived identity never trusts stored stale diagnostics");
 assert.deepEqual(unique.duplicateCategoryIds,[unique.id,999999],"read-only diagnostic leaves source untouched");
}
// A third device and an unchanged retry must never drop actual records,
// or turn identical transaction amounts into inferred duplicate operations.
await clientApi.applySyncedModel(categoryBase);
await clientApi.createCategory({group:"variable",name:cinema});
await newTxn(cinema,12.34);
const deviceC=data();
for(const union of [unionA,unionB]){
 const again=mergeModels(categoryBase,deviceB,union);
 assert.deepEqual(again.txns.filter(t=>t.name===cinema).map(t=>t.amount).sort(),[12.34,56.78]);
 assert.ok(cinemas(again).length>=2);
 for(const [l,r] of [[union,deviceC],[deviceC,union]]){
  const triple=mergeModels(categoryBase,l,r);
  assert.deepEqual(triple.txns.filter(t=>t.name===cinema).map(t=>t.amount).sort(),[12.34,12.34,56.78]);
  assert.ok(cinemas(triple).length>=2);
  const diagnostic=compute(triple,today).categories.filter(c=>c.duplicateCategoryIds);
  assert.equal(diagnostic.length,cinemas(triple).length);
  assert.ok(diagnostic.every(c=>c.group==="variable"&&c.name===cinema));
 }
}
const hypotheticalCollapse = model => {
 const smallest=Math.min(...cinemas(model).map(c=>c.id));
 return {...model,categories:model.categories.filter(c=>c.group!=="variable"||c.name!==cinema||c.id===smallest)};
};
const collapsed = hypotheticalCollapse(unionA);
const retry = mergeModels(categoryBase,deviceB,collapsed);
assert.equal(cinemas(retry).length,2,"lost ACK reintroduces same semantic category");
const retryCollapsed=hypotheticalCollapse(retry);
assert.notEqual(idOf(collapsed,cinema),idOf(retryCollapsed,cinema),"smallest-ID collapse is not stable across stale-device retry");
await clientApi.applySyncedModel(deviceB);
await clientApi.patchCategory(idOf(deviceB,cinema),{name:theater});
const renamedB=data();
const afterLostAckRename=mergeModels(categoryBase,renamedB,collapsed);
assert.deepEqual(afterLostAckRename.txns.filter(t=>[cinema,theater].includes(t.name)).map(t=>[t.name,t.amount]).sort(),[[cinema,12.34],[theater,56.78]]);
console.log("AUD058: unsafe hypothetical collapse / stale ACK / rename",JSON.stringify({a:names(deviceA),b:names(deviceB),union:names(unionA),canonical:names(collapsed),retry:names(retryCollapsed),rename:names(afterLostAckRename)}));

// No write upon blocked rename, and a deliberate redundant-row removal
// keeps exact names and all linked financial data, then normal rename works.
for(const union of [unionA,unionB]){
 await clientApi.applySyncedModel(union);
 const before=raw.get(key), duplicateIds=cinemas(data()).map(c=>c.id), beforeWrites=storageWrites;
 for(const id of duplicateIds){
  await assert.rejects(async()=>clientApi.patchCategory(id,{name:theater}),/Revisa.*Categorías.*no se movió/i);
  assert.equal(raw.get(key),before);
  assert.equal(storageWrites,beforeWrites);
 }
 await clientApi.patchCategory(duplicateIds[0],{name:cinema}); // no actual rename
 const beforeDeletion=data();
 await clientApi.deleteCategory(duplicateIds[1]); // explicit UI confirmation already precedes this API
 assert.deepEqual(refs(data()),refs(beforeDeletion),"redundant category removal changes no financial reference");
 assert.equal(cinemas(data()).length,1);
 assert.ok(!compute(data(),today).categories.some(c=>c.duplicateCategoryIds));
 await clientApi.patchCategory(duplicateIds[0],{name:theater});
 assert.deepEqual(data().txns.filter(t=>t.name===theater).map(t=>t.amount).sort(),[12.34,56.78]);
}
const inherited=structuredClone(unionA);
const extraId=Math.max(...inherited.categories.map(c=>c.id))+1;
inherited.categories.push({id:extraId,group:"fijo",name:cinema,sortOrder:extraId},
 {id:extraId+1,group:"variable",name:"cine qa",sortOrder:extraId+1,unknownMetadata:{legacy:true}});
const inheritedMerged=mergeModels(inherited,structuredClone(inherited),structuredClone(inherited));
assert.deepEqual(inheritedMerged.categories,inherited.categories);
const inheritedAffected=compute(inheritedMerged,today).categories.filter(c=>c.duplicateCategoryIds);
assert.equal(inheritedAffected.length,2);
assert.ok(inheritedAffected.every(c=>c.group==="variable"&&c.name===cinema));
await clientApi.applySyncedModel(inherited);
await newTxn("cine qa",7.89);
await newTxn(cinema,9.87,"fijo");
await clientApi.patchCategory(extraId+1,{name:"Cine minúscula QA"});
await clientApi.patchCategory(extraId,{name:"Cine fijo QA"});
assert.equal(data().txns.find(t=>t.amount===7.89).name,"Cine minúscula QA");
assert.deepEqual(data().categories.find(c=>c.id===extraId+1).unknownMetadata,{legacy:true});
assert.equal(data().txns.find(t=>t.amount===9.87).name,"Cine fijo QA");
assert.deepEqual(data().txns.filter(t=>t.amount===12.34||t.amount===56.78).map(t=>t.name),[cinema,cinema]);
console.log("PASS AUD058 Pages: dos órdenes, ACK perdido, legado y variantes preservados, guardia y borrado redundante sin tocar referencias");

const temp=await mkdtemp(join(tmpdir(),"pf-category-integrity-")),dbPath=join(temp,"qa.db"),backups=join(temp,"backups");
const listener=createTcpServer();await new Promise(r=>listener.listen(0,"127.0.0.1",r));const port=listener.address().port;await new Promise(r=>listener.close(r));
const url="http://127.0.0.1:"+port,index=fileURLToPath(new URL("./index.js",import.meta.url));let child;
try {
 await mkdir(backups);
 const db=openDb(dbPath);try{replaceModel(db,normalizeImportModel(fixture()));}finally{db.close();}
 child=spawn(process.execPath,[index],{env:{...process.env,DB_PATH:dbPath,PANEL_BACKUPS_DIR:backups,PORT:String(port)},stdio:["ignore","pipe","pipe"]});
 let childErr="";child.stderr.on("data",d=>{childErr+=d;});
 const call=async(method,route,body)=>{const r=await fetch(url+route,{method,headers:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()};};
 // El arranque puede tardar bastante en máquinas lentas o compartidas: se espera
 // con un plazo real y, si el servidor no llega, el fallo dice por qué (stderr
 // del hijo) en vez de un ECONNREFUSED suelto en la primera llamada útil.
 let listo=false;const limiteArranque=Date.now()+60000;
 while(Date.now()<limiteArranque){try{if((await call("GET","/api/export.json")).status===200){listo=true;break;}}catch{}await new Promise(r=>setTimeout(r,250));}
 assert.ok(listo,"el servidor de prueba no arrancó en 60 s"+(childErr?"\n--- stderr del servidor ---\n"+childErr.slice(-2000):""));
 const exp=async()=>{const r=await call("GET","/api/export.json");assert.equal(r.status,200);return r.data};
 assert.equal((await call("PATCH","/api/categories/"+cid,{name:newCat})).status,200);checkRename(await exp());
 assert.equal((await call("POST","/api/plans/1/pay",{date})).status,200);checkPaid(await exp());
 assert.equal((await call("POST","/api/import",{replace:true,model:fixture()})).status,200);
 const before=await exp();
 const blocked=await call("DELETE","/api/accounts/2");assert.equal(blocked.status,400);assert.match(blocked.data.error||blocked.data.message,/Desvincula/);
 for(const patch of badPatches)assert.equal((await call("PATCH","/api/settings",{...patch,strategy:"Bola de nieve"})).status,400,JSON.stringify(patch));
 assert.deepEqual(await exp(),before);
 assert.equal((await call("PATCH","/api/settings",{topes:[{categoria:cat,dia:20,semana:100,cuentaId:null}],paycheck:{net:"1250.50",essentials:0,weekly:"0"}})).status,200);
 assert.equal((await call("DELETE","/api/accounts/2")).status,200);
 const after=await exp();assert.equal(after.accounts.length,1);assert.equal(after.settings.topes[0].dia,20);assert.equal(after.settings.paycheck.net,1250.5);assert.equal(after.settings.retos.retos.length,2);
 const duplicateFixture=structuredClone(fixture());
 duplicateFixture.categories.push({id:cid+2,group:"variable",name:cat,sortOrder:cid+2});
 assert.equal((await call("POST","/api/import",{replace:true,model:duplicateFixture})).status,200);
 const duplicateBefore=await exp();
 const blockedRename=await call("PATCH","/api/categories/"+(cid+2),{name:newCat});
 assert.equal(blockedRename.status,400);
 assert.match(blockedRename.data.error||blockedRename.data.message,/Revisa.*Categorías.*no se movió/i);
 assert.deepEqual(await exp(),duplicateBefore);
 const diagnostic=await call("GET","/api/state");
 const issues=diagnostic.data.categories.filter(c=>c.duplicateCategoryIds);
 assert.deepEqual(issues.map(c=>c.id).sort((a,b)=>a-b),[cid,cid+2]);
 assert.equal((await call("DELETE","/api/categories/"+(cid+2))).status,200);
 assert.deepEqual(refs(await exp()),refs(duplicateBefore));
 assert.equal((await call("PATCH","/api/categories/"+cid,{name:newCat})).status,200);
 checkRename(await exp());
 console.log("PASS AUD058 HTTP: renombre ambiguo rechazado sin escribir, borrado de catálogo conserva referencias, renombre explícito permitido");
 console.log("PASS HTTP SQLite: rename + payment, linked account guard, "+badPatches.length+" atomic setting rejections and legitimate updates");
}finally{if(child&&child.exitCode==null){child.kill();await new Promise(r=>child.once("exit",r));}await rm(temp,{recursive:true,force:true});}

const vite=await createViteServer({root:fileURLToPath(new URL("..",import.meta.url)),optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:"custom"});
try{
 const {scenarioBody}=await vite.ssrLoadModule("/src/paycheckScenario.js");
 for(const v of ["1.250","1,250","1e3",[],[null],false,1e308,12.345])assert.equal(scenarioBody({net:v}),null);
 assert.deepEqual(scenarioBody({net:"1250.50",essentials:"0",weekly:"",floor:"0"}),{net:1250.5,hourlyNet:null,essentials:0,weekly:null,floor:0});
 console.log("PASS actual scenarioBody: 8 bad/ambiguous drafts unsavable, genuine zero and blank distinguished");
}finally{await vite.close();}
