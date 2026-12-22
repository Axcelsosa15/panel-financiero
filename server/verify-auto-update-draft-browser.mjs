import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const fake="http://pfinance-test.invalid:4173",real="http://127.0.0.1:4173",path="/panel-financiero/",key="panel-financiero-model-v1";
try{
 const cx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:"block",reducedMotion:"reduce"});
 const p=await cx.newPage();p.setDefaultTimeout(10000);
 const html=await (await p.request.get(real+path)).text(),newHtml=html.replace(/assets\/index-([^".]+)\.js/,"assets/index-NEW$1.js");
 assert.notEqual(html,newHtml);
 let navigations=0,checks=0;
 // Every fake-domain request is fulfilled by the local static preview. No real traffic.
 await cx.route("**/*",async r=>{
  const url=new URL(r.request().url());if(url.origin!==fake)return r.abort();
  if(url.pathname===path&&r.request().resourceType()==="fetch"){checks++;return r.fulfill({status:200,contentType:"text/html",body:newHtml});}
  if(url.pathname===path&&r.request().isNavigationRequest())navigations++;
  const response=await r.fetch({url:real+url.pathname+url.search,headers:{...r.request().headers(),host:"127.0.0.1:4173"}});
  return r.fulfill({response});
 });
 const model=seedToModel(initialData());await p.addInitScript(({key,model})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));},{key,model});
 await p.clock.install({time:new Date("2026-12-22T12:00:00-05:00")});
 await p.goto(fake+path+"#/panorama");await p.locator(".quick-add-header").waitFor();
 // Freeze the clock immediately after the auto-update says it will reload, then
 // start a real draft in the gap before the delayed reload.
 for(let i=0;i<50;i++){if(await p.getByText("Hay una versión nueva. Actualizando…",{exact:true}).isVisible())break;await p.clock.runFor(100);}
 assert.ok(checks>0,"fake published version checked");
 await p.getByText("Hay una versión nueva. Actualizando…",{exact:true}).waitFor();
 await p.locator(".quick-add-header").click();await p.getByRole("dialog").waitFor();
 const input=p.getByRole("dialog").getByLabel(/Monto/).first();await input.fill("7.15");
 await p.clock.runFor(1200);
 await p.getByText("Hay una versión nueva del panel. Actualiza cuando termines lo que estás escribiendo.",{exact:true}).waitFor();
 assert.equal(navigations,1,"automatic reload must stop when a draft arrives during its delay");
 assert.equal(await input.inputValue(),"7.15");
 await p.getByText("Hay una versión nueva del panel. Actualiza cuando termines lo que estás escribiendo.",{exact:true}).waitFor();
 // Cancel explicit update confirmation with the draft intact.
 p.once("dialog",d=>d.dismiss());
 await p.getByRole("button",{name:"Actualizar",exact:true}).click();
 assert.equal(await input.inputValue(),"7.15");assert.equal(navigations,1);
 // Leaving the draft allows the already discovered version to continue.
 await p.keyboard.press("Escape");await p.getByRole("dialog").waitFor({state:"detached"});
 await p.clock.runFor(1400);
 for(let i=0;i<30&&navigations<2;i++)await p.clock.runFor(100);
 assert.equal(navigations,2,"automatic reload completes after draft is abandoned");
 await p.waitForLoadState("load");await p.locator(".quick-add-header").waitFor();
 await cx.unrouteAll({behavior:"wait"});
 console.log("PASS automatic update rechecks late-arriving draft, manual cancel protects it, reload resumes exactly once");
}finally{await browser.close();}
