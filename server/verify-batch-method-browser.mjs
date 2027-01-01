import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const key="panel-financiero-model-v1",url=process.env.QA_BASE_URL||"http://127.0.0.1:4173/panel-financiero/",today=new Date("2026-12-24T12:00:00-05:00");
const m=seedToModel(initialData(today));
m.months=[{id:1,year:2026,month:12,label:"Dic 2026",kind:"plan",sortOrder:1}];
m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000,sortOrder:1}];
m.txns=[1,2,3].map(id=>({id,monthId:1,week:4,name:id===3?null:"Compra QA "+id,section:"variable",amount:id+0.25,date:"2026-12-22",accountId:1,sortOrder:id,method:id===1?"Efectivo":null,notes:id===1?"Compra QA 1\nComprobante original":id===3?"Compra QA 3":null}));
m.categories=["Compra QA 1","Compra QA 2","Gastos QA","Acreedor QA","Manual QA","Cruce QA"].map((name,id)=>({id:id+1,name,group:"variable",sortOrder:id}));
m.debts=[{id:1,name:"Acreedor QA",currentBalance:80,minPayment:10,apr:.12,dueDay:25,sortOrder:1}];
m.manualPayments=[{id:1,debtName:"Manual QA",amount:4,date:"2026-12-22",sortOrder:1}];
m.budgetLines=[{id:1,name:"Cruce QA",group:"fijo",monthlyAmount:5,dueDay:25,sortOrder:1}];
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const width of [320,390,430]){
 const cx=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:width===390?3:2,isMobile:true,hasTouch:true,serviceWorkers:"block",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(url)?r.continue():r.abort());
 await cx.addInitScript(({key,m})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"patrimonial",daily:"v3"}));}window.qaWrites=0;const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return original.call(this,k,v);};},{key,m});
 const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(7000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.goto(url+"#/plan/movimientos");await p.getByRole("link",{name:"Editar movimientos en grupo (modo diario) →"}).click();const panel=p.getByRole("region",{name:"Editar movimientos en grupo"});
 await panel.getByRole("button",{name:"Cerrar edición en grupo"}).waitFor();
 const get=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns,key),writes=()=>p.evaluate(()=>window.qaWrites);
 const before=await get(),w0=await writes();
 await panel.getByRole("checkbox",{name:/Compra QA 1/}).check();
 await panel.getByRole("checkbox",{name:/Compra QA 2/}).check();
 await panel.getByLabel("Nuevo método de pago").fill("ACH");
 await panel.getByRole("button",{name:"Revisar 2 cambios"}).click();
 await panel.getByRole("heading",{name:"Confirmar 2 cambios"}).waitFor();
 const period=p.getByRole("group",{name:"Periodo",exact:true});
 let periodPrompt="";
 p.once("dialog",async d=>{periodPrompt=d.message();await d.dismiss();});
 await period.getByRole("button",{name:"Últimos 7 días",exact:true}).click();
 assert.match(periodPrompt,/cambiar de periodo/);
 assert.equal(await period.getByRole("button",{name:"Todo el mes",exact:true}).getAttribute("aria-pressed"),"true");
 assert.ok(await panel.getByRole("heading",{name:"Confirmar 2 cambios"}).isVisible());
 assert.deepEqual(await get(),before);assert.equal(await writes(),w0);
 assert.ok((await panel.innerText()).includes("Efectivo → ACH"));
 await panel.getByRole("button",{name:"Volver a editar"}).click();
 assert.ok(await panel.getByRole("checkbox",{name:/Compra QA 1/}).isChecked());
 assert.equal(await panel.getByLabel("Nuevo método de pago").inputValue(),"ACH");
 assert.deepEqual(await get(),before);assert.equal(await writes(),w0);
 await panel.getByRole("button",{name:"Revisar 2 cambios"}).click();
 await panel.getByRole("button",{name:"Aplicar métodos"}).evaluate(e=>{e.click();e.click();});
 await panel.getByText("Método actualizado en 2 movimientos.").waitFor();
 assert.deepEqual((await get()).map(x=>[x.id,x.method??null]),[[1,"ACH"],[2,"ACH"],[3,null]]);
 assert.equal(await writes(),w0+1);
 await period.getByRole("button",{name:"Últimos 7 días",exact:true}).click();
 assert.equal(await period.getByRole("button",{name:"Últimos 7 días",exact:true}).getAttribute("aria-pressed"),"true");
 await panel.getByRole("button",{name:"Deshacer métodos (2)"}).click();
 await panel.getByText("Métodos restaurados.").waitFor();
 assert.deepEqual((await get()).map(x=>[x.id,x.method??null]),[[1,"Efectivo"],[2,null],[3,null]]);
 assert.equal(await writes(),w0+2);
 const originalNotes=await get();
 await panel.getByRole("button",{name:"Añadir nota"}).click();
 await panel.getByRole("checkbox",{name:/Compra QA 1/}).check();
 await panel.getByRole("checkbox",{name:/Compra QA 2/}).check();
 await panel.getByLabel("Texto para añadir").fill("Revisado QA");
 await panel.getByRole("button",{name:"Revisar 2 cambios"}).click();
 assert.ok((await panel.innerText()).includes("Antes: Compra QA 1"));
 assert.ok((await panel.innerText()).includes("Revisado QA"));
 await panel.getByRole("button",{name:"Volver a editar"}).click();
 assert.equal(await panel.getByLabel("Texto para añadir").inputValue(),"Revisado QA");
 assert.deepEqual(await get(),originalNotes);assert.equal(await writes(),w0+2);
 await panel.getByRole("button",{name:"Revisar 2 cambios"}).click();
 if(width===390 && process.env.QA_SCREENSHOT_DIR)await panel.screenshot({path:process.env.QA_SCREENSHOT_DIR+"/batch-note-preview.png"});
 await panel.getByRole("button",{name:"Añadir notas"}).evaluate(e=>{e.click();e.click();});
 await panel.getByText("Nota añadida en 2 movimientos.").waitFor();
 assert.deepEqual((await get()).map(x=>[x.id,x.notes??null]),[[1,"Compra QA 1\nComprobante original\nRevisado QA"],[2,"Revisado QA"],[3,"Compra QA 3"]]);
 assert.equal(await writes(),w0+3);
 await panel.getByRole("button",{name:"Deshacer notas (2)"}).click();
 await panel.getByText("Notas restauradas.").waitFor();
 assert.deepEqual(await get(),originalNotes);assert.equal(await writes(),w0+4);
 const beforeCategory=await get();
 await panel.getByRole("button",{name:"Clasificar categoría"}).click();
 await panel.getByRole("checkbox",{name:/Compra QA 1/}).check();
 await panel.getByRole("checkbox",{name:/Compra QA 3/}).check();
 const dest=panel.getByLabel("Categoría de destino");
 assert.deepEqual(await dest.locator("option").evaluateAll(nodes=>nodes.map(n=>n.value)),["","Compra QA 1","Compra QA 2","Gastos QA"]);
 await dest.selectOption("Gastos QA");
 await panel.getByRole("button",{name:"Revisar 2 cambios"}).click();
 assert.match(await panel.innerText(),/Reclasificarás \$4.50 de gasto ya registrado/);
 assert.match(await panel.innerText(),/Sin categoría → Gastos QA/);
 await panel.getByRole("button",{name:"Volver a editar"}).click();
 assert.equal(await dest.inputValue(),"Gastos QA");assert.deepEqual(await get(),beforeCategory);
 assert.equal(await writes(),w0+4);await panel.getByRole("button",{name:"Revisar 2 cambios"}).click();
 if(width===390 && process.env.QA_SCREENSHOT_DIR)await panel.screenshot({path:process.env.QA_SCREENSHOT_DIR+"/batch-category-preview.png"});
 await panel.getByRole("button",{name:"Aplicar categorías"}).evaluate(e=>{e.click();e.click();});
 await panel.getByText("Categoría actualizada en 2 movimientos.").waitFor();
 assert.deepEqual((await get()).map(x=>[x.id,x.name??null]),[[1,"Gastos QA"],[2,"Compra QA 2"],[3,"Gastos QA"]]);
 assert.equal(await writes(),w0+5);
 await panel.getByRole("button",{name:"Deshacer categorías (2)"}).click();
 await panel.getByText("Categorías restauradas.").waitFor();assert.deepEqual(await get(),beforeCategory);assert.equal(await writes(),w0+6);
 // An accepted discard changes period without any financial write or residual selection.
 await panel.getByRole("checkbox",{name:/Compra QA 1/}).check();
 await panel.getByLabel("Categoría de destino").selectOption("Gastos QA");
 p.once("dialog",d=>d.accept());
 await period.getByRole("button",{name:"Todo el mes",exact:true}).click();
 assert.equal(await period.getByRole("button",{name:"Todo el mes",exact:true}).getAttribute("aria-pressed"),"true");
 assert.equal(await panel.getByRole("checkbox",{name:/Compra QA 1/}).isChecked(),false);
 assert.equal(await panel.getByLabel("Categoría de destino").inputValue(),"");
 assert.deepEqual(await get(),beforeCategory);assert.equal(await writes(),w0+6);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2),true);
 assert.deepEqual(errors,[]);if(width===390 && process.env.QA_SCREENSHOT_DIR){await panel.getByRole("button",{name:"Método de pago"}).click();await panel.getByRole("checkbox",{name:/Compra QA 1/}).check();await panel.getByLabel("Nuevo método de pago").fill("ACH");await panel.getByRole("button",{name:"Revisar 1 cambio"}).click();await panel.screenshot({path:process.env.QA_SCREENSHOT_DIR+"/batch-method-preview.png"});}await cx.close();console.log("PASS mobile",width,"selection, preview, cancellation, double tap, method, appended note and category atomic save/undo, zero overflow");
 }
 // A legacy transfer aliased in snake_case may still be visible in an
 // older list, but it must not be selectable for any bulk write.
 for(const [width,daily] of [[320,"v3"],[390,"actual"],[430,"v3"]]){
  const fixture=structuredClone(m);fixture.txns[2].transfer_group_id=88;
  const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/New_York"});
  try{
   await cx.route("**/*",r=>r.request().url().startsWith(url)?r.continue():r.abort());
   const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(6000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
   await p.addInitScript(({key,fixture,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"actual",daily}));}},{key,fixture,daily});
   await p.goto(url+"#/plan#metodos-grupo");
   const panel=p.getByRole("region",{name:"Editar movimientos en grupo"});await panel.getByRole("button",{name:"Cerrar edición en grupo"}).waitFor();
   const before=await p.evaluate(k=>localStorage.getItem(k),key);
   for(const mode of ["Método de pago","Añadir nota","Clasificar categoría"]){
    await panel.getByRole("button",{name:mode,exact:true}).click();
    assert.equal(await panel.getByRole("checkbox",{name:/Compra QA 3/}).count(),0);
    assert.equal(await panel.getByRole("checkbox",{name:/Compra QA 1/}).count(),1);
    assert.equal(await panel.getByRole("checkbox",{name:/Compra QA 2/}).count(),1);
    await panel.getByText(/2 aptos visibles/).waitFor();
   }
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);assert.deepEqual(errors,[]);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   console.log("PASS alias transferencia no apto en tres modos móviles",width,daily);
  }finally{await cx.close();}
 }
}finally{await browser.close();}
