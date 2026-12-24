import "./browserFailureAnnotation.mjs";
import { waitForPageState } from "./browserWait.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root="http://127.0.0.1:4173/panel-financiero/",mode=process.argv[2]||"after",now=new Date(2026,11,24,12),key="panel-financiero-model-v1";
const m=seedToModel(initialData(now));m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1},{id:2,name:"Tarjeta QA",kind:"tarjeta",openingBalance:50,sortOrder:2}];
m.debts=[{id:1,name:"Acreedor QA",currentBalance:800,minPayment:40,apr:.12,dueDay:25,sortOrder:1}];m.manualPayments=[{id:1,debtName:"Acreedor QA",amount:20,date:"2026-12-24",sortOrder:1}];m.categories.push({id:500,name:"Acreedor QA",group:"variable",sortOrder:500});
m.txns=[{id:1,monthId:1,week:4,section:"deuda",name:"Otra deuda QA",amount:25,date:"2026-12-24",accountId:1,sortOrder:1},{id:2,monthId:1,week:4,section:"variable",name:"Compra QA",amount:12,date:"2026-12-24",accountId:2,sortOrder:2}];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{for(const w of mode==="before"?[390]:[320,390,430]){
 const c=await b.newContext({viewport:{width:w,height:w===320?568:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await c.newPage();await p.clock.setFixedTime(now);
 await p.addInitScript(({m,key})=>{localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));},{m,key});let accept=false;const prompts=[];p.on("dialog",d=>{prompts.push(d.message());return accept?d.accept():d.dismiss();});
 const read=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);await p.goto(root+"#/hoy");const row=p.locator("#mov-1");await row.waitFor();await row.getByRole("button",{name:/Editar Otra deuda QA/}).click();const name=row.getByRole("textbox",{name:"Categoría",exact:true});await name.fill("Acreedor QA");await name.press("Enter");await p.waitForTimeout(200);
 const renamed=(await read()).txns.find(t=>t.id===1).name;
 console.log(mode,w,renamed,prompts.length);
 if(mode==="before"){assert.equal(renamed,"Acreedor QA");assert.equal(prompts.length,0);await c.close();continue;}
 assert.equal(renamed,"Otra deuda QA","decline leaves original");assert.match(prompts[0],/pago suelto/);assert.equal(await name.inputValue(),"Otra deuda QA","cancel restores edit");assert.equal(await name.getAttribute("aria-invalid"),null,"cancel is not a failed save");
 accept=true;await name.fill("Acreedor QA");await name.press("Enter");await waitForPageState(p, k=>JSON.parse(localStorage.getItem(k)).txns.find(t=>t.id===1).name==="Acreedor QA", key, 30000);
 let after=await read();assert.equal(after.txns.length,2);assert.equal(after.txns[0].amount,25);assert.deepEqual(after.manualPayments,m.manualPayments);
 // Category select on an existing card purchase must prompt too; declining
 // restores the selected option, without moving or adding money.
 await row.getByRole("button",{name:"Listo",exact:true}).click();const card=p.locator("#mov-2");await card.getByRole("button",{name:/Editar Compra QA/}).click();const select=card.getByRole("combobox",{name:"Categoría",exact:true});accept=false;await select.selectOption("Acreedor QA");await p.waitForTimeout(200);assert.ok(prompts.length>=3);assert.equal((await read()).txns.find(t=>t.id===2).name,"Compra QA");assert.equal(await select.inputValue(),"Compra QA");
 console.log("PASS rename guarded",w,"cancel restores, confirmation only edits name, no new txn");await c.close();
}}finally{await b.close();}
