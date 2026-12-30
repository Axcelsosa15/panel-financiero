import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const key="panel-financiero-model-v1",base=process.env.DIALOG_TEST_URL||"http://127.0.0.1:4173/panel-financiero/#";
const raw=initialData();raw.settings.householdName="QA focus";raw.debts.push({name:"Deuda QA",currentBalance:500,originalBalance:1000,apr:.12,minPayment:50,dueDay:15,sortOrder:1});
const model=seedToModel(raw);
model.accounts=[{id:1,kind:"banco",name:"Cuenta QA",openingBalance:500,sortOrder:1}];
model.settings.paycheck={net:900,hourlyNet:0,essentials:120,weekly:200,floor:100};
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
for(const full of ["actual","patrimonial"]){
 const cx=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:"block"});await cx.route("**/*",r=>r.request().url().startsWith(base.split("#")[0])?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({model,key,full})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full}));}},{model,key,full});
 const getModel=()=>p.evaluate(k=>localStorage.getItem(k),key);
 await p.goto(base+"/deudas");await p.locator(".deudas-tower").waitFor();const before=await getModel();
 async function trap(trigger,dialog,close){
  await trigger.focus();await trigger.press("Enter");await dialog.waitFor();
  for(const reverse of [false,true])for(let i=0;i<18;i++){
   await p.keyboard.press(reverse?"Shift+Tab":"Tab");
   assert.equal(await dialog.evaluate(el=>el.contains(document.activeElement)),true,`${full}: focus cannot escape modal`);
  }
  await close();await dialog.waitFor({state:"detached"});
  for(let i=0;i<20;i++){if(await trigger.evaluate(el=>el===document.activeElement))break;await p.waitForTimeout(30);}
  assert.equal(await trigger.evaluate(el=>el===document.activeElement),true,"restores initiating control");
 }
 const pay=p.getByRole("button",{name:"Registrar un pago de Deuda QA"}),payDialog=p.getByRole("dialog",{name:"Pago de Deuda QA"});
 await trap(pay,payDialog,()=>p.keyboard.press("Escape"));
 const add=p.getByRole("button",{name:"Agregar movimiento",exact:true}),capture=p.getByRole("dialog",{name:"Captura rápida"});
 await trap(add,capture,()=>p.keyboard.press("Escape"));
 assert.equal(await getModel(),before);assert.deepEqual(errors,[]);console.log("PASS",full,"keyboard-contained dialogs, Escape and focus restored without mutation");await cx.close();
}
// A global shortcut must never put another dialog over an active editor.
for (const [daily,width,motion] of [["actual",320,"reduce"],["v3",390,"no-preference"],["actual",430,"no-preference"],["v3",430,"reduce"]]) {
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,reducedMotion:motion,serviceWorkers:"block",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(base.split("#")[0])?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(new Date("2026-12-26T12:00:00-05:00"));
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{model,key,daily});
 await p.goto(base+"/hoy");
 const opener=p.locator(".s-bottom-add");
 await opener.tap();const sheet=p.getByRole("dialog",{name:"Gasto rápido"});await sheet.waitFor();
 const amount=sheet.locator("#s-quick-amount");await amount.fill("8.75");
 const stored=await p.evaluate(k=>localStorage.getItem(k),key);
 await p.keyboard.press("Control+k");
 await p.waitForTimeout(60);
 assert.equal(await p.getByRole("dialog",{name:"Buscar en el panel"}).count(),0,`${daily} ${width}: search must not cover the draft`);
 assert.equal(await amount.inputValue(),"8.75");
 await p.keyboard.press("Escape");await sheet.waitFor({state:"detached"});
 await p.keyboard.press("Control+k");
 const search=p.getByRole("dialog",{name:"Buscar en el panel"});await search.waitFor();
 await p.keyboard.press("Control+k");await search.waitFor({state:"detached"});
 await opener.tap();await sheet.waitFor();assert.equal(await amount.inputValue(),"8.75","closing/reopening preserves quick draft");await amount.fill("");
 await p.keyboard.press("Escape");await sheet.waitFor({state:"detached"});
 const figure=p.locator(".disp-cifra-boton:has([data-disp=semana])");await figure.click();
 const native=p.locator("dialog.disp-traza[open]");await native.waitFor();
 await p.keyboard.press("Control+k");await p.waitForTimeout(60);
 assert.equal(await p.locator(".s-search").count(),0,"no search underneath native detail");
 await p.keyboard.press("Escape");await native.waitFor({state:"detached"});
 // Search action intentionally hands off to a different modal. Focus must
 // belong to the new editor, not jump back to the old search trigger.
 const searchTrigger=p.getByRole("button",{name:"Buscar en el panel",exact:true});await searchTrigger.click();
 await search.waitFor();const query=search.getByLabel("Buscar una pantalla");
 await query.fill("anotar 7 alimentos");await search.getByText("Acción",{exact:true}).waitFor();await query.press("Enter");
 await sheet.waitFor();await p.waitForTimeout(80);
 assert.equal(await amount.inputValue(),"7");
 assert.ok(await amount.evaluate(el=>document.activeElement===el),"search handoff keeps focus in capture");
 await amount.evaluate(el=>el.addEventListener("keydown",event=>{if(event.key==="Escape")event.preventDefault();},{once:true}));
 await amount.press("Escape");await p.waitForTimeout(50);
 assert.ok(await sheet.isVisible(),"an editor-consumed Escape must not close its containing sheet");
 // Escape from an IME first dismisses its candidate popup, not the
 // unsaved sheet (including Safari-style legacy 229 event indications).
 for(const opts of [{isComposing:true},{keyCode:229}]){
  assert.ok(await amount.evaluate((el,opts)=>el.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true,...opts})),opts),"composing Escape must reach the IME");
  assert.ok(await sheet.isVisible(),"composing Escape leaves editor open");
  assert.equal(await amount.inputValue(),"7");
 }
 await amount.press("Escape");await sheet.waitFor({state:"detached"});
 await p.waitForTimeout(80);assert.ok(await searchTrigger.evaluate(el=>document.activeElement===el),"handoff restores original search trigger");
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),stored);
 assert.deepEqual(errors,[]);await cx.close();console.log("PASS",daily,width,motion,"global shortcuts respect editor and search surfaces");
}
for (const full of ["actual","patrimonial"]){
 const cx=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:"reduce",serviceWorkers:"block"});
 await cx.route("**/*",r=>r.request().url().startsWith(base.split("#")[0])?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);
 await p.addInitScript(({model,key,full})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full}));}},{model,key,full});
 await p.goto(base+"/deudas");await p.locator(".deudas-tower").waitFor();
 const pay=p.getByRole("button",{name:"Registrar un pago de Deuda QA"});
 await pay.click();const dialog=p.getByRole("dialog",{name:"Pago de Deuda QA"});await dialog.waitFor();
 await p.keyboard.press("Control+k");await p.waitForTimeout(60);
 assert.equal(await p.getByRole("dialog",{name:"Salto rápido"}).count(),0,"no command palette behind the debt editor");
 assert.equal(await dialog.isVisible(),true);await dialog.getByRole("button",{name:"Cerrar"}).focus();
 await p.keyboard.press("n");await p.keyboard.press("/");await p.waitForTimeout(60);
 assert.equal(await p.getByRole("dialog",{name:"Captura rápida"}).count(),0,"no new capture behind debt editor");
 assert.equal(await p.getByRole("dialog",{name:"Salto rápido"}).count(),0);
 await p.keyboard.press("Escape");await dialog.waitFor({state:"detached"});
 const add=p.getByRole("button",{name:"Agregar movimiento",exact:true});await add.click();const capture=p.getByRole("dialog",{name:"Captura rápida"});await capture.waitFor();
 await p.keyboard.press("Control+k");await p.waitForTimeout(60);
 assert.ok(await capture.isVisible(),"Ctrl+K cannot dismiss unsaved capture");assert.equal(await p.getByRole("dialog",{name:"Salto rápido"}).count(),0);
 await p.keyboard.press("Escape");await capture.waitFor({state:"detached"});
 // Simulate simultaneous modal-entry actions in the same live page, as can
 // occur from a delayed callback. Only the last-opened dialog owns keys.
 await pay.click();await dialog.waitFor();
 await add.evaluate(el=>el.click());await capture.waitFor();
 const captureAmount=capture.getByLabel("Monto",{exact:true});await captureAmount.focus();
 for(let i=0;i<12;i++){await p.keyboard.press("Tab");assert.ok(await capture.evaluate(el=>el.contains(document.activeElement)),"stack focus belongs to newest dialog");}
 await p.keyboard.press("Escape");await capture.waitFor({state:"detached"});
 assert.ok(await dialog.isVisible(),"one Escape closes only the newest dialog");
 await p.waitForTimeout(60);assert.ok(await dialog.evaluate(el=>el.contains(document.activeElement)),"focus returns to underlying dialog");
 await p.keyboard.press("Escape");await dialog.waitFor({state:"detached"});
 await p.keyboard.press("Control+k");const search=p.getByRole("dialog",{name:"Salto rápido"});await search.waitFor();
 await p.keyboard.press("Control+k");await search.waitFor({state:"detached"});
 await cx.close();console.log("PASS",full,"global shortcuts respect complete-layout dialogs");
}
// The complete capture editor must survive midnight even when only a date
// was edited, as well as when amount/concept have been filled.
for(const [width,full] of [[320,"actual"],[390,"patrimonial"],[430,"actual"],[430,"patrimonial"]]){
 const pristine=width===430&&full==="patrimonial";
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,timezoneId:"America/New_York",reducedMotion:"reduce",serviceWorkers:"block"});
 await cx.route("**/*",r=>r.request().url().startsWith(base.split("#")[0])?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);
 await p.clock.install({time:new Date("2026-12-18T23:59:40-05:00")});
 await p.addInitScript(({key,model,full})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full}));}},{key,model,full});
 await p.goto(base+"/panorama");
 await p.getByRole("button",{name:"Agregar movimiento",exact:true}).click();
 const dialog=p.getByRole("dialog",{name:"Captura rápida"});await dialog.waitFor();
 if(width!==430)await dialog.getByLabel("Fecha del movimiento").fill("2026-12-17");
 if(width===430&&!pristine)await dialog.getByLabel("Cuenta",{exact:true}).selectOption("1");
 if(width===390){await dialog.getByLabel("Monto",{exact:true}).fill("7.25");await dialog.getByLabel("Notas",{exact:true}).fill("QA borrador");}
 // A route change must not silently discard even the date/account-only draft.
 if(!pristine){
  let prompts=0;const reject=d=>{prompts++;return d.dismiss();};p.on("dialog",reject);
  await p.evaluate(()=>location.hash="#/cuentas");
  await p.waitForURL("**/#/panorama");assert.equal(prompts,1,"date/account-only draft blocks navigation");
  p.off("dialog",reject);
 }
 const before=await p.evaluate(k=>localStorage.getItem(k),key);
 await p.clock.runFor(30_000);await p.locator(".day-notice").waitFor();
 assert.equal(await dialog.getByLabel("Fecha del movimiento").inputValue(),pristine?"2026-12-19":width===430?"2026-12-18":"2026-12-17",`${width}: draft date survives midnight`);
 if(width===430&&!pristine)assert.equal(await dialog.getByLabel("Cuenta",{exact:true}).inputValue(),"1");
 if(width===390){assert.equal(await dialog.getByLabel("Monto",{exact:true}).inputValue(),"7.25");assert.equal(await dialog.getByLabel("Notas",{exact:true}).inputValue(),"QA borrador");}
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
 p.on("dialog",d=>d.accept());await dialog.getByRole("button",{name:"Cerrar",exact:true}).click();await dialog.waitFor({state:"detached"});
 await p.clock.runFor(100);await p.getByRole("button",{name:"Agregar movimiento",exact:true}).click();await dialog.waitFor();
 assert.equal(await dialog.getByLabel("Fecha del movimiento").inputValue(),"2026-12-19","new draft uses new day");
 assert.equal(await dialog.getByLabel("Monto",{exact:true}).inputValue(),"");
 await cx.close();console.log("PASS complete capture midnight draft",width,full,pristine?"pristine follows today":"dirty retained");
}
// Short classic viewports and enlarged text must keep the capture surface
// inside the viewport; otherwise the top actions and date are unreachable.
for(const [width,height,full,zoom] of [[320,568,"actual",100],[390,844,"actual",200],[430,400,"actual",100],[320,568,"patrimonial",100]]){
 const cx=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,timezoneId:"America/New_York",reducedMotion:"reduce",serviceWorkers:"block"});
 await cx.route("**/*",r=>r.request().url().startsWith(base.split("#")[0])?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);
 await p.addInitScript(({key,model,full})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full}));}},{key,model,full});
 await p.goto(base+"/panorama");await p.evaluate(zoom=>document.documentElement.style.fontSize=zoom+"%",zoom);
 const opener=p.getByRole("button",{name:"Agregar movimiento",exact:true});await opener.tap();
 const dialog=p.getByRole("dialog",{name:"Captura rápida"});await dialog.waitFor();
 await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(150);
 const bounds=await dialog.evaluate(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {top:r.top,bottom:r.bottom,height:r.height,viewport:innerHeight,overflow:s.overflowY,scrollHeight:e.scrollHeight,clientHeight:e.clientHeight};});
 assert.ok(bounds.top>=-1&&bounds.bottom<=bounds.viewport+1,`${width}×${height} ${full} ${zoom}% surface clipped: ${JSON.stringify(bounds)}`);
 const link=dialog.getByRole("link",{name:/Registrar entrada o salida prevista/});await link.scrollIntoViewIfNeeded();
 assert.ok(await link.evaluate(e=>e.getBoundingClientRect().height>=43.5),"planned capture link has a full touch target");
 const amount=dialog.getByLabel("Monto",{exact:true});await amount.fill("7.25");
 const save=dialog.getByRole("button",{name:"Guardar",exact:true});await save.scrollIntoViewIfNeeded();
 const target=()=>save.evaluate(e=>{const r=e.getBoundingClientRect(),x=Math.max(0,r.left)+Math.min(r.width,innerWidth)/2,y=(r.top+r.bottom)/2;const hit=document.elementFromPoint(x,y);return {y,hit:hit===e||e.contains(hit),top:r.top,bottom:r.bottom};});
 const action=await target();assert.ok(action.hit&&action.top>=0&&action.bottom<=height+1,`save not reachable: ${JSON.stringify(action)}`);
 const close=dialog.getByRole("button",{name:"Cerrar",exact:true});
 const closeRect=await close.evaluate(e=>{const r=e.getBoundingClientRect(),hit=document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2);return {top:r.top,bottom:r.bottom,hit:hit===e||e.contains(hit)};});
 assert.ok(closeRect.hit&&closeRect.top>=0&&closeRect.bottom<=height+1,`close must stay reachable after scroll: ${JSON.stringify(closeRect)}`);
 const before=await p.evaluate(k=>localStorage.getItem(k),key);
 p.on("dialog",d=>d.accept());await close.tap();await dialog.waitFor({state:"detached"});
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before,"discarding a synthetic draft doesn't write anything");
 // The second existing sheet shares .fab-sheet. Its scroll geometry must
 // stay valid without changing the debt/payment model.
 await p.goto(base+"/deudas");
 await p.evaluate(zoom=>document.documentElement.style.fontSize=zoom+"%",zoom);
 const debtToggle=p.locator(".credit-toggle").first();await debtToggle.waitFor();
 if(!await p.getByRole("button",{name:"Registrar un pago de Deuda QA"}).isVisible())await debtToggle.tap();
 await p.getByRole("button",{name:"Registrar un pago de Deuda QA"}).tap();
 const payment=p.getByRole("dialog",{name:"Pago de Deuda QA"});await payment.waitFor();
 const payBounds=await payment.evaluate(e=>{const r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom,viewport:innerHeight};});
 assert.ok(payBounds.top>=-1&&payBounds.bottom<=payBounds.viewport+1,`payment surface clipped: ${JSON.stringify(payBounds)}`);
 await payment.getByRole("button",{name:"Cerrar",exact:true}).tap();await payment.waitFor({state:"detached"});
 await cx.close();console.log("PASS bounded capture and debt payment surfaces",width,height,full,zoom,bounds,payBounds);
}
}finally{await browser.close();}
