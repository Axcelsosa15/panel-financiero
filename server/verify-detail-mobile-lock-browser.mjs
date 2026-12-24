import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {heavyModel} from "./verify-perf-model.mjs";
const root="http://127.0.0.1:4173/panel-financiero/",model=heavyModel(30),key="panel-financiero-model-v1";
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{for(const [w,h,daily,glass] of [[320,568,"actual",false],[390,844,"v3",true],[430,932,"v3",false]]){
 const c=await b.newContext({viewport:{width:w,height:h},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await c.newPage();const errors=[];p.on("pageerror",e=>errors.push(e.message));await p.addInitScript(({model,key,daily,glass})=>{localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));if(glass)localStorage.setItem("panel-financiero-vidrio","on");},{model,key,daily,glass});
 await p.goto(root+"#/hoy");const btn=p.locator(".s-bottom-add");await btn.waitFor();await p.evaluate(()=>scrollTo({top:430,behavior:"instant"}));await btn.tap();const sheet=p.locator(".s-sheet-quick");await sheet.waitFor();const y=await p.evaluate(()=>scrollY);const box=await sheet.boundingBox();
 assert.equal(await p.evaluate(()=>getComputedStyle(document.documentElement).overflow),"hidden");await p.mouse.move(w/2,Math.max(2,box.y/2));await p.mouse.wheel(0,300);await p.waitForTimeout(180);assert.ok(Math.abs(await p.evaluate(()=>scrollY)-y)<=1,"background scroll fixed");
 await p.locator(".s-sheet-quick").getByRole("button",{name:"Cerrar",exact:true}).tap();await sheet.waitFor({state:"detached"});assert.notEqual(await p.evaluate(()=>getComputedStyle(document.documentElement).overflow),"hidden");assert.equal(await btn.evaluate(n=>n===document.activeElement),true);
 await p.getByRole("button",{name:"Buscar en el panel"}).tap();await p.locator(".s-search").waitFor();assert.equal(await p.evaluate(()=>getComputedStyle(document.documentElement).overflow),"hidden");await p.locator(".s-search").getByRole("button",{name:"Cerrar",exact:true}).tap();await p.locator(".s-search").waitFor({state:"detached"});assert.notEqual(await p.evaluate(()=>getComputedStyle(document.documentElement).overflow),"hidden");assert.deepEqual(errors,[]);
 console.log("PASS mobile detail lock",w,daily,"background delta=0");await c.close();
}}finally{await b.close();}
