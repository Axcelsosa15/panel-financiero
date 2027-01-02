import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root="http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",date=new Date("2027-01-02T12:00:00-05:00");
const model=seedToModel(initialData(date));model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000,sortOrder:1}];
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const failed=[], check=(ok,msg)=>{if(!ok)failed.push(msg)};
try{
 for(const mode of ["actual","v3","patrimonial"])for(const [width,height,font,insets] of [
 [320,844,100,null],[320,844,100,{top:47,bottom:34,left:0,right:0}],[320,568,200,{top:47,bottom:34,left:0,right:0}],[390,844,200,{top:47,bottom:34,left:0,right:0}],[430,932,100,null],[430,932,200,{top:47,bottom:34,left:0,right:0}],[667,375,100,{top:0,bottom:21,left:44,right:44}] ]){
  const cx=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  try{
   await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   const p=await cx.newPage();await p.clock.setFixedTime(date);const errors=[];p.on("pageerror",e=>errors.push(e.message));
   await p.addInitScript(({model,key,mode,font,insets})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:mode==="patrimonial"?"v3":mode,full:"patrimonial"}));localStorage.setItem("panel-financiero-vidrio","on");addEventListener("DOMContentLoaded",()=>{document.documentElement.style.fontSize=font+"%";if(insets)document.querySelector('meta[name="viewport"]').content+=", viewport-fit=cover";},{once:true});},{model,key,mode,font,insets});
   if(insets){const cdp=await cx.newCDPSession(p);await cdp.send("Emulation.setSafeAreaInsetsOverride",{insets});}
   await p.goto(root+(mode==="patrimonial"?"#/inmersiva/hoy":"#/hoy"));await p.locator("html[data-vidrio]").waitFor();
   const dock=p.locator(mode==="patrimonial"?".im-mobile-dock":".s-flows-bottom");await dock.waitFor();
   await p.evaluate(()=>document.fonts.ready);
   const layout=await dock.evaluate(n=>{const box=n.getBoundingClientRect(),rect=e=>{const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {x:r.x,right:r.right,y:r.y,bottom:r.bottom,width:r.width,height:r.height,hit:e.contains(hit),label:e.innerText||e.getAttribute("aria-label"),labelFit:(()=>{const text=e.querySelector(".s-flow-label");return !text||text.scrollWidth<=text.clientWidth+1})()}};return {dock:{x:box.x,right:box.right,bottom:box.bottom,top:box.top},targets:[...n.querySelectorAll("a,button")].filter(e=>e.offsetParent).map(rect),inner:innerWidth,scroll:document.documentElement.scrollWidth};});
   const tag=[mode,width,height,font,!!insets].join("/");
   check(layout.inner===width&&layout.scroll<=width+1,tag+" viewport "+JSON.stringify(layout));
   const safe=insets||{left:0,right:0,bottom:0,top:0};
   check(layout.dock.x>=safe.left-1&&layout.dock.right<=width-safe.right+1&&layout.dock.bottom<=height-safe.bottom+1,tag+" dock unsafe "+JSON.stringify(layout.dock));
   for(const t of layout.targets){check(t.width>=43.99&&t.height>=43.99&&t.hit&&t.labelFit,tag+" touch "+JSON.stringify(t));check(t.x>=safe.left-1&&t.right<=width-safe.right+1&&t.bottom<=height-safe.bottom+1,tag+" touch unsafe "+JSON.stringify(t));}
   const original=await p.evaluate(k=>localStorage.getItem(k),key);
   const dest=mode==="patrimonial"?"Cheques":"Presupuesto";
   const link=dock.getByRole("link",{name:dest,exact:true}),href=await link.getAttribute("href");
   assert.match(href,mode==="patrimonial"?/^#\/cheque(?:$|\/)/:/^#\/plan(?:$|\/)/,"known destination");
   await link.tap();await p.waitForURL(url=>url.hash===href);
   check(await p.evaluate(k=>localStorage.getItem(k),key)===original,tag+" nav changed financial model");
   check(errors.length===0,tag+" "+errors.join("|"));
   console.log("QA glass",tag,JSON.stringify(layout));
  }finally{await cx.close();}
 }
 assert.deepEqual(failed,[],failed.join("\n"));console.log("PASS glass safe edges and physical targets emulated");
}finally{await browser.close();}
