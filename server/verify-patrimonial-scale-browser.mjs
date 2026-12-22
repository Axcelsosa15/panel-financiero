/** Scale observation; fixed baseline release budgets remain in verify-perf-patrimonial-browser. */
import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {compute,weekOf,asDate} from "./finance.js";
import {planPaycheck,paycheckDefaults} from "../src/paycheck.js";
const key="panel-financiero-model-v1",root="http://127.0.0.1:4173/panel-financiero/",base=root+"#";
const today=new Date(2026,11,16),model=seedToModel(initialData(today));
model.household.name="Escala sintética 24 deudas · 38 cuentas";
model.settings.monthChoice="AUTO";model.settings.paycheck={net:500,weekly:150,essentials:150,floor:100,hourlyNet:17};model.settings.windowDays=30;
const planMonths=model.months.filter(m=>m.kind==="plan").slice(0,12);
for(let i=1;i<=38;i++)model.accounts.push({id:i,name:`Cuenta QA ${String(i).padStart(2,"0")}`,kind:i%7===0?"tarjeta":i%5===0?"efectivo":"banco",openingBalance:100+i*13,sortOrder:i});
for(let i=1;i<=24;i++)model.debts.push({id:i,name:`Acreedor QA ${String(i).padStart(2,"0")}`,currentBalance:1000+i*117,originalBalance:2000+i*117,apr:.05+(i%15)/100,minPayment:25+i,dueDay:1+(i*7)%28,sortOrder:i});
for(let i=1;i<=12;i++)model.budgetLines.push({id:i,group:"fijo",name:`Obligación QA ${i}`,monthlyAmount:50+i,dueDay:1+(i*3)%28,sortOrder:i});
const active=planMonths.find(m=>m.year===2026&&m.month===12)||planMonths[0];
const rows=Number(process.env.QA_SCALE_ROWS||4320),activeRows=Number(process.env.QA_SCALE_ACTIVE||720);
for(let i=1;i<=rows;i++){
 const m=i<=activeRows?active:planMonths[i%planMonths.length],day=(i%28)+1,date=`${m.year}-${String(m.month).padStart(2,"0")}-${String(day).padStart(2,"0")}`;
 model.txns.push({id:i,monthId:m.id,week:weekOf(asDate(date),m.year,m.month),section:i%7===0?"ingreso":i%5===0?"fijo":"variable",name:i%5===0?`Obligación QA ${i%12+1}`:`Movimiento QA ${i}`,amount:1+(i*17%9999)/100,date,accountId:1+(i%38),sortOrder:i});
}
let ms=performance.now();const calculated=compute(model,today);const computeMs=performance.now()-ms;
ms=performance.now();const p=planPaycheck(calculated,{...paycheckDefaults(calculated),net:"500",essentials:"150",weekly:"150",floor:"100"});const paycheckMs=performance.now()-ms;
assert.ok(!p.error);assert.equal(calculated.accounts.rows.length,38);assert.equal(calculated.debts.rows.length,24);
console.log(JSON.stringify({rows,activeRows,computeMs,paycheckMs,expectedNet:calculated.balance.netWorth,checks:"synthetic-only"}));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
for(const width of [390,1440]){
 const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
 await context.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 const page=await context.newPage();page.setDefaultTimeout(25000);const errors=[];page.on("pageerror",e=>errors.push(e.message));await page.clock.setFixedTime(today);
 const cdp=await context.newCDPSession(page);await cdp.send("Performance.enable");await cdp.send("Emulation.setCPUThrottlingRate",{rate:4});
 await page.addInitScript(({key,model})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",'{"daily":"v3","full":"patrimonial"}');}},{key,model});
 const navs=["/panorama","/cuentas","/deudas","/cheque","/mes","/detalle","/plan/mes","/plan/cheque"];
 for(const route of navs){
  const t=performance.now();await page.goto(base+route);await page.locator("h1").first().waitFor();const elapsed=performance.now()-t;
  const metrics=Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(m=>[m.name,m.value]));
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
  assert.ok(overflow<=2,route+" overflow "+overflow);assert.equal(await page.locator(".error-boundary").count(),0);
  console.log(JSON.stringify({width,route,elapsedMs:Math.round(elapsed),layoutObjects:metrics.LayoutObjects,jsHeapMB:Math.round(metrics.JSHeapUsedSize/1e6),overflow}));
 }
 // Search finds the last account/debt even under heavy load; no model mutation.
 await page.goto(base+"/panorama");await page.locator(".wrap.patrimonial").waitFor();const before=await page.evaluate(k=>localStorage.getItem(k),key);
 await page.getByRole("button",{name:"Salto rápido"}).click();const input=page.getByLabel("Buscar comando");await input.waitFor();await input.fill("Cuenta QA 38");
 await page.getByText("Cuenta QA 38",{exact:true}).first().waitFor();await input.press("Enter");await page.waitForURL("**/#/cuentas#cuenta-38");assert.equal(await page.locator("#cuenta-38").count(),1);
 assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),before);assert.deepEqual(errors,[]);await context.close();
}
console.log("PASS large synthetic household navigation and search");
}finally{await browser.close();}
