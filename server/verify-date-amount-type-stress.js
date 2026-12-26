/** Date admission and money scalar types must agree between both stores and
 * backup import. Synthetic fixtures only; no actual browser/library/DB data. */
import assert from "node:assert/strict";
import {mkdtemp,mkdir,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawn} from "node:child_process";
import {createServer} from "node:net";
import {optionalDate,optionalNumber,optionalAmount,optionalUserAmount} from "./fieldParsers.js";
import {initialData} from "./initial.js";
import {seedToModel,clientApi} from "../src/clientStore.js";
import {normalizeImportModel} from "./importModel.js";
import {openDb,replaceModel} from "./db.js";

const fail=message=>{throw Error(message)};
for(const v of [undefined,null,""]){
 assert.equal(optionalDate(v,fail),null);
 for(const parser of [optionalNumber,optionalAmount,optionalUserAmount])assert.equal(parser(v,fail),null);
}
for(const v of [[],[null],[""],["100"],[12.34],{},true,false]){
 for(const parser of [optionalNumber,optionalAmount,optionalUserAmount])assert.throws(()=>parser(v,fail),/Número no válido/);
}
for(const [value,want] of [
 ["2026-12-17T10:00:00Z","2026-12-17"],["2024-02-29T23:30:00-05:00","2024-02-29"],
 ["2024-02-29T12:30","2024-02-29"],["2024-02-29T12:30:05.123+0530","2024-02-29"],
 ["2024-02-29","2024-02-29"],["2000-02-29","2000-02-29"]
])assert.equal(optionalDate(value,fail),want);
for(const v of ["2026-12-00","2026-12-32","2026-12-99","2026-12-24junk","2026-02-29","1900-02-29",
 "2024-02-30T10:00:00Z","2024-02-29T25:00:00Z","2024-02-29T12:60:00Z","2024-02-29T12:00:60Z",
 "2024-02-29T12:00:00+99:00","17/12/2026","2024-02-29T12:00:00Zjunk","0099-02-28",["2024-02-29"],1234])
 assert.throws(()=>optionalDate(v,fail),/Fecha no válida/);
let dateCases=0;
for(let y=1800;y<=2200;y++){
 const leap=y%4===0&&(y%100!==0||y%400===0),days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
 for(let m=1;m<=12;m++){
  const prefix=y+"-"+String(m).padStart(2,"0")+"-",last=prefix+days[m-1],bad=prefix+(days[m-1]+1);
  assert.equal(optionalDate(last,fail),last);assert.throws(()=>optionalDate(bad,fail),/Fecha no válida/);dateCases+=2;
 }
}
let seed=0xA91B3C42;
const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};
let validMoney=0,invalidMoney=0;
for(let i=0;i<12000;i++){
 const c=i%3===0?8_000_000_000+rnd(2_000_000_000):rnd(100_000_000),s=(c/100).toFixed(2);
 for(const v of [s,s.replace(".",","),s.replace(/\B(?=(\d{3})+\.)/g,","),c/100]){
  assert.equal(Math.round(optionalUserAmount(v,fail)*100),c);validMoney++;
 }
 assert.equal(Math.round(optionalUserAmount("-"+s,fail,{allowNegative:true})*100),-c);validMoney++;
}
for(let i=0;i<1000;i++){
 const n=1+rnd(900000),sub=(n/100).toFixed(2)+"9";
 for(const v of [sub,"-"+sub,"$"+n,"1e"+(1+rnd(6)),"0x"+n,"1,,2","1.234",100000000.01,-1]){
  assert.throws(()=>optionalUserAmount(v,fail));invalidMoney++;
 }
}
console.log("PASS parsers",JSON.stringify({dateCases,validMoney,invalidMoney}));

