import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root="http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1";
const time=new Date("2027-01-02T12:00:00-05:00"),model=seedToModel(initialData(time));
const month=model.months.find(x=>x.kind==="plan"&&x.year===2027&&x.month===1);
model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:10000,sortOrder:1}];
model.txns=Array.from({length:60},(_,i)=>({id:i+1,monthId:month.id,week:1,section:"variable",name:"Comida QA "+i,date:"2027-01-02",amount:2,accountId:1,sortOrder:i+1}));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const failures=[];
function check(ok,message){if(!ok)failures.push(message);}
async function measure(el){
 return el.evaluate(e=>{const r=e.getBoundingClientRect(),v=visualViewport,header=document.querySelector(".shell-top")?.getBoundingClientRect();let top=v.offsetTop; if(header?.height&&header.top<=top+4)top=Math.max(top,header.bottom);for(const n of document.querySelectorAll(".wrap .nav-toggle")){const b=n.getBoundingClientRect();if(b.height&&b.top<=top+4&&b.bottom>top)top=b.bottom;}const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {top:r.top,bottom:r.bottom,corridorTop:top,corridorBottom:Math.min(innerHeight,v.offsetTop+v.height),hit:e.contains(hit),focused:document.activeElement===e,scroll:scrollY};});
}
try{for(const [width,height,font,insets] of [[320,568,"200%",null],[390,844,"200%",{top:47,bottom:34,left:0,right:0}],[667,375,"100%",{top:0,bottom:21,left:44,right:44}]]){
 const cx=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/New_York"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(time);
  await p.addInitScript(({key,model,font,insets})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));addEventListener("DOMContentLoaded",()=>{document.documentElement.style.fontSize=font;if(insets)document.querySelector('meta[name="viewport"]').content+=", viewport-fit=cover";},{once:true});},{key,model,font,insets});
  if(insets){const cdp=await cx.newCDPSession(p);await cdp.send("Emulation.setSafeAreaInsetsOverride",{insets});}
  await p.goto(root+"#/detalle");const search=p.getByRole("searchbox",{name:"Buscar movimientos"});await search.waitFor();
  const original=await p.evaluate(k=>localStorage.getItem(k),key);
  // Native focus considers the field on screen even under the sticky shell.
  // First move the actual field beneath that shell, then use the real F shortcut.
  await search.evaluate(e=>{const h=document.querySelector(".shell-top")?.getBoundingClientRect();const r=e.getBoundingClientRect();const top=h&&h.top<=4?h.bottom:0;document.scrollingElement.scrollBy({top:r.top-top+22,behavior:"instant"});});
  const before=await measure(search);
  await search.focus();await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const after=await measure(search);
  check(before.top<before.corridorTop+1,JSON.stringify({width,before,reason:"must exercise occluded field"}));
  check(after.focused&&after.top>=after.corridorTop-1&&after.bottom<=after.corridorBottom-(insets?.bottom||0)+1&&after.hit,JSON.stringify({width,after,reason:"keyboard field not visible"}));
  // The F hint is also shown on classic Movimientos, so its advertised
  // shortcut must work there, without hijacking typed F inside the input.
  await search.evaluate(e=>{e.blur();const h=document.querySelector(".shell-top").getBoundingClientRect();document.scrollingElement.scrollBy({top:e.getBoundingClientRect().top-h.bottom+22,behavior:"instant"});});
  await p.keyboard.press("f");await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const shortcut=await measure(search);
  check(shortcut.focused&&shortcut.hit&&shortcut.top>=shortcut.corridorTop-1,JSON.stringify({width,shortcut,reason:"F focus below header"}));
  await search.fill("");await p.keyboard.type("f");
  check(await search.inputValue()==="f","typing f must remain a search query");
  await search.fill("");
  const account=p.getByLabel("Filtrar por cuenta",{exact:true});await account.waitFor();
  await account.evaluate(e=>{document.activeElement?.blur?.();const h=document.querySelector(".shell-top").getBoundingClientRect();document.scrollingElement.scrollBy({top:e.getBoundingClientRect().top-h.bottom+22,behavior:"instant"});});
  await account.focus();await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const filtered=await measure(account);check(filtered.focused&&filtered.hit&&filtered.top>=filtered.corridorTop-1,JSON.stringify({width,filtered,reason:"account filter below header"}));
  if(insets?.bottom){
   await search.evaluate(e=>{document.activeElement?.blur?.();const bottom=visualViewport.offsetTop+visualViewport.height;document.scrollingElement.scrollBy({top:e.getBoundingClientRect().bottom-bottom+2,behavior:"instant"});});
   const clipped=await measure(search);
   check(clipped.bottom>clipped.corridorBottom-insets.bottom,JSON.stringify({width,clipped,reason:"safe bottom exercise"}));
   await search.focus();await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const safe=await measure(search);
   check(safe.focused&&safe.hit&&safe.bottom<=safe.corridorBottom-insets.bottom+1&&safe.top>=safe.corridorTop-1,JSON.stringify({width,safe,reason:"safe bottom reveal"}));
   console.log("QA ledger safe bottom",width,JSON.stringify({clipped,safe}));
  }
  check(await p.evaluate(k=>localStorage.getItem(k),key)===original,"focus changed household");
  check(errors.length===0,errors.join("|"));console.log("QA ledger focus",width,font,JSON.stringify({before,after}));
 }finally{await cx.close();}
}assert.deepEqual(failures,[],failures.join("\n"));console.log("PASS ledger focus no hidden input or scroll retry");}
finally{await browser.close();}
