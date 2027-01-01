/** PF-AUDIT-032: independent offline rule and cap edits must survive the same merge. */
import assert from "node:assert/strict";
import {mergeModels} from "../src/sync/merge.js";
import {guardarChoques,leerChoques} from "../src/sync/choques.js";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientModel.js";
const date=new Date("2026-12-24T12:00:00-05:00");
const base=seedToModel(initialData(date));
base.accounts=[{id:1,name:"Banco A QA",kind:"banco",openingBalance:1000,sortOrder:1},{id:2,name:"Banco B QA",kind:"banco",openingBalance:100,sortOrder:2}];
base.categories=["Comida QA","Ropa QA","Transporte QA","Café QA"].map((name,i)=>({id:i+1,name,group:"variable",sortOrder:i+1}));
const rule=(texto,categoria="Comida QA",seccion="variable")=>({texto,seccion,categoria});
const cap=(categoria,dia,semana,cuentaId=null)=>({categoria,seccion:"variable",dia,semana,cuentaId});
base.settings.reglas=[rule("uber","Transporte QA")];
base.settings.topes=[cap("Comida QA",10,50)];
const copy=()=>structuredClone(base);
{
 const l=copy(),r=copy(),conflicts=[];
 l.settings.reglas.push(rule("walmart"));r.settings.reglas.push(rule("shell","Transporte QA"));
 l.settings.topes.push(cap("Ropa QA",0,null));r.settings.topes.push(cap("Café QA",null,80.01));
 const before=JSON.stringify([base,l,r]),m=mergeModels(base,l,r,conflicts);
 assert.deepEqual(m.settings.reglas.map(x=>x.texto),["uber","walmart","shell"],"two independent bank rules survive");
 assert.equal(m.settings.topes.length,3);assert.equal(m.settings.topes.find(x=>x.categoria==="Ropa QA").dia,0);
 assert.equal(m.settings.topes.find(x=>x.categoria==="Café QA").semana,80.01);
 assert.deepEqual(conflicts,[]);assert.equal(JSON.stringify([base,l,r]),before);
}
{
 const l=copy(),r=copy(),conflicts=[];
 l.settings.topes[0].dia=12.34;r.settings.topes[0].semana=80.01;r.settings.topes[0].cuentaId=2;
 const m=mergeModels(base,l,r,conflicts);
 assert.deepEqual(m.settings.topes,[cap("Comida QA",12.34,80.01,2)],"independent day/week/account fields merge");
 assert.deepEqual(conflicts,[]);
}
{
 const l=copy(),r=copy(),conflicts=[];
 l.settings.reglas.push(rule("Súper 123","Comida QA"),rule("café","Café QA"));
 r.settings.reglas.push(rule("super","Ropa QA"),rule("shell","Transporte QA"));
 l.settings.topes[0].dia=12;r.settings.topes[0].dia=15;r.settings.topes[0].semana=90;
 const m=mergeModels(base,l,r,conflicts);
 assert.deepEqual(m.settings.reglas.map(x=>x.categoria),["Transporte QA","Comida QA","Café QA","Transporte QA"]);
 assert.deepEqual(m.settings.topes,[cap("Comida QA",12,90)]);
 const ruleConflict=conflicts.find(c=>c.lista==="settings.reglas"),capConflict=conflicts.find(c=>c.lista==="settings.topes");
 assert.equal(ruleConflict?.queda.categoria,"Comida QA");assert.equal(ruleConflict?.descartado.categoria,"Ropa QA");
 assert.deepEqual(capConflict?.descartado,cap("Comida QA",15,90));
 // Without a caller-provided conflict collector, preserve the same alternatives in the household.
 assert.equal(leerChoques(mergeModels(base,l,r).settings).filter(c=>c.lista.startsWith("settings.")).length,2);
 // An actual conflict resolution edits one key and cannot overwrite another independent rule.
 const memory=new Map();
 globalThis.localStorage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,String(v)),removeItem:k=>memory.delete(k)};
 const {clientApi}=await import("../src/clientStore.js");
 const persisted=guardarChoques(m,conflicts);memory.set("panel-financiero-model-v1",JSON.stringify(persisted));
 const rc=leerChoques(persisted.settings).find(c=>c.lista==="settings.reglas");
 await clientApi.patchSettings({reglas:[...m.settings.reglas,rule("libros","Café QA")]});
 await clientApi.resolveSyncConflict(rc.id,{usar:true});
 let saved=clientApi.exportModel();
 assert.ok(saved.settings.reglas.some(x=>x.texto==="libros"));assert.ok(saved.settings.reglas.some(x=>x.texto==="shell"));
 assert.equal(saved.settings.reglas.find(x=>x.texto==="super").categoria,"Ropa QA");
 const cc=leerChoques(saved.settings).find(c=>c.lista==="settings.topes");
 await clientApi.patchSettings({topes:[cap("Comida QA",13,90),cap("Café QA",5,null)]});
 await assert.rejects(()=>clientApi.resolveSyncConflict(cc.id,{usar:true}),/cambió|revisa/i);
 saved=clientApi.exportModel();assert.equal(saved.settings.topes.find(x=>x.categoria==="Comida QA").dia,13);
 assert.ok(saved.settings.topes.some(x=>x.categoria==="Café QA"));
}
{
 const l=copy(),r=copy(),conflicts=[];
 l.settings.reglas=null;r.settings.reglas[0].categoria="Ropa QA";
 const m=mergeModels(base,l,r,conflicts);
 assert.equal(m.settings.reglas[0].categoria,"Ropa QA","deletion vs concurrent edit retains changed row");
 assert.equal(conflicts.find(c=>c.lista==="settings.reglas")?.descartado,null);
}

{
 const l=copy(),r=copy(),conflicts=[];
 l.settings.topes[0].dia=null;r.settings.topes[0].semana=null;
 const m=mergeModels(base,l,r,conflicts);
 assert.equal(m.settings.topes,null,"clearing both independent fields removes the empty cap");
 assert.deepEqual(conflicts,[]);
}
{
 const l=copy(),r=copy();
 l.settings.reglas=Array.from({length:60},(_,i)=>rule("local "+String.fromCharCode(97+Math.floor(i/26))+String.fromCharCode(97+i%26)));
 r.settings.reglas=Array.from({length:60},(_,i)=>rule("nube "+String.fromCharCode(97+Math.floor(i/26))+String.fromCharCode(97+i%26)));
 const before=JSON.stringify([l,r]);
 assert.throws(()=>mergeModels(base,l,r),/sin perder información/);
 assert.equal(JSON.stringify([l,r]),before,"over-capacity settings remain intact on both devices");
}
{
 const l=copy(),r=copy();
 l.categories[0].name="Alimentos QA";l.settings.topes[0].categoria="Alimentos QA";
 r.settings.topes[0].dia=20;
 assert.throws(()=>mergeModels(base,l,r),/categoría coincide/,"concurrent rename with a cap edit cannot silently eat one value");
}
{
 const l=copy(),r=copy();
 l.settings.topes[0].seccion="ilegible";r.settings.topes[0].semana=75;
 const before=JSON.stringify([l,r]);
 assert.throws(()=>mergeModels(base,l,r),/sin perder información/,"do not normalize a broken category to variable during a concurrent merge");
 assert.equal(JSON.stringify([l,r]),before);
}
console.log("PASS independent rule/cap keys, same-key alternatives, targeted resolution and deletion");