const fixture=()=>{
 const m=seedToModel(initialData(new Date(2026,11,24)));
 m.months=[{id:1,year:2026,month:12,label:"Dic 2026",kind:"plan",sortOrder:1},{id:2,year:2024,month:2,label:"Feb 2024",kind:"history",sortOrder:2}];
 m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000.01,sortOrder:1},{id:2,name:"Efectivo QA",kind:"efectivo",openingBalance:100.02,sortOrder:2}];
 m.txns=[];m.plans=[];return m;
};
const txn={monthId:1,week:4,section:"variable",name:"QA movimiento",date:"2026-12-24",accountId:1,amount:10.25};
const transfer={monthId:1,week:4,date:"2026-12-24",fromAccountId:1,toAccountId:2,amount:15.25};
// Both write paths must derive the persisted bucket (and its sort order)
// from the validated civil date, not from the week currently open in the UI.
async function assertCreationWeeks(create, read, reject) {
 const cases=[
  ...[[1,1],[7,1],[8,2],[14,2],[15,3],[21,3],[22,4],[31,4]].map(([day,week])=>({
   monthId:1,date:"2026-12-"+String(day).padStart(2,"0"),week:week===2?4:2,want:week,
  })),
  {monthId:2,date:"2024-02-29T23:30:00-05:00",week:2,want:4},
  {monthId:1,date:"2026-12-22",week:undefined,want:4},
  {monthId:1,date:undefined,week:2,want:2},
  {monthId:1,date:null,week:3,want:3},
  {monthId:1,date:"",week:1,want:1},
 ];
 for(const [i,{want,...fields}] of cases.entries()){
  const name="QA semana "+i, before=await read();
  const expectedSort=Math.max(0,...before.txns.filter(t=>t.monthId===fields.monthId&&t.week===want&&t.section===txn.section).map(t=>t.sortOrder||0))+1;
  await create({...txn,...fields,name});
  const row=(await read()).txns.find(t=>t.name===name);
  assert.ok(row,name);
  assert.equal(row.week,want,name+" debe caer en la semana de su fecha");
  assert.equal(row.date,fields.date?fields.date.slice(0,10):null,name+" conserva la fecha civil");
  assert.equal(row.sortOrder,expectedSort,name+" toma el orden de la semana correcta");
 }
 const before=await read();
 await reject({...txn,date:null,week:5},/Semana no válida/);
 await reject({...txn,date:"2027-01-01",week:2},/tiene que ser de/);
 assert.deepEqual(await read(),before,"una fecha o semana inválida no escribe datos");
}
// A recorded movement must not silently lose its amount. Mes can still
// create and complete an unfinished row, including saving other fields first.
async function assertAmountEdits(create, patch, read, reject) {
 const name="QA monto protegido";
 await create({...txn,name});
 const row=()=>read().then(m=>m.txns.find(t=>t.name===name));
 const id=(await row()).id;
 for(const amount of [null,"", "   ",0,"0.00","0,00"]){
  const before=await read();
  await reject(id,{amount,notes:"NO guardar",accountId:2},/monto.*mayor que cero/i);
  assert.deepEqual(await read(),before,"no cambia monto, nota, cuenta ni el resto del modelo");
 }
 await patch(id,{amount:"0.01",notes:"Un centavo"});
 assert.equal((await row()).amount,0.01);
 await patch(id,{notes:"Solo nota",accountId:2});
 assert.equal((await row()).amount,0.01);
 assert.equal((await row()).accountId,2);

 // A blank row is intentionally created without name, date or amount.
 const before=await read();
 await create({monthId:1,week:2,section:"variable"});
 const blank=(await read()).txns.find(t=>!before.txns.some(b=>b.id===t.id));
 assert.ok(blank);
 assert.equal(blank.amount,null);
 await patch(blank.id,{name:"QA fila de Mes"});
 await patch(blank.id,{amount:null});
 let saved=(await read()).txns.find(t=>t.id===blank.id);
 assert.equal(saved.amount,null);assert.equal(saved.name,"QA fila de Mes");
 const unfinished=await read();
 await reject(blank.id,{amount:0,notes:"NO guardar"},/monto.*mayor que cero/i);
 assert.deepEqual(await read(),unfinished,"una fila sin monto no se convierte en un movimiento de cero");
 await patch(blank.id,{amount:"12.34"});
 assert.equal((await read()).txns.find(t=>t.id===blank.id).amount,12.34);
 const completed=await read();
 await reject(blank.id,{amount:"",notes:"NO guardar"},/monto.*mayor que cero/i);
 assert.deepEqual(await read(),completed,"la fila completada queda protegida");

 // Transfers retain the existing atomic two-leg rule.
 const leg=(await read()).txns.find(t=>t.transferLeg==="out");
 for(const amount of [null,0,"0.00"]){
  const snapshot=await read();
  await reject(leg.id,{amount,notes:"NO guardar"},/monto.*mayor que cero/i);
  assert.deepEqual(await read(),snapshot);
 }
 await patch(leg.id,{amount:"0.01"});
 assert.ok((await read()).txns.filter(t=>t.transferGroupId===leg.transferGroupId).every(t=>t.amount===0.01));
}
const badDates=["2026-12-00","2026-12-32","2026-12-24junk","2026-12-24T25:00:00Z",["2026-12-24"]];
const badMoney=[[],[null],["12.34"],{},true];
const key="panel-financiero-model-v1",raw=new Map();
globalThis.localStorage={getItem:k=>raw.get(k)??null,setItem:(k,v)=>raw.set(k,String(v)),removeItem:k=>raw.delete(k)};
await clientApi.importModel(fixture(),{replace:true});
await clientApi.createTxn({...txn,monthId:2,date:"2024-02-29T23:30:00-05:00",amount:"1,234.56"});
const txnId=JSON.parse(raw.get(key)).txns[0].id;
await clientApi.createTransfer(transfer);
let stored=JSON.parse(raw.get(key)),legId=stored.txns.find(t=>t.transferLeg==="out").id;
const serialized=raw.get(key);
let rejected=0;
for(const bad of badDates){
 for(const act of [
 ()=>clientApi.createTxn({...txn,date:bad}),()=>clientApi.patchTxn(txnId,{date:bad,amount:99}),
 ()=>clientApi.createTransfer({...transfer,date:bad}),()=>clientApi.patchTxn(legId,{date:bad,amount:99})
 ]){await assert.rejects(async()=>act(),/Fecha no válida/);assert.equal(raw.get(key),serialized);rejected++;}
}
for(const bad of badMoney){
 for(const act of [
 ()=>clientApi.createTxn({...txn,amount:bad}),()=>clientApi.patchTxn(txnId,{amount:bad}),
 ()=>clientApi.createTransfer({...transfer,amount:bad}),()=>clientApi.patchTxn(legId,{amount:bad})
 ]){await assert.rejects(async()=>act(),/Número no válido/);assert.equal(raw.get(key),serialized);rejected++;}
 const broken=JSON.parse(serialized);broken.txns[0].amount=bad;
 await assert.rejects(async()=>clientApi.importModel(broken,{replace:true}),/monto no válido/);assert.equal(raw.get(key),serialized);rejected++;
}
await clientApi.patchTxn(legId,{date:"2026-12-25T10:00:00Z",amount:"25,50"});
await clientApi.createTxn({...txn,name:"QA incompleto",amount:null,date:""});
stored=JSON.parse(raw.get(key));
assert.equal(stored.txns[0].date,"2024-02-29");
assert.equal(stored.txns[0].amount,1234.56);
assert.ok(stored.txns.filter(t=>t.transferGroupId!=null).every(t=>t.date==="2026-12-25"&&t.amount===25.5));
assert.equal(stored.txns.at(-1).amount,null);assert.equal(stored.txns.at(-1).date,null);
await clientApi.importModel(structuredClone(stored),{replace:true});
assert.deepEqual(JSON.parse(raw.get(key)).txns.map(t=>[t.id,t.date,t.amount,t.transferLeg]),stored.txns.map(t=>[t.id,t.date,t.amount,t.transferLeg]));
console.log("PASS Pages localStorage create/patch/transfer and actual reimport",rejected,"atomic rejections");
await assertCreationWeeks(
 body=>clientApi.createTxn(body),
 ()=>JSON.parse(raw.get(key)),
 (body,pattern)=>assert.rejects(async()=>clientApi.createTxn(body),pattern),
);
console.log("PASS Pages fecha civil determina semana al crear");
await assertAmountEdits(
 body=>clientApi.createTxn(body),
 (id,body)=>clientApi.patchTxn(id,body),
 async()=>JSON.parse(raw.get(key)),
 (id,body,pattern)=>assert.rejects(async()=>clientApi.patchTxn(id,body),pattern),
);
console.log("PASS Pages edición protege montos y filas de Mes");


