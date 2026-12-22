import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const key="panel-financiero-model-v1",base="http://127.0.0.1:4173/panel-financiero/#";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
for(const [full,width] of [["actual",1440],["patrimonial",390]]){
 const time=new Date("2026-12-18T23:59:40-05:00"),raw=initialData(time);raw.settings.windowDays=45;
 raw.debts.push({name:"QA cuota nocturna",currentBalance:950,apr:.12,minPayment:100,dueDay:25,sortOrder:1});
 const model=seedToModel(raw);
 model.debts[0].plan={repeat:true,parts:[{date:"2026-12-25",amount:100,note:""}]};
 const cx=await browser.newContext({viewport:{width,height:900},timezoneId:"America/New_York",serviceWorkers:"block",reducedMotion:"reduce"});
 await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.clock.install({time});await p.addInitScript(({model,key,full})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full}));}},{model,key,full});
 await p.goto(base+"/proximos");
 const row=p.locator("tr").filter({hasText:"QA cuota nocturna"}).first(),edit=row.locator("details").filter({hasText:"Solo esta cuota"});
 await edit.locator("summary").click();
 await edit.getByLabel("Fecha prevista 1").fill("2026-12-27");
 await edit.getByLabel("Nota",{exact:true}).fill("Borrador sin guardar");
 const before=await p.evaluate(k=>localStorage.getItem(k),key);
 await p.clock.runFor(30_000);
 const notice=p.locator(".day-notice");await notice.waitFor();
 assert.match(await notice.innerText(),/Lo que estás escribiendo sigue ahí/);
 assert.equal(await edit.getByLabel("Fecha prevista 1").inputValue(),"2026-12-27");
 assert.equal(await edit.getByLabel("Nota",{exact:true}).inputValue(),"Borrador sin guardar");
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
 await edit.getByRole("button",{name:"Guardar solo este ciclo"}).click();
 for(let i=0;i<30;i++){if(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).debts[0].plan.cycles?.["2026-12"]?.[0]?.date==="2026-12-27",key))break;await p.clock.runFor(100);}
 const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 assert.equal(after.debts[0].plan.cycles["2026-12"][0].date,"2026-12-27");
 assert.equal(after.debts[0].plan.cycles["2026-12"][0].note,"Borrador sin guardar");assert.equal(after.txns.length,0);
 assert.match(await notice.innerText(),/ya muestra el sábado 19 de diciembre/);
 assert.deepEqual(errors,[]);await cx.close();console.log("PASS installment draft survives midnight in",full,width);
}
}finally{await browser.close();}
