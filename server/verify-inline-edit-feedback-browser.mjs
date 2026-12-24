import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {seedToModel} from "../src/clientStore.js";
import {initialData} from "./initial.js";
// Poll from Node instead of waitForFunction's in-page string compilation:
// Pages CSP intentionally disallows unsafe-eval.
async function waitForStored(page,predicate,arg,message,timeout=30000){
 const deadline=Date.now()+timeout;
 for(;;){
  if(await page.evaluate(predicate,arg))return;
  if(Date.now()>=deadline)throw new Error(message);
  await new Promise(resolve=>setTimeout(resolve,100));
 }
}
const root=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",now=new Date(2026,11,24,12);
const m=seedToModel(initialData(now));m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1}];m.txns=[{id:1,monthId:1,week:4,section:"variable",name:"Compra QA",amount:25,date:"2026-12-24",accountId:1,sortOrder:1}];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{for(const [width,height,dpr] of [[320,568,2],[390,844,3],[1280,900,2]]){
 const cx=await b.newContext({viewport:{width,height},deviceScaleFactor:dpr,isMobile:width<760,hasTouch:width<760,reducedMotion:"reduce",serviceWorkers:"block"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await cx.newPage();await p.clock.setFixedTime(now);const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({m,key})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));
 window.qaQuota=false;const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key&&window.qaQuota)throw new DOMException("QA quota","QuotaExceededError");return original.call(this,k,v);};},{m,key});
 await p.goto(root+"#/hoy");const row=p.locator("#mov-1");await row.waitFor();await row.getByRole("button",{name:/Editar Compra QA/}).click();
 const field=row.getByRole("textbox",{name:"Monto",exact:true});await p.evaluate(()=>window.qaQuota=true);
 const before=await p.evaluate(k=>localStorage.getItem(k),key);
 await field.fill("123.45");await field.press("Enter");
 const feedback=row.locator(".inline-edit-feedback");await feedback.waitFor();assert.match(await feedback.innerText(),/No guardado.*almacenamiento lleno.*edición sigue aquí/is);
 assert.equal(await field.inputValue(),"123.45");assert.equal(await field.getAttribute("aria-describedby"),await feedback.getAttribute("id"));
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
 await p.waitForTimeout(80);
 assert.equal(await p.locator(".avisos-error .aviso").count(),0,"inline owns the error; no duplicate global notice");
 const sizes=await p.evaluate(()=>({w:innerWidth,s:document.documentElement.scrollWidth}));assert.ok(sizes.s<=sizes.w+2);
 if(width<760){assert.ok((await feedback.getByRole("button",{name:"Reintentar",exact:true}).boundingBox()).height>=44);}
 if(width===390&&process.env.EDIT_FEEDBACK_SCREENSHOT){await feedback.scrollIntoViewIfNeeded();await p.screenshot({path:process.env.EDIT_FEEDBACK_SCREENSHOT,scale:"device"});}
 // Retry only once after clearing the simulated failure.
 await p.evaluate(()=>window.qaQuota=false);await feedback.getByRole("button",{name:"Reintentar",exact:true}).click();
 await waitForStored(p,k=>JSON.parse(localStorage.getItem(k)).txns[0].amount===123.45,key,"Retry did not persist the exact amount");await feedback.waitFor({state:"detached"});
 // A failed draft can instead be explicitly discarded, without a new write.
 await p.evaluate(()=>window.qaQuota=true);await field.fill("9.99");await field.press("Enter");await feedback.waitFor();await feedback.getByRole("button",{name:"Descartar",exact:true}).click();assert.equal(await field.inputValue(),"123.45");assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns[0].amount,key),123.45);await feedback.waitFor({state:"detached"});
 await p.evaluate(()=>window.qaQuota=true);
 // DateEdit uses the same explicit recovery controls and retains a valid date.
 const date=row.getByLabel("Fecha",{exact:true});await date.fill("2026-12-25");await date.press("Enter");await feedback.waitFor();assert.equal(await date.inputValue(),"2026-12-25");
 assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns[0].date,key),"2026-12-24");
 await p.evaluate(()=>window.qaQuota=false);await feedback.getByRole("button",{name:"Reintentar",exact:true}).click();
 await waitForStored(p,k=>JSON.parse(localStorage.getItem(k)).txns[0].date==="2026-12-25",key,"Retry did not persist the exact date");await feedback.waitFor({state:"detached"});
 assert.deepEqual(errors,[]);
 console.log("PASS inline retry/discard accessible",width,dpr);await cx.close();
}}finally{await b.close();}
