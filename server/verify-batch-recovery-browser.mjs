import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
const key="panel-financiero-model-v1",root=process.env.QA_BASE_URL||"http://127.0.0.1:4173/panel-financiero/";
const today=new Date("2026-12-22T12:00:00-05:00"), model=seedToModel(initialData(today));
const month=model.months.find(m=>m.kind==="plan"&&m.year===2026&&m.month===12);
model.txns=["A","B","C"].map((name,i)=>({id:301+i,creationId:String(i+1).repeat(32),monthId:month.id,week:3,section:"fijo",name:"QA lote "+name,amount:11+i,date:"2026-12-18",sortOrder:i+1}));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [width,daily,full,route] of [[320,"actual","actual",`/plan/mes/${month.id}`],[390,"v3","actual",`/plan/mes/${month.id}/semana/3`],[430,"actual","actual",`/plan/mes/${month.id}/dia/2026-12-18`],[1280,"actual","actual",`/mes/${month.id}`],[1440,"actual","patrimonial",`/mes/${month.id}/semana/3`]]){
  for(const action of ["Quitar","Marcar pagado"]){
   const c=await browser.newContext({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
   try {
    await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
    await c.addInitScript(({key,model,daily,full})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));}window.qaWrites=0;const orig=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return orig.call(this,k,v)}},{key,model,daily,full});
    const p=await c.newPage();p.setDefaultTimeout(12000);await p.clock.setFixedTime(today);p.on("dialog",d=>d.accept());const errors=[];p.on("pageerror",e=>errors.push(e.message));
    await p.goto(root+"#"+route);
    const box=n=>p.getByRole("checkbox",{name:"Seleccionar QA lote "+n,exact:true});
    for(const n of ["A","B","C"])await box(n).check();
    const get=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns,key);
    const w=await p.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.txns=m.txns.filter(t=>t.id!==302);localStorage.setItem(k,JSON.stringify(m));return window.qaWrites},key);
    const before=await get();
    const operation=p.getByRole("button",{name:new RegExp("^"+action+"(?:\\s|$)","i")}).first();
    await operation.click();
    await box("B").waitFor({state:"detached"});
    assert.deepEqual(await get(),before,"primer intento rechazado, no escribe");assert.equal(await p.evaluate(()=>window.qaWrites),w);
    assert.ok(await box("A").isChecked(),"A conserva selección probada");assert.ok(await box("C").isChecked(),"C conserva selección probada");
    await operation.click();
    await p.waitForFunction(({key,action})=>{const txns=JSON.parse(localStorage.getItem(key)).txns;return action==="Quitar"?txns.length===0:txns.length===2&&txns.every(t=>t.paid===1)},{key,action});
    assert.equal(await p.evaluate(()=>window.qaWrites),w+1,"reintento manual único");
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    assert.deepEqual(errors,[]);
    console.log("PASS stale lote",width,route,action,"sin escritura al rechazo; A/C seleccionados; reintento único");
   } finally {await c.close();}
  }
 }
 // The rejection must not re-select a different row that reused an ID.
 for(const [width,daily,full,route,action] of [[390,"v3","actual",`/plan/mes/${month.id}`,"Quitar"],[1440,"actual","patrimonial",`/mes/${month.id}`,"Marcar pagado"]]){
  const c=await browser.newContext({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   await c.addInitScript(({key,model,daily,full})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));}window.qaWrites=0;const orig=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return orig.call(this,k,v)}},{key,model,daily,full});
   const p=await c.newPage();p.setDefaultTimeout(12000);await p.clock.setFixedTime(today);p.on("dialog",d=>d.accept());const errors=[];p.on("pageerror",e=>errors.push(e.message));
   await p.goto(root+"#"+route);const box=n=>p.getByRole("checkbox",{name:"Seleccionar QA lote "+n,exact:true});
   for(const n of ["A","B","C"])await box(n).check();
   const get=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns,key);
   const writes=await p.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.txns=m.txns.filter(t=>t.id!==302);const reused=m.txns.find(t=>t.id===303);reused.creationId="a".repeat(32);reused.amount=99;localStorage.setItem(k,JSON.stringify(m));return window.qaWrites},key);
   const expected=await get();
   const operation=p.getByRole("button",{name:new RegExp("^"+action+"(?:\\s|$)","i")}).first();
   await operation.click();await box("B").waitFor({state:"detached"});
   assert.deepEqual(await get(),expected);assert.equal(await p.evaluate(()=>window.qaWrites),writes);
   assert.equal(await box("A").isChecked(),true);assert.equal(await box("C").isChecked(),false);
   await operation.click();
   await p.waitForFunction(({key,action})=>{const rows=JSON.parse(localStorage.getItem(key)).txns;return action==="Quitar"?rows.length===1:rows.find(t=>t.id===301)?.paid===1},{key,action});
   const after=await get();assert.deepEqual(after.find(t=>t.id===303),expected.find(t=>t.id===303));
   assert.equal(await p.evaluate(()=>window.qaWrites),writes+1);assert.deepEqual(errors,[]);
   console.log("PASS reused id left unselected on rejected batch",width,action);
  }finally{await c.close();}
 }
}finally{await browser.close();}
