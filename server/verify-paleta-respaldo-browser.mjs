/** Real downloads with fictional data. The same keyboard action works in
 * both layouts, including offline, without altering the household. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
const root=process.env.BACKUP_SEARCH_URL||"http://127.0.0.1:4173/panel-financiero/";
const key="panel-financiero-model-v1",day=new Date(2026,11,24,12);
const model=seedToModel(initialData(day));
model.accounts=[{id:1,name:"Cuenta ficticia QA",kind:"banco",openingBalance:50,sortOrder:1}];
model.txns=[{id:1,monthId:model.months[0].id,week:4,section:"variable",name:"Compra QA",date:"2026-12-24",amount:7.25,accountId:1,sortOrder:1}];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [width,path,layout] of [[320,"/hoy","v3"],[390,"/hoy","actual"],[430,"/hoy","v3"],[320,"/herramientas/todas","v3"],[390,"/herramientas/todas","actual"],[430,"/herramientas/todas","v3"],[1280,"/panorama","actual"]]){
  const simple=path!=="/panorama",cx=await b.newContext({viewport:{width,height:900},acceptDownloads:true,reducedMotion:"reduce",hasTouch:width<760,isMobile:width<760});
  const p=await cx.newPage();await p.clock.setFixedTime(day);p.setDefaultTimeout(8000);
  const errors=[],dialogs=[],downloads=[];
  p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>{dialogs.push(d.message());return d.dismiss();});p.on("download",d=>downloads.push(d));
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  await p.addInitScript(({key,model,layout})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:layout,full:"actual"}));},{key,model,layout});
  await p.goto(root+"#"+path);await p.locator(".app-main h1").first().waitFor();
  const before=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const reminder=p.getByRole("status",{name:"Recordatorio de respaldo"});
  const diagnostic=p.locator(".s-herr-dentro-item").filter({hasText:"Respaldo descargado"});
  if(path==="/hoy") await reminder.waitFor();
  if(path==="/herramientas/todas") {
   await p.getByRole("searchbox",{name:"Buscar herramienta"}).fill("respaldo descargado");
   await diagnostic.locator(".s-pill.is-warn").waitFor();
  }
  const dialog=p.getByRole("dialog",{name:simple?"Buscar en el panel":"Salto rápido"});
  const input=dialog.getByRole("combobox",{name:simple?"Buscar una pantalla":"Buscar comando"});
  await cx.setOffline(true);
  await p.keyboard.press("Control+k");await input.fill("descargar respaldo");
  const option=dialog.getByRole("option").filter({hasText:"Descargar respaldo (JSON)"});
  await option.waitFor();assert.equal(await option.getAttribute("aria-selected"),"true");
  const box=await option.boundingBox();assert.ok(box&&box.height>=44&&box.x>=-1&&box.x+box.width<=width+1);
  await input.press("Escape");await dialog.waitFor({state:"detached"});assert.equal(downloads.length,0);
  if(path==="/herramientas/todas"&&width===320){
   // A downloaded file is not confirmation of the stored date if quota fails.
   await p.evaluate(k=>{const original=Storage.prototype.setItem;window.restoreBackupStorage=()=>{Storage.prototype.setItem=original;};Storage.prototype.setItem=function(name,value){if(name===k+".ultima-descarga")throw new DOMException("Quota","QuotaExceededError");return original.call(this,name,value);};},key);
   await p.keyboard.press("Control+k");await input.fill("descargar respaldo");
   const failedStamp=p.waitForEvent("download");await input.press("Enter");await failedStamp;
   await dialog.waitFor({state:"detached"});
   await diagnostic.locator(".s-pill.is-warn").waitFor();
   assert.equal(await p.evaluate(k=>localStorage.getItem(k+".ultima-descarga"),key),null);
   await p.evaluate(()=>{window.restoreBackupStorage();delete window.restoreBackupStorage;});
   downloads.length=0;
  }
  await p.keyboard.press("Control+k");await input.fill("descargar respaldo");
  await option.waitFor();const event=p.waitForEvent("download");await input.press("Enter");
  const download=await event;await dialog.waitFor({state:"detached"});
  assert.match(download.suggestedFilename(),/\.json$/);
  const json=JSON.parse(await readFile(await download.path(),"utf8"));
  assert.equal(typeof json.formatVersion,"number");
  for(const field of ["txns","accounts","debts","plans"])assert.deepEqual(json[field],before[field]);
  assert.equal(json.txns[0].amount,7.25);
  const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);assert.deepEqual(after,before);
  assert.equal(downloads.length,1);assert.deepEqual(errors,[]);assert.deepEqual(dialogs,[]);
  // Download from the same mounted page; no reload, fake StorageEvent, focus
  // change or visibility change should be needed to confirm the timestamp.
  if(path==="/hoy") await reminder.waitFor({state:"detached",timeout:3000});
  if(path==="/herramientas/todas") {
   await diagnostic.locator(".s-pill.is-good").waitFor({timeout:3000});
   assert.match(await diagnostic.locator(".s-pill.is-good").innerText(),/Último:/);
  }
  assert.equal(new URL(p.url()).hash,"#"+path);
  await cx.close();console.log("PASS respaldo por teclado offline",width,layout,path);
 }
}finally{await b.close();}
