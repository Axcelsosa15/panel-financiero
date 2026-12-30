import "./browserFailureAnnotation.mjs";
import { waitForPageState } from "./browserWait.mjs";
/** Synthetic smoke; validates local form errors with active sticky CTA. */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
const root=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/",now=new Date(2026,11,24,12),key="panel-financiero-model-v1";
const model=seedToModel(initialData(now));model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1}];
model.debts=[{id:1,name:"Préstamo QA",currentBalance:500,minPayment:50,apr:.14,dueDay:25,sortOrder:1}];model.txns=[];model.plans=[];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined,args:["--no-sandbox"]});
async function check(form,field,text) {
 const a=form.getByRole("alert").filter({hasText:text});await a.waitFor();
 const data=await a.evaluate(n=>{
  const form=n.closest("form"),sheet=form.closest(".s-sheet-quick"),r=n.getBoundingClientRect(),s=form.querySelector(".s-primary").getBoundingClientRect(),
  outer=sheet?.getBoundingClientRect()||{top:document.querySelector(".s-top").getBoundingClientRect().bottom,bottom:document.querySelector(".s-flows-bottom").getBoundingClientRect().top};
  return {top:r.top,bottom:r.bottom,limitTop:outer.top,limitBottom:Math.min(s.top,outer.bottom),focus:document.activeElement?.outerHTML?.slice(0,180),id:n.id};
 });
 assert.ok(data.top>=data.limitTop-1&&data.bottom<=data.limitBottom+1,JSON.stringify(data));
 assert.equal(await field.evaluate(n=>document.activeElement===n),true,JSON.stringify(data));
 assert.equal(await field.getAttribute("aria-describedby"),data.id);
 return data;
}
try{for(const width of [320,390,430])for(const mode of ["route","sheet"]){
 const cx=await b.newContext({viewport:{width,height:width===320?568:width===390?844:932},hasTouch:true,isMobile:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await cx.newPage();p.setDefaultTimeout(5000);let errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(now);
 await p.addInitScript(({model,key})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));localStorage.setItem("panel-financiero-vidrio","on");}},{model,key});
 await p.goto(root+(mode==="route"?"#/hoy/anotar":"#/hoy"));if(mode==="sheet")await p.locator(".s-bottom-add").tap();
 const form=p.getByRole("dialog",{name:"Gasto rápido"}).locator(".s-quick");
 await form.waitFor();const input=form.locator("#s-quick-amount");
 const before=await p.evaluate(k=>localStorage.getItem(k),key);
 await input.fill("0");await form.getByRole("button",{name:"Guardar gasto",exact:true}).tap();
 const invalid=await check(form,input,"Pon un monto mayor que cero");assert.equal(await input.getAttribute("aria-invalid"),"true");
 await p.screenshot({path:"qa-screenshots/quick-error-"+mode+"-"+width+".png"});
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
 // Repeating the very same invalid action must reveal the same error again.
 await form.getByRole("button",{name:"Guardar gasto",exact:true}).tap();await check(form,input,"Pon un monto mayor que cero");
 await input.fill("10.25");assert.equal(await input.getAttribute("aria-invalid"),null);
 await form.getByRole("button",{name:"Deuda",exact:true}).tap();
 await form.getByRole("button",{name:/Guardar movimiento/}).tap();
 await check(form,form.getByRole("button",{name:"Préstamo QA",exact:true}),"Elige el acreedor");
 await form.getByRole("button",{name:"Salida",exact:true}).tap();
 await form.getByRole("button",{name:"Previsto",exact:true}).tap();
 await form.getByRole("button",{name:/Añadir detalles/}).tap(); // collapse concept before submitting
 await form.getByRole("button",{name:/Guardar previsto/}).tap();
 const notes=form.getByPlaceholder("Café, gasolina, farmacia…");
 await check(form,notes,"Pon un concepto");assert.equal(await notes.getAttribute("aria-invalid"),"true");
 const actual=form.getByRole("button",{name:"Realizado",exact:true});await actual.tap();assert.equal(await actual.getAttribute("aria-pressed"),"true");
 const date=form.locator("input[type=date]");await date.fill("2026-12-25");
 await form.getByRole("button",{name:/Guardar gasto/}).tap();await check(form,date,"Para fechas futuras");
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
 await date.fill("2026-12-24");
 {
  await p.getByRole("dialog").getByRole("button",{name:"Cerrar",exact:true}).tap();await p.getByRole("dialog").waitFor({state:"detached"});
  if(mode==="route"){ await p.waitForURL("**/#/hoy"); await p.goto(root+"#/hoy/anotar"); }
  else await p.locator(".s-bottom-add").tap();
  await form.waitFor();
  assert.equal(await input.inputValue(),"10.25","The draft survives close/reopen after validation errors");
 }
 await form.getByLabel("Cuenta",{exact:true}).selectOption("1");
 await form.getByRole("button",{name:/Guardar gasto/}).tap();
 await waitForPageState(p, ({key})=>JSON.parse(localStorage.getItem(key)).txns.length===1, {key}, 5000);
 const saved=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns,key);
 if(mode==="route")await p.waitForURL("**/#/hoy");
 assert.equal(saved[0].amount,10.25);assert.equal(saved[0].accountId,1);assert.deepEqual(errors,[]);
 console.log("PASS",width,mode,JSON.stringify(invalid));
 await cx.close();
}
// Quick recurring capture: pasted signed, scientific or malformed text must
// reach the same strict parser as amounts typed elsewhere, before any write.
for(const width of [320,390,430]){
 const m=structuredClone(model);m.txns=[];m.recurring=[];m.recurringDrafts=[];
 m.categories.push({id:9901,name:"Suscripción QA",group:"variable",sortOrder:9901});
 const cx=await b.newContext({viewport:{width,height:844},hasTouch:true,isMobile:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(now);
  await p.addInitScript(({m,key})=>{
   if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));
   localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"actual"}));
   window.qaWrites=0;const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return set.call(this,k,v);};
  },{m,key});
  await p.goto(root+"#/hoy/anotar");
  const dialog=p.getByRole("dialog",{name:"Gasto rápido"}),form=dialog.locator("form.s-quick"),input=form.locator("#s-quick-amount");await form.waitFor();
  const stored=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),writes=()=>p.evaluate(()=>window.qaWrites);
  const baseline=await stored(),beforeWrites=await writes();
  assert.equal(await input.getAttribute("inputmode"),"none");
  const keypad=form.getByRole("group",{name:"Teclado del monto"});
  for(const label of ["1","2","Punto decimal","3","4"])await keypad.getByRole("button",{name:label,exact:true}).click();
  assert.equal(await input.inputValue(),"12.34","preserva teclado propio y centavos");
  await keypad.getByRole("button",{name:"Borrar última cifra",exact:true}).click();assert.equal(await input.inputValue(),"12.3");
  const category=form.getByRole("button",{name:"Suscripción QA",exact:true});
  if(!await category.count())await form.getByRole("button",{name:/^Todas/}).click();await category.click();
  await form.getByRole("button",{name:/Añadir detalles/}).click();
  const monthly=form.getByRole("button",{name:"Mensual",exact:true});await monthly.click();
  for(const text of ["-15","1e3","abc13","$15","1.234"]){
   await input.fill(text);assert.equal(await input.inputValue(),text,"no transformar borrador inválido en otro importe");
   await form.getByRole("button",{name:"Guardar gasto",exact:true}).tap();
   await form.getByRole("alert").waitFor();assert.equal(await input.getAttribute("aria-invalid"),"true");
   assert.equal(await input.inputValue(),text);assert.equal(await monthly.getAttribute("aria-pressed"),"true");
   const after=await stored();assert.deepEqual(after,baseline);assert.equal(await writes(),beforeWrites);
  }
  await dialog.getByRole("button",{name:"Cerrar",exact:true}).tap();await dialog.waitFor({state:"detached"});await p.waitForURL("**/#/hoy");
  await p.goto(root+"#/hoy/anotar");await form.waitFor();assert.equal(await input.inputValue(),"1.234","retiene borrador inválido al cerrar");assert.equal(await monthly.getAttribute("aria-pressed"),"true");
  await input.fill("12,34");assert.equal(await input.inputValue(),"12,34");
  await form.getByRole("button",{name:"Guardar gasto · $12.34",exact:true}).tap();await dialog.waitFor({state:"detached"});
  const after=await stored();assert.equal(after.txns.length,1);assert.equal(after.txns[0].amount,12.34);assert.equal(after.recurring.length,1);assert.equal(after.recurring[0].amount,12.34);assert.equal(await writes(),beforeWrites+1);assert.deepEqual(errors,[]);
  console.log("PASS quick recurring malformed input retained, exact localized amount saved once",width);
 }finally{await cx.close();}
}
}finally{await b.close();}
