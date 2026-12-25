import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const today=new Date("2026-12-22T12:00:00");
const raw=initialData(today);raw.settings.householdName="QA presupuesto";
raw.budget.push({group:"variable",name:"Comida",monthlyAmount:10,week:1,sortOrder:1});
raw.transactions.push({monthLabel:raw.months[0].label,week:1,section:"variable",name:"Comida",date:"2026-12-03",amount:90,sortOrder:1});
const model=seedToModel(raw),key="panel-financiero-model-v1",base="http://127.0.0.1:4173/panel-financiero/#";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
for(const mode of [{daily:"actual",full:"actual",embedded:false},{daily:"v3",full:"patrimonial",embedded:true}]){
 const cx=await browser.newContext({viewport:{width:768,height:900},serviceWorkers:"block"});
 await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({model,key,mode})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:mode.daily,full:mode.full}));}},{model,key,mode});
 const path=mode.embedded?"/plan/presupuesto/completo":"/presupuesto";
 await p.goto(base+path);
 if(mode.embedded){
   await p.locator(".s-budget-full").waitFor();
   await p.getByRole("navigation",{name:"Semanas del presupuesto"}).getByRole("link",{name:/Semana 1/}).click();
   await p.waitForURL(url=>url.hash==="#"+path+"/1",{timeout:10000});
   assert.equal(await p.locator(".simple").count(),1,"remains in daily frame");
   assert.equal(await p.locator("#s-budget-variable").count(),1);
   assert.ok(await p.locator('input[list="s-budget-variable"]').first().evaluate(e=>e.list?.tagName==="DATALIST"));
 } else {
   await p.locator(".presupuesto-tower").waitFor();
   await p.getByRole("button",{name:/Semana 1/}).first().click();
   await p.waitForURL(url=>url.hash==="#"+path+"/1",{timeout:10000});
   const worst=p.locator(".ops-cell").filter({hasText:"Lo que más se pasó"}).getByRole("link");
   await worst.waitFor();assert.equal(await worst.getAttribute("href"),"#"+path+"/1#budget-variable");
   await worst.click();await p.waitForURL(url=>url.hash==="#"+path+"/1#budget-variable",{timeout:10000});
   assert.equal(await p.locator(".presupuesto-tower").count(),1,"retains budget page after anchor");
   assert.equal(await p.locator("#budget-variable").count(),1);
   assert.equal(await p.locator("#budget-options-variable").count(),1);
   assert.ok(await p.locator('input[list="budget-options-variable"]').first().evaluate(e=>e.list?.tagName==="DATALIST"),"autocomplete connects to its own datalist");
 }
 await p.goto(base+(mode.embedded?"/herramientas/categorias":"/categorias"));await p.locator(".categorias-tower").waitFor();
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2),"tablet categories fits viewport");
 assert.deepEqual(errors,[]);await cx.close();
}
// Límites por semana: avisos de la vista clásica, y agregar no pierde lo escrito.
for(const daily of ["actual","v3"]){
 const conAvisos=structuredClone(model);
 conAvisos.budgetLines.push({id:9001,group:"fijo",name:"Renta QA",monthlyAmount:600,dueDay:null,week:null,sortOrder:9},{id:9002,group:"variable",name:"Sin monto QA",monthlyAmount:null,dueDay:null,week:null,sortOrder:9});
 const cx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);
 await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{model:conAvisos,key,daily});
 const nombres=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).budgetLines.map(l=>l.name).filter(n=>/^Nueva QA/.test(n)),key);
 await p.goto(base+"/plan/presupuesto/completo");
 const grupo=nombre=>p.getByRole("region",{name:nombre,exact:true});
 await grupo("Gastos fijos").getByText("«Renta QA» no tiene día de pago").waitFor();
 assert.equal(await grupo("Gastos fijos").getByRole("link",{name:"Próximos"}).getAttribute("href"),"#/metas/proximos","el aviso no saca del diseño diario");
 await grupo("Gastos variables").getByText(/no tiene.* monto planeado/).waitFor();
 const semana=grupo("Gastos variables").getByRole("link",{name:"semana 1"});
 assert.equal(await semana.getAttribute("href"),"#/plan/presupuesto/completo/1");
 assert.ok((await semana.boundingBox()).height>=44,"el enlace del aviso se toca bien");
 await p.getByRole("region",{name:"Indicadores de presupuesto"}).getByText(/Planea tu ingreso|más de lo que entra/).waitFor();
 const semanas=p.getByRole("navigation",{name:"Semanas del presupuesto"});
 assert.match(await semanas.getByRole("link",{name:/Semana 1/}).innerText(),/pasada/);
 assert.doesNotMatch(await semanas.getByRole("link",{name:/Semana 2/}).innerText(),/pasada/);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2),`${daily}: sin desborde`);
 const form=grupo("Gastos variables").locator("form"),campo=form.getByRole("textbox").or(form.getByRole("combobox")),agregar=form.getByRole("button");
 await p.evaluate(k=>{const original=Storage.prototype.setItem;window.__restaurar=()=>{Storage.prototype.setItem=original;};Storage.prototype.setItem=function(a,v){if(a===k)throw new DOMException("QA quota","QuotaExceededError");return original.call(this,a,v);};},key);
 await campo.fill("Nueva QA");await agregar.click();
 await p.getByText(/El almacenamiento del navegador está lleno/).first().waitFor();
 assert.equal(await campo.inputValue(),"Nueva QA","si falla, el nombre sigue en el campo");
 assert.deepEqual(await nombres(),[]);
 await p.evaluate(()=>window.__restaurar());
 await form.evaluate(f=>{f.requestSubmit();f.requestSubmit();});
 await grupo("Gastos variables").getByRole("button",{name:"Quitar Nueva QA"}).waitFor();
 assert.deepEqual(await nombres(),["Nueva QA"],"dos envíos seguidos crean una sola línea");
 assert.equal(await campo.inputValue(),"","al guardarse se vacía");
 await cx.close();
}
console.log("PASS budget anchors, weekly route preservation, unique datalists, category tablet overflow");
}finally{await browser.close();}
