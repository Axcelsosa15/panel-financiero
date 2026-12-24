/** Failed inline write must retain the unconfirmed draft for explicit retry
 * or Escape, while the actual ledger/total remains at the last saved value. */
import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root="http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",now=new Date("2026-12-22T12:00:00-05:00");
const model=seedToModel(initialData(now)),month=model.months[0];
model.txns=[{id:1,monthId:month.id,week:3,section:"variable",name:"Borrador QA",amount:10,date:"2026-12-18",sortOrder:1}];
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [full,width] of [["actual",1440],["patrimonial",390]]){
  const cx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(now);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({key,model,full})=>{
   if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full,daily:"actual"}));}
   window.qaFail=false;const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(window.qaFail&&k===key)throw new DOMException("QuotaExceeded QA","QuotaExceededError");return original.call(this,k,v);};
  },{key,model,full});
  await p.goto(root+"#/mes");const row=p.locator("#mov-1"),amount=row.getByLabel("Monto",{exact:true}),feedback=row.locator(".inline-edit-feedback");await amount.waitFor();
  const stored=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns[0].amount,key);
  await p.evaluate(()=>window.qaFail=true);await amount.fill("12.34");await amount.press("Enter");
  await feedback.getByText(/No guardado\. Almacenamiento lleno\. Tu edición sigue aquí/i).waitFor();
  console.log("AFTER_REJECTED_WRITE",full,width,await amount.inputValue(),await stored());
  assert.equal(await stored(),10);assert.equal(await amount.inputValue(),"12.34","failed inline write retains draft");
  assert.equal(await amount.getAttribute("aria-invalid"),"true");
  await p.evaluate(()=>window.qaFail=false);await amount.click();await amount.press("Enter");
  // Poll storage from Node; the production CSP forbids eval-based polling.
  const deadline=Date.now()+8000;
  while(await stored()!==12.34&&Date.now()<deadline)await new Promise(r=>setTimeout(r,100));
  assert.equal(await stored(),12.34,"Enter retries the exact draft");
  await feedback.waitFor({state:"detached"});
  assert.equal(await amount.inputValue(),"12.34");assert.notEqual(await amount.getAttribute("aria-invalid"),"true");
  // Second failed edit can be deliberately discarded without replacing the saved amount.
  await p.evaluate(()=>window.qaFail=true);await amount.fill("20.20");await amount.press("Enter");
  await feedback.waitFor();assert.equal(await amount.getAttribute("aria-invalid"),"true");
  await amount.click();await amount.press("Escape");await feedback.waitFor({state:"detached"});
  assert.equal(await amount.inputValue(),"12.34");assert.equal(await stored(),12.34);assert.notEqual(await amount.getAttribute("aria-invalid"),"true");
  assert.deepEqual(errors,[]);await cx.close();console.log("PASS inline quota failure, retained draft, retry once and Escape",full,width);
 }
}finally{await browser.close();}
