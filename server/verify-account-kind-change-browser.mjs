/** PF-AUDIT-093: no card balance becomes cash, or creditor link disappears,
 * from a select gesture without review. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {waitForHouseholdOpen,waitForPageState} from "./browserWait.mjs";
const root=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",now=new Date("2026-12-24T12:00:00-05:00");
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [width,full,zoom] of [[320,"actual",200],[390,"patrimonial",100],[430,"actual",100],[1280,"patrimonial",100]]){
  const m=seedToModel(initialData(now));
  m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:500,sortOrder:1},{id:2,name:"Tarjeta QA",kind:"tarjeta",openingBalance:200.01,sortOrder:2}];
  m.debts=[{id:1,name:"Acreedor QA",currentBalance:200.01,originalBalance:300,apr:.2,minPayment:20,dueDay:15,accountId:2,sortOrder:1}];
  m.txns=[{id:1,monthId:m.months[0].id,week:2,section:"variable",name:"Compra QA",amount:5.05,date:"2026-12-12",accountId:2,sortOrder:1}];
  const cx=await b.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500,reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/New_York"});
  try{
   await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   const p=await cx.newPage(),errors=[],dialogs=[];let accept=false;p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>{dialogs.push(d.message());return accept?d.accept():d.dismiss();});
   await p.clock.setFixedTime(now);p.setDefaultTimeout(8000);
   await p.addInitScript(({m,key,full,zoom})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full}));addEventListener("DOMContentLoaded",()=>{document.documentElement.style.fontSize=zoom+"%";});},{m,key,full,zoom});
   await p.goto(root+"#/cuentas");await waitForHouseholdOpen(p,key);
   const kind=p.getByLabel("Tipo de Tarjeta QA",{exact:true});await kind.waitFor();
   const read=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),before=await read();
   await kind.selectOption("banco");
   assert.match(dialogs.at(-1),/Tarjeta QA[\s\S]*dinero de cuenta[\s\S]*Acreedor QA[\s\S]*no se borra/);
   assert.equal(await kind.inputValue(),"tarjeta");assert.deepEqual(await read(),before,"cancel restores the selector and does not write");
   accept=true;await kind.selectOption("banco");
   await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)).accounts.find(a=>a.id===2).kind==="banco",key);
   const changed=await read();assert.equal(changed.debts.find(d=>d.id===1).accountId,null);assert.equal(changed.debts[0].currentBalance,200.01);
   assert.equal(changed.accounts[1].openingBalance,200.01);assert.deepEqual(changed.txns,before.txns);
   const toast=p.locator(".avisos-abajo .aviso").filter({hasText:"Se guardó el cambio de tipo"});
   await toast.waitFor();
   const undo=toast.getByRole("button",{name:/Deshacer/});await undo.waitFor();
   assert.ok((await undo.boundingBox()).height>=43.5);
   await undo.click();await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)).debts[0].accountId===2,key);
   const restored=await read();assert.deepEqual(restored.accounts,before.accounts);assert.deepEqual(restored.debts,before.debts);assert.deepEqual(restored.txns,before.txns);
   assert.equal(await kind.inputValue(),"tarjeta");
   // The inverse boundary is also explicit, not a silent conversion to debt.
   accept=false;const bank=p.getByLabel("Tipo de Banco QA",{exact:true});
   await bank.selectOption("tarjeta");
   assert.match(dialogs.at(-1),/Banco QA[\s\S]*tarjeta, no como efectivo/);
   assert.equal(await bank.inputValue(),"banco");assert.deepEqual((await read()).accounts,before.accounts);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
   console.log("PASS account kind review, cancel, exact unlink and undo",width,full,zoom);
  }finally{await cx.close();}
 }
}finally{await b.close();}
