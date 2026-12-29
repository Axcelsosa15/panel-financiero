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
// L2-12: «Agregar» en Semana y Día no duplica, confirma y protege lo escrito.
for(const daily of ["actual","v3"])for(const width of [320,390]){
 const cx=await browser.newContext({viewport:{width,height:844},hasTouch:true,isMobile:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 const p=await cx.newPage();p.setDefaultTimeout(8500);await p.clock.setFixedTime(now);
 const errors=[],prompts=[];let accept=false;p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>{prompts.push(d.message());return accept?d.accept():d.dismiss();});
 await p.addInitScript(({key,model,daily})=>{
  if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-version",daily);localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}
  window.qaFail=false;const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(window.qaFail&&k===key)throw new DOMException("QA quota","QuotaExceededError");return original.call(this,k,v);};
 },{key,model,daily});
 const txns=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns,key);
 let total=model.txns.length;
 for(const ruta of [`#/plan/mes/${month.id}/semana/3`,`#/plan/mes/${month.id}/dia/2026-12-18`]){
  const label=daily+" "+width+" "+ruta,form=p.locator("form.s-week-add"),monto=form.getByLabel("Monto"),nombre=form.locator("input[list]"),boton=form.locator("button[type=submit]");
  const dosVeces=()=>form.evaluate(n=>{n.requestSubmit();n.requestSubmit();});
  accept=false;await p.goto(root+ruta);await form.waitFor();
  await nombre.fill("Tacos QA");await monto.fill("$1a2.50");assert.equal(await monto.inputValue(),"$1a2.50",label+": conserva literal inválido");
  const beforeInvalid=await txns();
  await dosVeces();await form.getByRole("alert").waitFor();
  assert.equal(await monto.getAttribute("aria-invalid"),"true");assert.equal(await monto.evaluate(n=>document.activeElement===n),true);
  assert.equal(await monto.inputValue(),"$1a2.50");assert.equal(await nombre.inputValue(),"Tacos QA");
  assert.deepEqual(await txns(),beforeInvalid,label+": doble toque inválido no escribe nada");
  const invalidBefore=prompts.length;await p.goto(root+"#/plan/pendientes");await p.waitForURL(root+ruta);
  assert.equal(prompts.length,invalidBefore+1,label+": salir con importe inválido conserva el borrador");assert.equal(await monto.inputValue(),"$1a2.50");
  await monto.fill("12.50");assert.equal(await monto.inputValue(),"12.50",label+": corrección explícita");await form.getByRole("alert").waitFor({state:"detached"});
  assert.ok((await boton.boundingBox()).height>=44,label+": Agregar táctil");
  await p.evaluate(()=>{window.qaFail=true;});await dosVeces();await form.locator("button[type=submit]:not([disabled])").waitFor();
  assert.equal(await nombre.inputValue(),"Tacos QA",label+": si falla se queda lo escrito");assert.equal((await txns()).length,total);
  await p.evaluate(()=>{window.qaFail=false;});
  const antes=prompts.length;await p.goto(root+"#/plan/pendientes");await p.waitForURL(root+ruta);
  assert.equal(prompts.length,antes+1,label+": salir con algo escrito pregunta");assert.equal(await monto.inputValue(),"12.50");
  await dosVeces();await p.getByText("Agregado: Tacos QA por $12.50",{exact:true}).waitFor();
  total+=1;assert.equal((await txns()).length,total,label+": dos toques crean un solo movimiento");
  assert.equal(await monto.inputValue(),"");
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+": no se sale");
  await p.goto(root+"#/plan/pendientes");await p.locator(".s-pendientes").waitFor();assert.equal(prompts.length,antes+1,label+": guardado, sale sin preguntar");
 }
 assert.deepEqual(errors,[]);await cx.close();console.log("PASS Agregar en Semana y Día",daily,width);
}
}finally{await browser.close();}
