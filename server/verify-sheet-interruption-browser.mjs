import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root=process.env.SHEET_TEST_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",today=new Date(2026,11,24,12),model=seedToModel(initialData(today));
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {
 for(const [width,height,reducedMotion] of [[320,568,"no-preference"],[390,844,"no-preference"],[430,932,"no-preference"],[390,844,"reduce"]]) {
  const cx=await b.newContext({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion,serviceWorkers:"block",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({key,model})=>{localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",'{"daily":"v3","full":"patrimonial"}');window.__sheetReturns=[];const original=Element.prototype.animate;Element.prototype.animate=function(...args){const a=original.apply(this,args);if(this.classList.contains("s-sheet-quick")){a.pause();a.currentTime=60;window.__sheetReturns.push(a);}return a;};},{key,model});
  await p.goto(root+"#/hoy");const opener=p.locator(".s-bottom-add");await opener.tap();const sheet=p.getByRole("dialog",{name:"Gasto rápido"});await sheet.waitFor();await p.waitForTimeout(350);
  const amount=sheet.locator("#s-quick-amount");await amount.fill("8.75");
  const cdp=await cx.newCDPSession(p);const y=()=>sheet.evaluate(e=>e.getBoundingClientRect().top);
  const touch=(type,Y)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"||type==="touchCancel"?[]:[{x:120,y:Y}]});
  const drag=async(start,delta)=>{await touch("touchStart",start);for(let i=1;i<=6;i++){await touch("touchMove",start+delta*i/6);await p.waitForTimeout(30);}await p.waitForTimeout(100);};
  const rest=await y();await drag(rest+14,60);assert.ok(Math.abs((await y())-rest-60)<3,"First swipe follows finger");await touch("touchEnd");
  await p.waitForTimeout(40);
  if(reducedMotion==="reduce") {
    assert.equal(await p.evaluate(()=>window.__sheetReturns.length),0);
    assert.ok(Math.abs((await y())-rest)<2,"Reduced motion returns immediately");
    await p.emulateMedia({reducedMotion:"no-preference"});await p.waitForTimeout(32);
    assert.ok(Math.abs((await y())-rest)<2,"A sheet opened in reduced motion must never enter later");
    await p.emulateMedia({reducedMotion:"reduce"});
  } else {
    assert.equal(await p.evaluate(()=>window.__sheetReturns.length),1);
    const mid=await y();assert.ok(mid>rest&&mid<rest+60);
    await drag(mid+14,35);const during=await y();
    console.log("interruption",width,{rest,mid,during,expected:mid+35});
    assert.ok(Math.abs(during-mid-35)<3,"Second swipe must take over from the visible position, not fight the return animation");
    assert.equal(await p.evaluate(()=>window.__sheetReturns[0].playState),"idle","The previous return cannot keep moving the new gesture");
    await touch("touchCancel");await p.waitForTimeout(40);
    assert.equal(await p.evaluate(()=>window.__sheetReturns.length),2,"Canceled gesture settles rather than closes");
    await p.emulateMedia({reducedMotion:"reduce"});await p.waitForTimeout(100);
    assert.equal(await p.evaluate(()=>window.__sheetReturns.at(-1).playState),"idle","Dynamic reduced motion stops settling");
    assert.ok(Math.abs((await y())-rest)<2,"Reduced motion restores rest position");
  }
  assert.equal(await amount.inputValue(),"8.75");
  const modelBefore=await p.evaluate(k=>localStorage.getItem(k),key);
  if(reducedMotion!=="reduce"){
    // Escape can dismiss while a finger is still holding the sheet down.
    // The closing animation must start at the visible offset, not jump up to
    // its rest position, and the old surface must release its pointer.
    await p.emulateMedia({reducedMotion:"no-preference"});
    // The open sheet must not re-enter, even on the very next frame. Old
    // code restarted the CSS entrance, so the pointer moved 60px while
    // the sheet advanced only ~46px from the previously visible position.
    await p.waitForTimeout(32);
    assert.ok(Math.abs((await y())-rest)<2,"Re-enabling motion must not replay an open sheet's entrance");
    assert.equal(await sheet.evaluate(el=>el.getAnimations().filter(a=>a.animationName==="s-hoja-sube"||a.animationName==="s-hoja-crece").length),0);
    const beforeCloseRest=await y();
    await p.evaluate(()=>{
      const sheet=document.querySelector(".s-sheet-quick"),handle=sheet.querySelector(".s-card-head");
      handle.addEventListener("pointerdown",e=>{window.__activeDragPointer=e.pointerId;},{once:true});
      const observer=new MutationObserver(()=>{if(sheet.parentElement?.classList.contains("is-saliendo")){
        window.__activeDragClose={offset:parseFloat(sheet.style.getPropertyValue("--hoja-y"))||0,transform:sheet.style.transform,captured:handle.hasPointerCapture(window.__activeDragPointer)};observer.disconnect();
      }});observer.observe(sheet.parentElement,{attributes:true,attributeFilter:["class"]});
    });
    await drag(beforeCloseRest+14,60);assert.ok(Math.abs((await y())-beforeCloseRest-60)<3);
    await p.keyboard.press("Escape");await sheet.waitFor({state:"detached"});await touch("touchCancel");
    const closed=await p.evaluate(()=>window.__activeDragClose);
    assert.ok(Math.abs(closed.offset-60)<3,`Exit begins at visible offset: ${JSON.stringify(closed)}`);
    assert.equal(closed.transform,"");assert.equal(closed.captured,false,"Closing releases active drag pointer");
    await opener.tap();await sheet.waitFor();await p.waitForTimeout(350);assert.equal(await amount.inputValue(),"8.75");
    // Crossing the desktop breakpoint mid-swipe should cancel the mobile
    // gesture, not leave a translated dialog or let pointerup close it.
    const rotatedRest=await y();
    await drag(rotatedRest+14,60);
    await p.setViewportSize({width:900,height});await p.waitForTimeout(180);
    assert.equal(await sheet.evaluate(n=>n.style.transform),"","Desktop dialog is not left translated after rotation");
    await touch("touchEnd");assert.equal(await sheet.isVisible(),true,"Release after rotation does not close the dialog");
    await p.setViewportSize({width,height});await p.waitForTimeout(350);
    assert.equal(await amount.inputValue(),"8.75");
    await p.emulateMedia({reducedMotion:"reduce"});
  }
  await drag(rest+14,Math.min(350,height*.6));await touch("touchEnd");await sheet.waitFor({state:"detached"});
  assert.ok(await opener.evaluate(e=>document.activeElement===e));await opener.tap();await sheet.waitFor();
  assert.equal(await amount.inputValue(),"8.75","Dismissed capture preserves draft");
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),modelBefore,"Gesture never writes financial data");
  assert.deepEqual(errors,[]);await cx.close();console.log("PASS sheet interruption",width,reducedMotion);
 }

// The trace dialog uses the same drag hook but its own native dialog
// entrance. It must remain still on a preference change in both shells,
// even when opened with motion reduced before showModal runs.
for(const [width,height,daily,initialMotion] of [[320,568,"actual","reduce"],[390,844,"v3","reduce"],[430,932,"actual","no-preference"],[1280,900,"v3","no-preference"]]){
 const fixture=structuredClone(model);fixture.accounts=[{id:800,name:"Cuenta QA",kind:"banco",openingBalance:1400,sortOrder:1}];
 const cx=await b.newContext({viewport:{width,height},isMobile:width<761,hasTouch:width<761,reducedMotion:initialMotion,serviceWorkers:"block",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({key,fixture,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));}},{key,fixture,daily});
 await p.goto(root+"#/patrimonio");const opener=p.locator("#cuenta-800 .cifra-traza");await opener.click();
 const sheet=p.locator("dialog.disp-traza");await sheet.waitFor();await p.waitForTimeout(260);
 const before=await p.evaluate(k=>localStorage.getItem(k),key),y=()=>sheet.evaluate(e=>e.getBoundingClientRect().top),rest=await y();
 await p.emulateMedia({reducedMotion:"reduce"});await p.waitForTimeout(32);
 await p.emulateMedia({reducedMotion:"no-preference"});await p.waitForTimeout(32);
 assert.ok(Math.abs((await y())-rest)<2,"Trace dialog must not replay entrance on preference change");
 assert.equal(await sheet.evaluate(el=>el.getAnimations().filter(a=>a.animationName==="disp-traza-sube").length),0);
 if(width<761){
  const head=await sheet.locator(".disp-traza-head h2").boundingBox();const cdp=await cx.newCDPSession(p);
  const touch=(type,Y)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"||type==="touchCancel"?[]:[{x:head.x+20,y:Y}]});
  await touch("touchStart",head.y+4);for(let j=1;j<=6;j++){await touch("touchMove",head.y+4+10*j);await p.waitForTimeout(30);}
  assert.ok(Math.abs((await y())-rest-60)<3,"Trace follows finger precisely");await touch("touchCancel");await p.waitForTimeout(330);assert.ok(Math.abs((await y())-rest)<2,"Canceled trace returns to rest");
 }
 await p.keyboard.press("Escape");await sheet.waitFor({state:"detached"});
 assert.ok(await opener.evaluate(el=>el===document.activeElement),"Trace returns focus after exit");
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before,"Trace has no financial writes");
 await p.evaluate(()=>{window.__freshTraceEntry=0;document.addEventListener("animationstart",e=>{if(e.isTrusted&&e.target.matches?.("dialog.disp-traza")&&e.animationName==="disp-traza-sube")window.__freshTraceEntry++;});});
 await opener.click();await sheet.waitFor();
 // Use direct evaluation rather than a string predicate requiring unsafe-eval.
 for(let j=0;j<40;j++){if(await p.evaluate(()=>window.__freshTraceEntry===1))break;await p.waitForTimeout(25);}
 assert.equal(await p.evaluate(()=>window.__freshTraceEntry),1,"Fresh trace entrance runs exactly once");
 await p.keyboard.press("Escape");await sheet.waitFor({state:"detached"});
 assert.deepEqual(errors,[]);await cx.close();console.log("PASS trace interruption",width,daily,initialMotion);
}

