import "./browserFailureAnnotation.mjs";
import { waitForPageState } from "./browserWait.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {fixture,today} from "./finance-volume-fixture.mjs";
import {performance} from "node:perf_hooks";
const root="http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1";
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const rows=Number(process.env.VOLUME_ROWS||3600),m=fixture(rows,80,200);
const cases=process.env.VOLUME_MOBILE_ONLY==="1"?[[390,844,3]]:[[390,844,3],[1280,900,2]];
try{
for(const [width,height,dpr] of cases){
 const c=await b.newContext({viewport:{width,height},deviceScaleFactor:dpr,isMobile:width<760,hasTouch:width<760,reducedMotion:"reduce",serviceWorkers:"block"});
 await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 const p=await c.newPage(), errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(45000);await p.clock.setFixedTime(today);
 const cdp=await c.newCDPSession(p);await cdp.send("Performance.enable");
 if(width<760){await cdp.send("Emulation.setCPUThrottlingRate",{rate:Number(process.env.VOLUME_CPU||4)});}
 await p.addInitScript(({m,key})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));},{m,key});
 const digest=()=>p.evaluate(k=>{const rows=JSON.parse(localStorage.getItem(k)).txns;return {count:rows.length,sum:rows.reduce((n,t)=>n+Math.round(t.amount*100),0)};},key);
 const routes=[["/hoy",".s-hoy-resumen"],["/plan/cheque",".s-cheque"],["/plan/mes",".s-mes-hero"],["/patrimonio",".cuentas-tower"],["/panorama",".pat-overview"]];
 for(const [route,selector] of routes){
   const t=performance.now();
   await p.goto(root+"#"+route);await p.locator(selector).first().waitFor({timeout:45000});
   const metrics=await p.evaluate(()=>({w:innerWidth,scroll:document.documentElement.scrollWidth,text:document.querySelector("#root").innerText.length,dom:document.querySelectorAll("*").length}));
   const ms=Math.round(performance.now()-t);
   assert.ok(metrics.text>120,route);assert.ok(metrics.scroll<=metrics.w+2,JSON.stringify({route,...metrics}));
   console.log(JSON.stringify({width,rows,route,ms,dom:metrics.dom}));
 }
 const before=await digest();assert.equal(before.count,rows);
 await p.goto(root+"#/hoy");await p.locator(".s-hoy-resumen").waitFor();
 if(width<760){const chrome=await p.evaluate(()=>{const s=getComputedStyle(document.documentElement);return {top:parseFloat(s.scrollPaddingBlockStart),bottom:parseFloat(s.scrollPaddingBlockEnd),behavior:s.scrollBehavior};});assert.ok(chrome.top>=104&&chrome.bottom>=88,"reserve sticky chrome during automatic scrolling");assert.equal(chrome.behavior,"auto");}
 const txn=p.locator('[id^="mov-"]').first();
 await txn.waitFor();const id=Number((await txn.getAttribute("id")).slice(4));
 const original=await p.evaluate(({key,id})=>JSON.parse(localStorage.getItem(key)).txns.find(t=>t.id===id).amount,{key,id});
 const t=performance.now();
 await txn.getByRole("button",{name:/Editar/}).click();
 const input=txn.getByRole("textbox",{name:"Monto",exact:true});await input.fill("123.45");await input.press("Enter");
 await waitForPageState(p, ({key,id})=>JSON.parse(localStorage.getItem(key)).txns.find(row=>row.id===id).amount===123.45, {key,id}, 45000);
 const end=await digest();assert.equal(end.count,rows);assert.equal(end.sum,before.sum-Math.round(original*100)+12345);
 console.log(JSON.stringify({width,rows,saveMs:Math.round(performance.now()-t),exact:true}));
 assert.deepEqual(errors,[]);
 await c.close();
}
}finally{await b.close();}
