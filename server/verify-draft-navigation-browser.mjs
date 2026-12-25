/** Regression for draft loss on hash navigation, history traversal and reload. */
import "./browserFailureAnnotation.mjs";
import { waitForPageState } from "./browserWait.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
const root=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",now=new Date("2026-12-24T12:00:00-05:00");
const model=seedToModel(initialData(now)),month=model.months.find(m=>m.kind==="plan")||model.months[0];
model.txns=[{id:1,monthId:month.id,week:3,section:"variable",name:"QA draft 1",amount:10,date:"2026-12-18",sortOrder:1},{id:2,monthId:month.id,week:3,section:"variable",name:"QA draft 2",amount:20,date:"2026-12-18",sortOrder:2}];
model.debts=[{id:1,name:"QA deuda",currentBalance:500,minPayment:50,dueDay:25,apr:.12,sortOrder:1}];
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{for(const [full,width,fallback] of [["actual",1440,false],["patrimonial",390,true]]){
 const cx=await browser.newContext({viewport:{width,height:900},hasTouch:width<600,isMobile:width<600,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(8500);await p.clock.setFixedTime(now);
 const errors=[],prompts=[];let accept=false;p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>{prompts.push({type:d.type(),text:d.message()});return accept?d.accept():d.dismiss();});
 await p.addInitScript(({key,model,full,fallback})=>{
   if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full,daily:"actual"}));}
   if(fallback)Object.defineProperty(window,"navigation",{value:undefined,configurable:true});
   window.qaFail=false;const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(window.qaFail&&k===key)throw new DOMException("QA quota","QuotaExceededError");return original.call(this,k,v);};
 },{key,model,full,fallback});
 const stored=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns.map(t=>t.amount),key);
 const amount=id=>p.locator("#mov-"+id).getByLabel("Monto",{exact:true});
 const open=async()=>{await p.goto(root+"#/mes");await amount(1).waitFor();};
 const debt=async()=>p.locator(".deudas-tower").waitFor();
 const waitPrompt=async n=>{for(let i=0;i<40&&prompts.length<n;i++)await p.waitForTimeout(75);assert.equal(prompts.length,n);};
 await open();
 await amount(1).fill("11.11");await amount(2).fill("22.22");await amount(2).press("Enter");
 await waitForPageState(p, k=>JSON.parse(localStorage.getItem(k)).txns.every(t=>t.amount===({1:11.11,2:22.22}[t.id])), key, 8500);
 await p.waitForTimeout(150);assert.equal(prompts.length,0);
 await p.goto(root+"#/deudas");await debt();await p.goto(root+"#/mes");await amount(1).waitFor();assert.equal(prompts.length,0,"clean navigation does not warn");
 // Cancel then accept browser Back; the real history entry and draft survive cancel.
 await amount(1).fill("33.33");
 const historyLen=await p.evaluate(()=>history.length);
 await p.goBack();await waitPrompt(1);await p.waitForURL(root+"#/mes");await amount(1).waitFor();
 assert.equal(await amount(1).inputValue(),"33.33");assert.equal(await p.evaluate(()=>history.length),historyLen);assert.deepEqual(await stored(),[11.11,22.22]);
 accept=true;await p.goBack();await waitPrompt(2);await debt();await p.waitForURL(root+"#/deudas");
 await p.goForward();await amount(1).waitFor();assert.equal(await amount(1).inputValue(),"11.11");assert.deepEqual(await stored(),[11.11,22.22]);assert.equal(prompts.length,2,"accepted Back/Forward doesn't add extra warning");
 // Failed write remains a draft; cancel a new hash then accept leaving.
 accept=false;await p.evaluate(()=>window.qaFail=true);await amount(1).fill("44.44");await amount(1).press("Enter");
 await p.locator("#mov-1 .inline-edit-feedback").getByText(/Almacenamiento lleno.*edición sigue aquí/).waitFor();assert.equal(await amount(1).inputValue(),"44.44");
 await p.goto(root+"#/deudas");await waitPrompt(3);await p.waitForURL(root+"#/mes");
 assert.equal(await amount(1).inputValue(),"44.44");assert.deepEqual(await stored(),[11.11,22.22]);
 accept=true;await p.goto(root+"#/deudas");await waitPrompt(4);await debt();await open();assert.equal(await amount(1).inputValue(),"11.11");
 await p.evaluate(()=>window.qaFail=false);
 // Reload warning can be canceled without loss, then explicitly accepted.
 accept=false;await amount(1).fill("55.55");await p.evaluate(()=>location.reload());await waitPrompt(5);
 assert.equal(prompts[4].type,"beforeunload");assert.equal(await amount(1).inputValue(),"55.55");
 accept=true;const loaded=p.waitForEvent("load");await p.evaluate(()=>location.reload()).catch(()=>{});await waitPrompt(6);await loaded;await amount(1).waitFor();
 assert.equal(await amount(1).inputValue(),"11.11");assert.deepEqual(await stored(),[11.11,22.22]);
 // A debt-payment modal with an edited amount stays open when leaving is canceled.
 await p.goto(root+"#/deudas");await debt();
 if(width<600)await p.locator("#deuda-1 .credit-toggle").click();
 await p.getByRole("button",{name:"Registrar un pago de QA deuda"}).click();
 const modal=p.getByRole("dialog",{name:"Pago de QA deuda"});await modal.getByLabel("Monto del pago").fill("17.50");
 accept=false;await p.goto(root+"#/mes");await waitPrompt(7);await p.waitForURL(root+"#/deudas");assert.equal(await modal.getByLabel("Monto del pago").inputValue(),"17.50");
 accept=true;await p.goto(root+"#/mes");await waitPrompt(8);await amount(1).waitFor();await modal.waitFor({state:"detached"});
 assert.deepEqual(await stored(),[11.11,22.22],"all declined/accepted drafts left confirmed data untouched");
 assert.deepEqual(errors,[]);await cx.close();
 console.log("PASS",full,width,fallback?"history markers fallback":"native history indexes","clean navigation, Back cancel/accept, Forward, failed draft, reload cancel/accept, modal retention");
}
 // Límites y Semana/Día: lo escrito pide confirmación al salir y al guardar se dice qué quedó.
 for(const width of [390,1440]){
  const cx=await browser.newContext({viewport:{width,height:900},hasTouch:width<600,isMobile:width<600,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();p.setDefaultTimeout(8500);await p.clock.setFixedTime(now);
  const errors=[],prompts=[];let accept=false;p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>{prompts.push(d.message());return accept?d.accept():d.dismiss();});
  const propio=structuredClone(model);
  propio.budgetLines=[{id:1,group:"variable",name:"Comida QA",monthlyAmount:300,week:null,sortOrder:1},{id:2,group:"variable",name:"Gasolina QA",monthlyAmount:100,week:null,sortOrder:2}];
  await p.addInitScript(({key,model})=>{
   if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));
   window.qaFail=false;const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(window.qaFail&&k===key)throw new DOMException("QA quota","QuotaExceededError");return original.call(this,k,v);};
  },{key,model:propio});
  const saved=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const waitPrompt=async n=>{for(let i=0;i<40&&prompts.length<n;i++)await p.waitForTimeout(75);assert.equal(prompts.length,n,`${width}px: preguntas ${JSON.stringify(prompts)}`);};

  // Límites
  const limites=root+"#/plan/presupuesto",limite=p.getByLabel("Límite de Comida QA");
  const editar=p.getByRole("button",{name:"Editar límites"}),cancelar=p.getByRole("button",{name:"Cancelar",exact:true});
  await p.goto(limites);await editar.click();await cancelar.click();await editar.waitFor();
  assert.equal(prompts.length,0,"cancelar sin cambios no pregunta");
  await editar.click();await limite.fill("450");
  await p.goto(root+"#/plan/mes");await waitPrompt(1);await p.waitForURL(limites);assert.equal(await limite.inputValue(),"450","quedarse conserva el límite escrito");
  await cancelar.click();await waitPrompt(2);assert.equal(await limite.inputValue(),"450","decir que no a Cancelar conserva el límite");
  await p.evaluate(()=>{window.qaFail=true;});await p.getByRole("button",{name:"Guardar límites"}).click();
  await p.waitForTimeout(400);assert.equal(await limite.inputValue(),"450","si falla, lo escrito sigue ahí");
  assert.equal(await p.getByText("Guardaste 1 límite",{exact:false}).count(),0,"un fallo no dice que guardó");
  await p.evaluate(()=>{window.qaFail=false;});await p.getByRole("button",{name:"Guardar límites"}).click();
  await p.getByText("Guardaste 1 límite.",{exact:true}).waitFor();
  assert.deepEqual((await saved()).budgetLines.map(b=>b.monthlyAmount),[450,100]);
  await editar.click();await p.getByLabel("Tope de día de Gasolina QA",{exact:true}).fill("20");
  accept=true;await cancelar.click();await waitPrompt(3);await editar.waitFor();accept=false;
  await p.goto(root+"#/plan/mes");await p.locator(".s-mes").first().waitFor();assert.equal(prompts.length,3,"guardado o descartado, salir ya no pregunta");

  // Semana y Día
  for(const [ruta,otra] of [["semana/3","semana/4"],["dia/2026-12-18","dia/2026-12-19"]]){
   const aqui=`${root}#/plan/mes/${month.id}/${ruta}`,form=p.locator("form.s-week-add"),antes=prompts.length;
   const monto=form.getByLabel("Monto",{exact:true}),nombre=form.locator("input[list]"),boton=form.locator("button[type=submit]");
   await p.goto(aqui);await monto.fill("$12.50x");assert.equal(await monto.inputValue(),"12.50","el monto se limpia igual que en Varios");
   await p.goto(`${root}#/plan/mes/${month.id}/${otra}`);await waitPrompt(antes+1);await p.waitForURL(aqui);assert.equal(await monto.inputValue(),"12.50","quedarse conserva el monto");
   await nombre.fill(`QA ${ruta}`);
   const total=(await saved()).txns.length;
   await p.evaluate(()=>{window.qaFail=true;});await boton.click();await p.waitForTimeout(400);
   assert.equal(await monto.inputValue(),"12.50","si falla, el monto sigue ahí");
   await p.evaluate(()=>{window.qaFail=false;});
   await boton.evaluate(b=>{b.click();b.click();});
   await p.getByText(`Agregado: QA ${ruta} por $12.50.`,{exact:true}).waitFor();await p.waitForTimeout(300);
   assert.equal((await saved()).txns.length,total+1,`${ruta}: dos toques, un solo movimiento`);
   assert.equal(await monto.inputValue(),"");
   await p.goto(`${root}#/plan/mes/${month.id}/${otra}`);await p.waitForTimeout(300);assert.equal(prompts.length,antes+1,"guardado, salir no pregunta");
  }
  assert.deepEqual(errors,[]);await cx.close();
  console.log("PASS límites y semana/día",width,"salir, cancelar, fallo, doble toque y confirmación");
 }
}finally{await browser.close();}
