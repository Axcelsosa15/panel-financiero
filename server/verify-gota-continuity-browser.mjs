import "./browserFailureAnnotation.mjs";
import { waitForPageState } from "./browserWait.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
const base=process.env.GOTA_TEST_URL||"http://127.0.0.1:4173/panel-financiero/",today=new Date("2026-12-24T12:00:00-05:00"),key="panel-financiero-model-v1",model=seedToModel(initialData(today));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {
 for(const [width,height,navigation,full,start] of [[390,844,".s-flows-bottom","actual","/hoy"],[1280,900,".s-flows-top","actual","/hoy"],[390,844,".im-mobile-dock","patrimonial","/inmersiva/hoy"]]) {
  for(const reducedMotion of ["no-preference","reduce"]) {
   const cx=await browser.newContext({viewport:{width,height},serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion});
   await cx.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
   const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(6000);
   await p.addInitScript(({key,model,full})=>{
    localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full}));
    // Pause only the marker to keep the reversal deterministic under slow CI.
    const animate=Element.prototype.animate;window.__gotas=[];
    Element.prototype.animate=function(...args){const a=animate.apply(this,args);if(this.classList.contains("gota")){a.pause();a.currentTime=0;window.__gotas.push(a);}return a;};
   },{key,model,full});
   await p.goto(base+"#"+start);
   const nav=p.locator(navigation);await nav.locator('a[aria-current="page"]').waitFor();
   const original=await nav.locator('a[aria-current="page"]').getAttribute("href");
   const next=nav.locator('a[href]:not([aria-current="page"]):not([data-salir-del-marco])').first();const target=await next.getAttribute("href");
   // The test pauses the marker indefinitely. During the geometry/focus
   // assertions hold only the watchdog scheduled synchronously by that click,
   // not any application timer. Exercise the real watchdog separately below.
   const clickPaused=async link=>{
    const held=await link.evaluate(e=>{
      const real=window.setTimeout;let count=0;
      window.setTimeout=(fn,ms,...args)=>ms===1500?(count+=1,0):real.call(window,fn,ms,...args);
      try{e.click();}finally{window.setTimeout=real;}
      return count;
    });
    assert.equal(held,1,"The paused marker scheduled exactly one held watchdog");
   };
   if(reducedMotion==="reduce") await next.evaluate(e=>e.click()); else await clickPaused(next);
   await nav.locator(`a[href="${target}"][aria-current="page"]`).waitFor();
   if(reducedMotion==="reduce") {
    assert.equal(await p.evaluate(()=>window.__gotas.length),0);
    assert.equal(await nav.getAttribute("data-gota"),null);
   } else {
    assert.ok(["fondo","raya"].includes(await nav.getAttribute("data-gota")),"Animation starts when the user follows a route link");
    await p.evaluate(()=>{window.__gotas.at(-1).currentTime=90;});
    // Browser Back changes the selected link without a click in the bar.
    await p.goBack();
    await nav.locator(`a[href="${original}"][aria-current="page"]`).waitFor();
    assert.ok(!["fondo","raya"].includes(await nav.getAttribute("data-gota")),"A reversal must not keep the marker flying toward a stale route");
    assert.equal(await p.evaluate(()=>window.__gotas.at(-1).playState),"idle","Obsolete marker animation is canceled");
    await clickPaused(nav.locator(`a[href="${target}"]`));
    await nav.locator(`a[href="${target}"][aria-current="page"]`).waitFor();
    await p.evaluate(()=>{window.__gotas.at(-1).currentTime=90;});
    const coords=()=>nav.locator(".gota").evaluate(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height];});
    const before=await coords();
    assert.equal(await p.evaluate(()=>window.__gotas.at(-1).playState),"paused","The sampled marker is still travelling");
    await clickPaused(nav.locator(`a[href="${original}"]`));
    await nav.locator(`a[href="${original}"][aria-current="page"]`).waitFor();
    const after=await coords();
    for(const [i,v] of before.entries())assert.ok(Math.abs(v-after[i])<=1,`Interrupted marker continuity ${i}: ${v} vs ${after[i]}`);
    await p.evaluate(()=>window.__gotas.at(-1).finish());
    await nav.locator(".gota").waitFor({state:"hidden"});
    await clickPaused(nav.locator(`a[href="${target}"]`));
    await nav.locator(`a[href="${target}"][aria-current="page"]`).waitFor();
    await p.evaluate(()=>{window.__gotas.at(-1).currentTime=90;});
    // The target rect was captured at the previous viewport. Resizing must
    // release the old pixel marker instead of covering the active tab.
    await p.evaluate(()=>{window.__resizeAnimationState=null;window.addEventListener("resize",()=>{window.__resizeAnimationState=window.__gotas.at(-1).playState;},{once:true});});
    await p.setViewportSize({width:width<760?430:1120,height});
    await waitForPageState(p,()=>window.__resizeAnimationState!==null);
    assert.equal(await p.evaluate(()=>window.__resizeAnimationState),"idle","Resize immediately cancels stale marker geometry");
    await nav.locator(".gota").waitFor({state:"hidden"});
    assert.equal(await nav.locator('a[aria-current="page"]').getAttribute("href"),target,"Resize keeps the selected route");
    await p.setViewportSize({width,height});
    await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    await clickPaused(nav.locator(`a[href="${original}"]`));
    await nav.locator(`a[href="${original}"][aria-current="page"]`).waitFor();
    await p.evaluate(()=>window.__gotas.at(-1).finish());
    await nav.locator(".gota").waitFor({state:"hidden"});
    // A quick reversal can end on the already-selected tab before React
    // commits the intermediate route. No active-prop change is guaranteed.
    const reversal=await nav.evaluate((nav,{original,target})=>{
      const count=window.__gotas.length;
      // Drop the 1500ms safety timers of these two trips: only finish may
      // release the marker, however late a slow CI machine delivers the event.
      const setTimeoutReal=window.setTimeout;let safetyTimers=0;
      window.setTimeout=(fn,ms,...args)=>ms===1500?(safetyTimers+=1,0):setTimeoutReal.call(window,fn,ms,...args);
      try {
       nav.querySelector(`a[href="${target}"]`).click();
       nav.querySelector(`a[href="${original}"]`).click();
      } finally { window.setTimeout=setTimeoutReal; }
      return {safetyTimers,started:window.__gotas.length-count,selected:nav.querySelector('[aria-current="page"]')?.getAttribute("href")};
    },{original,target});
    assert.ok(reversal.started>=1,"A same-frame reversal was exercised");
    await nav.locator(`a[href="${original}"][aria-current="page"]`).waitFor();
    assert.equal(reversal.safetyTimers,reversal.started,"The safety timers of the reversal were disabled");
    await p.evaluate(()=>window.__gotas.at(-1).finish());
    await nav.and(p.locator(":not([data-gota])")).waitFor().catch(async()=>assert.fail(`When selection never changed, finish must release the marker without the 1500ms safety timeout (data-gota=${await nav.getAttribute("data-gota")})`));
    await clickPaused(nav.locator(`a[href="${target}"]`));
    await nav.locator(`a[href="${target}"][aria-current="page"]`).waitFor();
    await p.emulateMedia({reducedMotion:"reduce"});
    await nav.locator(".gota").waitFor({state:"hidden"});
    assert.equal(await p.evaluate(()=>window.__gotas.at(-1).playState),"idle","Motion setting change cancels a current animation");
    // No dropped watchdog here: a deliberately paused/completionless marker
    // must release on its actual 1500ms watchdog and leave the real tab visible.
    await p.emulateMedia({reducedMotion:"no-preference"});
    await nav.locator(`a[href="${original}"]`).evaluate(e=>e.click());
    await nav.locator(`a[href="${original}"][aria-current="page"]`).waitFor();
    await nav.locator(".gota").waitFor({state:"hidden"});
    assert.equal(await p.evaluate(()=>window.__gotas.at(-1).playState),"idle","Real watchdog cancels a completionless marker");
    assert.equal(await nav.locator('a[aria-current="page"]').getAttribute("href"),original);

   }
   console.log("PASS Gota continuity",width,navigation,reducedMotion);
   await cx.close();
  }
 }
}finally{await browser.close();}
