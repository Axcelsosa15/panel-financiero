import "./browserFailureAnnotation.mjs";
import { waitForPageState } from "./browserWait.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {verifyModeNavigation} from "./navModeBrowserCases.mjs";
const root=process.env.DAILY_MOTION_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",today=new Date("2026-12-24T12:00:00-05:00"),m=seedToModel(initialData(today));
m.accounts=[{id:101,name:"Cuenta QA principal",kind:"banco",openingBalance:1000,sortOrder:1},{id:102,name:"Cuenta QA ahorro",kind:"banco",openingBalance:200,sortOrder:2}];
m.budgetLines=Array.from({length:24},(_,i)=>({id:i+1,name:`Categoría QA ${i+1}`,group:"variable",monthlyAmount:100+i,sortOrder:i+1}));
m.txns=Array.from({length:24},(_,i)=>({id:i+1,monthId:m.months[0].id,week:3,section:"variable",name:`Categoría QA ${i+1}`,amount:7+i,date:"2026-12-24",accountId:101,sortOrder:i+1}));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{for(const [width,height,motion] of [[320,568,"no-preference"],[390,844,"reduce"]]){
 const cx=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true,serviceWorkers:"block",reducedMotion:motion,timezoneId:"America/New_York"});await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(today);const prompts=[],errors=[];p.on("dialog",d=>{prompts.push(d.message());return d.dismiss();});p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({key,m})=>{localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",'{"daily":"v3","full":"patrimonial"}');},{key,m});
 await p.goto(root+"#/hoy");await p.locator("h1").first().waitFor();await p.waitForTimeout(250);
 const financial=()=>p.evaluate(k=>{const s=JSON.parse(localStorage.getItem(k));return {txns:s.txns,accounts:s.accounts,budgetLines:s.budgetLines};},key),original=await financial();
 const snapshot=()=>p.evaluate(()=>{const e=document.activeElement,r=e?.getBoundingClientRect(),head=document.querySelector(".s-top,.shell-top")?.getBoundingClientRect(),dock=document.querySelector(".s-flows-bottom,.im-mobile-dock")?.getBoundingClientRect();return {hash:location.hash,y:scrollY,focus:e?.tagName,focusY:r?.top,focusBottom:r?.bottom,header:head?.bottom||0,dock:dock?.height?dock.top:innerHeight};});
 const go=async(loc,hash)=>{await loc.tap();await p.waitForURL("**/#"+hash);await p.waitForTimeout(350);};
 await go(p.locator(".s-view a[href='#/plan/cheque']").first(),"/plan/cheque");assert.ok((await snapshot()).y<24,"fresh Cheque starts at top");
 await go(p.locator(".s-subtabs a[href='#/plan/presupuesto']"),"/plan/presupuesto");assert.ok((await snapshot()).y<24,"fresh Presupuesto starts at top");
 await p.locator(".s-bars li").nth(12).scrollIntoViewIfNeeded();await p.waitForTimeout(200);const reading=await snapshot();assert.ok(reading.y>800);
 await go(p.locator(".s-flows-bottom a[href='#/mas']"),"/mas");await go(p.locator(".s-view a[href='#/patrimonio']").first(),"/patrimonio");
 await p.goBack();await p.waitForURL("**/#/mas");await p.goBack();await p.waitForURL("**/#/plan/presupuesto");
 // The hash precedes the data-backed render and its scroll/focus frame.
 // Sample the same exact reading position and visible focus, not a timer.
 await waitForPageState(p,y=>{
  const e=document.activeElement,r=e?.getBoundingClientRect(),header=document.querySelector(".s-top,.shell-top")?.getBoundingClientRect(),dock=document.querySelector(".s-flows-bottom,.im-mobile-dock")?.getBoundingClientRect();
  return Math.abs(scrollY-y)<=4&&r!=null&&r.top>=(header?.bottom||0)-1&&r.top<(dock?.height?dock.top:innerHeight)-24;
 },reading.y,3000);
 const back=await snapshot();
 assert.ok(Math.abs(back.y-reading.y)<=4,`Back restores reading position: ${JSON.stringify({reading,back})}`);
 assert.ok(back.focusY>=back.header-1&&back.focusY<back.dock-24,`Back restores visible focus: ${JSON.stringify(back)}`);
 await p.keyboard.press("Tab");await p.waitForTimeout(250);const tab=await snapshot();
 assert.ok(Math.abs(tab.y-back.y)<=80,`Next Tab must not jump to beginning of route: ${JSON.stringify({back,tab})}`);
 assert.ok(tab.focusY>=tab.header-1&&tab.focusY<tab.dock-24,`Next Tab remains in reading area: ${JSON.stringify(tab)}`);
 // A later restore must not fight the reader's motion inside the retry window.
 await p.evaluate(y=>window.scrollTo({top:y,behavior:"instant"}),reading.y);await p.goForward();await p.waitForURL("**/#/mas");await p.waitForTimeout(200);
 await p.evaluate(()=>{const native=window.scrollTo.bind(window);window.__retryProbe=[];let moved=false;window.scrollTo=function(options,...args){
  const relevant=location.hash==="#/plan/presupuesto"&&options?.top>400,first=relevant&&!moved;
  // Land short first so a real retry is pending; the reader moves farther up.
  native(first?{...options,top:options.top-120}:options,...args);
  if(relevant){window.__retryProbe.push({kind:"restore",top:options.top,landed:scrollY});if(first){moved=true;setTimeout(()=>{native({top:options.top-240,behavior:"instant"});window.__retryProbe.push({kind:"reader",top:scrollY});},30);}}
 };});
 await p.goBack();await p.waitForURL("**/#/plan/presupuesto");
 await waitForPageState(p,()=>window.__retryProbe.some(e=>e.kind==="reader"),undefined,3000);
 await p.waitForTimeout(350);const retry=await p.evaluate(()=>({y:scrollY,events:window.__retryProbe}));
 assert.deepEqual(retry.events.map(e=>e.kind),["restore","reader"]);assert.ok(retry.events[0].landed<retry.events[0].top-4&&retry.events[1].top<retry.events[0].landed-1,"Exercise an actually pending retry and a real reader movement");assert.equal(retry.y,retry.events[1].top,"A reader's upward movement wins over a stale retry");
 // Nor may it move the page under a finger that is already down: the click
 // would land on whatever link slid beneath it. The first landing falls short,
 // as when a page is still growing, and the press starts before the retry.
 await p.goForward();await p.waitForURL("**/#/mas");await p.waitForTimeout(200);
 await p.evaluate(()=>{const native=top=>document.scrollingElement.scrollTo({top,behavior:"instant"});window.__pressProbe=[];window.__pressSeen=false;window.scrollTo=options=>{const first=options?.top>400&&window.__pressProbe.length===0;native(first?options.top-240:options.top);if(location.hash!=="#/plan/presupuesto"||!(options?.top>400))return;window.__pressProbe.push(scrollY);if(first)setTimeout(()=>{document.querySelector("h1").dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,pointerType:"touch"}));window.__pressSeen=true;},30);};});
 await p.goBack();await p.waitForURL("**/#/plan/presupuesto");await waitForPageState(p,()=>window.__pressSeen===true,undefined,3000);await p.waitForTimeout(350);const press=await p.evaluate(()=>({y:scrollY,landings:window.__pressProbe}));
 assert.equal(press.landings.length,1,`A press cancels the pending scroll retry: ${JSON.stringify(press)}`);assert.equal(press.y,press.landings[0],"The page stays still under the finger");
 // Same rule for the first landing, which waits one frame: a press that starts
 // in between keeps the page where the finger found it.
 await p.goForward();await p.waitForURL("**/#/mas");await p.waitForTimeout(200);
 await p.evaluate(()=>{window.__pressProbe=[];window.__firstFrameProbe={presses:0,frames:0};window.scrollTo=options=>{document.scrollingElement.scrollTo(options);if(location.hash==="#/plan/presupuesto"&&options?.top>400)window.__pressProbe.push(scrollY);};const frame=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=run=>{const tracked=location.hash==="#/plan/presupuesto";const id=frame(time=>{if(tracked)window.__firstFrameProbe.frames++;run(time);});if(tracked)queueMicrotask(()=>{document.body.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,pointerType:"touch"}));window.__firstFrameProbe.presses++;});return id;};});
 await p.goBack();await p.waitForURL("**/#/plan/presupuesto");await waitForPageState(p,()=>window.__firstFrameProbe.presses>0&&window.__firstFrameProbe.frames>0,undefined,3000);await p.waitForTimeout(350);
 assert.deepEqual(await p.evaluate(()=>window.__pressProbe),[],"A press before the first landing cancels it");
 assert.deepEqual(await financial(),original);assert.deepEqual(prompts,[]);assert.deepEqual(errors,[]);
 console.log("PASS daily navigation continuity",width,motion,JSON.stringify({reading,back,tab,retry}));await cx.close();
}
for(const daily of ["actual","v3"]){
 const cx=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(today);
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({key,m,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));}},{key,m,daily});
 const visible=()=>{
   const tabs=document.querySelector(".s-subtabs"),active=tabs?.querySelector('[aria-current="page"]');
   if(!active)return false;
   const bar=tabs.getBoundingClientRect(),item=active.getBoundingClientRect();
   return item.left>=bar.left-1&&item.right<=bar.right+1;
 };
 await p.goto(root+"#/metas/etapas");await p.locator(".s-subtabs [aria-current=page]").waitFor();
 const original=await p.evaluate(k=>localStorage.getItem(k),key);
 assert.equal(await p.evaluate(visible),true);
 for(const width of [320,390,430]){
  await p.setViewportSize({width,height:844});await waitForPageState(p,visible,undefined,4000);
  await p.evaluate(()=>{document.documentElement.style.fontSize="200%";});
  await waitForPageState(p,visible,undefined,4000);
  await p.evaluate(()=>{document.documentElement.style.fontSize="100%";});
  await waitForPageState(p,visible,undefined,4000);
  assert.equal(await p.locator(".s-subtabs [aria-current=page]").innerText(),"Etapas");
  assert.ok(p.url().endsWith("#/metas/etapas"),"resize does not navigate");
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"tab scroll remains internal");
 }
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),original);assert.deepEqual(errors,[]);
 await cx.close();console.log("PASS",daily,"responsive active tab 320/390/430 and 200% text");
}
await verifyModeNavigation(browser,root,key,m,today);
}finally{await browser.close();}