// The amount is not the only draft: closing a sheet before entering a
// number must not discard the user's explicit account, date or plan kind.
for(const [width,kind] of [[320,"date"],[390,"account"],[430,"direction"],[430,"planned"]]){
 const fixture=structuredClone(model);fixture.accounts=[{id:800,name:"Cuenta QA",kind:"banco",openingBalance:100,sortOrder:1}];
 const cx=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(6000);await p.clock.setFixedTime(today);
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({key,fixture})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",'{"daily":"v3","full":"patrimonial"}');}},{key,fixture});
 await p.goto(root+"#/hoy");const opener=p.locator(".s-bottom-add");await opener.tap();
 const sheet=p.getByRole("dialog",{name:"Gasto rápido"});await sheet.waitFor();
 const before=await p.evaluate(k=>localStorage.getItem(k),key);
 await sheet.getByRole("button",{name:"Cerrar",exact:true}).tap();await sheet.waitFor({state:"detached"});await opener.tap();await sheet.waitFor();
 assert.equal(await sheet.getByText("Seguimos donde lo dejaste.").count(),0,"pristine default fields are not a draft");
 if(kind==="date")await sheet.locator("input[type=date]").fill("2026-12-17");
 if(kind==="account")await sheet.getByLabel("Cuenta",{exact:true}).selectOption("800");
 if(kind==="direction")await sheet.getByRole("button",{name:"Ahorro",exact:true}).tap();
 if(kind==="planned")await sheet.getByRole("button",{name:"Previsto",exact:true}).tap();
 await sheet.getByRole("button",{name:"Cerrar",exact:true}).tap();await sheet.waitFor({state:"detached"});
 await opener.tap();await sheet.waitFor();
 if(kind==="date")assert.equal(await sheet.locator("input[type=date]").inputValue(),"2026-12-17", "date-only draft lost");
 if(kind==="account")assert.equal(await sheet.getByLabel("Cuenta",{exact:true}).inputValue(),"800", "account-only draft lost");
 if(kind==="direction")assert.equal(await sheet.getByRole("button",{name:"Ahorro",exact:true}).getAttribute("aria-pressed"),"true");
 if(kind==="planned")assert.equal(await sheet.getByRole("button",{name:"Previsto",exact:true}).getAttribute("aria-pressed"),"true");
 assert.equal(await sheet.locator("#s-quick-amount").inputValue(),"");
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(kind==="date"||kind==="account"){
  // An explicit iPhone shortcut must not inherit unrelated date/account
  // fields. Cancel keeps the existing partial draft, including its blank
  // amount; accepting intentionally starts a new, prefilled draft.
  await sheet.getByRole("button",{name:"Cerrar",exact:true}).tap();await sheet.waitFor({state:"detached"});
  const shortcut="#/anotar?monto=9&categoria=alimentos&nota=Atajo%20QA";
  const cancelled=p.waitForEvent("dialog").then(async dialog=>{assert.match(dialog.message(),/Descartarlo y abrir/);await dialog.dismiss();});
  await p.evaluate(hash=>location.hash=hash,shortcut);await cancelled;
  await p.waitForURL(url=>url.hash==="#/hoy");await opener.tap();await sheet.waitFor();
  assert.equal(await sheet.locator("#s-quick-amount").inputValue(),"");
  if(kind==="date")assert.equal(await sheet.locator("input[type=date]").inputValue(),"2026-12-17");
  else assert.equal(await sheet.getByLabel("Cuenta",{exact:true}).inputValue(),"800");
  await sheet.getByRole("button",{name:"Cerrar",exact:true}).tap();await sheet.waitFor({state:"detached"});
  const accepted=p.waitForEvent("dialog").then(async dialog=>{assert.match(dialog.message(),/Descartarlo y abrir/);await dialog.accept();});
  await p.evaluate(hash=>location.hash=hash,shortcut);await accepted;await p.waitForURL(url=>url.hash==="#/hoy");await sheet.waitFor();
  assert.equal(await sheet.locator("#s-quick-amount").inputValue(),"9");
  assert.equal(await sheet.getByRole("button",{name:"Alimentos",exact:true}).getAttribute("aria-pressed"),"true");
  assert.notEqual(await sheet.locator("input[type=date]").inputValue(),"2026-12-17");
  assert.equal(await sheet.getByLabel("Cuenta",{exact:true}).inputValue(),"");
  assert.equal(await sheet.getByText("Seguimos donde lo dejaste.").count(),0);
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  await sheet.getByRole("button",{name:"Cerrar",exact:true}).tap();await sheet.waitFor({state:"detached"});
  await opener.tap();await sheet.waitFor();assert.equal(await sheet.locator("#s-quick-amount").inputValue(),"9");
 }
 await sheet.getByRole("button",{name:"Empezar de cero"}).tap();
 await sheet.getByRole("button",{name:"Cerrar",exact:true}).tap();await sheet.waitFor({state:"detached"});
 await opener.tap();await sheet.waitFor();assert.equal(await sheet.getByText("Seguimos donde lo dejaste.").count(),0);
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
 assert.deepEqual(errors,[]);await cx.close();console.log("PASS quick sheet retains partial draft",width,kind);
}

 // A decision after 48h is not a booked expense. Opening the capture from
 // Retos keeps the context and suggests the concept, never the estimated price.
 const fromWait=structuredClone(model);
 fromWait.accounts=[{id:800,kind:"banco",name:"Cuenta QA",openingBalance:50,sortOrder:1}];
 fromWait.settings.retos={retos:[],espera:[
  {id:1,nombre:"Audífonos QA",monto:79.99,creado:"2026-12-21T12:00:00.000Z",decision:"comprar",decidido:"2026-12-24"},
  {id:2,nombre:"Café QA",monto:null,creado:"2026-12-20T12:00:00.000Z",decision:"comprar",decidido:"2026-12-24"},
  {id:3,nombre:"Tenis QA",monto:100,creado:"2026-12-21T12:00:00.000Z",decision:null,decidido:null},
  {id:4,nombre:"No QA",monto:25,creado:"2026-12-21T12:00:00.000Z",decision:"no",decidido:"2026-12-24"}
 ]};
 for(const width of [320,390,430]){
  const cx=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(today);p.setDefaultTimeout(5000);
  await p.addInitScript(({fromWait,key})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fromWait));localStorage.setItem("panel-financiero-layout-prefs-v1",'{"daily":"v3","full":"patrimonial"}');},{fromWait,key});
  await p.goto(root+"#/hoy/retos");const list=p.locator(".s-espera-list");await list.waitFor();
  const row=name=>list.locator("li").filter({has:p.getByText(name,{exact:true})}),sheet=p.getByRole("dialog",{name:"Gasto rápido"});
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  assert.equal(await row("Tenis QA").locator(".s-espera-anotar").count(),0);assert.equal(await row("No QA").locator(".s-espera-anotar").count(),0);
  assert.ok(await row("Audífonos QA").locator(".s-espera-anotar").evaluate(el=>el.getBoundingClientRect().height>=44));
  await row("Café QA").locator(".s-espera-anotar").click();await sheet.waitFor();
  assert.equal(await p.evaluate(()=>location.hash),"#/hoy/retos","abrir la hoja no abandona Retos");
  assert.equal(await sheet.getByLabel("Concepto / nota").inputValue(),"Café QA");assert.equal(await sheet.locator("#s-quick-amount").inputValue(),"");
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before,"abrir no guarda decisión ni gasto");
  await sheet.getByRole("button",{name:"Cerrar",exact:true}).click();await sheet.waitFor({state:"detached"});
  p.once("dialog",async d=>{assert.match(d.message(),/Descartarlo y abrir/);await d.dismiss();});await row("Audífonos QA").locator(".s-espera-anotar").click();
  await p.locator(".s-bottom-add").click();await sheet.waitFor();assert.equal(await sheet.getByLabel("Concepto / nota").inputValue(),"Café QA");
  await sheet.getByRole("button",{name:"Cerrar",exact:true}).click();await sheet.waitFor({state:"detached"});
  p.once("dialog",d=>d.accept());await row("Audífonos QA").locator(".s-espera-anotar").click();await sheet.waitFor();
  assert.equal(await sheet.getByLabel("Concepto / nota").inputValue(),"Audífonos QA");assert.equal(await sheet.locator("#s-quick-amount").inputValue(),"","el precio pensado no se copia como pago real");assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  await sheet.locator("#s-quick-amount").fill("7.25");await sheet.getByLabel("Cuenta",{exact:true}).selectOption("800");
  await sheet.getByRole("button",{name:"Guardar gasto"}).click();await sheet.waitFor({state:"detached"});
  const saved=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);assert.equal(saved.txns.length,fromWait.txns.length+1);const txn=saved.txns.at(-1);assert.equal(txn.amount,7.25);assert.equal(txn.notes,"Audífonos QA");assert.equal(txn.accountId,800);
  assert.deepEqual(saved.settings.retos,JSON.parse(before).settings.retos,"anotar no altera decisiones");assert.equal(await p.evaluate(()=>location.hash),"#/hoy/retos");assert.deepEqual(errors,[]);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));console.log("PASS Retos captura real opcional, sin duplicar",width);await cx.close();
 }

 // Budget challenges and the waiting-list estimate must never turn an
 // invalid literal into a positive amount. They store settings, not expenses.
 const retosFixture=structuredClone(model);
 retosFixture.categories=[{id:9701,name:"Comida QA",group:"variable",sortOrder:1}];retosFixture.settings.retos={retos:[],espera:[]};
 for(const width of [320,390,430]){
  const cx=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(today);p.setDefaultTimeout(8000);
  await p.addInitScript(({retosFixture,key,width})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(retosFixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:width===390?"v3":"actual",full:"patrimonial"}));},{retosFixture,key,width});
  const stored=()=>p.evaluate(k=>localStorage.getItem(k),key);
  try{
   await p.goto(root+"#/hoy/retos");const reto=p.locator("form.s-reto-form");await reto.waitFor();
   await reto.getByRole("button",{name:"Tope en una categoría"}).click();await reto.getByLabel("Categoría").selectOption("variable:Comida QA");
   const cap=reto.getByLabel("Tope para todo el reto"),start=reto.getByRole("button",{name:"Empezar reto"});
   const before=await stored();
   for(const raw of ["-15.01","1e3","abc18","1.234"]){
    await cap.fill(raw);assert.equal(await cap.inputValue(),raw,"preserve challenge amount");
    await start.click();await reto.getByRole("alert").waitFor();assert.equal(await cap.getAttribute("aria-invalid"),"true");assert.equal(await cap.evaluate(n=>document.activeElement===n),true);
    assert.equal(await cap.inputValue(),raw);assert.equal(await stored(),before,"invalid challenge must not write");
   }
   await cap.fill("12,34");await start.click();await p.getByText(/Tope de \$12.34 en Comida QA/).waitFor();
   const after=JSON.parse(await stored());assert.equal(after.settings.retos.retos[0].limite,12.34);assert.deepEqual(after.txns,retosFixture.txns);
   const wait=p.locator("form.s-add-line").filter({has:p.getByLabel("Qué quieres comprar")});
   const name=wait.getByLabel("Qué quieres comprar"),cost=wait.getByLabel("Cuánto cuesta"),send=wait.getByRole("button",{name:"Esperar 48 h"});
   await name.fill("QA compra");
   const beforeWait=await stored();
   for(const raw of ["-15.01","1e3","abc18","1.234"]){
    await cost.fill(raw);assert.equal(await cost.inputValue(),raw,"preserve waiting estimate");
    await send.click();await wait.getByRole("alert").waitFor();assert.equal(await cost.getAttribute("aria-invalid"),"true");assert.equal(await cost.evaluate(n=>document.activeElement===n),true);assert.equal(await name.inputValue(),"QA compra");assert.equal(await stored(),beforeWait);
   }
   await cost.fill("29,99");await send.click();await p.getByText("QA compra",{exact:true}).waitFor();
   await name.fill("QA desconocido");await cost.fill("");await send.click();await p.getByText("QA desconocido",{exact:true}).waitFor();
   const saved=JSON.parse(await stored());assert.equal(saved.settings.retos.espera[0].monto,29.99);assert.equal(saved.settings.retos.espera[1].monto,null);assert.deepEqual(saved.txns,retosFixture.txns);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);
   console.log("PASS challenge/waiting amounts preserve literal, no invalid writes, known/unknown and no real expense",width);
  }finally{await cx.close();}
 }

