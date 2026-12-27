import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root=process.env.SHEET_TEST_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",today=new Date(2026,11,24,12),model=seedToModel(initialData(today));
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {
 for(const [width,height,reducedMotion] of [[320,568,"no-preference"],[390,844,"no-preference"],[430,932,"no-preference"],[390,844,"reduce"]]) {
  const cx=await b.newContext({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion,serviceWorkers:"block",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({key,model})=>{localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",'{"daily":"v3","full":"patrimonial"}');window.__sheetReturns=[];const original=Element.prototype.animate;Element.prototype.animate=function(...args){const a=original.apply(this,args);if(this.classList.contains("s-sheet-quick")){a.pause();a.currentTime=60;window.__sheetReturns.push(a);}return a;};},{key,model});
  await p.goto(root+"#/hoy");const opener=p.locator(".s-bottom-add");await opener.tap();const sheet=p.getByRole("dialog",{name:"Gasto rápido"});await sheet.waitFor();await p.waitForTimeout(350);
  const amount=sheet.locator("#s-quick-amount");await amount.fill("8.75");
  const cdp=await cx.newCDPSession(p);const y=()=>sheet.evaluate(e=>e.getBoundingClientRect().top);
  const touch=(type,Y)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"||type==="touchCancel"?[]:[{x:120,y:Y}]});
  const drag=async(start,delta)=>{await touch("touchStart",start);for(let i=1;i<=6;i++){await touch("touchMove",start+delta*i/6);await p.waitForTimeout(30);}await p.waitForTimeout(100);};
  const rest=await y();await drag(rest+14,60);assert.ok(Math.abs((await y())-rest-60)<3,"First swipe follows finger");await touch("touchEnd");
  await p.waitForTimeout(40);
  if(reducedMotion==="reduce") {
    assert.equal(await p.evaluate(()=>window.__sheetReturns.length),0);
    assert.ok(Math.abs((await y())-rest)<2,"Reduced motion returns immediately");
  } else {
    assert.equal(await p.evaluate(()=>window.__sheetReturns.length),1);
    const mid=await y();assert.ok(mid>rest&&mid<rest+60);
    await drag(mid+14,35);const during=await y();
    console.log("interruption",width,{rest,mid,during,expected:mid+35});
    assert.ok(Math.abs(during-mid-35)<3,"Second swipe must take over from the visible position, not fight the return animation");
    assert.equal(await p.evaluate(()=>window.__sheetReturns[0].playState),"idle","The previous return cannot keep moving the new gesture");
    await touch("touchCancel");await p.waitForTimeout(40);
    assert.equal(await p.evaluate(()=>window.__sheetReturns.length),2,"Canceled gesture settles rather than closes");
    await p.emulateMedia({reducedMotion:"reduce"});await p.waitForTimeout(100);
    assert.equal(await p.evaluate(()=>window.__sheetReturns.at(-1).playState),"idle","Dynamic reduced motion stops settling");
    assert.ok(Math.abs((await y())-rest)<2,"Reduced motion restores rest position");
  }
  assert.equal(await amount.inputValue(),"8.75");
  const modelBefore=await p.evaluate(k=>localStorage.getItem(k),key);
  if(reducedMotion!=="reduce"){
    // Escape can dismiss while a finger is still holding the sheet down.
    // The closing animation must start at the visible offset, not jump up to
    // its rest position, and the old surface must release its pointer.
    await p.emulateMedia({reducedMotion:"no-preference"});await p.waitForTimeout(350);
    const beforeCloseRest=await y();
    await p.evaluate(()=>{
      const sheet=document.querySelector(".s-sheet-quick"),handle=sheet.querySelector(".s-card-head");
      handle.addEventListener("pointerdown",e=>{window.__activeDragPointer=e.pointerId;},{once:true});
      const observer=new MutationObserver(()=>{if(sheet.parentElement?.classList.contains("is-saliendo")){
        window.__activeDragClose={offset:parseFloat(sheet.style.getPropertyValue("--hoja-y"))||0,transform:sheet.style.transform,captured:handle.hasPointerCapture(window.__activeDragPointer)};observer.disconnect();
      }});observer.observe(sheet.parentElement,{attributes:true,attributeFilter:["class"]});
    });
    await drag(beforeCloseRest+14,60);assert.ok(Math.abs((await y())-beforeCloseRest-60)<3);
    await p.keyboard.press("Escape");await sheet.waitFor({state:"detached"});await touch("touchCancel");
    const closed=await p.evaluate(()=>window.__activeDragClose);
    assert.ok(Math.abs(closed.offset-60)<3,`Exit begins at visible offset: ${JSON.stringify(closed)}`);
    assert.equal(closed.transform,"");assert.equal(closed.captured,false,"Closing releases active drag pointer");
    await opener.tap();await sheet.waitFor();await p.waitForTimeout(350);assert.equal(await amount.inputValue(),"8.75");
    // Crossing the desktop breakpoint mid-swipe should cancel the mobile
    // gesture, not leave a translated dialog or let pointerup close it.
    const rotatedRest=await y();
    await drag(rotatedRest+14,60);
    await p.setViewportSize({width:900,height});await p.waitForTimeout(180);
    assert.equal(await sheet.evaluate(n=>n.style.transform),"","Desktop dialog is not left translated after rotation");
    await touch("touchEnd");assert.equal(await sheet.isVisible(),true,"Release after rotation does not close the dialog");
    await p.setViewportSize({width,height});await p.waitForTimeout(350);
    assert.equal(await amount.inputValue(),"8.75");
    await p.emulateMedia({reducedMotion:"reduce"});
  }
  await drag(rest+14,Math.min(350,height*.6));await touch("touchEnd");await sheet.waitFor({state:"detached"});
  assert.ok(await opener.evaluate(e=>document.activeElement===e));await opener.tap();await sheet.waitFor();
  assert.equal(await amount.inputValue(),"8.75","Dismissed capture preserves draft");
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),modelBefore,"Gesture never writes financial data");
  assert.deepEqual(errors,[]);await cx.close();console.log("PASS sheet interruption",width,reducedMotion);
 }
}finally{await b.close();}
