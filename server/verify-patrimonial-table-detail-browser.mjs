import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {mkdir} from "node:fs/promises";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root="http://127.0.0.1:4173/panel-financiero/",mode=process.argv[2]||"after",now=new Date(2026,11,24,12);
const m=seedToModel(initialData(now));const longName="Cuenta bancaria de ahorro e inversiones de prueba con descripción especialmente larga";
m.accounts=[{id:1,name:longName,kind:"banco",openingBalance:12345678.91,sortOrder:1},{id:2,name:"Tarjeta de crédito de ejemplo",kind:"tarjeta",openingBalance:987654.32,sortOrder:2},{id:3,name:"Otro activo registrado de largo plazo",kind:"otro",openingBalance:51234.56,sortOrder:3}];
m.debts=[{id:1,name:"Préstamo de consolidación con descripción de las obligaciones mensuales y varias líneas de información",currentBalance:654321.12,minPayment:56789.01,apr:.24,dueDay:26,sortOrder:1}];
m.budgetLines=[{id:1,group:"fijo",name:"Servicio de alquiler del hogar con descripción de los pagos futuros",monthlyAmount:123456.78,dueDay:26,sortOrder:1}];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {for(const w of [320,390,430,1280]){
 const c=await b.newContext({viewport:{width:w,height:w===320?568:844},isMobile:w<760,hasTouch:w<760,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 const p=await c.newPage();await p.clock.setFixedTime(now);p.on("pageerror",e=>{throw e});await p.addInitScript(m=>{localStorage.setItem("panel-financiero-model-v1",JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));},m);await p.goto(root+"#/panorama");
 const tables=p.locator(".pat-table-wrap");await tables.first().waitFor();const info=await tables.evaluateAll(tables=>tables.map(n=>{const table=n.querySelector("table");const row=table.querySelector("tbody tr");const first=row.cells[0];const rr=first.getBoundingClientRect();
   return {outer:n.clientWidth,scrollWidth:n.scrollWidth,firstWidth:Math.round(rr.width),firstHeight:Math.round(rr.height),label:first.innerText,firstMoneyOffset:Math.round(row.querySelector(".num").getBoundingClientRect().left-n.getBoundingClientRect().left),clip:first.scrollWidth-first.clientWidth,scrollable:n.scrollWidth>n.clientWidth+2,tab:n.tabIndex,aria:n.getAttribute("aria-label"),nums:[...table.querySelectorAll(".num")].map(x=>x.textContent.trim())}}));
 console.log(mode,w,JSON.stringify(info));
 if(mode==="after"){
  assert.equal(info[0].label,longName);assert.match(info[0].nums[0],/12,345,678\.91/);
  assert.ok(info.every(t=>t.clip<=2&&t.tab===0&&t.aria));
  if(w<760){assert.ok(info.every(t=>t.firstWidth>=120&&t.firstWidth<=200&&t.firstHeight<250),JSON.stringify(info));assert.ok(info[0].firstMoneyOffset<=270,"first balance closer to first field");
   const tab=tables.first();await tab.focus();assert.ok(await tab.evaluate(n=>n===document.activeElement));await p.keyboard.press("ArrowRight");await p.waitForTimeout(150);assert.ok(await tab.evaluate(n=>n.scrollLeft>0),"keyboard scrolls table");
   await tab.evaluate(n=>n.scrollLeft=n.scrollWidth);assert.ok(await tab.evaluate(n=>n.scrollLeft>=n.scrollWidth-n.clientWidth-2),"rightmost columns reachable");
  }
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 }
 if(w===390){const dir=process.env.DETAIL_EVIDENCE_DIR||"qa-screenshots";await mkdir(dir,{recursive:true});await tables.first().evaluate(n=>{n.scrollLeft=0;n.blur();});await tables.first().scrollIntoViewIfNeeded();await tables.first().screenshot({path:`${dir}/${mode}-patrimonial-cuentas-390.png`});}
 await c.close();
}}finally{await b.close();}
