/** Slow frame scheduling must not steal focus from an already-started inline
 * edit. Simulates the route heading focus callback running late. */
import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root="http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",now=new Date("2026-12-22T12:00:00-05:00");
const model=seedToModel(initialData(now));model.txns=[{id:1,monthId:model.months[0].id,week:3,name:"Focus QA",section:"variable",amount:10,date:"2026-12-18",sortOrder:1}];
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [full,width] of [["actual",1440],["patrimonial",390]]){
  const cx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",reducedMotion:"reduce"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(now);
  await p.addInitScript(({key,model,full})=>{
   if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full,daily:"actual"}));}
   const original=window.requestAnimationFrame.bind(window),cancel=window.cancelAnimationFrame.bind(window),queued=new Map();let hold=true,id=-1;
   window.requestAnimationFrame=fn=>{if(!hold)return original(fn);queued.set(id,fn);return id--;};
   window.cancelAnimationFrame=n=>{if(n<0)queued.delete(n);else cancel(n);};
   window.qaReleaseFrames=()=>{hold=false;for(const fn of queued.values())original(fn);queued.clear();};
  },{key,model,full});
  await p.goto(root+"#/mes");const field=p.locator("#mov-1").getByLabel("Monto",{exact:true});await field.waitFor();
  await field.fill("12.34");assert.equal(await p.evaluate(()=>document.activeElement.getAttribute("aria-label")),"Monto");
  await p.evaluate(()=>window.qaReleaseFrames());await p.waitForTimeout(350);
  const stored=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns[0].amount,key),active=await p.evaluate(()=>document.activeElement.getAttribute("aria-label")||document.activeElement.tagName);
  console.log("AFTER_DELAYED_FRAME",full,width,active,stored,await field.inputValue());
  assert.equal(active,"Monto","late route focus cannot steal active user's edit");
  assert.equal(stored,10,"no unintended blur commit");
  assert.equal(await field.inputValue(),"12.34");
  await field.press("Enter");await p.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).txns[0].amount===12.34,key);
  await cx.close();console.log("PASS route focus respects active draft",full,width);
 }
}finally{await browser.close();}
