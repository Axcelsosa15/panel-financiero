import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root="http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",time=new Date("2027-01-02T12:00:00-05:00");
const model=seedToModel(initialData(time)),month=model.months.find(x=>x.kind==="plan"&&x.year===2027&&x.month===1);
const rows=[["Antes QA","variable",79.99,"<80%","bien"],["Umbral QA","variable",80,"80%","apretado"],["Exceso QA","variable",100.01,">100%","pasado"],["Fijo QA","fijo",100,"100%","bien"]];
model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000,sortOrder:1}];
model.budgetLines=rows.map(([name,group],i)=>({id:i+1,group,name,monthlyAmount:100,sortOrder:i+1}));
model.txns=rows.map(([name,section,amount],i)=>({id:i+1,monthId:month.id,week:1,name,section,amount,date:"2027-01-02",accountId:1,sortOrder:i+1}));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{for(const [width,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]){
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(time);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({key,model,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));addEventListener("DOMContentLoaded",()=>document.documentElement.style.fontSize="200%",{once:true});},{key,model,daily});
  await p.goto(root+"#/plan/presupuesto");
  const first=p.getByRole("img",{name:"Antes QA: usaste <80% del límite",exact:true});
  await first.waitFor();const before=await p.evaluate(k=>localStorage.getItem(k),key);
  for(const [name,,,pct,level] of rows){
   const bar=p.getByRole("img",{name:name+": usaste "+pct+" del límite",exact:true});
   await bar.waitFor();assert.match(await bar.getAttribute("class"),new RegExp("is-"+level+"(?: |$)"));
  }
  await p.goto(root+"#/hoy");const widget=p.locator(".s-widget-topes[aria-labelledby='s-topes-mes']");await widget.waitFor();
  for(const [name,,,pct,level] of rows){
   const bar=widget.getByRole("img",{name:name+": usaste "+pct+" del tope",exact:true});
   await bar.waitFor();assert.match(await bar.getAttribute("class"),new RegExp("is-"+level+"(?: |$)"));
  }
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);assert.deepEqual(errors,[]);
  if(width===390&&process.env.THRESHOLD_SCREENSHOT){await widget.scrollIntoViewIfNeeded();await p.screenshot({path:process.env.THRESHOLD_SCREENSHOT});}
  console.log("PASS exact thresholds across budget and monthly caps, no writes",width,daily);
 }finally{await cx.close();}
}}finally{await browser.close();}
