/** Both stores must reject newly ambiguous account labels, but legacy duplicate
 * names remain readable and editable without renaming. Synthetic fixtures. */
import assert from "node:assert/strict";
import {mkdtemp,rm,mkdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import {initialData} from "./initial.js";
import {seedToModel,clientApi} from "../src/clientStore.js";
import {openDb,replaceModel} from "./db.js";
import {normalizeImportModel} from "./importModel.js";
const fixture=()=>{
 const m=seedToModel(initialData(new Date(2026,11,24)));
 m.accounts=[
  {id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1},
  {id:2,name:"Efectivo QA",kind:"efectivo",openingBalance:20,sortOrder:2},
  {id:3,name:"Legacy QA",kind:"banco",openingBalance:30,sortOrder:3},
  {id:4,name:"legacy qa",kind:"otro",openingBalance:40,sortOrder:4}
 ];
 m.txns=[];
 m.plans=[{id:1,name:"Plan sin movimientos QA",amount:10,section:"variable",dueDate:"2026-12-26",accountId:1,saved:0,sortOrder:1}];
 return m;
};
const key="panel-financiero-model-v1",raw=new Map();
globalThis.localStorage={getItem:k=>raw.get(k)??null,setItem:(k,v)=>raw.set(k,String(v)),removeItem:k=>raw.delete(k)};
await clientApi.importModel(fixture(),{replace:true});
const original=raw.get(key);
await assert.rejects(async()=>clientApi.createAccount({name:" BANCO qa ",kind:"banco"}),/existe una cuenta/);
await assert.rejects(async()=>clientApi.patchAccount(2,{name:" Banco QA "}),/existe una cuenta/);
await assert.rejects(async()=>clientApi.deleteAccount(1),/planes/);
assert.equal(raw.get(key),original,"Rejected actions are atomic");
await clientApi.patchAccount(3,{name:"Legacy QA",openingBalance:35});
await clientApi.patchAccount(4,{openingBalance:45});
await clientApi.patchAccount(2,{name:" Efectivo QA nuevo "});
await clientApi.createAccount({name:"Cuenta nueva QA",kind:"otro"});
assert.deepEqual(JSON.parse(raw.get(key)).accounts.map(a=>[a.name,a.openingBalance]),[
 ["Banco QA",100],["Efectivo QA nuevo",20],["Legacy QA",35],["legacy qa",45],["Cuenta nueva QA",null]
]);
console.log("PASS navegador/localStorage: alta, rename, legacy, plan bloqueado, cero cambios en rechazo");
const dir=await mkdtemp(join(tmpdir(),"pf-account-guards-")),dbPath=join(dir,"qa.db"),backups=join(dir,"backups"),port=Number(process.env.QA_HTTP_PORT||8799),url="http://127.0.0.1:"+port;
const index=fileURLToPath(new URL("./index.js",import.meta.url));
let child;
try {
 await mkdir(backups);
 const db=openDb(dbPath);try{replaceModel(db,normalizeImportModel(fixture()));}finally{db.close();}
 child=spawn(process.execPath,[index],{env:{...process.env,DB_PATH:dbPath,PANEL_BACKUPS_DIR:backups,PORT:String(port)},stdio:["ignore","pipe","pipe"]});
 let childErr="";child.stderr.on("data",d=>{childErr+=d;});
 const call=async(method,route,body)=>{const r=await fetch(url+route,{method,headers:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()};};
 // Espera con plazo real (60 s) y aserción: en máquinas lentas el arranque
 // supera los ~6 s del bucle anterior y el fallo era un ECONNREFUSED sin contexto.
 let listo=false;const limiteArranque=Date.now()+60000;
 while(Date.now()<limiteArranque){try{if((await call("GET","/api/export.json")).status===200){listo=true;break;}}catch{}await new Promise(r=>setTimeout(r,250));}
 assert.ok(listo,"el servidor de prueba no arrancó en 60 s"+(childErr?"\n--- stderr del servidor ---\n"+childErr.slice(-2000):""));
 const before=(await call("GET","/api/export.json")).data;
 for(const [method,path,body,pattern] of [
 ["POST","/api/accounts",{name:" BANCO qa ",kind:"banco"},/existe una cuenta/],
 ["PATCH","/api/accounts/2",{name:" Banco QA "},/existe una cuenta/],
 ["DELETE","/api/accounts/1",undefined,/planes/]
 ]){const r=await call(method,path,body);assert.equal(r.status,400);assert.match(r.data.error||r.data.message,pattern);}
 assert.deepEqual((await call("GET","/api/export.json")).data,before);
 for(const [method,path,body] of [
 ["PATCH","/api/accounts/3",{name:"Legacy QA",openingBalance:35}],
 ["PATCH","/api/accounts/4",{openingBalance:45}],
 ["PATCH","/api/accounts/2",{name:" Efectivo QA nuevo "}],
 ["POST","/api/accounts",{name:"Cuenta nueva QA",kind:"otro"}]
 ])assert.equal((await call(method,path,body)).status,200);
 const after=(await call("GET","/api/export.json")).data;
 assert.deepEqual(after.accounts.map(a=>[a.name,a.openingBalance]),[["Banco QA",100],["Efectivo QA nuevo",20],["Legacy QA",35],["legacy qa",45],["Cuenta nueva QA",null]]);
 console.log("PASS servidor HTTP/SQLite: mismas reglas, preserva legacy y bloquea plan-only");
}finally{if(child&&child.exitCode==null){child.kill();await new Promise(r=>child.once("exit",r));}await rm(dir,{recursive:true,force:true});}
