import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const key="panel-financiero-model-v1",base="http://127.0.0.1:4173/panel-financiero/#";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
for(const [full,width] of [["actual",1440],["patrimonial",390]]){
 const time=new Date("2026-12-18T23:59:40-05:00"),model=seedToModel(initialData(time)),month=model.months[0];
 model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000,sortOrder:1}];
 model.txns=[{id:1,creationId:"ab".repeat(16),monthId:month.id,week:3,section:"variable",name:"Movimiento nocturno QA",date:"2026-12-18",amount:10,accountId:1,time:null,mood:null,transferGroupId:null,transferLeg:null,sortOrder:1}];
 const cx=await browser.newContext({viewport:{width,height:900},timezoneId:"America/New_York",serviceWorkers:"block",reducedMotion:"reduce"});
 await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(8000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.clock.install({time});await p.addInitScript(({model,key,full})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full}));}},{model,key,full});
 const get=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 await p.goto(base+"/mes");const row=p.locator("#mov-1");await row.waitFor();
 const amount=row.getByLabel("Monto",{exact:true});await amount.fill("12.34");
 await p.clock.runFor(30_000);const notice=p.locator(".day-notice");await notice.waitFor();
 assert.match(await notice.innerText(),/Lo que estás escribiendo sigue ahí/);
 assert.equal(await amount.inputValue(),"12.34");assert.equal((await get()).txns[0].amount,10);
 await amount.press("Enter");
 for(let i=0;i<20&&(await get()).txns[0].amount!==12.34;i++)await p.clock.runFor(100);
 assert.equal((await get()).txns[0].amount,12.34);assert.match(await notice.innerText(),/ya muestra el sábado 19/);
 const date=row.getByLabel("Fecha",{exact:true});await date.fill("2026-12-17");await date.press("Escape");
 assert.equal((await get()).txns[0].date,"2026-12-18");
 // Simulate a competing synchronized value arriving mid-edit. User rejects
 // overwrite, so the remote confirmed value survives and no draft is silently lost.
 await amount.fill("20.20");
 await p.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.txns[0].amount=13.37;localStorage.setItem(k,JSON.stringify(m));window.dispatchEvent(new Event("panel-sync-applied"));},key);
 await p.clock.runFor(200);assert.equal(await amount.inputValue(),"20.20");
 let prompted=false;p.once("dialog",async d=>{prompted=true;await d.dismiss();});await amount.press("Enter");
 assert.ok(prompted);assert.equal((await get()).txns[0].amount,13.37);assert.equal(await amount.inputValue(),"13.37");
 assert.deepEqual(errors,[]);await cx.close();console.log("PASS inline draft midnight, Escape and concurrent remote value",full,width);
}
}finally{await browser.close();}
