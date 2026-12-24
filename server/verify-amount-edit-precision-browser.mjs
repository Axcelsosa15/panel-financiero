import "./browserFailureAnnotation.mjs";
import { waitForPageState } from "./browserWait.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root="http://127.0.0.1:4173/panel-financiero/",mode=process.argv[2]||"after",now=new Date(2026,11,24,12),key="panel-financiero-model-v1";
const m=seedToModel(initialData(now));
m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1}];
m.txns=[{id:1,monthId:1,week:4,section:"variable",name:"Compra QA",amount:25,date:"2026-12-24",accountId:1,sortOrder:1}];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{for(const w of mode==="before"?[390]:[320,390,430]){
 const c=await b.newContext({viewport:{width:w,height:w===320?568:844},deviceScaleFactor:w===320?2:3,isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 const p=await c.newPage();await p.clock.setFixedTime(now);
 await p.addInitScript(({m,key})=>{localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));},{m,key});
 const read=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 await p.goto(root+"#/hoy");const row=p.locator("#mov-1");await row.waitFor();
 await row.getByRole("button",{name:/Editar Compra QA/}).click();
 const amount=row.getByRole("textbox",{name:"Monto",exact:true});
 await amount.fill("1.250");await amount.press("Enter");await p.waitForTimeout(200);
 const stored=(await read()).txns[0].amount;
 console.log(mode,w,stored,await amount.getAttribute("aria-invalid"));
 if(mode==="before"){assert.equal(stored,1.25);await c.close();continue;}
 assert.equal(stored,25);assert.equal(await amount.getAttribute("aria-invalid"),"true");
 assert.equal(await amount.inputValue(),"1.250");assert.match(await row.innerText(),/sin punto de miles: 1250/);
 if(w===390&&process.env.PRECISION_EVIDENCE){await row.scrollIntoViewIfNeeded();await p.screenshot({path:process.env.PRECISION_EVIDENCE,scale:"device"});}
 await amount.fill("1250.50");await amount.press("Enter");
 await waitForPageState(p, k=>JSON.parse(localStorage.getItem(k)).txns[0].amount===1250.5, key, 30000);
 assert.equal((await read()).txns.length,1);assert.equal(await amount.getAttribute("aria-invalid"),null);
 console.log("PASS amount exact, corrected draft, no duplicate",w);
 await p.goto(root+"#/panorama");await p.locator(".quick-add-header").click();
 const fab=p.getByRole("dialog",{name:"Captura rápida"});await fab.waitFor();
 const fabAmount=fab.getByRole("textbox",{name:"Monto",exact:true});
 await fabAmount.fill("1.250");assert.equal(await fabAmount.getAttribute("aria-invalid"),"true");
 await fab.getByRole("button",{name:"Guardar",exact:true}).click();assert.equal((await read()).txns.length,1);
 await fabAmount.fill("1,250.50");assert.equal(await fabAmount.getAttribute("aria-invalid"),null);
 await fab.getByRole("button",{name:"Guardar",exact:true}).click();
 await waitForPageState(p, k=>JSON.parse(localStorage.getItem(k)).txns.length===2, key, 30000);
 assert.equal((await read()).txns.at(-1).amount,1250.5);
 console.log("PASS full-panel capture with comma",w);await c.close();
 }}finally{await b.close();}
