import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const fake="http://pfinance-test.invalid:4173",real="http://127.0.0.1:4173",path="/panel-financiero/",key="panel-financiero-model-v1";
try{
 for(const [width,height,route,open] of [[390,844,"/hoy",".s-bottom-add"],[1440,900,"/panorama",".quick-add-header"]]){
 const cx=await b.newContext({viewport:{width,height},serviceWorkers:"block",reducedMotion:"reduce"});
 const p=await cx.newPage();p.setDefaultTimeout(10000);
 const html=await (await p.request.get(real+path)).text(),newHtml=html.replace(/assets\/index-([^".]+)\.js/,"assets/index-NEW$1.js");
 let navigations=0,checks=0;
 // The wall clock must not race the 900ms automatic update while CI is
 // scheduling the actual user click. Hold only the version response until
 // the app has mounted, freeze the page clock, then exercise real clicks.
 let releaseCheck;
 const checkGate=new Promise(resolve=>{releaseCheck=resolve;});
 await cx.route("**/*",async r=>{const u=new URL(r.request().url());if(u.origin!==fake)return r.abort();if(u.pathname===path&&r.request().resourceType()==="fetch"){checks++;await checkGate;return r.fulfill({status:200,contentType:"text/html",body:newHtml});}if(u.pathname===path&&r.request().isNavigationRequest())navigations++;const response=await r.fetch({url:real+u.pathname+u.search,headers:{...r.request().headers(),host:"127.0.0.1:4173"}});return r.fulfill({response});});
 const model=seedToModel(initialData());await p.addInitScript(({key,model})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));}},{key,model});
 await p.clock.install({time:new Date("2026-12-24T12:00:00-05:00")});
 await p.goto(fake+path+"#"+route);await p.locator(open).waitFor();
 await p.clock.pauseAt(new Date(await p.evaluate(()=>Date.now())+1000));
 for(let i=0;i<50&&checks===0;i++)await p.clock.runFor(100);
 assert.ok(checks>0);
 // Once the response is released, no simulated time advances before the
 // capture is clicked. React/HTTP scheduling cannot consume that window.
 releaseCheck();
 await p.getByText("Hay una versión nueva. Actualizando…",{exact:true}).waitFor();
 assert.equal(navigations,1,"Update is announced before the capture opens");
 await p.locator(open).click();await p.getByRole("dialog").waitFor();
 let before=await p.evaluate(k=>localStorage.getItem(k),key);
 await p.clock.runFor(1300);
 assert.equal(navigations,1,"No automatic reload while an empty capture is open");
 assert.equal(await p.getByRole("dialog").count(),1,"Capture remains open before first edit");
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before,"No writes while waiting");
 const close=p.getByRole("dialog").getByRole("button",{name:"Cerrar",exact:true});
 await close.click();await p.clock.runFor(300);
 await p.getByRole("dialog").waitFor({state:"detached"});
 for(let i=0;i<40&&navigations<2;i++)await p.clock.runFor(100);
 assert.equal(navigations,2,"Automatic reload resumes after the surface closes");
 await p.waitForLoadState("load");await p.locator(open).waitFor();
 let after=await p.evaluate(k=>localStorage.getItem(k),key);
 assert.equal(after,before,"Household unchanged after update");
 assert.equal(new URL(p.url()).hash,"#"+route,"Route preserved");
 assert.equal(await p.getByRole("dialog").count(),0);
 console.log("PASS update waits for empty dialog and resumes once",width,height,route);
 await cx.unrouteAll({behavior:"wait"});await cx.close();
 }
}finally{await b.close();}
