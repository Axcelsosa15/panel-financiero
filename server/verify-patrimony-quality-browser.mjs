/** All presentation modes must report data presence consistently, not fabricate
 * zero net worth for a blank household or label a partial value definitive. */
import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const key="panel-financiero-model-v1",root="http://127.0.0.1:4173/panel-financiero/",now=new Date("2026-12-22T12:00:00-05:00");
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
for(const [full,daily,width] of [["actual","actual",1440],["patrimonial","v3",390]])for(const scenario of ["empty","zero","partial","complete"]){
 const m=seedToModel(initialData(now));
 if(scenario!=="empty")m.accounts.push({id:1,name:"Banco QA",kind:"banco",openingBalance:scenario==="zero"?0:scenario==="partial"?null:1200,sortOrder:1});
 if(scenario==="partial"){m.accounts.push({id:2,name:"Tarjeta QA",kind:"tarjeta",openingBalance:200,sortOrder:2});m.debts.push({id:1,name:"Deuda QA",currentBalance:500,minPayment:null,apr:null,dueDay:null,sortOrder:1});}
 if(scenario==="complete")m.debts.push({id:1,name:"Deuda QA",currentBalance:500,minPayment:50,apr:.1,dueDay:20,sortOrder:1});
 const expected={empty:"—",zero:"$0",partial:"-$500",complete:"$700"}[scenario];
 const cx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(now);const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({key,m,full,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full,daily}));}},{key,m,full,daily});
 const get=()=>p.evaluate(k=>localStorage.getItem(k),key);
 await p.goto(root+"#/balance");
 const metric=p.locator(".balance-tower .ops-cell").filter({hasText:"Patrimonio neto"}).first();await metric.waitFor();
 const before=await get();
 assert.equal(await metric.locator(".ops-value").textContent(),expected);
 if(scenario==="empty")assert.match(await metric.innerText(),/Sin datos suficientes/);
 if(scenario==="partial"){const notice=p.locator(".balance-data-quality");assert.match(await notice.innerText(),/tarjetas por conciliar/);assert.match(await notice.innerText(),/sin duplicarlas/);assert.match(await metric.innerText(),/Provisional/);}
 if(scenario==="zero")assert.match(await p.locator(".traffic-board").innerText(),/se equilibran/);
 await p.goto(root+"#/patrimonio");const card=p.locator(".s-patrimonio-head .is-neto");await card.waitFor();
 assert.equal((await card.locator("strong").textContent()).replace(/−/g,"-"),scenario==="empty"?"Sin datos":expected);
 if(scenario==="partial")assert.match(await card.innerText(),/Provisional/);
 if(full==="patrimonial"){
  await p.goto(root+"#/panorama");
  if(scenario==="empty"){
   await p.getByText(/Todavía no hay datos\. Empieza por tu cuenta de banco/).waitFor();
   assert.equal(await p.locator(".pat-metric").count(),0,"blank overview uses an onboarding state, not fabricated zeros");
  }else{
   const overview=p.locator(".pat-metric").filter({hasText:"Patrimonio neto"});await overview.waitFor();
   assert.equal(await overview.locator("strong").textContent(),expected);
  }
 }
 assert.equal(await get(),before,"views don't write financial records");
 assert.deepEqual(errors,[]);await cx.close();console.log("PASS",full,daily,width,scenario,expected);
}
}finally{await browser.close();}
