import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const today=new Date("2026-12-22T12:00:00");
const raw=initialData(today);raw.settings.householdName="QA presupuesto";
raw.budget.push({group:"variable",name:"Comida",monthlyAmount:10,week:1,sortOrder:1});
raw.transactions.push({monthLabel:raw.months[0].label,week:1,section:"variable",name:"Comida",date:"2026-12-03",amount:90,sortOrder:1});
const model=seedToModel(raw),key="panel-financiero-model-v1",base="http://127.0.0.1:4173/panel-financiero/#";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
for(const mode of [{daily:"actual",full:"actual",embedded:false},{daily:"v3",full:"patrimonial",embedded:true}]){
 const cx=await browser.newContext({viewport:{width:768,height:900},serviceWorkers:"block"});
 await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({model,key,mode})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:mode.daily,full:mode.full}));}},{model,key,mode});
 const path=mode.embedded?"/plan/presupuesto/completo":"/presupuesto";
 await p.goto(base+path);
 if(mode.embedded){
   await p.locator(".s-budget-full").waitFor();
   await p.getByRole("navigation",{name:"Semanas del presupuesto"}).getByRole("link",{name:/Semana 1/}).click();
   await p.waitForFunction(expected=>location.hash===expected,"#"+path+"/1");
   assert.equal(await p.locator(".simple").count(),1,"remains in daily frame");
   assert.equal(await p.locator("#s-budget-variable").count(),1);
   assert.ok(await p.locator('input[list="s-budget-variable"]').first().evaluate(e=>e.list?.tagName==="DATALIST"));
 } else {
   await p.locator(".presupuesto-tower").waitFor();
   await p.getByRole("button",{name:/Semana 1/}).first().click();
   await p.waitForFunction(expected=>location.hash===expected,"#"+path+"/1");
   const worst=p.locator(".ops-cell").filter({hasText:"Lo que más se pasó"}).getByRole("link");
   await worst.waitFor();assert.equal(await worst.getAttribute("href"),"#"+path+"/1#budget-variable");
   await worst.click();await p.waitForFunction(expected=>location.hash===expected,"#"+path+"/1#budget-variable");
   assert.equal(await p.locator(".presupuesto-tower").count(),1,"retains budget page after anchor");
   assert.equal(await p.locator("#budget-variable").count(),1);
   assert.equal(await p.locator("#budget-options-variable").count(),1);
   assert.ok(await p.locator('input[list="budget-options-variable"]').first().evaluate(e=>e.list?.tagName==="DATALIST"),"autocomplete connects to its own datalist");
 }
 await p.goto(base+(mode.embedded?"/herramientas/categorias":"/categorias"));await p.locator(".categorias-tower").waitFor();
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2),"tablet categories fits viewport");
 assert.deepEqual(errors,[]);await cx.close();
}
console.log("PASS budget anchors, weekly route preservation, unique datalists, category tablet overflow");
}finally{await browser.close();}
