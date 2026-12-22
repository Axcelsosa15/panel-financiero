import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {weekOf,asDate} from "./finance.js";
const key="panel-financiero-model-v1",root="http://127.0.0.1:4173/panel-financiero/",base=root+"#";
const today=new Date(2026,11,16),model=seedToModel(initialData(today)),month=model.months.find(m=>m.year===2026&&m.month===12)||model.months[0];
model.settings.monthChoice=month.label;model.accounts=[{id:1,name:"Cuenta QA",kind:"banco",openingBalance:1000,sortOrder:1}];
for(let i=1;i<=360;i++){
 const date=`${month.year}-${String(month.month).padStart(2,"0")}-${String(1+(i%28)).padStart(2,"0")}`;
 model.txns.push({id:i,monthId:month.id,week:weekOf(asDate(date),month.year,month.month),section:i%3===0?"fijo":"variable",name:"QA "+i,amount:10+i,date,accountId:i%2?1:null,notes:i%17===0?"Nota larga QA ".repeat(5):i%7===0?"Nota breve":null,sortOrder:i});
}
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
for(const width of [1440,390,320]){
 const cx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(15000);await p.clock.setFixedTime(today);
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 const cdp=await cx.newCDPSession(p);await cdp.send("Performance.enable");
 await p.addInitScript(({key,model})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",'{"daily":"v3","full":"actual"}');}},{key,model});
 await p.goto(base+"/plan/mes");await p.locator(".s-mrow").first().waitFor();
 const pre=await p.evaluate(()=>({height:document.documentElement.scrollHeight,width:document.documentElement.scrollWidth,count:document.querySelectorAll(".s-mrow").length}));
 const beforePerf=Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(m=>[m.name,m.value]));
 const observed=await p.evaluate(()=>{
  const rows=[...document.querySelectorAll(".s-mrow")];
  for(const row of rows)row.style.contentVisibility="visible";
  const groups={};
  for(const row of rows){
   const meta=row.querySelector(".s-mrow-meta"),fixed=!!row.querySelector(".s-mrow-paid input"),note=row.querySelector(".s-mrow-note")?.textContent||"";
   const kind=(fixed?"fixed":"other")+"_"+(meta?.childElementCount?"meta":"empty")+(note.length>45?"_long":"");
   (groups[kind]??=[]).push(Math.round(row.getBoundingClientRect().height));
  }
  const stats=Object.fromEntries(Object.entries(groups).map(([k,a])=>{a.sort((x,y)=>x-y);return [k,{n:a.length,min:a[0],med:a[Math.floor(a.length/2)],max:a.at(-1)}]}));
  return {height:document.documentElement.scrollHeight,stats};
 });
 console.log(JSON.stringify({width,pre,observed,layoutObjects:beforePerf.LayoutObjects,error:Math.abs(pre.height-observed.height)/observed.height}));
 if(!process.env.QA_SCROLL_OBSERVE){
  assert.ok(Math.abs(pre.height-observed.height)/observed.height<.04,"V3 estimate must preserve scrollbar geometry");
  assert.ok(beforePerf.LayoutObjects<10000,"opening 360 V3 rows should defer offscreen layouts");
  // Deep-link scroll and edit still work with offscreen rendering.
  await p.reload();await p.locator(".s-mrow").first().waitFor();await p.evaluate(()=>{location.hash="#/plan/mes#mov-359"});
  const last=p.locator("#mov-359");await last.waitFor();await last.getByLabel("Monto",{exact:true}).fill("123.45");await last.getByLabel("Monto",{exact:true}).press("Enter");
  for(let i=0;i<20;i++){if(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns.find(t=>t.id===359)?.amount===123.45,key))break;await p.waitForTimeout(100);}
  assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns.find(t=>t.id===359).amount,key),123.45);
 }
 assert.deepEqual(errors,[]);await cx.close();
}
console.log("PASS V3 scroll geometry and editable rows");
}finally{await browser.close();}
