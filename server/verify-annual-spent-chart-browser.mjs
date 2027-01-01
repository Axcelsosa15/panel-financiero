import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {seedToModel} from "../src/clientStore.js";
import {initialData} from "./initial.js";
import {waitForHouseholdOpen} from "./browserWait.mjs";
const now=new Date("2026-12-24T12:00:00-05:00"),m=seedToModel(initialData(now)),month=m.months[0].id,key="panel-financiero-model-v1";
m.txns=[["ingreso",500.01],["fijo",100.02],["variable",50.03],["deuda",200.04],["ahorro",40.05]].map(([section,amount],i)=>({id:i+1,monthId:month,week:4,section,name:"QA "+section,amount,date:"2026-12-24",sortOrder:i}));
const root=process.env.ANNUAL_SPENT_ROOT||"http://127.0.0.1:4173/panel-financiero/";
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [width,full] of [[320,"actual"],[390,"patrimonial"],[430,"actual"],[1280,"patrimonial"]]){
  const cx=await b.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  try {
   await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   const p=await cx.newPage();await p.clock.setFixedTime(now);p.setDefaultTimeout(15000);
   const errors=[];p.on("pageerror",e=>errors.push(e.message));
   await p.addInitScript(({m,key,width,full})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full}));if(width===320)addEventListener("DOMContentLoaded",()=>{document.documentElement.style.fontSize="200%";});},{m,key,width,full});
   await p.goto(root+"#/anual");
   const chart=p.locator('svg.chart[aria-label="Ingreso y flujo anual"]');await chart.waitFor();await waitForHouseholdOpen(p,key);
   const desc=await chart.locator("desc").textContent();const spend=desc.slice(desc.indexOf("Gastos:"),desc.indexOf("Flujo neto:"));
   assert.match(spend,/\$350\.09/);assert.doesNotMatch(spend,/\$150\.05|\$390\.14/);
   const before=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   await chart.focus();await chart.press("Home");await chart.press("ArrowDown");
   const info=chart.locator(".chart-inspect-text");await info.waitFor();assert.match(await info.textContent(),/\$350\.09/);
   await chart.press("ArrowDown");assert.match(await info.textContent(),/\$109\.87/);
   assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),before);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
   console.log("PASS annual actual spend incl debt, excludes savings; keyboard evidence and unchanged data",width,full);
  }finally{await cx.close();}
 }
}finally{await b.close();}
