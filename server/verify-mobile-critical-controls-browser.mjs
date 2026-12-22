/** Actual responsive touch controls and readable monetary values.
 * Diagnostic targets: >=24px controls, >=32px primary actions, >=16px
 * editable text (iOS focus zoom guard). Inspect large numbers in compact cells. */
import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root="http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",now=new Date("2026-12-22T12:00:00-05:00");
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const routes=["/panorama","/cheque","/deudas","/mes","/detalle","/presupuesto","/proximos","/cuentas","/balance","/mapa-financiero","/simulador","/ajustes","/ayuda","/hoy","/hoy/anotar","/plan/cheque","/plan/mes","/plan/pasivos","/plan/simulador","/metas","/patrimonio","/herramientas/ajustes"];
function fixture(large){
 const m=seedToModel(initialData(now)),month=m.months[0];
 m.settings.paycheck={net:large?987654.32:650,essentials:125,hourlyNet:17,weekly:175,floor:300};
 m.accounts=[{id:1,name:"Banco QA "+(large?"Nombre muy largo para una institución financiera":"local"),kind:"banco",openingBalance:large?9876543.21:1000,sortOrder:1},{id:2,name:"Tarjeta QA",kind:"tarjeta",openingBalance:large?654321.09:300,sortOrder:2}];
 m.debts=[{id:1,name:"Acreedor QA "+(large?"Nombre extremadamente largo para una cuenta financiera":"local"),currentBalance:large?7654321.09:600,minPayment:large?98765.43:75,apr:.19,dueDay:18,sortOrder:1}];
 m.budgetLines=[{id:1,group:"fijo",name:"Renta QA",monthlyAmount:large?123456.78:200,dueDay:18,sortOrder:1}];
 m.txns=[{id:1,monthId:month.id,week:3,section:"variable",name:"Gasto QA "+(large?"Descripción extremadamente larga para probar la celda":"local"),amount:large?98765.43:15,date:"2026-12-16",accountId:1,sortOrder:1}];
 m.plans=[{id:1,name:"Pago QA",amount:large?123456.78:45,section:"variable",dueDate:"2026-12-28",accountId:1,sortOrder:1}];return m;
}
function inspect(){
 const visible=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=="hidden"&&!e.closest("[hidden],[inert],[aria-hidden=true],[disabled],[aria-disabled=true]");};
 const label=e=>e.getAttribute("aria-label")||e.innerText?.trim().replace(/\s+/g," ").slice(0,70)||e.getAttribute("placeholder")||e.title||e.name||e.className.toString().slice(0,80);
 const issue=[];
 for(const e of document.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=range]):not([type=file]):not([type=color]),select,textarea")){
  if(visible(e)&&!e.readOnly&&parseFloat(getComputedStyle(e).fontSize)<16)issue.push({type:"edit font below 16px",label:label(e),font:getComputedStyle(e).fontSize,cls:e.className});
 }
 for(const e of document.querySelectorAll("button[type=submit],.quick-add-header,.s-bottom-add,.s-quick-btn,.workspace-button.is-primary,.ajustes-danger-button,.pat-range button")){
  if(!visible(e))continue;const r=e.getBoundingClientRect();
  if(r.height<32||r.width<32)issue.push({type:"small primary target",label:label(e),w:Math.round(r.width),h:Math.round(r.height),cls:e.className});
 }
 for(const e of document.querySelectorAll(".ops-value,.pat-metric strong,.s-stat strong,.s-deudas-num,.pay-hero,.pat-line b,.pat-table td.num,.s-big,.s-paycheck-peek-amount")){
  if(!visible(e)||!/[\$€][\d,]+/.test(e.textContent))continue;
  const s=getComputedStyle(e),r=e.getBoundingClientRect();if(r.width<1)continue;
  if(e.scrollWidth>e.clientWidth+3&&["hidden","clip"].includes(s.overflowX))issue.push({type:"clipped monetary value",label:label(e),w:e.clientWidth,scroll:e.scrollWidth,cls:e.className});
 }
 return issue;
}
let navs=0;const seen=new Map();
try{
 for(const large of [false,true])for(const width of [320,390]){
  const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(now);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  const m=fixture(large);await p.addInitScript(({m,key})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",'{"full":"patrimonial","daily":"v3"}');}},{m,key});
  for(const route of routes){
   await p.goto(root+"#"+route);await p.locator("h1").first().waitFor();await p.waitForTimeout(70);navs++;
   for(const issue of await p.evaluate(inspect)){const sig=JSON.stringify([route,issue.type,issue.cls,issue.label,issue.font,issue.w,issue.h]);if(!seen.has(sig))seen.set(sig,{large,width,route,...issue});}
  }
  if(errors.length)throw Error(JSON.stringify(errors));await cx.close();console.log("CASE",large,width,navs,"findings",seen.size);
 }
 console.log("FINDINGS",JSON.stringify([...seen.values()]));console.log("SUMMARY",JSON.stringify({navs,findings:seen.size}));
 if(seen.size)process.exitCode=1;
}finally{await browser.close();}
