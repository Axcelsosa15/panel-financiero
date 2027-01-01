import "./browserFailureAnnotation.mjs";
import {waitForPageState} from "./browserWait.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const today=new Date("2026-12-22T12:00:00");
const model=seedToModel(initialData(today));
const month=model.months[0].id,key="panel-financiero-model-v1";
model.budgetLines=[
 {id:901,group:"variable",name:"Café QA",monthlyAmount:10,week:null,sortOrder:1},
 {id:902,group:"variable",name:"Comida QA",monthlyAmount:20,week:2,sortOrder:2},
 {id:903,group:"variable",name:"Comida QA",monthlyAmount:10,week:1,sortOrder:3},
 {id:904,group:"fijo",name:"Luz QA",monthlyAmount:30,week:null,dueDay:8,sortOrder:4},
];
model.txns=[
 {id:911,monthId:month,week:1,section:"variable",name:"Café QA",date:"2026-12-03",amount:11.01,sortOrder:1},
 {id:912,monthId:month,week:2,section:"variable",name:"Comida QA",date:"2026-12-10",amount:90.02,sortOrder:2},
 {id:913,monthId:month,week:1,section:"variable",name:"Comida QA",date:"2026-12-04",amount:15.03,sortOrder:3},
];
const origin=`http://127.0.0.1:${process.env.OVERRUN_PORT||"4173"}/`,base=origin+"panel-financiero/#";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const width of [320,390,430,1280]){
  const cx=await browser.newContext({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500,serviceWorkers:"block",reducedMotion:"reduce"});
  try{
   await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
   const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);
   const errors=[];p.on("pageerror",e=>errors.push(e.message));
   await p.addInitScript(({model,key,width})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));}if(width===320)addEventListener("DOMContentLoaded",()=>{document.documentElement.style.fontSize="200%";});},{model,key,width});
   await p.goto(base+"/presupuesto");
   const card=p.locator(".ops-cell").filter({has:p.getByText("Lo que más se pasó",{exact:true})});
   await card.waitFor();
   const before=await p.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
   assert.match(await card.innerText(),/Comida QA/,"El total del mes incluye sus semanas.");
   assert.match(await card.innerText(),/\$70\.02/,"Se conserva el importe exacto.");
   const link=card.locator(".ops-meta a");
   assert.equal(await link.getAttribute("href"),"#/presupuesto/2#budget-line-902");
   await link.click();
   await p.waitForURL(u=>u.hash==="#/presupuesto/2#budget-line-902");
   await p.locator("#budget-line-902").waitFor();
   await waitForPageState(p,()=>document.activeElement?.id==="budget-line-902");
   const position=await p.evaluate(()=>{
     const row=document.getElementById("budget-line-902").getBoundingClientRect();
     const top=document.querySelector(".shell-top")?.getBoundingClientRect();
     const nav=document.querySelector(".nav-toggle")?.getBoundingClientRect();
     return {row:row.top,covered:Math.max(0,top?.bottom||0,nav?.height>0?nav.bottom:0)};
   });
   assert.ok(position.row>=position.covered-2,JSON.stringify(position)+" anchor must not be hidden by fixed navigation");
   assert.match(await card.innerText(),/\$70\.02/);
   await p.goto(base+"/presupuesto/1");
   await card.waitFor();
   await waitForPageState(p,()=>document.querySelector(".ops-cell .ops-label")!==null);
   assert.match(await card.innerText(),/\$5\.03/);
   assert.equal(await card.locator(".ops-meta a").getAttribute("href"),"#/presupuesto/1#budget-line-903");
   await p.goto(base+"/presupuesto/3");
   await card.waitFor();
   assert.match(await card.innerText(),/Nada/);
   assert.equal(await card.locator(".ops-meta a").count(),0);
   assert.deepEqual(errors,[]);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   const after=await p.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
   assert.deepEqual(after.txns,before.txns);assert.deepEqual(after.budgetLines,before.budgetLines);
   console.log("PASS exact monthly overrun, week-specific evidence and read-only navigation",width);
  } finally { await cx.close(); }
 }
} finally { await browser.close(); }
