/** Recovered V7.1 source reading workflow. Synthetic local model only. */
import {chromium} from "playwright";
import {mkdir} from "node:fs/promises";
import assert from "node:assert/strict";
import {verifyDetailHistory,verifyDeletedDetailSource,verifyMissingDetailReturnFocus,verifyLiveDetailSourceIdentity} from "./stability-card-history.mjs";
import {syntheticCards,day} from "./stability-card-fixture.mjs";
import {waitForHouseholdOpen,waitForPageState} from "./browserWait.mjs";
import {detailHouseholdScope} from "../src/simple/detailHistory.js";
import {HOUSEHOLD_GENERATION_KEY} from "../src/clientStore.js";
const base=process.env.DETAIL_QA_BASE||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1";
if(process.env.HISTORY_CAPTURES)await mkdir(process.env.HISTORY_CAPTURES,{recursive:true});
// An unreadable or changing epoch must never enable remembered evidence.
const originalWindow=Object.getOwnPropertyDescriptor(globalThis,"window"),originalStorage=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
try{
 let reads=0;const storage={getItem:()=>String(++reads),setItem:()=>{throw Error("no writes");}};
 Object.defineProperty(globalThis,"window",{configurable:true,value:{localStorage:storage}});
 Object.defineProperty(globalThis,"localStorage",{configurable:true,value:storage});
 assert.equal(detailHouseholdScope(),null,"generation changed between reads");
 const unreadable={getItem:()=>{throw Error("storage blocked");}};
 Object.defineProperty(globalThis,"window",{configurable:true,value:{localStorage:unreadable}});
 Object.defineProperty(globalThis,"localStorage",{configurable:true,value:unreadable});
 assert.equal(detailHouseholdScope(),null,"unreadable generation fails closed");
}finally{
 if(originalWindow)Object.defineProperty(globalThis,"window",originalWindow);else delete globalThis.window;
 if(originalStorage)Object.defineProperty(globalThis,"localStorage",originalStorage);else delete globalThis.localStorage;
}
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 await verifyDetailHistory(browser,base,key);
 await verifyMissingDetailReturnFocus(browser,base,key);
 await verifyLiveDetailSourceIdentity(browser,base,key);
 await verifyDeletedDetailSource(browser,base,key);
 // Same navigation entry survives a household replacement; numeric source
 // IDs are deliberately reused, so the old reading state must not win.
 for(const native of [false,true]){
  const {m}=syntheticCards();
  for(let i=0;i<16;i++)m.budgetLines.push({id:100+i,name:"Hogar A Cuota "+i,group:"fijo",monthlyAmount:1.01,dueDay:17,sortOrder:100+i});
  const cx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block"});
  try{
   await cx.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
   await cx.addInitScript(({m,key,native})=>{if(!native)Object.defineProperty(window,"navigation",{value:undefined,configurable:true});if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));}document.addEventListener("DOMContentLoaded",()=>document.documentElement.style.fontSize="200%");},{m,key,native});
   const a=await cx.newPage();await a.clock.setFixedTime(day);await a.goto(base+"#/plan/presupuesto");
   const toggle=()=>a.getByRole("button",{name:/^(Ver|Ocultar) detalle de presupuesto del mes$/,exact:true});await toggle().waitFor();await waitForHouseholdOpen(a,key);
   const entry=()=>a.evaluate(()=>window.navigation?.currentEntry?.key??window.history.state?.panelFinancieroScrollEntry?.scrollId??window.history.state?.panelFinancieroScrollEntry?.id);
   const originEntry=await entry();assert.ok(originEntry);
   const detail=async()=>a.locator(`[id="${await toggle().getAttribute("aria-controls")}"]`);
   await toggle().click();let d=await detail();await d.getByRole("button",{name:"Desglose: página siguiente"}).click();const old=d.getByRole("link",{name:/Hogar A Cuota 15/});await old.scrollIntoViewIfNeeded();await old.focus();
   const b=await cx.newPage();await b.clock.setFixedTime(day);await b.goto(base+"#/hoy");
   const replace=async label=>b.evaluate(({key,generationKey,label})=>{const model=JSON.parse(localStorage.getItem(key));model.household.name="QA hogar "+label;for(const line of model.budgetLines){if(line.id>=100){line.name="Hogar "+label+" Cuota "+(line.id-100);line.monthlyAmount=label==="B"?2.02:3.03;}}const raw=JSON.stringify(model);localStorage.setItem(generationKey,"qa-scope-"+label);localStorage.setItem(key,raw);return raw;},{key,generationKey:HOUSEHOLD_GENERATION_KEY,label});
   const rawB=await replace("B");await a.bringToFront();
   await waitForPageState(a,()=>document.querySelector('[aria-label="Ver detalle de presupuesto del mes"]')!=null,undefined,8000);
   assert.equal(await entry(),originEntry,"replacement within same history entry");
   assert.equal(await toggle().getAttribute("aria-expanded"),"false");
   assert.notEqual(await a.evaluate(()=>document.activeElement?.getAttribute("href")),"#/plan/presupuesto/completo#budget-line-115");
   assert.equal(await a.evaluate(k=>localStorage.getItem(k),key),rawB);
   await toggle().click();d=await detail();assert.match(await d.locator(".pf-detail-pager p").innerText(),/^Mostrando 1–12/);
   await d.getByRole("button",{name:"Desglose: página siguiente"}).click();const newLink=d.getByRole("link",{name:/Hogar B Cuota 15/});await newLink.click();await a.locator("#budget-line-115").waitFor();
   const rawC=await replace("C");await a.bringToFront();await a.goBack();await a.waitForURL("**/#/plan/presupuesto");
   await waitForPageState(a,()=>document.querySelector('[aria-label="Ver detalle de presupuesto del mes"]')!=null,undefined,8000);
   assert.equal(await entry(),originEntry,"Back returned to old entry but new household");
   assert.equal(await toggle().getAttribute("aria-expanded"),"false");
   assert.notEqual(await a.evaluate(()=>document.activeElement?.getAttribute("href")),"#/plan/presupuesto/completo#budget-line-115");
   assert.equal(await a.evaluate(k=>localStorage.getItem(k),key),rawC);
   console.log("PASS same-entry household replacement and Back with reused source IDs",native?"native":"fallback");
  }finally{await cx.close();}
 }
 // Ambiguous numeric identity from imported legacy data: no source link
 // points to either row, and no write/repair is attempted by the disclosure.
 const {m}=syntheticCards();
 m.budgetLines.push({id:2,name:"Coincidencia QA",group:"fijo",monthlyAmount:4.01,sortOrder:100});
 const c=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block"});
 try{
  await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
  const p=await c.newPage();await p.clock.setFixedTime(day);
  await p.addInitScript(({m,key})=>{localStorage.setItem(key,JSON.stringify(m));document.addEventListener("DOMContentLoaded",()=>document.documentElement.style.fontSize="200%");},{m,key});
  await p.goto(base+"#/plan/presupuesto");const toggle=p.getByRole("button",{name:/^(Ver|Ocultar) detalle de presupuesto del mes$/,exact:true});await toggle.waitFor();
  await waitForHouseholdOpen(p,key);const before=await p.evaluate(k=>localStorage.getItem(k),key);
  await toggle.click();const body=p.locator(`[id="${await toggle.getAttribute("aria-controls")}"]`);
  assert.equal(await body.locator('a[href*="budget-line-2"]').count(),0);
  assert.match(await body.innerText(),/identidad por confirmar/i);
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  console.log("PASS ambiguous budget identity never creates guessed source link; read-only");
 }finally{await c.close();}
}finally{await browser.close();}
