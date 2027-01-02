import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const key="panel-financiero-model-v1",base="http://127.0.0.1:4173/panel-financiero/#";
// The fixture deliberately contains Dec 2026. Do not let the real clock
// create a later plan month that reuses the historical test month ID.
const fixtureDate=new Date("2026-12-16T12:00:00-05:00");
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const width of [1440,390]){
  const model=seedToModel(initialData(fixtureDate));model.household.name="Patrimonio QA";
  model.months=[{id:1,year:2025,month:11,label:"Nov 2025",kind:"history",sortOrder:1},{id:2,year:2026,month:12,label:"Dic 2026",kind:"plan",sortOrder:2}];
  model.settings.monthChoice="Dic 2026";model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:null,sortOrder:1},{id:2,name:"Tarjeta QA",kind:"tarjeta",openingBalance:200,sortOrder:2}];
  model.txns=[{id:1,monthId:1,week:1,section:"ingreso",amount:950,date:"2025-11-04",accountId:1,name:"Cheque QA",sortOrder:1},{id:2,monthId:1,week:2,section:"variable",amount:622.59,date:"2025-11-11",accountId:1,name:"Gasto QA",sortOrder:2}];
  model.debts=[{id:1,name:"Deuda sin saldo",currentBalance:null,apr:null,minPayment:null,dueDay:null,sortOrder:1}];
  model.investments=[{id:1,name:"Inversión sin valor",currentValue:null,assetClass:"otro",sortOrder:1}];
  model.savings=[{id:1,name:"Ahorro sin saldo",balance:null,sortOrder:1}];
  const cx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(fixtureDate);p.on("pageerror",e=>{throw e;});await p.addInitScript(({key,model})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",'{"daily":"actual","full":"patrimonial"}');}},{key,model});
  await p.goto(base+"/panorama");await p.locator(".pat-overview").waitFor();
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  const metric=label=>p.locator(".pat-metric").filter({hasText:label}).locator("strong");
  assert.equal(await metric("Patrimonio neto").innerText(),"$327.41");
  assert.equal(await metric("Deuda registrada").innerText(),"—");
  assert.equal(await metric("Activos registrados").innerText(),"$327.41");
  const warn=p.locator(".pat-data-warning");assert.match(await warn.innerText(),/cuentas sin saldo inicial/);assert.match(await warn.innerText(),/tarjetas por conciliar/);assert.match(await warn.innerText(),/inversiones sin valoración/);
  const one=p.locator(".pat-one-month");assert.match(await one.innerText(),/Ingresos · Nov 2025\s+\$950/);assert.match(await one.innerText(),/Flujo neto · Nov 2025\s+\$327.41/);
  await p.getByRole("group",{name:"Meses registrados a mostrar"}).getByRole("button",{name:"12 meses"}).click();assert.match(await one.innerText(),/\$327.41/);
  await p.locator(".pat-overview").getByRole("link",{name:"Banco QA"}).click();await p.waitForURL("**/#/cuentas#cuenta-1");await p.locator("#cuenta-1").waitFor();assert.equal(await p.locator("#cuenta-1").count(),1);
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  // Multiple real chart months: labels must remain legible in compact SVG,
  // and exact figures are available in the disclosure without a new route.
  const multi=JSON.parse(before);multi.months.push({id:3,year:2026,month:1,label:"Ene 2026",kind:"history",sortOrder:3});
  multi.txns.push({id:3,monthId:3,week:1,section:"ingreso",amount:100,date:"2026-01-05",accountId:1,name:"Ingreso histórico QA",sortOrder:3});
  await p.evaluate(({key,multi})=>localStorage.setItem(key,JSON.stringify(multi)),{key,multi});
  await p.goto(base+"/panorama");await p.reload();const chart=p.locator(".pat-chart .chart");await chart.waitFor();
  await p.waitForTimeout(150);
  const fontPx=await chart.locator(".tick").first().evaluate(e=>parseFloat(getComputedStyle(e).fontSize)*e.getScreenCTM().a);
  assert.ok(fontPx>=10.5,"compact chart labels should not shrink to tiny text: "+fontPx);
  await p.locator(".pat-chart-data summary").click();assert.match(await p.locator(".pat-chart-data").innerText(),/Nov 2025/);assert.match(await p.locator(".pat-chart-data").innerText(),/\$327\.41/);assert.match(await p.locator(".pat-chart-data").innerText(),/Ene 2026/);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2));
  await cx.close();console.log("PASS overview historical, partial data, negative/unknown safety and direct account anchor",width);
 }
 // No missing amount, date or opening balance: repeated account names
 // still prevent a verified net. Keep the aggregate cent value untouched.
 for(const width of [320,390,430]){
  const model=seedToModel(initialData(fixtureDate));
  model.household.name="Patrimonio evidencia QA";
  model.accounts=[{id:1,name:"Banco repetido QA",kind:"banco",openingBalance:1000,sortOrder:1},{id:2,name:"Banco repetido QA",kind:"banco",openingBalance:375.51,sortOrder:2}];
  model.txns=[];model.debts=[];model.savings=[];model.investments=[];
  const cx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
  const p=await cx.newPage(),errors=[];await p.clock.setFixedTime(fixtureDate);p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({key,model,width})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:width===390?"v3":"actual",full:"patrimonial"}));}},{key,model,width});
  try{
   await p.goto(base+"/panorama");await p.locator(".pat-overview").waitFor();
   const before=await p.evaluate(k=>localStorage.getItem(k),key);
   const net=p.locator(".pat-metric").filter({hasText:"Patrimonio neto"});
   assert.equal(await net.locator("strong").innerText(),"$1,375.51");
   assert.match(await net.locator("small").innerText(),/Provisional/);
   assert.match(await p.locator(".pat-data-warning").innerText(),/2 cuentas con evidencia de identidad o clasificación por confirmar/);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   await p.goto(base+"/patrimonio");await p.locator(".s-patrimonio-head").waitFor();
   const card=p.locator(".s-stat.is-neto");
   assert.equal(await card.locator("strong").innerText(),"$1,375.51");
   assert.match(await card.locator("small").innerText(),/Provisional/);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
   assert.deepEqual(errors,[]);
   console.log("PASS repeated account identity makes net provisional in both layouts at",width);
  }finally{await cx.close();}
 }
}finally{await browser.close();}
