import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const key="panel-financiero-model-v1",root=process.env.ANCHOR_TEST_URL||"http://127.0.0.1:4173/panel-financiero/",today=new Date("2026-12-24T12:00:00-05:00");
const m=seedToModel(initialData(today));m.txns=[{id:1,monthId:m.months[0].id,week:3,section:"variable",name:"Sin cuenta QA",amount:10,date:"2026-12-24",accountId:null,sortOrder:1}];
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {
for(const [width,height,route] of [[390,844,"/plan/movimientos"],[1280,900,"/detalle"]]){
 for(const reducedMotion of ["reduce","no-preference"]){
 const cx=await browser.newContext({viewport:{width,height},reducedMotion,serviceWorkers:"block",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 await cx.addInitScript(({key,m})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));const orig=Element.prototype.scrollIntoView;window.__reviewScroll=[];Element.prototype.scrollIntoView=function(opts){if(this.id==="sin-cuenta")window.__reviewScroll.push(opts);return orig.call(this,opts);};},{key,m});
 const a=await cx.newPage(),other=await cx.newPage();await a.clock.setFixedTime(today);await other.clock.setFixedTime(today);await a.goto(root+"#"+route+"#sin-cuenta");await a.locator("#sin-cuenta").waitFor();await other.goto(root+"#/hoy");await other.locator("h1").first().waitFor();
 await a.waitForTimeout(200);
 const initial=await a.evaluate(()=>window.__reviewScroll.slice());assert.ok(initial.length>=1,"Deep link scrolls on arrival");
 await a.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
 await other.evaluate(key=>{const m=JSON.parse(localStorage.getItem(key));m.txns[0].name="Cambio externo QA";localStorage.setItem(key,JSON.stringify(m));},key);
 await a.locator("#sin-cuenta").getByText(/Cambio externo QA/).waitFor();
 await a.waitForTimeout(250);
 const after=await a.evaluate(()=>({calls:window.__reviewScroll.length,y:window.scrollY}));
 assert.equal(after.calls,initial.length,"Un cambio de datos no repite el desplazamiento del enlace");
 assert.ok(after.y<24,JSON.stringify(after));
 assert.equal(initial[0].behavior,"instant","El enlace llega directamente sin scroll largo");
 // A deliberate anchor change is a new navigation, unlike a storage refresh.
 await a.evaluate(route=>{window.location.hash=route;},route);
 await a.locator("h1:focus").waitFor();
 await a.evaluate(route=>{window.location.hash=route+"#sin-cuenta";},route);
 await a.locator("#sin-cuenta:focus").waitFor();
 assert.equal(await a.evaluate(()=>window.__reviewScroll.length),initial.length+1);
 assert.equal(await a.evaluate(()=>window.__reviewScroll.at(-1).behavior),"instant");
 assert.equal(await a.evaluate(()=>document.activeElement.id),"sin-cuenta");
 await cx.close();console.log("PASS anchor continuity",width,route,reducedMotion);
 }
}
}finally{await browser.close();}
