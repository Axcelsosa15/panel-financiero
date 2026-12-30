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
  await p.addInitScript(({key,model,daily,full,fallback,slowStorage})=>{if(fallback)Object.defineProperty(window,"navigation",{value:undefined,configurable:true});localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));// Force a slow storage check after navigating away, as happens on iPhone.
if(slowStorage)Object.defineProperty(navigator,"storage",{configurable:true,value:{
  persist:async()=>false,
  persisted:async()=>false,
  estimate:async()=>{if(window.__delayStorage){await new Promise(r=>setTimeout(r,350));window.__storageDelayedComplete=true;}return {usage:73728,quota:10737418240};}
}});const orig=Element.prototype.scrollIntoView;window.__anchorCalls=[];Element.prototype.scrollIntoView=function(opts){if(this.closest(".ajustes-tower"))window.__anchorCalls.push({id:this.id,opts});return orig.call(this,opts);};},{key,model,daily,full,fallback:width===390,slowStorage:width===320});
  const scroll=()=>p.evaluate(()=>Math.round(scrollY));
  const hash=route=>p.evaluate(r=>{location.hash=r;},route);
  const wait=()=>p.waitForTimeout(180);
  const assertNear=(actual,expected,label)=>assert.ok(Math.abs(actual-expected)<=4,`${label}: ${actual} != ${expected}`);
  const jump=async id=>{await p.evaluate(id=>document.getElementById(id).scrollIntoView({behavior:"instant",block:"start"}),id);return scroll();};
  await p.goto(root+"#"+path+"#ajustes-datos");await p.locator("#ajustes-datos:focus").waitFor();if(width===320)await p.getByText("Espacio usado: 72 KB de 10 GB.",{exact:true}).waitFor();await wait();const origin=await scroll();
  const firstY=await jump("ajustes-apariencia");assert.ok(firstY-origin>80);
  await hash(path+"#zona-de-riesgo");await p.locator("#zona-de-riesgo:focus").waitFor();await wait();assert.ok(await scroll()>firstY+80);
  // The catalogue is now compact by default. Open it from this very history
  // entry so the two anchors still have genuinely distinct scroll positions.
  // Back/Forward must restore the same expanded entry after leaving Ajustes.
  const connections=p.locator("#conexiones button");
  assert.equal(await connections.getAttribute("aria-expanded"),"false");
  await connections.click();assert.equal(await connections.getAttribute("aria-expanded"),"true");
  const secondAnchorY=await jump("zona-de-riesgo");assert.ok(secondAnchorY>firstY+80);
  const secondY=await jump("conexiones");assert.ok(Math.abs(secondY-secondAnchorY)>80);
  await p.goBack();await p.waitForURL("**/#"+path+"#ajustes-datos");await wait();const back=await scroll();
  console.log("history",width,JSON.stringify({origin,firstY,secondAnchorY,secondY,back}));
  assertNear(back,firstY,"Back same page restores reading position");
  assert.ok(await p.evaluate(()=>{const e=document.activeElement,r=e.getBoundingClientRect(),bar=document.querySelector(".s-top,.shell-top")?.getBoundingClientRect().bottom||0;return e.matches(".app-main")||(r.top>=Math.max(0,bar)&&r.top<innerHeight-48);}),"Focus is not left on the offscreen original anchor");
  await p.goForward();await p.waitForURL("**/#"+path+"#zona-de-riesgo");await wait();assertNear(await scroll(),secondY,"Forward restores second entry");
  // Leave the anchored route and return through history, not a fresh link.
  await hash("/hoy");await p.getByRole("heading",{name:"Hoy",level:1}).waitFor();await wait();
  if(width===320) await p.evaluate(()=>{window.__delayStorage=true;window.__storageDelayedComplete=false;});
  await p.goBack();await p.waitForURL("**/#"+path+"#zona-de-riesgo");await p.locator("#zona-de-riesgo").waitFor();await wait();assertNear(await scroll(),secondY,"Back across pages preserves anchored reading position");
  if(width===320){await p.getByText("Espacio usado: 72 KB de 10 GB.",{exact:true}).waitFor();for(let attempt=0;attempt<40 && !await p.evaluate(()=>window.__storageDelayedComplete===true);attempt++)await p.waitForTimeout(50);assert.equal(await p.evaluate(()=>window.__storageDelayedComplete),true,"storage estimate resolved");await wait();assertNear(await scroll(),secondY,"Delayed storage measurement does not shift restored reading");await p.evaluate(()=>{window.__delayStorage=false;});}
  // A new explicit link to an earlier anchor must not reuse remembered scroll.
  const anchorCalls=await p.evaluate(()=>window.__anchorCalls.filter(x=>x.id==="ajustes-datos").length);
  await hash(path+"#ajustes-datos");await p.locator("#ajustes-datos:focus").waitFor();await wait();
  assert.equal(await p.evaluate(()=>window.__anchorCalls.filter(x=>x.id==="ajustes-datos").length),anchorCalls+1,"Fresh anchor gets a single direct scroll");
  const target=await p.locator("#ajustes-datos").evaluate(e=>({top:e.getBoundingClientRect().top,margin:parseFloat(getComputedStyle(e).scrollMarginTop)||0}));
  assertNear(target.top,target.margin,"Fresh anchor lands at its current computed offset");
  if(path.startsWith("/herramientas")){
    // The in-app route-level chip must skip anchor-only entries, unlike the
    // browser's own Back button. It must not create a duplicate history entry.
    await hash("/mas");await p.getByRole("heading",{name:"Más",level:1}).waitFor();await wait();
    await p.evaluate(()=>window.scrollTo({top:180,behavior:"instant"}));const masY=await scroll();
    await hash(path+"#ajustes-datos");await p.locator("#ajustes-datos:focus").waitFor();await wait();
    await hash(path+"#zona-de-riesgo");await p.locator("#zona-de-riesgo:focus").waitFor();await wait();
    const chip=p.locator(".s-trail-back");assert.equal(await chip.getAttribute("href"),"#/mas");
    const historyLen=await p.evaluate(()=>history.length);
    await chip.tap();await p.waitForURL("**/#/mas",{timeout:4000});await wait();
    assertNear(await scroll(),masY,"Volver skips in-page anchors and restores route reading position");
    assert.equal(await p.evaluate(()=>history.length),historyLen,"Volver traverses existing entries");
    await p.goForward();await p.waitForURL("**/#"+path+"#ajustes-datos");await wait();
    await p.goForward();await p.waitForURL("**/#"+path+"#zona-de-riesgo");await wait();
    assert.equal(await chip.getAttribute("href"),"#/mas","Forward can recreate the same route-level chip");
    // A fresh revisit to Más is a new entry, not the approximate route stack
    // treating the repeated route as a browser Back. The link advertises the
    // exact prior anchored URL (also when opened via keyboard in a new tab).
    await hash("/mas");await p.getByRole("heading",{name:"Más",level:1}).waitFor();await wait();
    assert.equal(await chip.getAttribute("href"),"#"+path+"#zona-de-riesgo");
    await chip.tap();await p.waitForURL("**/#"+path+"#zona-de-riesgo");await wait();
    // Legacy aliases replace in place. No imaginary entry may make Volver
    // overshoot the actual prior screen when the Navigation API is absent.
    await hash("/mas");await p.getByRole("heading",{name:"Más",level:1}).waitFor();await wait();
    await hash("/organizar/presupuesto");await p.waitForURL("**/#/plan/presupuesto");await wait();
    assert.equal(await chip.getAttribute("href"),"#/mas");await chip.tap();await p.waitForURL("**/#/mas");
    if(width===390){
      // Safari fallback: page reload invalidates directional evidence from
      // the old session. Crossing back/forward must never invent a back link
      // that actually points forward.
      await hash("/hoy");await p.getByRole("heading",{name:"Hoy",level:1}).waitFor();
      await hash("/mas");await p.getByRole("heading",{name:"Más",level:1}).waitFor();
      await p.reload();await p.getByRole("heading",{name:"Más",level:1}).waitFor();await wait();
      await p.evaluate(()=>window.scrollTo({top:240,behavior:"instant"}));await wait();
      const reloadedMasY=await scroll();assert.ok(reloadedMasY>80,"fixture must scroll before crossing generation");
      await p.goBack();await p.waitForURL("**/#/hoy");await wait();
      await p.goForward();await p.waitForURL("**/#/mas");await wait();
      assertNear(await scroll(),reloadedMasY,"Forward across a reload generation preserves Más reading position");
      await p.goBack();await p.waitForURL("**/#/hoy");await wait();
      assert.notEqual(await chip.getAttribute("href",{timeout:500}).catch(()=>null),"#/mas","forward entry cannot appear as a back link after reload");
      // A known fresh link after the boundary restores the normal behavior.
      await hash("/mas");await p.getByRole("heading",{name:"Más",level:1}).waitFor();await wait();
      assert.equal(await chip.getAttribute("href"),"#/hoy");await chip.tap();await p.waitForURL("**/#/hoy");
      // The route-name fallback can happen to restore Más correctly, but
      // cannot distinguish anchor entries. Reopen an anchored page at another
      // reading position, then cross the reload boundary in both directions.
      await hash(path+"#ajustes-datos");await p.locator("#ajustes-datos:focus").waitFor();
      await p.reload();await p.locator("#ajustes-datos:focus").waitFor();await wait();
      const reloadAnchorY=await scroll();
      const reloadedReadingY=await jump("ajustes-apariencia");await wait();
      assert.ok(Math.abs(reloadedReadingY-reloadAnchorY)>80,"fixture moved away from anchor");
      await p.goBack();await p.waitForURL("**/#/hoy");await wait();
      await p.goForward();await p.waitForURL("**/#"+path+"#ajustes-datos");await wait();
      assertNear(await scroll(),reloadedReadingY,"Forward across generation restores reading, not original anchor");

    }
    console.log("PASS route chip skips anchors and respects new revisit and aliases",width,width===390?"indexed history fallback":"native history indexes");
  }
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),JSON.stringify(model));
  console.log("PASS anchor history",width,daily,full,{origin,firstY,secondAnchorY,secondY,back});
  await cx.close();
 }
}finally{await b.close();}
