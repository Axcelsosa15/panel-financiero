import {waitForPageState} from "./browserWait.mjs";
/** Actual static PWA upgrade/rollback across two local build directories.
 * No external deployment, service, or user data. Requires QA_OLD_DIST and
 * QA_NEW_DIST, both Vite Pages builds with the same /panel-financiero/ base. */
import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const oldDir=path.resolve(process.env.QA_OLD_DIST||""),newDir=path.resolve(process.env.QA_NEW_DIST||"");
assert.ok(process.env.QA_OLD_DIST&&process.env.QA_NEW_DIST&&oldDir!==newDir,"Provide two distinct local Pages build directories.");
const htmls=await Promise.all([fs.readFile(path.join(oldDir,"index.html"),"utf8"),fs.readFile(path.join(newDir,"index.html"),"utf8")]);
const asset=html=>html.match(/assets\/index-[^"\s>]+\.js/)?.[0];
const oldAsset=asset(htmls[0]),newAsset=asset(htmls[1]);assert.ok(oldAsset&&newAsset&&oldAsset!==newAsset,"different immutable builds");
await Promise.all([fs.access(path.join(oldDir,"sw.js")),fs.access(path.join(newDir,"sw.js"))]);
let active=oldDir;
const mime={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".woff2":"font/woff2",".png":"image/png",".svg":"image/svg+xml",".webmanifest":"application/manifest+json",".json":"application/json"};
const server=http.createServer(async(req,res)=>{
 try{
  const pathname=decodeURIComponent(new URL(req.url,"http://localhost").pathname);
  if(!pathname.startsWith("/panel-financiero/")){res.writeHead(404);res.end();return;}
  const relative=pathname.slice("/panel-financiero/".length)||"index.html",dir=active,file=path.resolve(dir,relative);
  if(!file.startsWith(dir+path.sep)){res.writeHead(404);res.end();return;}
  const bytes=await fs.readFile(file);
  res.writeHead(200,{"Content-Type":mime[path.extname(file)]||"application/octet-stream","Cache-Control":relative.startsWith("assets/")?"public,max-age=31536000,immutable":"no-store"});
  res.end(bytes);
 }catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));const root="http://127.0.0.1:"+server.address().port+"/panel-financiero/";
const model=seedToModel(initialData()),month=model.months[0],key="panel-financiero-model-v1",uiKey="panel-financiero-ui-prefs-v1";
const date=[month.year,String(month.month).padStart(2,"0"),"16"].join("-");
model.accounts=[{id:1,name:"Cuenta QA",kind:"banco",openingBalance:1000,sortOrder:1}];
model.txns=[{id:1,name:"Gasto upgrade QA",monthId:month.id,week:3,section:"variable",amount:10,date,accountId:1,sortOrder:1}];
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 const cx=await browser.newContext({viewport:{width:1440,height:900},timezoneId:"America/New_York",reducedMotion:"reduce"});
 await cx.route("**/*",route=>new URL(route.request().url()).origin===new URL(root).origin?route.continue():route.abort());
 await cx.addInitScript(({key,uiKey,model})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem(uiKey,JSON.stringify({density:"compact",paletteId:"ocean",workspaceWidth:"fluid",navWidth:232}));}},{key,uiKey,model});
 const p=await cx.newPage(),errors=[];p.setDefaultTimeout(20000);p.on("pageerror",e=>errors.push(e.message));
 const fingerprint=page=>page.evaluate(()=>[...document.querySelectorAll("script[src]")].map(e=>e.src).find(s=>/\/assets\/index-/.test(s)));
 async function poll(fn,label,limit=200){
  for(let i=0;i<limit;i++){try{if(await fn())return;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
  throw Error("Timeout "+label);
 }
 const ready=page=>poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker?.getRegistration())?.active&&navigator.serviceWorker.controller)),"service worker");
 const read=()=>p.evaluate(k=>localStorage.getItem(k),key);
 const preference=()=>p.evaluate(k=>localStorage.getItem(k),uiKey);
 const layoutPreference=()=>p.evaluate(()=>localStorage.getItem("panel-financiero-layout-prefs-v1"));
 await p.goto(root+"#/mes");await p.locator("h1").first().waitFor();await ready(p);assert.ok((await fingerprint(p)).includes(oldAsset));
 const row=p.locator(".txn").filter({has:p.locator('input[value="Gasto upgrade QA"]')}).first(),amount=row.getByLabel("Monto",{exact:true});
 await amount.fill("19.75");await amount.press("Enter");await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)).txns[0].amount===19.75,key);
 const saved=await read(),prefs=await preference();
 assert.equal(await p.locator(".wrap.patrimonial").count(),0,"A opens its original default before choosing another layout");
 const oldTab=await cx.newPage();oldTab.on("pageerror",e=>errors.push(e.message));await oldTab.goto(root+"#/mes");await oldTab.locator("h1").first().waitFor();assert.ok((await fingerprint(oldTab)).includes(oldAsset));
 await p.goto(root+"#/ajustes");await p.getByRole("heading",{name:"Actualizaciones",exact:true}).waitFor();
 const oldHasPatrimonial=await p.getByRole("group",{name:"Diseño del Panel completo"}).getByRole("button",{name:"Patrimonial",exact:true}).count()===1;
 console.log("QA rollback layout capability A",oldHasPatrimonial);
 async function switchBuild(dir,expected){
  await p.goto(root+"#/ajustes");await p.getByRole("heading",{name:"Actualizaciones",exact:true}).waitFor();
  active=dir;await p.getByRole("button",{name:"Buscar actualizaciones",exact:true}).click();
  await poll(async()=>String(await fingerprint(p)).includes(expected),"new build "+expected,300);
  await p.getByRole("heading",{name:"Actualizaciones",exact:true}).waitFor();
  await ready(p);
  await poll(()=>p.evaluate(async expected=>{
    const meta=await caches.open("panel-shell-meta"),response=await meta.match("current");
    if(!response)return false;
    const cache=await caches.open(await response.text());
    return Boolean(await cache.match(new URL(expected,location.href)));
  },expected),"precache matches "+expected,250);
  assert.equal(await read(),saved,"upgrade/rollback must preserve the confirmed financial model");
  assert.equal(await preference(),prefs,"Actual saved preferences preserved");
  console.log("PASS real service worker switch",expected,"stored bytes",saved.length);
 }
 // First release: preserve the old design/default, then allow a deliberate choice.
 await switchBuild(newDir,newAsset);
 assert.equal(await p.locator(".wrap.patrimonial").count(),0,"no forced layout change on upgrade");
 await p.getByRole("group",{name:"Diseño del Panel completo"}).getByRole("button",{name:"Patrimonial",exact:true}).click();
 await p.locator(".wrap.patrimonial").waitFor();assert.equal(await read(),saved);assert.equal(await preference(),prefs);
 const chosenLayout=await layoutPreference();assert.equal(JSON.parse(chosenLayout).full,"patrimonial","B saves explicit per-device selection");
 // An already open old tab keeps its assets/render while the worker changes.
 assert.ok((await fingerprint(oldTab)).includes(oldAsset));await oldTab.locator("h1").first().waitFor();await oldTab.close();
 // Actual rollback of the served bundle, not a mocked fingerprint.
 await switchBuild(oldDir,oldAsset);
 // A may already support Patrimonial in a current production-to-candidate
 // upgrade. The original pre-feature A must keep its original layout, but
 // a capable A must honor the explicit preference chosen in B.
 assert.equal(await p.locator(".wrap.patrimonial").count(),oldHasPatrimonial?1:0,"rollback renders the explicitly selected layout iff A supports it");
 assert.equal(await layoutPreference(),chosenLayout,"rollback retains the selected layout for a later re-upgrade");
 // A later re-upgrade restores explicitly saved new-layout preference.
 await switchBuild(newDir,newAsset);
 await p.locator(".wrap.patrimonial").waitFor();assert.equal(await layoutPreference(),chosenLayout);
 await cx.setOffline(true);await p.goto(root+"#/cheque");
 await p.getByRole("heading",{name:"Cheque",exact:true,level:1}).waitFor();
 await p.reload();await p.locator(".wrap.patrimonial").waitFor();
 await p.getByRole("heading",{name:"Cheque",exact:true,level:1}).waitFor();
 await p.goto(root+"#/mes");await p.locator("#mov-1").waitFor();
 assert.equal(await p.locator("#mov-1").getByLabel("Monto",{exact:true}).inputValue(),"19.75");
 assert.equal(await read(),saved);assert.deepEqual(errors,[]);
 await cx.close();console.log("PASS real two-build upgrade, rollback, re-upgrade, old tab, offline, financial model and independent presentation retained");
}finally{await browser.close();server.closeAllConnections?.();await new Promise(resolve=>server.close(resolve));}
