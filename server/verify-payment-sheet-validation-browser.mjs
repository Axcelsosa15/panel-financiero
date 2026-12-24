import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
const root=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/";
const before=process.env.PASS==="before";
const time=new Date("2026-12-24T12:00:00-05:00"),key="panel-financiero-model-v1";
const raw=initialData(time);raw.debts.push({name:"QA Acreedor con pago previo",currentBalance:1000,originalBalance:1500,apr:.12,minPayment:100,dueDay:25,sortOrder:1});raw.settings.windowDays=45;
const model=seedToModel(raw);const debt=model.debts.find(x=>x.name==="QA Acreedor con pago previo");
model.accounts=[{id:1,name:"QA checking",kind:"banco",openingBalance:500,sortOrder:1}];
model.manualPayments=[{id:1,debtName:debt.name,amount:25,date:"2026-12-24",sortOrder:1}];
model.txns=[];model.plans=[];
await mkdir("qa-screenshots",{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {for(const width of [320,390]){
 const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await context.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 const p=await context.newPage();p.setDefaultTimeout(6000);await p.clock.setFixedTime(time);
 await p.addInitScript(({model,key})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"patrimonial"}));}},{model,key});
 const alerts=[];let accept=false;p.on("dialog",d=>{alerts.push(d.message());return accept?d.accept():d.dismiss();});
 const read=()=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
 const count=async()=>(await read()).txns.filter(t=>t.name===debt.name&&t.section==="deuda").length;
 await p.goto(root+"#/deudas");const trigger=p.getByRole("button",{name:"Registrar un pago de "+debt.name});
 await p.locator("#deuda-"+debt.id+" .credit-toggle").click();
 // The visible dialog owns focus even before its first requested frame;
 // otherwise a slow frame can leave keyboard input on the opener.
 await p.evaluate(()=>{
  const request=window.requestAnimationFrame,cancel=window.cancelAnimationFrame;
  const pending=new Map();let id=1e8;
  window.requestAnimationFrame=cb=>{if(document.querySelector(".pago-sheet")){pending.set(++id,cb);return id;}return request.call(window,cb);};
  window.cancelAnimationFrame=key=>pending.has(key)?pending.delete(key):cancel.call(window,key);
  window.__qaReleasePaymentFrames=()=>{window.requestAnimationFrame=request;window.cancelAnimationFrame=cancel;for(const cb of pending.values())request.call(window,cb);delete window.__qaReleasePaymentFrames;};
 });
 await trigger.click();
 const d=p.getByRole("dialog",{name:"Pago de "+debt.name});
 await d.waitFor();const amount=d.getByRole("textbox",{name:"Monto del pago"}),submit=d.getByRole("button",{name:"Registrar pago"});
 assert.deepEqual(await amount.evaluate(el=>({focused:document.activeElement===el,selected:el.selectionStart===0&&el.selectionEnd===el.value.length,hasAmount:el.value.length>0})),{focused:true,selected:true,hasAmount:true});
 // Rapid close/open must not leave a delayed callback focusing the opener.
 await d.getByRole("button",{name:"Cerrar",exact:true}).click();await d.waitFor({state:"detached"});
 assert.equal(await trigger.evaluate(el=>document.activeElement===el),true,"focus restored on close before a frame");
 await trigger.click();await d.waitFor();
 assert.equal(await amount.evaluate(el=>document.activeElement===el),true,"focus restored on immediate reopening");
 await d.getByRole("combobox",{name:"Cuenta",exact:true}).focus();
 await p.evaluate(()=>window.__qaReleasePaymentFrames());
 // Two frames after reopening: focus stays where the user moved it.
 await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert.equal(await d.getByRole("combobox",{name:"Cuenta",exact:true}).evaluate(el=>document.activeElement===el),true,"late focus does not steal the next field");
 await amount.fill("1.250");assert.equal(await submit.isDisabled(),true);
 const validation=d.getByText("«1.250» no queda claro.",{exact:false});
 if(before){assert.equal(await validation.count(),0);console.log("BEFORE",width,"invalid amount silent");}
 else{await validation.waitFor();assert.equal(await amount.getAttribute("aria-invalid"),"true");}
 await p.screenshot({path:"qa-screenshots/payment-sheet-"+(before?"before":"after")+"-"+width+"-invalid.png",animations:"disabled"});
 await amount.fill("25");await d.getByLabel("Cuenta",{exact:true}).selectOption("1");assert.equal(await submit.isEnabled(),true);
 assert.equal(await count(),0);
 await submit.click();await p.waitForTimeout(250);
 if(before){assert.equal(alerts.length,0);assert.equal(await count(),1);console.log("BEFORE",width,"manual payment warning bypassed, movement written");}
 else{
  assert.match(alerts[0],/pago suelto/);assert.equal(await count(),0,"decline must not create payment");
  assert.equal(await amount.inputValue(),"25","draft preserved");
  accept=true;
  await submit.click();await d.waitFor({state:"detached"});
  assert.equal(await count(),1,"one confirmed payment");
  assert.equal((await read()).debts.find(x=>x.id===debt.id).currentBalance,1000);
  assert.equal((await read()).manualPayments.length,1);
  assert.equal(await trigger.evaluate(el=>document.activeElement===el),true,"focus returns");
  console.log("PASS",width,"validation, warning cancel, one payment, manual balance preserved, focus");
 }
 await context.close();
}}finally{await browser.close();}
