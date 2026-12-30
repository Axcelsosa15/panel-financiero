import assert from "node:assert/strict";
import { syntheticCards, day } from "./stability-card-fixture.mjs";

/** Escape must return both keyboard focus and a real, visible hit target, not
 * a focused button concealed behind a sticky header or the bottom dock. */
export async function verifyDetailEscapeFocus(browser, base, key) {
  const {m}=syntheticCards();
  const cases=[["/mapa-financiero","saldo líquido hoy"],["/mapa-financiero","disponible registrado"],["/categorias","Gastos variables"]];
  for(const [width,height,full,daily,scale,motion] of [[320,568,"actual","actual",2,"reduce"],[390,844,"patrimonial","v3",2,"no-preference"],[430,900,"actual","actual",1,"reduce"]]){
    const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:motion,timezoneId:"America/New_York"});
    try {
      await context.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
      const page=await context.newPage();await page.clock.setFixedTime(day);
      const errors=[];page.on("pageerror",e=>errors.push(e.message));
      await page.addInitScript(({m,key,full,daily,scale})=>{
        if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));
        localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full,daily}));
        if(scale===2)document.addEventListener("DOMContentLoaded",()=>document.documentElement.style.fontSize="200%");
      },{m,key,full,daily,scale});
      for(const [route,label] of cases){
        await page.goto(base+"#"+route);
        const toggle=page.getByRole("button",{name:`Ver detalle de ${label}`,exact:true});
        await toggle.waitFor();const target=await toggle.getAttribute("aria-controls");
        const control=page.locator(`[aria-controls="${target}"]`),detail=page.locator(`[id="${target}"]`);
        const raw=await page.evaluate(k=>localStorage.getItem(k),key);
        await control.focus();await control.press("Enter");await detail.waitFor({state:"visible"});
        if(motion!=="reduce")await page.waitForTimeout(220);
        const source=detail.locator("a[href]:visible,button:visible,summary:visible").last();
        await source.waitFor();await source.evaluate(el=>{el.scrollIntoView({block:"center",behavior:"instant"});el.focus({preventScroll:true});});
        await source.press("Escape");await detail.waitFor({state:"hidden"});
        const hit=await control.evaluate(el=>{const r=el.getBoundingClientRect(),target=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {focused:el===document.activeElement,hit:el===target||el.contains(target),top:r.top,bottom:r.bottom};});
        if (process.env.ESCAPE_FOCUS_CAPTURES && route === "/mapa-financiero" && label === "saldo líquido hoy") await page.screenshot({path:`${process.env.ESCAPE_FOCUS_CAPTURES}/escape-${width}.png`});
        assert.ok(hit.focused&&hit.hit,`${width} ${route} ${label}: Escape returned behind chrome ${JSON.stringify(hit)}`);
        assert.equal(await control.getAttribute("aria-expanded"),"false");
        assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),raw,"close never writes financial data");
      }
      assert.deepEqual(errors,[]);console.log("PASS Escape visible focus",width,scale,motion,cases.length);
    }finally{await context.close();}
  }
}

/** Motion reverses in place; closed evidence is inert throughout its exit.
 * Reduced motion avoids the height animation entirely. */
export async function verifyDetailMotion(browser,base,key) {
  const {m}=syntheticCards();
  for(const [width,motion] of [[320,"reduce"],[390,"no-preference"],[1280,"no-preference"]]){
    const context=await browser.newContext({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700,serviceWorkers:"block",reducedMotion:motion,timezoneId:"America/New_York"});
    try{
      await context.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
      const page=await context.newPage();await page.clock.setFixedTime(day);
      await page.addInitScript(({m,key})=>{
        localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));
        const animate=Element.prototype.animate;window.__qaDetailMotion=[];
        Element.prototype.animate=function(frames,options){if(this.matches(".pf-card-detail"))window.__qaDetailMotion.push({from:frames[0].height,to:frames[1].height,duration:options.duration});return animate.call(this,frames,options);};
      },{m,key});
      await page.goto(base+"#/cuentas");const button=page.getByRole("button",{name:"Ver detalle de movimientos sin cuenta",exact:true});await button.waitFor();
      const id=await button.getAttribute("aria-controls"),control=page.locator(`[aria-controls="${id}"]`),detail=page.locator(`[id="${id}"]`);
      const raw=await page.evaluate(k=>localStorage.getItem(k),key);
      await control.press("Enter");await detail.waitFor({state:"visible"});await page.waitForTimeout(200);
      assert.equal(await control.getAttribute("aria-expanded"),"true");assert.equal(await detail.evaluate(n=>n.inert),false);
      const opening=await page.evaluate(()=>window.__qaDetailMotion);
      if(motion==="reduce")assert.deepEqual(opening,[]);else{assert.equal(opening.length,1);assert.equal(opening[0].from,"0px");assert.equal(opening[0].duration,170);assert.ok(parseFloat(opening[0].to)>0);}
      await control.press("Space");assert.equal(await control.getAttribute("aria-expanded"),"false");assert.ok(await detail.evaluate(n=>n.inert));
      if(motion!=="reduce"){
        await control.press("Enter");await control.press("Space");await control.press("Enter");
        await page.emulateMedia({reducedMotion:"reduce"});await detail.waitFor({state:"visible"});await page.waitForTimeout(80);
        assert.equal(await control.getAttribute("aria-expanded"),"true");assert.equal(await detail.evaluate(n=>n.getAnimations().length),0);
        assert.equal(await detail.evaluate(n=>n.style.overflow),"");
        await control.press("Space");
      }
      await detail.waitFor({state:"hidden"});assert.equal(await control.getAttribute("aria-expanded"),"false");assert.ok(await control.evaluate(n=>n===document.activeElement));
      assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),raw);console.log("PASS disclosure motion",width,motion,"inert close, rapid reversal, no financial writes");
    }finally{await context.close();}
  }
}
