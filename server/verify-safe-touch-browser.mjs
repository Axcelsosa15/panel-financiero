import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
const root="http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1";
const time=new Date("2027-01-02T12:00:00-05:00"),raw=initialData(time);
raw.debts.push({name:"Deuda QA",currentBalance:1500,originalBalance:2000,apr:.16,minPayment:80,dueDay:16,sortOrder:1});
const model=seedToModel(raw);model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:900,sortOrder:1}];
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const failures=[];
function check(ok,message){if(!ok)failures.push(message);}
async function context(width,height,daily,font,insets){
 const cx=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 const p=await cx.newPage();await p.clock.setFixedTime(time);const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({key,model,daily,font,insets})=>{
  if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));
  localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));
  addEventListener("DOMContentLoaded",()=>{document.documentElement.style.fontSize=font;if(insets){const viewport=document.querySelector('meta[name="viewport"]');viewport.content+=", viewport-fit=cover";}},{once:true});
 },{key,model,daily,font,insets});
 if(insets){const cdp=await cx.newCDPSession(p);await cdp.send("Emulation.setSafeAreaInsetsOverride",{insets});}
 return {cx,p,errors};
}
async function geometry(el){
 return el.evaluate(e=>{const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom,hit:e.contains(hit),text:e.innerText||e.getAttribute("aria-label")};});
}
try{
 for(const [width,height,daily,font,insets] of [
 [320,844,"actual","100%",null],[320,844,"v3","100%",null],
 [320,844,"actual","200%",null],[390,844,"v3","200%",null],
 [320,844,"actual","100%",{top:47,bottom:34,left:0,right:0}],
 [390,844,"v3","200%",{top:47,bottom:34,left:0,right:0}],
 [667,375,"actual","100%",{top:0,bottom:21,left:44,right:44}]
 ]){
  const {cx,p,errors}=await context(width,height,daily,font,insets),tag=[width,height,daily,font,!!insets].join("/");
  try{
   await p.goto(root+"#/hoy");const nav=p.getByRole("navigation",{name:"Flujos (abajo)",exact:true});await nav.waitFor();
   const viewport=await p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
   check(viewport.width===width&&viewport.scroll<=width+1,tag+" viewport "+JSON.stringify(viewport));
   for(const el of await nav.locator("a,button").all()){
    const g=await geometry(el);check(g.w>=44&&g.h>=44&&g.hit,tag+" dock "+JSON.stringify(g));
    if(insets)check(g.x>=insets.left-1&&g.right<=width-insets.right+1&&g.bottom<=height-insets.bottom+1,tag+" dock safe "+JSON.stringify(g));
   }
   const before=await p.evaluate(k=>localStorage.getItem(k),key);
   const search=p.getByRole("button",{name:"Buscar en el panel",exact:true});await search.click();
   const dialog=p.getByRole("dialog",{name:"Buscar en el panel"});await dialog.waitFor();
   const input=dialog.getByRole("combobox",{name:"Buscar una pantalla"});await input.fill("Cheque");
   const field=await geometry(input);
   check(field.hit&&field.w>=44&&field.h>=44,tag+" search "+JSON.stringify(field));
   if(insets)check(field.x>=insets.left-1&&field.right<=width-insets.right+1&&field.y>=insets.top-1,tag+" search safe "+JSON.stringify(field));
   check(await p.evaluate(k=>localStorage.getItem(k),key)===before,tag+" search changed household");
   check(errors.length===0,tag+" page errors "+errors.join("|"));
   console.log("QA safe dock and search",tag,JSON.stringify(field));
  }finally{await cx.close();}
 }
 // Full presentation's separate palette uses the same physical safe edges.
 for(const [width,height,insets] of [[667,375,{top:0,bottom:21,left:44,right:44}],[390,844,{top:47,bottom:34,left:0,right:0}]]){
  const {cx,p,errors}=await context(width,height,"actual","100%",insets),tag=[width,height,"full"].join("/");
  try{
   await p.goto(root+"#/panorama");
   const button=p.getByRole("button",{name:"Salto rápido",exact:true});await button.waitFor();await button.click();
   const dialog=p.getByRole("dialog",{name:"Salto rápido"});await dialog.waitFor();
   const field=dialog.getByRole("combobox",{name:"Buscar comando"});
   await field.fill("Cheque");
   const g=await geometry(field);
   check(g.hit&&g.x>=insets.left-1&&g.right<=width-insets.right+1&&g.y>=insets.top-1,tag+" palette "+JSON.stringify(g));
   check(errors.length===0,tag+" page errors "+errors.join("|"));
   console.log("QA full search",tag,JSON.stringify(g));
  }finally{await cx.close();}
 }
 // Confirm landscape payment amount receives real hit and submit remains reachable.
 for(const [width,height,insets] of [[667,375,null],[667,375,{top:0,bottom:21,left:44,right:44}],[844,390,null]]){
  const {cx,p,errors}=await context(width,height,"actual","100%",insets),tag=[width,height,!!insets].join("/");
  try{
   await p.goto(root+"#/deudas");const debt=model.debts.find(x=>x.name==="Deuda QA");
   await p.locator("#deuda-"+debt.id+" .credit-toggle").click();
   await p.getByRole("button",{name:"Registrar un pago de "+debt.name}).click();
   const d=p.getByRole("dialog",{name:"Pago de "+debt.name});await d.waitFor();
   const amount=d.getByRole("textbox",{name:"Monto del pago"});await amount.focus();await amount.scrollIntoViewIfNeeded();
   const g=await geometry(amount);check(g.hit&&g.w>=44&&g.h>=44,tag+" payment input "+JSON.stringify(g));
   const submit=d.getByRole("button",{name:"Registrar pago"});await submit.scrollIntoViewIfNeeded();
   const s=await geometry(submit);check(s.hit&&s.w>=44&&s.h>=44,tag+" payment submit "+JSON.stringify(s));
   if(insets)check(s.bottom<=height-insets.bottom+1,tag+" submit safe "+JSON.stringify(s));
   const before=await p.evaluate(k=>localStorage.getItem(k),key);
   const close=d.getByRole("button",{name:"Cerrar",exact:true});await close.scrollIntoViewIfNeeded();
   const c=await geometry(close);check(c.hit&&c.w>=44&&c.h>=44,tag+" payment close "+JSON.stringify(c));
   await close.click();await d.waitFor({state:"detached"});
   check(await p.evaluate(k=>localStorage.getItem(k),key)===before,tag+" close changed household");
   check(errors.length===0,tag+" page errors "+errors.join("|"));
   console.log("QA landscape payment",tag,JSON.stringify(g),JSON.stringify(s));
  }finally{await cx.close();}
 }
 assert.deepEqual(failures,[],failures.join("\n"));
 console.log("PASS safe touch: dock, search, landscape payment, no writes");
}finally{await browser.close();}
