/** Actual binary exports from the Pages build (no Node Buffer global).
 * Read the downloaded XLSX using ExcelJS in the test runner. */
import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import ExcelJS from "exceljs";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root="http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",model=seedToModel(initialData());
const month=model.months[0];
model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:500,sortOrder:1}];
model.txns=[{id:1,monthId:month.id,week:3,section:"variable",name:"Exportación sintética QA",date:[month.year,String(month.month).padStart(2,"0"),"16"].join("-"),amount:17.25,accountId:1,sortOrder:1}];
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [full,daily,route,width] of [["actual","actual","/ajustes",1440],["patrimonial","v3","/ayuda",390],["actual","actual","/herramientas/ajustes",390],["patrimonial","v3","/herramientas/guia",1440]]){
  const cx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",acceptDownloads:true});await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();p.setDefaultTimeout(12000);const errors=[],alerts=[];p.on("pageerror",e=>errors.push(e.message));p.on("dialog",async d=>{alerts.push(d.message());await d.accept();});
  await p.addInitScript(({key,model,full,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full,daily}));}},{key,model,full,daily});
  await p.goto(root+"#"+route);const data=p.locator(".tus-datos");await data.waitFor();
  assert.equal(await p.evaluate(()=>typeof globalThis.Buffer),"undefined","browser has no Node Buffer");
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  const xlsEvent=p.waitForEvent("download",{timeout:12000});await data.getByRole("button",{name:"Descargar Excel",exact:true}).click();
  let download;try{download=await xlsEvent;}catch(e){throw Error("Excel export download failed: "+alerts.join(" | ")+": "+e.message);}
  const bytes=await fs.readFile(await download.path());assert.equal(bytes.subarray(0,2).toString(),"PK");
  const wb=new ExcelJS.Workbook();await wb.xlsx.load(bytes);assert.ok(wb.worksheets.length>=8);
  const sheet=wb.getWorksheet("Movimientos");assert.ok(sheet);let found=false;
  sheet.eachRow(row=>{if(row.getCell(5).value==="Exportación sintética QA"){found=true;assert.equal(row.getCell(7).value,17.25);assert.equal(row.getCell(12).value,"Banco QA");}});assert.ok(found);
  const jsonEvent=p.waitForEvent("download");await data.getByRole("button",{name:"Descargar JSON",exact:true}).click();
  const json=JSON.parse(await fs.readFile(await (await jsonEvent).path(),"utf8"));assert.equal(json.txns[0].amount,17.25);
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before,"exports don't change financial model");
  assert.deepEqual(alerts,[]);assert.deepEqual(errors,[]);await cx.close();console.log("PASS real XLSX and JSON downloads",full,daily,route,width,wb.worksheets.length,"worksheets");
 }
 // The same dynamic ExcelJS module must also work from the real PWA cache.
 // Assert the installed manifest itself includes Excel, independent of any
 // online visibility/prefetch of the export screen.
 const swText=await fs.readFile(new URL("../dist/sw.js",import.meta.url),"utf8");
 const manifest=JSON.parse(/const PRECACHE = (\[[^;]+\]);/.exec(swText)[1]);
 assert.ok(manifest.some(path=>/export-.*\.js$/.test(path)),"Excel must be installed before first offline visit");
 const offline=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true});
 const page=await offline.newPage(),alerts=[];page.on("dialog",async d=>{alerts.push(d.message());await d.accept();});
 await page.addInitScript(({key,model})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));},{key,model});
 await page.goto(root+"#/hoy");
 await page.waitForFunction(async()=>{
  const reg=await navigator.serviceWorker?.ready;if(!reg?.active||!navigator.serviceWorker.controller)return false;
  const name=(await caches.keys()).find(k=>k.startsWith("panel-precache-"));
  if(!name)return false;return (await (await caches.open(name)).keys()).some(r=>/export-.*\.js/.test(r.url));
 },null,{timeout:20000});
 await offline.setOffline(true);await page.reload();await page.locator(".s-hoy-resumen").waitFor();
 await page.goto(root+"#/ajustes");await page.locator(".tus-datos").waitFor();
 const ev=page.waitForEvent("download",{timeout:15000});await page.getByRole("button",{name:"Descargar Excel",exact:true}).click();
 const bytes=await fs.readFile(await (await ev).path(),"utf8");assert.equal(bytes.slice(0,2),"PK");assert.deepEqual(alerts,[]);
 await offline.close();console.log("PASS real Excel export from offline PWA precache");
}finally{await browser.close();}
