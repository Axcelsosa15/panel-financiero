import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const key="panel-financiero-model-v1",base="http://127.0.0.1:4173/panel-financiero/#";
try{
for(const width of [1440,390]){
 // Mediodía: a medianoche UTC en Nueva York (timezoneId) todavía es el día 15.
 const today=new Date(2026,11,16,12),model=seedToModel(initialData(today));const month=model.months[0];
 model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000,sortOrder:1}];
 model.plans=[{id:1,name:"Seguro previsto QA",section:"variable",amount:100.01,saved:17,dueDate:"2026-12-16",dueTime:"10:30:00",accountId:1,paidTxnId:null,paidDate:null,category:null,notes:"Sin confirmar",sortOrder:1}];
 model.txns=[{id:1,monthId:month.id,week:3,section:"variable",name:"Pago real QA",date:"2026-12-16",amount:25,accountId:1,time:null,mood:null,transferGroupId:null,transferLeg:null,sortOrder:1}];
 model.debts=[{id:1,name:"Deuda contractual QA",currentBalance:500,minPayment:50,apr:.1,dueDay:16,sortOrder:1}];
 const cx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York",...(width===390?{isMobile:true,hasTouch:true}:{} )});
 await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({key,model})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",'{"daily":"v3","full":"patrimonial"}');}},{key,model});
 await p.goto(base+"/mapa-financiero");await p.getByRole("region",{name:"Días del calendario"}).waitFor();
 const event=p.locator(".fm-agenda-event").filter({hasText:"Seguro previsto QA"});
 await event.waitFor();const before=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 assert.equal(await p.locator(".fm-agenda-event").filter({hasText:"Pago real QA"}).locator("[draggable]").count(),0);
 // A contractual due date is not directly draggable; the remaining balance has a guarded handle.
 assert.equal(await p.locator(".fm-agenda-event").filter({hasText:"Deuda contractual QA"}).locator(".fm-drag-handle").count(),1);
 if(width===1440){
  const handle=event.locator(".fm-drag-handle"),target=p.locator('.fm-day[data-date="2026-12-20"]');
  await handle.dragTo(target);const review=p.getByRole("region",{name:"Confirmar cambio de fecha"});await review.waitFor();
  assert.match(await review.innerText(),/Seguro previsto QA/);assert.match(await review.innerText(),/100\.01/);
  assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).plans[0].dueDate,key),"2026-12-16","drop alone is not a write");
  await review.getByRole("button",{name:"Cancelar",exact:true}).click();
  assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).plans[0].dueDate,key),"2026-12-16");
  // Re-test the drop state machine after cancellation using one shared native DataTransfer.
  // The first drag above used real pointer motion; this isolates rapid repeat events.
  const dt=await p.evaluateHandle(()=>new DataTransfer());
  await handle.dispatchEvent("dragstart",{dataTransfer:dt});await target.dispatchEvent("dragover",{dataTransfer:dt});await target.dispatchEvent("drop",{dataTransfer:dt});await handle.dispatchEvent("dragend",{dataTransfer:dt});
  await review.waitFor();await review.getByRole("button",{name:"Confirmar nueva fecha"}).click();await review.waitFor({state:"detached"});
 }else{
  assert.equal(await event.locator(".fm-drag-handle:visible").count(),0,"touch has visible date editor, not desktop drag affordance");
  await event.getByRole("button",{name:"Mover",exact:true}).click();await event.getByLabel("Nueva fecha de Seguro previsto QA").fill("2026-12-20");await event.getByRole("button",{name:"Guardar fecha"}).click();
 }
 for(let i=0;i<30;i++){if(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).plans[0].dueDate==="2026-12-20",key))break;await p.waitForTimeout(100);}
 const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);assert.equal(after.plans[0].dueDate,"2026-12-20");
 assert.equal(after.plans[0].amount,100.01);assert.equal(after.plans[0].saved,17);assert.equal(after.plans[0].dueTime,"10:30:00");
 assert.deepEqual(after.txns,before.txns);assert.equal(after.debts[0].dueDay,before.debts[0].dueDay);
 await p.locator('.fm-day[data-date="2026-12-20"][aria-pressed="true"]').waitFor();
 await event.waitFor();
 // Schedule only the unpaid debt installment, retaining original contract.
 await p.locator('.fm-day[data-date="2026-12-16"]').click();
 const due=p.locator(".fm-agenda-event").filter({hasText:"Deuda contractual QA"});await due.waitFor();
 if(width===1440){
  const dueHandle=due.locator(".fm-drag-handle"),badDay=p.locator('.fm-day[data-date="2027-01-01"]'),badDt=await p.evaluateHandle(()=>new DataTransfer());
  await dueHandle.dispatchEvent("dragstart",{dataTransfer:badDt});await badDay.dispatchEvent("dragover",{dataTransfer:badDt});await badDay.dispatchEvent("drop",{dataTransfer:badDt});await dueHandle.dispatchEvent("dragend",{dataTransfer:badDt});
  assert.equal(await p.getByRole("region",{name:"Confirmar cambio de fecha"}).count(),0);
  assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).debts[0].plan??null,key),null);
  const day=p.locator('.fm-day[data-date="2026-12-22"]'),dueDt=await p.evaluateHandle(()=>new DataTransfer());
  await dueHandle.dispatchEvent("dragstart",{dataTransfer:dueDt});await day.dispatchEvent("dragover",{dataTransfer:dueDt});await day.dispatchEvent("drop",{dataTransfer:dueDt});await dueHandle.dispatchEvent("dragend",{dataTransfer:dueDt});
  const review=p.getByRole("region",{name:"Confirmar cambio de fecha"});await review.waitFor();
  assert.match(await review.innerText(),/Mover saldo pendiente/);
  assert.match(await review.innerText(),/vencimiento contractual/);
  await review.getByRole("button",{name:"Confirmar nueva fecha"}).click();await review.waitFor({state:"detached"});
 }else{
  await due.getByRole("button",{name:"Mover saldo"}).click();await due.getByLabel("Nueva fecha de Deuda contractual QA").fill("2026-12-22");await due.getByRole("button",{name:"Guardar fecha"}).click();
 }
 for(let i=0;i<30;i++){if(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).debts[0].plan?.cycles?.["2026-12"]?.[0]?.date==="2026-12-22",key))break;await p.waitForTimeout(100);}
 const final=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 assert.equal(final.debts[0].dueDay,16);assert.equal(final.debts[0].plan.cycles["2026-12"][0].date,"2026-12-22");assert.equal(final.debts[0].plan.cycles["2026-12"][0].amount,50);
 assert.deepEqual(final.txns,before.txns);assert.deepEqual(errors,[]);await cx.close();
 console.log("PASS calendar move, no pre-confirmation write/cancel, keyboard/touch date editor, exact cents and unchanged ledger",width);
}
// Imported aliases must not silently move the first matching obligation.
for(const width of [320,390,430]){
 const today=new Date(2026,11,16,12),model=seedToModel(initialData(today));
 model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000,sortOrder:1}];
 const plan={id:1,name:"Seguro previsto QA",section:"variable",amount:100.01,saved:17,dueDate:"2026-12-16",dueTime:"10:30:00",accountId:1,paidTxnId:null,paidDate:null,category:null,notes:"Sin confirmar",sortOrder:1};
 model.plans=[plan,{...plan,id:"01",name:"Otro previsto QA",sortOrder:2}];
 const debt={id:1,name:"Deuda contractual QA",currentBalance:500,minPayment:50,apr:.1,dueDay:16,sortOrder:1};
 model.debts=[debt,{...debt,id:"01",name:"Otra deuda QA",sortOrder:2}];
 model.txns=[];
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
  const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({key,model})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",'{"daily":"v3","full":"patrimonial"}');}},{key,model});
  await p.goto(base+"/mapa-financiero");await p.getByRole("region",{name:"Días del calendario"}).waitFor();
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  const debtEvent=p.locator(".fm-agenda-event").filter({hasText:"Deuda contractual QA"});await debtEvent.waitFor();
  assert.equal(await debtEvent.locator(".fm-drag-handle").count(),0);
  assert.equal(await debtEvent.getByRole("button",{name:"Mover saldo"}).count(),0);
  const planEvent=p.locator(".fm-agenda-event").filter({hasText:"Seguro previsto QA"});await planEvent.waitFor();
  await planEvent.getByRole("button",{name:"Mover",exact:true}).click();
  await planEvent.getByLabel("Nueva fecha de Seguro previsto QA").fill("2026-12-20");
  await planEvent.getByRole("button",{name:"Guardar fecha"}).click();
  await planEvent.getByRole("alert").filter({hasText:/identidad.*ambigua/i}).waitFor();
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);assert.deepEqual(errors,[]);
  if(process.env.EVIDENCE_DIR&&width===390)await planEvent.screenshot({path:process.env.EVIDENCE_DIR+"/calendar-ambiguous-390.png"});
  console.log("PASS calendar aliases block debt move and reject planned move without writes",width);
 }finally{await cx.close();}
}
}finally{await browser.close();}
