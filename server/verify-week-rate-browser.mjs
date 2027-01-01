import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const now=new Date("2027-01-02T12:00:00-05:00"),model=seedToModel(initialData(new Date("2026-12-20T12:00:00-05:00")));
const month=model.months.find(m=>m.year===2026&&m.month===12)||model.months[0],key="panel-financiero-model-v1";
model.txns=[{id:911,monthId:month.id,week:2,section:"variable",name:"Gasto QA 2",date:"2026-12-08",amount:630,sortOrder:1},{id:912,monthId:month.id,week:3,section:"variable",name:"Gasto QA 3",date:"2026-12-15",amount:700,sortOrder:1},{id:913,monthId:month.id,week:4,section:"variable",name:"Gasto QA 4",date:"2026-12-22",amount:1000,sortOrder:1}];
const root=process.env.WEEK_RATE_ROOT||"http://127.0.0.1:4173/panel-financiero/";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const width of [320,390,430,1280]){
  const cx=await browser.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  try{
   await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   const p=await cx.newPage();await p.clock.setFixedTime(now);p.setDefaultTimeout(10000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
   await p.addInitScript(({model,key,width})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));if(width===320)addEventListener("DOMContentLoaded",()=>{document.documentElement.style.fontSize="200%";});},{model,key,width});
   const page=(week)=>root+"#/mes/"+month.id+"/semana/"+week;
   const card=p.locator(".ops-cell").filter({has:p.getByText("Gastos",{exact:true})});
   await p.goto(page(4));await card.waitFor();
   assert.match(await card.innerText(),/\$1,000(?:\.00)?/);
   assert.match(await card.innerText(),/Igual por día que la semana 3/,"10 días no equivalen a 7");
   const before=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   await p.goto(page(3));await card.waitFor();
   assert.match(await card.innerText(),/\$70(?:\.00)? más que la semana 2/);
   await p.clock.setFixedTime(new Date("2026-12-24T12:00:00-05:00"));
   await p.goto(page(4));await p.reload();await card.waitFor();
   assert.match(await card.innerText(),/Semana en curso/);
   assert.doesNotMatch(await card.innerText(),/más que la semana 3/);
   assert.deepEqual((await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key)).txns,before.txns);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
   console.log("PASS comparable weekly spending rates / incomplete period / preserved actual totals",width);
  } finally {await cx.close();}
 }
}finally{await browser.close();}
