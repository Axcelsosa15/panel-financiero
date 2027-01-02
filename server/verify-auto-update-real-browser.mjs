/** Real two-build upgrade with a live service worker and a pending cloud write.
 * Run with UPDATE_BUILD_A and UPDATE_BUILD_B pointing to separately compiled Pages dist trees.
 * The HTTP server and Supabase stub are local/test-only. No deployed data is used.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import * as playwright from "playwright";
import { puenteSupabase, usaWebKit } from "./webkitQA.mjs";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { compute } from "./finance.js";
import { assetsFromHtml, fingerprint } from "../src/appUpdate.js";

const args = [process.env.UPDATE_BUILD_A, process.env.UPDATE_BUILD_B];
assert.ok(args.every(Boolean), "Supply two real builds via UPDATE_BUILD_A / UPDATE_BUILD_B");
const dirs = args.map(p => resolve(p));
const prefix = "/panel-financiero/", key = "panel-financiero-model-v1";
const htmls = await Promise.all(dirs.map(p=>readFile(resolve(p,"index.html"),"utf8")));
const fingerprints = htmls.map(html=>fingerprint(assetsFromHtml(html)));
assert.ok(fingerprints.every(Boolean) && fingerprints[0] !== fingerprints[1], "Two distinct asset fingerprints required, not a fake version response");
const workers = await Promise.all(dirs.map(p=>readFile(resolve(p,"sw.js"),"utf8")));
const caches = workers.map(sw=>sw.match(/panel-precache-[a-f0-9]+/)?.[0]);
assert.ok(caches.every(Boolean) && caches[0] !== caches[1], "Two real versioned precaches required");
const reuseMode=process.env.QA_REUSE_PRECACHE==="1";
const manifests=workers.map(sw=>JSON.parse(/const PRECACHE = (\[[^;]+\]);/.exec(sw)[1]));
// The pinned Dec 26 upgrade baseline imports route modules eagerly; its
// manifest has no individual route bundles. A current baseline may have
// the deferred scheduler and must settle real callbacks before losing network.
// Derive this from the actual compiled assets, never from a timeout.
const routeBundles=manifest=>manifest.filter(file=>/\/assets\/(?:Resumen|Detalle|Mes|Semana|Dia|Deudas|Paycheck|Presupuesto|Categorias|Proximos|Ajustes|CentroAvisos)-[^/]+\.js$/.test(file));
const aDeferred=routeBundles(manifests[0]).length>0;
assert.ok(routeBundles(manifests[1]).length>0,"candidate B must have deferred route bundles");
console.log("QA compiled A deferred route bundles",routeBundles(manifests[0]).length);

const immutable=path=>path.includes("/assets/")&&/-[A-Za-z0-9_-]{8,}\.[A-Za-z0-9]+$/.test(path);
const common=manifests[0].filter(file=>manifests[1].includes(file)&&immutable(file)).map(file=>prefix+file.replace(/^\.\//,""));
const newAssets=manifests[1].filter(file=>!manifests[0].includes(file)&&immutable(file)).map(file=>prefix+file.replace(/^\.\//,""));
if(reuseMode)assert.ok(common.length&&newAssets.length,"two builds must have both reusable and changed hashes");
const bRequests=new Map();
let published=0, sinRed=false;
const types={".js":"application/javascript",".css":"text/css",".html":"text/html",".json":"application/json",".webmanifest":"application/manifest+json",".svg":"image/svg+xml",".png":"image/png",".woff2":"font/woff2"};
const server=createServer(async (req,res)=>{
 if(sinRed){req.socket.destroy();return;}
 try{
  const u=new URL(req.url,"http://localhost"), pathname=decodeURIComponent(u.pathname);
  if(!pathname.startsWith(prefix)){res.writeHead(404).end();return;}
  const path=resolve(dirs[published],pathname.slice(prefix.length)||"index.html");
  if(!path.startsWith(dirs[published]+sep)||!(await stat(path)).isFile()){res.writeHead(404).end();return;}
  if(published===1&&immutable(pathname))bRequests.set(pathname,(bRequests.get(pathname)||0)+1);
  res.writeHead(200,{"Content-Type":types[extname(path)]||"application/octet-stream","Cache-Control":reuseMode&&immutable(pathname)?"public, max-age=31536000, immutable":"no-store"});res.end(await readFile(path));
 }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const port=server.address().port;
// .localhost is resolved to loopback and is a trustworthy origin for real SW.
// It also exercises AutoUpdate's production host path, unlike exact localhost.
const origin=`http://pfinance-qa.localhost:${port}`, root=origin+prefix, fake="https://fake-proyecto.supabase.co";
const id="00000000-0000-0000-0000-0000000000aa", user={id,aud:"authenticated",role:"authenticated",email:"axcel@ejemplo.com",app_metadata:{},user_metadata:{},created_at:"2026-12-01T00:00:00Z"};
const day=new Date(2026,11,16,12), model=seedToModel(initialData(day));
model.months=[{id:1,year:2026,month:12,label:"Dic-2026",kind:"plan",sortOrder:1}];
model.accounts=[{id:1,name:"Débito QA",kind:"banco",openingBalance:50,sortOrder:1}];model.txns=[];model.debts=[];model.budgetLines=[];
let remote=null, allowCommit=true, rejected=0, applied=0;const revisions=new Map();
const headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET,POST,PATCH,PUT,OPTIONS","access-control-expose-headers":"*","content-type":"application/json"};
const json=(route,status,body)=>route.fulfill({status,headers,body:body==null?"":JSON.stringify(body)});
async function supabase(route){
 if(sinRed)return route.abort();
 const req=route.request(),u=new URL(req.url()),method=req.method(),body=()=>JSON.parse(req.postData()||"{}");
 if(method==="OPTIONS")return json(route,200,null);
 if(u.pathname==="/auth/v1/token")return json(route,200,{access_token:"token-falso",token_type:"bearer",expires_in:31536000,expires_at:4102444800,refresh_token:"refresco-qa",user});
 if(u.pathname==="/auth/v1/user")return json(route,200,user);
 if(u.pathname==="/rest/v1/rpc/panel_commit"&&method==="POST"){
  const b=body(),rev=remote?.rev??0;if(!allowCommit){rejected++;return json(route,503,{message:"QA nube no disponible"});}
  if(b.p_expected_rev!==rev)return json(route,200,{applied:false,revision:remote?.rev??null,updatedAt:remote?.updated_at??null});
  remote={user_id:id,model:structuredClone(b.p_model),rev:rev+1,device:b.p_device,updated_at:new Date().toISOString()};revisions.set(remote.rev,structuredClone(remote.model));applied++;
  return json(route,200,{applied:true,revision:remote.rev,updatedAt:remote.updated_at});
 }
 if(u.pathname==="/rest/v1/panel_state"&&method==="GET"){
  if((req.headers().accept||"").includes("vnd.pgrst.object"))return remote?json(route,200,remote):json(route,406,{code:"PGRST116",message:"zero rows"});
  return json(route,200,remote?[remote]:[]);
 }
 if(u.pathname==="/rest/v1/panel_revisions"&&method==="GET"){
  const version=revisions.get(Number(u.searchParams.get("revision")?.slice(3)));return json(route,200,version?[{model:version}]:[]);
 }
 if(u.pathname==="/rest/v1/panel_errors"&&method==="POST")return json(route,201,null);
 return json(route,404,{message:`QA unsupported ${method} ${u.pathname}`});
}
// QA_ENGINE=webkit corre lo mismo con el motor de Safari (iphone-webkit.yml).
const browser=usaWebKit
 ?await playwright.webkit.launch({headless:true})
 :await playwright.chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined,args:["--no-proxy-server"]});
// En WebKit, setOffline rompe la recarga antes de llegar a la copia guardada: ahí se cae el servidor de verdad.
async function sinInternet(cx,si){if(!usaWebKit)return cx.setOffline(si);sinRed=si;}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(fn,why,timeout=30000){const limit=Date.now()+timeout;for(;;){try{if(await fn())return;}catch{/* The page may be between navigations while the real worker activates. */}if(Date.now()>limit)throw Error(why);await sleep(100);}}
const storage=p=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)||"null"),key);
const pending=p=>p.evaluate(k=>JSON.parse(localStorage.getItem(k+".sync")||"{}"),key);
// Solo los archivos de entrada de A o B (los de su index.html). La app precarga
// en segundo plano las pestañas diferidas (#710) y Vite añade sus <link>: si se
// contaran, la huella dependería de cuándo termina esa precarga (carrera).
const entryAssets=[...new Set(htmls.flatMap(html=>assetsFromHtml(html)))];
const fingerprintPage=p=>p.evaluate(entries=>[...new Set([...document.querySelectorAll("script[src],link[href]")].map(el=>(el.getAttribute("src")||el.getAttribute("href")||"").match(/assets\/[^"'\s>?#]+\.(?:js|css)/)?.[0]).filter(asset=>asset&&entries.includes(asset)))].sort().join("|"),entryAssets);
function checkExpense(household){assert.equal(household.txns.length,1);assert.equal(household.txns[0].amount,7.25);assert.equal(household.txns[0].accountId,1);assert.equal(compute(household,day).accounts.rows[0].balanceToday,42.75);}
try{
 {
 // Volver después de una publicación: la navegación ya trae la página nueva y
 // solo su copia sin internet queda en espera. Se activa sin recargar Hoy.
 published=0;remote=null;
 const cx=await browser.newContext({viewport:{width:390,height:844},timezoneId:"America/New_York",serviceWorkers:"allow"});
 await cx.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 const controls=(p,cache)=>p.evaluate(async cache=>{const r=await navigator.serviceWorker.getRegistration();return !!navigator.serviceWorker.controller&&r.active===navigator.serviceWorker.controller&&!r.waiting&&!r.installing&&(await (await (await caches.open("panel-shell-meta")).match("current"))?.text())===cache;},cache);
 const seed=await cx.newPage();await seed.goto(root+"#/hoy");await until(()=>controls(seed,caches[0]),"worker A never controlled a first visit");await seed.close();
 published=1;const p=await cx.newPage();let navs=0;p.on("request",req=>{if(req.isNavigationRequest()&&req.url().startsWith(root))navs++;});
 await p.goto(root+"#/hoy");assert.equal(await fingerprintPage(p),fingerprints[1],"the return visit already runs B");
 await p.evaluate(()=>{window.__misma=true;});
 await until(()=>controls(p,caches[1]),"worker B never took over a page that already runs B");
 await sleep(3000);
 assert.equal(navs,1,"a page that already runs the published version must not reload itself");
 assert.equal(await p.evaluate(()=>window.__misma),true);
 await sinInternet(cx,true);await p.reload();await p.getByRole("button",{name:/Gasto rápido/}).first().waitFor();assert.equal(await fingerprintPage(p),fingerprints[1]);
 await cx.close();console.log("PASS return visit after a publish: B takes over without reloading Hoy");
 }
 for(const width of [320,390,430]){
 published=0;sinRed=false;remote=null;allowCommit=true;rejected=0;applied=0;revisions.clear();bRequests.clear();
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:"reduce",timezoneId:"America/New_York",serviceWorkers:"allow"});
 await cx.route("**/*",route=>{const u=new URL(route.request().url());if(u.origin===fake)return supabase(route);if(u.origin===origin)return route.continue();return route.abort();});
 if(usaWebKit)await puenteSupabase(cx,fake,supabase);
 const p=await cx.newPage();p.setDefaultTimeout(15000);await p.clock.setFixedTime(day);
 const errors=[],assetFailures=[];let navigations=0;
 p.on("pageerror",e=>errors.push(String(e)));p.on("request",req=>{if(req.isNavigationRequest()&&req.url().startsWith(root))navigations++;});
 // Archivos en camino: la app adelanta las pestañas en ratos libres (paginasDiferidas.js).
 const enCamino=new Set();const llego=req=>{enCamino.delete(req);};
 p.on("request",req=>{if(req.url().includes("/assets/"))enCamino.add(req);});p.on("requestfinished",llego);
 p.on("requestfailed",req=>{llego(req);if(req.url().includes("/assets/"))assetFailures.push(`${req.url()} · ${req.failure()?.errorText} · navegación ${navigations}${sinRed?" · sin red":""}`);});
 // Observe (do not drive or replace) the actual background preload queue.
 // paginasDiferidas schedules one async callback at a time, either idle
 // callback with timeout 2000 or the browser's native 60ms timer fallback.
 // A quiet network gap is not positive evidence that no callback is queued.
 await p.addInitScript(()=>{
  const monitor={queued:0,running:0,completed:0,rejected:0};
  Object.defineProperty(window,"__qaDeferredPreload",{value:monitor});
  const observe=callback=>{
   monitor.queued++;
   return function(...args){
    monitor.queued--;monitor.running++;
    const finish=error=>{monitor.running--;monitor.completed++;if(error)monitor.rejected++;};
    let result;
    try{result=callback.apply(this,args);}catch(error){finish(true);throw error;}
    if(result&&typeof result.then==="function")result.then(()=>finish(false),()=>finish(true));
    else finish(false);
    return result;
   };
  };
  if(typeof window.requestIdleCallback==="function"){
   const native=window.requestIdleCallback.bind(window);
   window.requestIdleCallback=(callback,options)=>native(options?.timeout===2000?observe(callback):callback,options);
  }else{
   const native=window.setTimeout.bind(window);
   window.setTimeout=(callback,delay,...args)=>native(typeof callback==="function"&&delay===60?observe(callback):callback,delay,...args);
  }
 });
 await p.addInitScript(({key,model,fake})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem(key+".supabase",JSON.stringify({url:fake,key:"clave-anon-de-prueba-0123456789"}));},{key,model,fake});
 await p.goto(root+"#/mas");assert.equal(await p.evaluate(()=>isSecureContext),true,"real SW requires secure test origin");
 const form=p.getByRole("form",{name:"Entrar"});await form.getByLabel("Correo").fill(user.email);await form.getByLabel("Contraseña").fill("clave-de-prueba");await form.getByRole("button",{name:"Entrar"}).click();
 await p.locator(".s-sync").getByRole("heading",{name:"Sincronizar móvil y computadora"}).waitFor();
 await until(async()=>remote?.rev>=1&&(await pending(p)).dirty===false,"initial sync not confirmed");
 await until(()=>p.evaluate(async cache=>!!navigator.serviceWorker.controller&&(await caches.keys()).includes(cache),caches[0]),"worker A never controlled");
 assert.equal(await fingerprintPage(p),fingerprints[0]);
 // Establish that the actual old build's lazy preload has completed before
 // deliberately cutting the network. Otherwise the test itself can abort
 // an A-only lazy import, incorrectly attributing that failure to B.
 // Keep the strict zero failed asset assertion for the complete journey.
 let quietA=Date.now(),preloadA;
 try{await until(async()=>{
   preloadA=await p.evaluate(()=>({...window.__qaDeferredPreload}));
   const settled=preloadA.queued===0&&preloadA.running===0&&(aDeferred?preloadA.completed>0:preloadA.completed===0);
   if(enCamino.size||!settled)quietA=Date.now();
   return settled&&Date.now()-quietA>=500;
 },"old tab preload never settled");}
 catch(error){console.log("QA A preload state",preloadA,{aDeferred,assetsInFlight:enCamino.size});throw error;}
 assert.equal(preloadA.rejected,0,"old build deferred callback did not reject");
 console.log("PASS A deferred queue settled before offline",width,preloadA);
 // Leave a genuinely unsynced $7.25 expense while offline with A active.
 await sinInternet(cx,true);await p.goto(root+"#/hoy");await p.getByRole("button",{name:/Gasto rápido/}).first().click();
 const sheet=p.getByRole("dialog",{name:"Gasto rápido"});await sheet.getByLabel(/Monto/).fill("7.25");await sheet.getByLabel("Cuenta",{exact:true}).selectOption("1");await sheet.getByRole("button",{name:"Guardar gasto"}).click();await sheet.waitFor({state:"detached"});
 checkExpense(await storage(p));assert.equal((await pending(p)).dirty,true);assert.equal(remote.model.txns.length,0);
 allowCommit=false;published=1;await sinInternet(cx,false);
 // Focus after the real recheck interval; no manual update or synthetic HTML.
 await p.clock.setFixedTime(new Date(day.getTime()+120000));await p.evaluate(()=>window.dispatchEvent(new Event("focus")));
 const baselineNav=navigations;
 await until(async()=>await fingerprintPage(p)===fingerprints[1],"automatic update failed to load build B",45000);
 await until(()=>p.evaluate(async cache=>{
  const registration=await navigator.serviceWorker.ready;
  return !!navigator.serviceWorker.controller&&registration.active===navigator.serviceWorker.controller&&!registration.waiting&&(await caches.keys()).includes(cache);
 },caches[1]),"worker B never controlled",30000);
 // A delayed reload or further sync retry must not duplicate or erase the expense.
 await p.getByRole("button",{name:/Gasto rápido/}).first().waitFor();checkExpense(await storage(p));assert.equal((await pending(p)).dirty,true);assert.equal(remote.model.txns.length,0);assert.ok(rejected>0,"mock should reject at least one pending upload");
 assert.equal(navigations,baselineNav+1,"automatic upgrade reloads once");
 // Prove that B's new hashed assets really work from the upgraded worker cache,
 // not merely in one online navigation after its installation.
 // Recargar a mitad de esa precarga la corta, y el corte contaría como un archivo roto.
 // Wait for the actual scheduled/running callbacks to complete or stop
 // naturally, not for all possible lazy routes. Keep the original quiet
 // network window and fail if there is an abnormal callback rejection.
 let quieta=Date.now();let preloadState;
 try{await until(async()=>{
  preloadState=await p.evaluate(()=>({...window.__qaDeferredPreload}));
  const settled=preloadState.completed>0&&preloadState.queued===0&&preloadState.running===0;
  if(enCamino.size||!settled)quieta=Date.now();
  return settled&&Date.now()-quieta>=500;
 },"tab preload never settled");}
 catch(error){console.log("QA preload state",preloadState);throw error;}
 assert.equal(preloadState.rejected,0,"deferred callback did not reject");
 console.log("PASS B deferred queue settled",width,preloadState);
 await sinInternet(cx,true);await p.reload();
 try{await p.getByRole("button",{name:/Gasto rápido/}).first().waitFor();}catch(e){
 console.log("QA offline B state",{width,url:p.url(),errors,assetFailures,body:(await p.locator("body").innerText()).slice(0,2000),worker:await p.evaluate(async()=>({controller:navigator.serviceWorker.controller?.state,caches:await caches.keys(),secure:isSecureContext,online:navigator.onLine,auth:!!localStorage.getItem("panel-financiero-auth"),meta:JSON.parse(localStorage.getItem("panel-financiero-model-v1.sync")||"{}")?.dirty}))});throw e;
 }
 assert.equal(await fingerprintPage(p),fingerprints[1]);checkExpense(await storage(p));assert.equal((await pending(p)).dirty,true);
 // Render the exact deferred destinations seen in the cancelled-prefetch
 // regression from B's offline cache, with the pending expense intact.
 for(const [route,title] of [["/cheque","Cheque"],["/presupuesto","Presupuesto"],["/proximos","Próximos"]]){
  await p.goto(root+"#"+route);await p.getByRole("heading",{name:title,level:1,exact:true}).waitFor();
  checkExpense(await storage(p));assert.equal((await pending(p)).dirty,true);
 }
 console.log("PASS offline B deferred destinations",width);
 allowCommit=true;await sinInternet(cx,false);await p.goto(root+"#/mas");const card=p.locator(".s-sync");await card.getByRole("button",{name:"Sincronizar ahora"}).click();
 await until(async()=>remote?.model?.txns?.length===1&&(await pending(p)).dirty===false,"pending expense never confirmed after reconnect");checkExpense(remote.model);checkExpense(await storage(p));assert.equal(remote.model.txns.length,1);assert.equal(errors.length,0,errors.join("\n"));
 if(reuseMode){
   assert.ok(newAssets.some(path=>bRequests.has(path)),"new hashed bytes really fetched from B");
   assert.deepEqual(common.filter(path=>bRequests.has(path)),[],"unchanged hashes must not be fetched again in B");
   console.log("PASS real unchanged precache reuse",{width,reused:common.length,newAssets:newAssets.filter(path=>bRequests.has(path)).length});
 }
 assert.equal(assetFailures.length,0,assetFailures.join("\n"));console.log("PASS real automatic A→B upgrade, offline B reload, pending expense $42.75, one remote row and confirmed sync",{width,fingerprints,caches,navigations,rejected,applied});
 await cx.close();
 }
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