const temp=await mkdtemp(join(tmpdir(),"pf-date-amount-stress-")),dbPath=join(temp,"qa.db"),backups=join(temp,"backups");
const listener=createServer();await new Promise(r=>listener.listen(0,"127.0.0.1",r));const port=listener.address().port;await new Promise(r=>listener.close(r));
const url="http://127.0.0.1:"+port,index=fileURLToPath(new URL("./index.js",import.meta.url));
let child;
try{
 await mkdir(backups);
 const db=openDb(dbPath);try{replaceModel(db,normalizeImportModel(fixture()));}finally{db.close();}
 child=spawn(process.execPath,[index],{env:{...process.env,DB_PATH:dbPath,PANEL_BACKUPS_DIR:backups,PORT:String(port)},stdio:["ignore","pipe","pipe"]});
 let childErr="";child.stderr.on("data",d=>{childErr+=d;});
 const call=async(method,route,body)=>{const r=await fetch(url+route,{method,headers:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()};};
 // Espera con plazo real (60 s) y aserción: en máquinas lentas el arranque
 // supera los ~5 s del bucle anterior y el fallo era un ECONNREFUSED sin contexto.
 let listo=false;const limiteArranque=Date.now()+60000;
 while(Date.now()<limiteArranque){try{if((await call("GET","/api/export.json")).status===200){listo=true;break;}}catch{}await new Promise(r=>setTimeout(r,250));}
 assert.ok(listo,"el servidor de prueba no arrancó en 60 s"+(childErr?"\n--- stderr del servidor ---\n"+childErr.slice(-2000):""));
 assert.equal((await call("POST","/api/txns",{...txn,monthId:2,date:"2024-02-29T23:30:00-05:00",amount:"1,234.56"})).status,200);
 assert.equal((await call("POST","/api/transfers",transfer)).status,200);
 const before=(await call("GET","/api/export.json")).data,tid=before.txns.find(t=>t.transferGroupId==null).id,lid=before.txns.find(t=>t.transferLeg==="out").id;
 let httpRejected=0;
 for(const [bads,field,pattern] of [[badDates,"date",/Fecha no válida/],[badMoney,"amount",/Número no válido/]])for(const bad of bads){
  for(const [method,path,body] of [
   ["POST","/api/txns",{...txn,[field]:bad}],["PATCH","/api/txns/"+tid,{[field]:bad}],
   ["POST","/api/transfers",{...transfer,[field]:bad}],["PATCH","/api/txns/"+lid,{[field]:bad}]
  ]){const r=await call(method,path,body);assert.equal(r.status,400,JSON.stringify([method,path,body,r]));assert.match(r.data.error||r.data.message,pattern);httpRejected++;}
 }
 const broken=structuredClone(before);broken.txns[0].amount=[null];
 const rejectedImport=await call("POST","/api/import",{replace:true,model:broken});assert.equal(rejectedImport.status,400);httpRejected++;
 assert.deepEqual((await call("GET","/api/export.json")).data,before);
 assert.equal((await call("PATCH","/api/txns/"+lid,{date:"2026-12-25T10:00:00Z",amount:"25,50"})).status,200);
 assert.equal((await call("POST","/api/txns",{...txn,name:"QA incompleto",amount:null,date:""})).status,200);
 const after=(await call("GET","/api/export.json")).data;
 assert.ok(after.txns.filter(t=>t.transferGroupId!=null).every(t=>t.date==="2026-12-25"&&t.amount===25.5));
 assert.equal(after.txns.find(t=>t.id===tid).date,"2024-02-29");
 assert.equal(after.txns.find(t=>t.name==="QA incompleto").date,null);
 assert.equal((await call("POST","/api/import",{replace:true,model:after})).status,200);
 const restored=(await call("GET","/api/export.json")).data;
 assert.deepEqual(restored.txns.map(t=>[t.id,t.date,t.amount,t.transferLeg]),after.txns.map(t=>[t.id,t.date,t.amount,t.transferLeg]));
 console.log("PASS HTTP/SQLite create/patch/transfer and actual reimport",httpRejected,"atomic rejections");
 await assertCreationWeeks(
  async body=>assert.equal((await call("POST","/api/txns",body)).status,200),
  async()=> (await call("GET","/api/export.json")).data,
  async(body,pattern)=>{
   const r=await call("POST","/api/txns",body);
   assert.equal(r.status,400);
   assert.match(r.data.error||r.data.message,pattern);
  },
 );
 console.log("PASS HTTP/SQLite fecha civil determina semana al crear");
 await assertAmountEdits(
  async body=>assert.equal((await call("POST","/api/txns",body)).status,200),
  async(id,body)=>assert.equal((await call("PATCH","/api/txns/"+id,body)).status,200),
  async()=> (await call("GET","/api/export.json")).data,
  async(id,body,pattern)=>{
   const r=await call("PATCH","/api/txns/"+id,body);
   assert.equal(r.status,400);assert.match(r.data.error||r.data.message,pattern);
  },
 );
 console.log("PASS HTTP/SQLite edición protege montos y filas de Mes");
}finally{if(child&&child.exitCode==null){child.kill();await new Promise(r=>child.once("exit",r));}await rm(temp,{recursive:true,force:true});}