// Historical transfer aliases and damaged ledger evidence must not falsely
// award/break a spending challenge or publish an available remainder.
for(const width of [320,390,430]){
 const fixture=structuredClone(model);
 const month=fixture.months.find(m=>m.year===2026&&m.month===12);
 const account={id:9700,name:"Banco QA",kind:"banco",openingBalance:1000,sortOrder:1};fixture.accounts=[account];
 const rows=[
  ["Reto exacto QA",49.99,"2026-12-12",{}],["Reto exacto QA",100,"2026-12-12",{transfer_group_id:8}],
  ["Reto incompleto QA",49.99,"2026-12-12",{}],["Reto incompleto QA",10,"2026-12-32",{}],
  ["Reto activo QA",12.34,"2026-12-22",{}],["Reto activo QA",7,"2026-12-32",{}],
  ["Reto excedido QA",50.01,"2026-12-12",{}],["Reto excedido QA",10,"2026-12-32",{}]];
 fixture.txns=rows.map(([name,amount,date,extra],i)=>({id:i+1,monthId:month.id,week:2,section:"variable",name,amount,date,accountId:account.id,sortOrder:i+1,...extra}));
 fixture.settings.retos={retos:["Reto exacto QA","Reto incompleto QA","Reto activo QA","Reto excedido QA"].map((categoria,i)=>({id:i+1,tipo:"categoria",dias:7,categoria,seccion:"variable",limite:50,inicio:i===2?"2026-12-21":"2026-12-11",dejado:false})),espera:[]};
 const cx=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(today);
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({fixture,key,width})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:width===390?"v3":"actual",full:"patrimonial"}));},{fixture,key,width});
 try {
  await p.goto(root+"#/hoy/retos");
  const row=name=>p.locator(".s-retos li").filter({has:p.getByText(new RegExp("Tope de .* en "+name))});
  await row("Reto exacto QA").waitFor();
  const snapshot=await p.evaluate(k=>localStorage.getItem(k),key);
  assert.match(await row("Reto exacto QA").innerText(),/Logrado/);assert.match(await row("Reto exacto QA").innerText(),/49.99/);
  assert.match(await row("Reto incompleto QA").innerText(),/Datos de gasto pendientes[\s\S]*Por confirmar/);
  await row("Reto incompleto QA").locator(".s-reto19-main").click();
  assert.match(await row("Reto incompleto QA").innerText(),/Faltan datos de gasto para confirmar el resultado/);
  assert.doesNotMatch(await row("Reto incompleto QA").innerText(),/Logrado/);
  assert.match(await row("Reto activo QA").innerText(),/restante por confirmar/);
  assert.match(await row("Reto excedido QA").innerText(),/Se rompió/);
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),snapshot);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);
  if(process.env.CHALLENGE_SCREENSHOT&&width===390)await p.screenshot({path:process.env.CHALLENGE_SCREENSHOT,fullPage:true});
  console.log("PASS retos evidencia incompleta, transferencia histórica y centavos",width);
 }finally{await cx.close();}
}
}finally{await b.close();}
