import "./browserFailureAnnotation.mjs";
import {waitForHouseholdOpen} from "./browserWait.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const now=new Date("2026-12-24T12:00:00-05:00"),model=seedToModel(initialData(now)),key="panel-financiero-model-v1";
const month=model.months[0].id;
model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:500,sortOrder:1},{id:2,name:"Efectivo QA",kind:"efectivo",openingBalance:100,sortOrder:2}];
const leg=(id,group,side,account,amount,date="2026-12-24")=>({id,monthId:month,week:4,section:"transferencia",name:"Transferencia QA",date,amount,accountId:account,transferGroupId:group,transferLeg:side,sortOrder:id});
model.txns=[leg(11,1,"out",1,20.03),leg(12,1,"in",2,20.03),leg(21,2,"out",1,9.01),leg(22,2,"in",2,9.01),leg(23,2,"out",1,1.01),leg(31,3,"out",1,50.01,"2026-12-25"),leg(32,3,"in",2,50.01,"2026-12-25"),{id:41,monthId:month,week:4,section:"variable",name:"Café QA",date:"2026-12-24",amount:5.02,sortOrder:41}];
const root=process.env.DAY_TRANSFER_ROOT||"http://127.0.0.1:4173/panel-financiero/";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const width of [320,390,430,1280]){
  const cx=await browser.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  try{
   await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(now);const errors=[];p.on("pageerror",e=>errors.push(e.message));
   await p.addInitScript(({model,key,width})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));if(width===320)addEventListener("DOMContentLoaded",()=>{document.documentElement.style.fontSize="200%";});},{model,key,width});
   await p.goto(root+"#/mes/"+month+"/dia/2026-12-24");
   const overview=p.locator(".dia-tower"),chip=overview.getByRole("button",{name:"Transferencias",exact:true});
   await chip.waitFor();await waitForHouseholdOpen(p,key);const before=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   const gastos=overview.locator(".ops-cell").filter({has:p.getByText("Gastos",{exact:true})});assert.match(await gastos.innerText(),/\$5\.02/);
   await chip.click();
   const list=overview.getByRole("region",{name:"Transferencias del día"});
   await list.waitFor({timeout:3000});
   assert.equal(await list.locator("[data-day-transfer=confirmed]").count(),1,"one pair, not two copies");
   assert.match(await list.locator("[data-day-transfer=confirmed]").innerText(),/Banco QA.*Efectivo QA.*\$20\.03/s);
   assert.equal(await list.locator("[data-day-transfer=uncertain]").count(),1,"three ambiguous raw legs never become a confirmed amount");
   assert.doesNotMatch(await list.innerText(),/\$9\.01|\$50\.01/);
   assert.doesNotMatch(await overview.innerText(),/Sin coincidencias|Día vacío/);
   assert.match(await gastos.innerText(),/\$5\.02/);
   const summary=list.locator("summary").first();assert.ok((await summary.boundingBox()).height>=44);await summary.click();
   assert.equal(await list.getByRole("link",{name:"Movimiento original"}).getAttribute("href"),"#/mes/"+month+"#mov-11");
   if(width===390&&process.env.PF_EVIDENCE_DIR)await list.screenshot({path:process.env.PF_EVIDENCE_DIR+"/day-transfer-after-390.png"});
   await summary.click();assert.equal(await summary.locator("..").getAttribute("open"),null);
   const query=overview.getByRole("searchbox",{name:"Buscar movimientos"});await query.fill("20.03");
   assert.equal(await list.locator("[data-day-transfer=confirmed]").count(),1);assert.equal(await list.locator("[data-day-transfer=uncertain]").count(),0);
   await query.fill("");
   const all=overview.getByRole("button",{name:"Todas",exact:true});await all.click();
   assert.equal(await list.locator("[data-day-transfer=confirmed]").count(),1);
   await p.goto(root+"#/mes/"+month+"/dia/2026-12-25");await chip.waitFor();await chip.click();
   assert.match(await list.innerText(),/\$50\.01/);assert.doesNotMatch(await overview.innerText(),/Día vacío/);
   assert.equal(await list.locator("[data-day-transfer=confirmed]").count(),1);
   assert.deepEqual((await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key)).txns,before.txns);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
   console.log("PASS day transfer filter once per pair, exact evidence, provisional and read-only totals",width);
  }finally{await cx.close();}
 }
}finally{await browser.close();}
