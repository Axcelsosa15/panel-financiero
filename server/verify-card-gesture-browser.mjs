import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {syntheticCards,day} from "./stability-card-fixture.mjs";
import { verifyDetailEscapeFocus, verifyDetailMotion } from "./detail-escape-focus-checks.mjs";
const base=process.env.SEMANTIC_CARDS_URL||"http://127.0.0.1:4173/panel-financiero/",{m,id}=syntheticCards(),key="panel-financiero-model-v1";
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {
 for(const reducedMotion of ["reduce","no-preference"]){
  const c=await b.newContext({viewport:{width:320,height:844},serviceWorkers:"block",hasTouch:true,isMobile:true,reducedMotion});
  await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
  const p=await c.newPage();await p.clock.setFixedTime(day);await p.addInitScript(({m,key})=>{localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));},{m,key});await p.goto(base+"#/mes/"+id);
  const card=p.locator(".pf-pressable-card").first(),toggle=card.locator(".pf-card-detail-toggle");await toggle.waitFor();await card.evaluate(n=>n.scrollIntoView({block:"center",behavior:"instant"}));
  const raw=await p.evaluate(k=>localStorage.getItem(k),key),rect=await card.boundingBox();assert.ok(rect);
  const x=Math.round(rect.x+10),y=Math.round(rect.y+12),cdp=await c.newCDPSession(p);
  await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
  for(let n=1;n<=5;n++)await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x,y:y-n*17}]});
  await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  assert.equal(await toggle.getAttribute("aria-expanded"),"false","scroll must not expand card");
  // Scroll inertia is a separate user gesture: wait for the scroll to settle
  // and the hit point to belong to this exact card before the next tap.
  await p.waitForTimeout(600);
  await card.evaluate(n=>n.scrollIntoView({block:"center",behavior:"instant"}));
  const box=await card.boundingBox();assert.ok(box);
  const hit=await card.evaluate(n=>{
    const r=n.getBoundingClientRect();
    for(let y=Math.max(4,r.top+6);y<Math.min(innerHeight-4,r.bottom-4);y+=10){
      for(let x=Math.max(4,r.left+6);x<Math.min(innerWidth-4,r.right-4);x+=10){
        const target=document.elementFromPoint(x,y);
        if(target?.closest(".pf-pressable-card")===n&&!target.closest("a,button,input,select,textarea,label,summary"))return {x,y};
      }
    }
    return null;
  });
  assert.ok(hit,"tap must hit the card's visible background, not sticky chrome");
  await p.touchscreen.tap(hit.x,hit.y);assert.equal(await toggle.getAttribute("aria-expanded"),"true","precise tap expands");
  await p.evaluate(()=>document.documentElement.style.fontSize="200%");
  const detail=card.locator(".pf-card-detail");
  assert.ok(await detail.evaluate(n=>n.scrollWidth<=n.clientWidth+2),"200% text detail must wrap");
  await toggle.focus();await toggle.press("Space");assert.equal(await toggle.getAttribute("aria-expanded"),"false");
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),raw,"gestures do not modify model");
  await c.close();console.log("PASS mobile scroll/tap/200%",reducedMotion);
 }
 const c=await b.newContext({viewport:{width:1280,height:800},reducedMotion:"no-preference",serviceWorkers:"block"});
 await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
 const p=await c.newPage();await p.clock.setFixedTime(day);await p.addInitScript(({m,key})=>{localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));},{m,key});await p.goto(base+"#/plan/presupuesto/completo");
 const hero=p.locator(".s-budget-full .pf-pressable-card").first(),toggle=hero.locator(".pf-card-detail-toggle");await toggle.waitFor();await hero.scrollIntoViewIfNeeded();
 const box=await hero.boundingBox();assert.ok(box);await p.mouse.move(box.x+10,box.y+10);
 assert.ok(await hero.getAttribute("data-card-hover")!=null,"mouse hover paints only");
 await p.mouse.down();assert.ok(await hero.getAttribute("data-card-pressed")!=null,"mouse press gives brief feedback");await p.mouse.up();assert.equal(await toggle.getAttribute("aria-expanded"),"true");await toggle.click();
 await hero.locator("button.cifra-traza").click();const dialog=p.getByRole("dialog");await dialog.waitFor();assert.equal(await toggle.getAttribute("aria-expanded"),"false","nested trace opens independently");
 await p.keyboard.press("Escape");await dialog.waitFor({state:"hidden"});assert.equal(await toggle.getAttribute("aria-expanded"),"false");
 await p.mouse.move(1,1);assert.equal(await hero.getAttribute("data-card-hover"),null);
 await c.close();console.log("PASS desktop hover/press and nested trace");
 await verifyDetailEscapeFocus(b,base,key);
 await verifyDetailMotion(b,base,key);
}finally{await b.close()}
