/** A local household replacement with the same label invalidates retained
 * quick-capture drafts across tabs, but an ordinary ledger write does not. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
const base="http://127.0.0.1:4173/panel-financiero/#",key="panel-financiero-model-v1",marker=key+".household-generation";
const model=seedToModel(initialData());model.accounts=[{id:1,name:"Cuenta QA",kind:"banco",openingBalance:100,sortOrder:1}];
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
for(const fallback of [false,true]){
 const cx=await browser.newContext({viewport:{width:fallback?320:390,height:844},reducedMotion:"reduce",serviceWorkers:"block"});
 await cx.route(/^https?:\/\/(?!127\.0\.0\.1:4173)/,r=>r.abort());
 const a=await cx.newPage(),b=await cx.newPage(),errors=[];
 for(const page of [a,b])page.on("pageerror",e=>errors.push(String(e)));
 await a.addInitScript(({key,model})=>localStorage.setItem(key,JSON.stringify(model)),{key,model});
 await a.goto(base+"/hoy");const aq=a.getByRole("button",{name:"Gasto rápido",exact:true}),as=a.getByRole("dialog",{name:"Gasto rápido"});
 await aq.click();await as.locator("#s-quick-amount").fill("32.10");await a.keyboard.press("Escape");await as.waitFor({state:"detached"});
 await a.evaluate(k=>{window.__sameDocument=true;window.__received=0;addEventListener("storage",e=>{if(e.key===k)window.__received++})},key);
 const read=()=>a.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 const readMarker=()=>a.evaluate(k=>localStorage.getItem(k),marker);
 const checkRecovered=async()=>{await aq.click();assert.equal(await as.locator("#s-quick-amount").inputValue(),"32.10");assert.equal(await as.getByText("Seguimos donde lo dejaste.").count(),1);await a.keyboard.press("Escape");await as.waitFor({state:"detached"});};
 await b.goto(base+"/hoy");const bq=b.getByRole("button",{name:"Gasto rápido",exact:true}),bs=b.getByRole("dialog",{name:"Gasto rápido"});
 const startMarker=await readMarker();
 // A real ordinary write from another tab must not change the epoch.
 await bq.click();await bs.locator("#s-quick-amount").fill("5.67");await bs.locator(".s-primary").click();await bs.waitFor({state:"detached"});
 await a.waitForFunction(()=>window.__received>0);
 const edited=await read();assert.equal(edited.txns.length,1);assert.equal(edited.txns[0].amount,5.67);assert.equal(await readMarker(),startMarker);
 await checkRecovered();
 await b.evaluate(()=>location.hash="#/herramientas/ajustes#zona-de-riesgo");
 const review=async()=>{await b.getByRole("button",{name:"Borrar todos mis datos…"}).click();await b.getByLabel("Escribe BORRAR TODO").fill("BORRAR TODO");};
 await review();
 // Failed model write: no epoch rotation, no hidden reset, no draft loss.
 await b.evaluate(k=>{const original=Storage.prototype.setItem;window.__restoreStorage=()=>{Storage.prototype.setItem=original};Storage.prototype.setItem=function(name,value){if(name===k)throw new DOMException("QA quota","QuotaExceededError");return original.call(this,name,value)};},key);
 await b.getByRole("button",{name:"Confirmar borrado"}).click();
 await b.getByRole("alert").filter({hasText:/almacenamiento.*lleno/i}).last().waitFor();
 assert.deepEqual(await read(),edited);assert.equal(await readMarker(),startMarker);
 await checkRecovered();await b.evaluate(()=>window.__restoreStorage());
 // Retry successfully. In one context deny only the UI marker key to verify
 // the BroadcastChannel fallback. No model storage change should fail.
 if(fallback)await b.evaluate(k=>{const original=Storage.prototype.setItem;Storage.prototype.setItem=function(name,value){if(name===k)throw new DOMException("QA marker quota","QuotaExceededError");return original.call(this,name,value)};},marker);
 await b.getByRole("button",{name:"Confirmar borrado"}).click();await b.getByText(/Hogar reiniciado/).waitFor();
 await a.waitForFunction(()=>window.__received>1);
 const result=await read();assert.equal(result.accounts.length,0);assert.equal(result.txns.length,0);assert.deepEqual(result.household,model.household);
 const replacementMarker=await readMarker();
 if(fallback)assert.equal(replacementMarker,startMarker);
 else {assert.notEqual(replacementMarker,startMarker);assert.match(replacementMarker,/^[0-9a-f-]+$/i);}
 // Wait for the actual reload guard (not just the storage event) to release.
 await a.waitForFunction(()=>{const e=new Event("beforeunload",{cancelable:true});window.dispatchEvent(e);return !e.defaultPrevented;});
 await aq.click();const amount=await as.locator("#s-quick-amount").inputValue(),recovered=await as.getByText("Seguimos donde lo dejaste.").count();
 assert.equal(amount,"");assert.equal(recovered,0);assert.equal(await a.evaluate(()=>window.__sameDocument),true);assert.deepEqual(errors,[]);
 console.log("PASS",fallback?"320 quota/BC fallback":"390 durable marker","ordinary tab write retained; failed replacement retained; actual same-label replacement revoked, no extra financial rows");
 await cx.close();
}
}finally{await browser.close();}
