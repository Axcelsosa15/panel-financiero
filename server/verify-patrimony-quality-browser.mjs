/** All presentation modes must report data presence consistently, not fabricate
 * zero net worth for a blank household or label a partial value definitive. */
import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const key="panel-financiero-model-v1",root=(process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/"),now=new Date("2026-12-22T12:00:00-05:00");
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
for(const [full,daily,width] of [["actual","actual",320],["actual","v3",390],["patrimonial","actual",430],["patrimonial","v3",1280]]){
 const m=seedToModel(initialData(now));
 m.investments=[
  {id:1,name:"Valor legado QA",assetClass:"otro",currentValue:99.995,costBasis:0,sortOrder:1},
  {id:2,name:"Costo inválido QA",assetClass:"otro",currentValue:100,costBasis:99.995,sortOrder:2},
  {id:3,name:"Ganancia exacta QA",assetClass:"otro",currentValue:100.01,costBasis:100,sortOrder:3},
  {id:4,name:"Valor pendiente QA",assetClass:"otro",currentValue:null,costBasis:500,sortOrder:4}
 ];
 const cx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(now);
 await p.addInitScript(({key,m,full,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full,daily}));}},{key,m,full,daily});
 await p.goto(root+"#/equity");
 const gain=p.locator(".equity-tower .ops-cell").filter({hasText:"Ganancia"});await gain.waitFor();
 const before=await p.evaluate(k=>localStorage.getItem(k),key);
 assert.equal(await gain.locator(".ops-value").innerText(),"$0.01");
 assert.match(await gain.innerText(),/3 posiciones sin costo o valor válido/);
 const table=p.locator(".equity-tower table").filter({has:p.getByLabel("Valor de Ganancia exacta QA",{exact:true})});
 await table.waitFor();
 for(const name of ["Valor legado QA","Costo inválido QA","Valor pendiente QA"]){
  // Inputs contain editable names, so use the stable value/cost labels instead.
  const item=table.locator("tbody tr").filter({has:p.getByLabel("Valor de "+name,{exact:true})});
  assert.equal(await item.getByText("Por confirmar",{exact:true}).count(),1);
 }
 assert.match(await table.locator(".table-total").innerText(),/\$600/);
 assert.match(await table.locator(".table-total").innerText(),/1 costo por confirmar/);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2));
 if(width===390&&process.env.QA_CAPTURE)await gain.screenshot({path:process.env.QA_CAPTURE});
 await p.goto(root+"#/balance");
 const positions=p.locator(".balance-tower table").filter({hasText:"Ganancia exacta QA"});
 await positions.waitFor();
 assert.equal(await positions.locator("tbody tr").filter({hasText:"Ganancia exacta QA"}).getByText("$0.01",{exact:true}).count(),1);
 assert.equal(await positions.getByText("Por confirmar",{exact:true}).count(),3);
 assert.match(await positions.locator(".table-total").innerText(),/3 posiciones por confirmar/);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2));
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
 assert.deepEqual(errors,[]);await cx.close();console.log("PASS capital gains exact cents and partial evidence",full,daily,width);
}
}finally{await browser.close();}
