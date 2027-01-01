import "./browserFailureAnnotation.mjs";
import {waitForPageState} from "./browserWait.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {seedToModel} from "../src/clientStore.js";
import {initialData} from "./initial.js";
const now=new Date("2026-12-24T12:00:00-05:00"),m=seedToModel(initialData(now)),key="panel-financiero-model-v1";
m.txns=[];m.debts=[];m.manualPayments=[];m.accounts=[];m.settings.emergencyFund=null;
const root=process.env.FUND_ROUTE_ROOT||"http://127.0.0.1:4173/panel-financiero/";
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [width,daily,full] of [[320,"actual","actual"],[390,"v3","patrimonial"],[430,"actual","actual"],[1280,"v3","patrimonial"]]){
  const cx=await b.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  try{
   await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(now);const errors=[];p.on("pageerror",e=>errors.push(e.message));
   await p.addInitScript(({m,key,width,daily,full})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));}if(width===320)addEventListener("DOMContentLoaded",()=>{document.documentElement.style.fontSize="200%";});},{m,key,width,daily,full});
   await p.goto(root+"#/etapas");
   const link=p.getByRole("link",{name:"Revisar: Fondo equivalente a 13 semanas de gasto",exact:true});
   await link.waitFor();assert.equal(await link.getAttribute("href"),"#/metas/resumen#s-rm-fondo");
   const before=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   await link.click();await p.waitForURL(u=>u.hash==="#/metas/resumen#s-rm-fondo");
   const fund=p.getByRole("region",{name:"Fondo de emergencia",exact:true});await fund.waitFor();
   await waitForPageState(p,()=>document.activeElement?.id==="s-rm-fondo",undefined,5000);
   const placement=await p.evaluate(()=>({heading:document.getElementById("s-rm-fondo").getBoundingClientRect().top,cover:document.querySelector(".s-top")?.getBoundingClientRect().bottom||0,bottom:innerHeight}));
   assert.ok(placement.heading>=placement.cover-2&&placement.heading<placement.bottom-44,JSON.stringify(placement)+" direct fund anchor must be visible");
   const editor=fund.getByLabel("Fondo de emergencia",{exact:true});
   if(!await editor.isVisible()){const disclosure=fund.locator("summary").first();await disclosure.click();}
   await editor.fill("123.45");await editor.press("Enter");
   await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)).settings.emergencyFund===123.45,key);
   const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   for(const table of ["accounts","txns","debts","manualPayments","savings"])assert.deepEqual(after[table],before[table]);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
   console.log("PASS fund criterion opens actual editor even before first movement",width,daily,full);
  }finally{await cx.close();}
 }
}finally{await b.close();}
