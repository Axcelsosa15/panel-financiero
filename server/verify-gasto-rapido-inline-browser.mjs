/** The inline capture CTA must not be hidden by the mobile dock. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root="http://127.0.0.1:4173/panel-financiero/",today=new Date("2026-12-22T12:00:00-05:00");
const m=seedToModel(initialData(today));
m.categories.push(...["Gasolina","Comida fuera","Suscripciones","Farmacia"].map((name,i)=>({id:901+i,name,group:"variable",sortOrder:901+i})));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
for(const [width,height] of [[320,568],[390,844],[430,932]])for(const daily of ["actual","v3"])for(const glass of [false,true]){
 const cx=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 const p=await cx.newPage();await p.clock.setFixedTime(today);await p.addInitScript(({m,daily,glass})=>{
 localStorage.setItem("panel-financiero-model-v1",JSON.stringify(m));localStorage.setItem("panel-financiero-layout-version",daily);localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"actual",daily}));
 if(glass)localStorage.setItem("panel-financiero-vidrio","on");else localStorage.removeItem("panel-financiero-vidrio");
 },{m,daily,glass});await p.goto(root+"#/hoy/anotar");
 const f=p.locator("form.s-quick"),amount=f.locator("#s-quick-amount");await f.waitFor();assert.equal(await f.locator(".s-primary").evaluate(n=>getComputedStyle(n).position),"static","disabled save action does not cover fields");await amount.fill("125.50");
 const label=daily+" "+width+" "+(glass?"glass":"normal");
 const checkCTA=async()=>assert.ok(await f.locator(".s-primary").evaluate(node=>{
  const r=node.getBoundingClientRect(),dock=document.querySelector(".s-flows-bottom").getBoundingClientRect(),add=document.querySelector(".s-bottom-add").getBoundingClientRect();
  const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
  return r.top>=0&&r.bottom<=Math.min(dock.top,add.top)+1&&node.contains(hit);
 }),label+": CTA visible fuera del dock");
 await checkCTA();
 await f.getByRole("button",{name:/Añadir detalles/}).click();
 await f.getByRole("combobox",{name:"Cuenta",exact:true}).selectOption("new");
 await amount.focus();
 const nodes=await f.locator("button:not([disabled]):not([tabindex='-1']),input:not([disabled]),select:not([disabled]),a[href]").count();
 for(let i=0;i<nodes-1;i++){
  await p.keyboard.press("Tab");
  const focus=await f.evaluate(node=>{
   const a=document.activeElement,r=a.getBoundingClientRect(),save=node.querySelector(".s-primary"),s=save.getBoundingClientRect(),dock=document.querySelector(".s-flows-bottom").getBoundingClientRect(),add=document.querySelector(".s-bottom-add").getBoundingClientRect();
   const before=Boolean(a.compareDocumentPosition(save)&Node.DOCUMENT_POSITION_FOLLOWING);
   return {inside:node.contains(a),text:a.getAttribute("aria-label")||a.placeholder||a.textContent.trim()||a.type,
    visible:r.top>=-1&&r.bottom<=Math.min(dock.top,add.top)+1,blocked:before&&r.bottom>s.top+1&&r.top<s.bottom};
  });
  assert.ok(focus.inside&&focus.visible&&!focus.blocked,label+" Tab muestra "+focus.text+" "+JSON.stringify(focus));
 }
 await checkCTA();
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+" no overflow");
 await cx.close();console.log("PASS",label);
}
}finally{await browser.close();}
