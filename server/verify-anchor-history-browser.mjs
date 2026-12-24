import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root=process.env.HISTORY_TEST_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",today=new Date("2026-12-24T12:00:00-05:00"),model=seedToModel(initialData(today));
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {
 for(const [width,height,daily,full,path] of [[320,568,"v3","actual","/herramientas/ajustes"],[390,844,"actual","actual","/herramientas/ajustes"],[430,932,"v3","patrimonial","/ajustes"],[1280,900,"v3","actual","/ajustes"]]) {
  const cx=await b.newContext({viewport:{width,height},hasTouch:width<760,isMobile:width<760,serviceWorkers:"block",reducedMotion:"no-preference",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(10000);
  await p.addInitScript(({key,model,daily,full})=>{localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));const orig=Element.prototype.scrollIntoView;window.__anchorCalls=[];Element.prototype.scrollIntoView=function(opts){if(this.closest(".ajustes-tower"))window.__anchorCalls.push({id:this.id,opts});return orig.call(this,opts);};},{key,model,daily,full});
  const scroll=()=>p.evaluate(()=>Math.round(scrollY));
  const hash=route=>p.evaluate(r=>{location.hash=r;},route);
  const wait=()=>p.waitForTimeout(180);
  const assertNear=(actual,expected,label)=>assert.ok(Math.abs(actual-expected)<=4,`${label}: ${actual} != ${expected}`);
  const jump=async id=>{await p.evaluate(id=>document.getElementById(id).scrollIntoView({behavior:"instant",block:"start"}),id);return scroll();};
  await p.goto(root+"#"+path+"#ajustes-datos");await p.locator("#ajustes-datos:focus").waitFor();await wait();const origin=await scroll();
  const firstY=await jump("ajustes-apariencia");assert.ok(firstY-origin>80);
  await hash(path+"#zona-de-riesgo");await p.locator("#zona-de-riesgo:focus").waitFor();await wait();const secondAnchorY=await scroll();assert.ok(secondAnchorY>firstY+80);
  const secondY=await jump("conexiones");assert.ok(Math.abs(secondY-secondAnchorY)>80);
  await p.goBack();await p.waitForURL("**/#"+path+"#ajustes-datos");await wait();const back=await scroll();
  console.log("history",width,JSON.stringify({origin,firstY,secondAnchorY,secondY,back}));
  assertNear(back,firstY,"Back same page restores reading position");
  assert.ok(await p.evaluate(()=>{const e=document.activeElement,r=e.getBoundingClientRect(),bar=document.querySelector(".s-top,.shell-top")?.getBoundingClientRect().bottom||0;return e.matches(".app-main")||(r.top>=Math.max(0,bar)&&r.top<innerHeight-48);}),"Focus is not left on the offscreen original anchor");
  await p.goForward();await p.waitForURL("**/#"+path+"#zona-de-riesgo");await wait();assertNear(await scroll(),secondY,"Forward restores second entry");
  // Leave the anchored route and return through history, not a fresh link.
  await hash("/hoy");await p.getByRole("heading",{name:"Hoy",level:1}).waitFor();await wait();
  await p.goBack();await p.waitForURL("**/#"+path+"#zona-de-riesgo");await p.locator("#zona-de-riesgo").waitFor();await wait();assertNear(await scroll(),secondY,"Back across pages preserves anchored reading position");
  // A new explicit link to an earlier anchor must not reuse remembered scroll.
  const anchorCalls=await p.evaluate(()=>window.__anchorCalls.filter(x=>x.id==="ajustes-datos").length);
  await hash(path+"#ajustes-datos");await p.locator("#ajustes-datos:focus").waitFor();await wait();
  assert.equal(await p.evaluate(()=>window.__anchorCalls.filter(x=>x.id==="ajustes-datos").length),anchorCalls+1,"Fresh anchor gets a single direct scroll");
  const target=await p.locator("#ajustes-datos").evaluate(e=>({top:e.getBoundingClientRect().top,margin:parseFloat(getComputedStyle(e).scrollMarginTop)||0}));
  assertNear(target.top,target.margin,"Fresh anchor lands at its current computed offset");
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),JSON.stringify(model));
  console.log("PASS anchor history",width,daily,full,{origin,firstY,secondAnchorY,secondY,back});
  await cx.close();
 }
}finally{await b.close();}
