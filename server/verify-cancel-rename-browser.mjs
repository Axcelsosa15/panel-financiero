import "./browserFailureAnnotation.mjs";
import {waitForPageState,waitForHouseholdOpen} from "./browserWait.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const now=new Date("2026-12-24T12:00:00-05:00"),model=seedToModel(initialData(now)),key="panel-financiero-model-v1";
const month=model.months[0].id;
model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:500,sortOrder:1}];
model.debts=[{id:1,name:"Acreedor QA",currentBalance:800,minPayment:40,apr:.12,dueDay:25,sortOrder:1}];
model.manualPayments=[{id:1,debtName:"Acreedor QA",amount:20,date:"2026-12-24",sortOrder:1}];
model.txns=[{id:1,monthId:month,week:4,section:"deuda",name:"Otra deuda QA",amount:25.03,date:"2026-12-24",accountId:1,sortOrder:1}];
model.budgetLines=[{id:1,group:"variable",name:"Café QA",monthlyAmount:25,sortOrder:1},{id:2,group:"variable",name:"Comida QA",monthlyAmount:60,sortOrder:2}];
const root=process.env.CANCEL_RENAME_ROOT||"http://127.0.0.1:4173/panel-financiero/";
const routes=[
 ["/presupuesto","budgetLines","name","Café QA","Comida QA"],
 ["/plan/presupuesto/completo","budgetLines","name","Café QA","Comida QA"],
 ["/mes/"+month,"txns","name","Otra deuda QA","Acreedor QA"],
 ["/plan/mes/"+month,"txns","name","Otra deuda QA","Acreedor QA"],
 ["/mes/"+month+"/semana/4","txns","name","Otra deuda QA","Acreedor QA"],
 ["/mes/"+month+"/dia/2026-12-24","txns","name","Otra deuda QA","Acreedor QA"],
 ["/deudas","manualPayments","debtName","Acreedor QA","Otra deuda QA"],
 ["/plan/pasivos","manualPayments","debtName","Acreedor QA","Otra deuda QA"],
];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const width of [320,390,430,1280]){
  for(const [route,table,field,original,next] of routes){
   if(width===430||width===1280){if(table!=="budgetLines"&&route!=="/mes/"+month+"/dia/2026-12-24")continue;}
   const cx=await b.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
   try{
    await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
    const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(now);let accept=false;const prompts=[],errors=[];p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>{prompts.push(d.message());return accept?d.accept():d.dismiss();});
    await p.addInitScript(({model,key,width})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));if(width===320)addEventListener("DOMContentLoaded",()=>{document.documentElement.style.fontSize="200%";});},{model,key,width});
    await p.goto(root+"#"+route);
    const cell=table==="manualPayments"?p.getByLabel("Deuda del pago suelto",{exact:true}):p.locator(`input[value="${original}"]`).first();
    await cell.waitFor();await waitForHouseholdOpen(p,key);const read=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),before=await read();
    const editor=await cell.elementHandle();await editor.fill(next);await editor.press("Enter");
    await waitForPageState(p,()=>!document.querySelector('[data-inline-draft="saving"]'));
    assert.equal(prompts.length,1,"one actual confirmation");
    const restored=table==="manualPayments"?p.getByLabel("Deuda del pago suelto",{exact:true}):p.locator(`input[value="${original}"]`).first();
    await restored.waitFor({timeout:3000});assert.equal(await restored.inputValue(),original);
    assert.equal(await restored.getAttribute("aria-invalid"),null);
    assert.equal(await restored.getAttribute("data-inline-draft"),null);
    assert.equal(await p.getByText("No guardado. cancelado",{exact:true}).count(),0);
    assert.deepEqual(await read(),before,"cancel does not write or dirty the household");
    accept=true;const editAgain=await restored.elementHandle();await editAgain.fill(next);await editAgain.press("Enter");
    await waitForPageState(p,({key,table,field,next})=>JSON.parse(localStorage.getItem(key))[table].find(r=>r.id===1)[field]===next,{key,table,field,next});
    const after=await read();assert.equal(after[table].length,before[table].length);assert.equal(after[table][0].amount??after[table][0].monthlyAmount,before[table][0].amount??before[table][0].monthlyAmount);
    assert.deepEqual(errors,[]);
    console.log("PASS deliberate cancellation returns original, no draft or false error; accept persists",width,route);
   }finally{await cx.close();}
  }
 }
}finally{await b.close();}
