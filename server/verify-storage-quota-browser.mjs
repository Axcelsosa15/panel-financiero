/** Real browser storage exhaustion. Synthetic records only; no cloud. */
import "./browserFailureAnnotation.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
const key="panel-financiero-model-v1",backupKey=key+".respaldo",root="http://127.0.0.1:4173/panel-financiero/";
const now=new Date("2026-12-22T12:00:00-05:00"),model=seedToModel(initialData(now));
for(let i=0;i<80;i++)model.txns.push({id:9000+i,monthId:model.months[0].id,week:3,section:"variable",name:"Cuota sintética "+i,date:"2026-12-18",amount:2.35,sortOrder:i+1});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [width,layout] of [[390,"patrimonial"],[1440,"actual"]]){
  const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",timezoneId:"America/New_York"});const p=await ctx.newPage();const errors=[];
  p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>d.accept());
  await ctx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  await p.clock.setFixedTime(now);
  await p.addInitScript(({key,backupKey,model,layout})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem(backupKey,"{\"label\":\"QA previous backup\",\"model\":{}}");localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:layout,daily:"actual"}));}},{key,backupKey,model,layout});
  await p.goto(root+"#/ajustes");const risk=p.locator("#zona-de-riesgo");await risk.waitFor();
  const before=await p.evaluate(({key,backupKey})=>({model:localStorage.getItem(key),backup:localStorage.getItem(backupKey)}),{key,backupKey});
  const filled=await p.evaluate(()=>{
   let lo=0,hi=12*1024*1024;while(lo+1<hi){const mid=Math.floor((lo+hi)/2);try{localStorage.setItem("QA_PADDING","x".repeat(mid));lo=mid;}catch(e){if(e.name!=="QuotaExceededError")throw e;hi=mid;}}
   localStorage.setItem("QA_PADDING","x".repeat(lo));return lo;
  });
  assert.ok(filled>1000000,"actual browser storage quota exhausted");
  await risk.getByRole("button",{name:"Borrar todos mis datos…"}).click();
  await risk.getByLabel("Escribe BORRAR TODO").fill("BORRAR TODO");
  await risk.getByRole("button",{name:"Confirmar borrado"}).click();
  await risk.getByRole("alert").filter({hasText:/almacenamiento del navegador está lleno/}).waitFor();
  assert.deepEqual(await p.evaluate(({key,backupKey})=>({model:localStorage.getItem(key),backup:localStorage.getItem(backupKey)}),{key,backupKey}),before,"full real quota preserves live model and previous backup");
  await p.evaluate(()=>localStorage.removeItem("QA_PADDING"));
  await risk.getByRole("button",{name:"Confirmar borrado"}).click();await risk.getByText("Hogar reiniciado.",{exact:false}).waitFor();
  assert.equal(await p.evaluate(key=>JSON.parse(localStorage.getItem(key)).txns.length,key),0);
  await p.goto(root+"#/ayuda");await p.locator(".backup-notice").getByRole("button",{name:"Deshacer",exact:true}).click();
  await p.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).txns.length===80,key);
  assert.deepEqual(await p.evaluate(key=>JSON.parse(localStorage.getItem(key)).txns.map(t=>[t.id,t.name,t.amount]),key),model.txns.map(t=>[t.id,t.name,t.amount]));
  assert.deepEqual(errors,[]);
  console.log("PASS",width,layout,"real quota chars",filled,"live+previous backup unchanged; after freeing space reset and 80-row recovery work");
  await ctx.close();
 }
}finally{await browser.close();}
