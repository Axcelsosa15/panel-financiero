/** PF-AUDIT-096: the composition chart must never erase an actual deficit. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",now=new Date("2026-12-24T12:00:00-05:00");
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [width,full,zoom] of [[320,"actual",200],[390,"patrimonial",100],[430,"actual",100],[1280,"patrimonial",100]])for(const mixed of [true,false]){
  const m=seedToModel(initialData(now));
  m.accounts=[{id:1,name:"Banco sobregiro QA",kind:"banco",openingBalance:-200.01,sortOrder:1}];
  if(mixed){
   m.investments=[{id:1,name:"Posición QA",assetClass:"otro",currentValue:100.01,costBasis:90,sortOrder:1}];
   m.debts=[{id:1,name:"Deuda QA",currentBalance:100.01,minPayment:10,apr:.15,dueDay:15,sortOrder:1}];
   m.savings=[{id:1,name:"Saldo sin confirmar QA",balance:null,sortOrder:1}];
  }
  const cx=await browser.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  try{
   await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(now);p.setDefaultTimeout(8000);
   await p.addInitScript(({key,m,full,zoom})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full}));addEventListener("DOMContentLoaded",()=>{document.documentElement.style.fontSize=zoom+"%";});},{key,m,full,zoom});
   await p.goto(root+"#/balance");const top=p.locator(".balance-tower .ops-cell").filter({has:p.locator(".ops-label",{hasText:"Líquido"})});await top.waitFor();
   const before=await p.evaluate(k=>localStorage.getItem(k),key);
   const expected="-$200.01",norm=s=>s.replace(/−/g,"-");
   assert.equal(norm(await top.locator(".ops-value").innerText()),expected);
   const composition=p.locator(".panel.composition");
   await composition.waitFor();
   const row=label=>composition.locator("li").filter({hasText:label});
   assert.equal(norm(await row("Líquido").locator("strong").innerText()),expected,"legend preserves actual signed amount");
   assert.doesNotMatch(await row("Líquido").innerText(),/\d+%/);
   if(mixed){
    assert.equal(await row("Inversiones").locator("strong").innerText(),"$100.01");
    assert.equal(await row("Pasivos").locator("strong").innerText(),"$100.01");
    assert.equal(await row("Ahorros").locator("strong").innerText(),"—","unknown savings are not zero");
    const widths=await composition.locator(".composition-segment").evaluateAll(nodes=>nodes.map(n=>parseFloat(n.style.width)));
    assert.deepEqual(widths,[50,50],"deficit does not become positive bar width");
   }else assert.equal(await composition.locator(".composition-bar").count(),0,"negative-only household still has signed legend, not an empty bar");
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
   if(mixed&&width===390&&process.env.COMPOSITION_SCREENSHOT)await composition.screenshot({path:process.env.COMPOSITION_SCREENSHOT});
   assert.deepEqual(errors,[]);
   console.log("PASS composition",width,full,zoom,mixed?"mixed":"negative only");
  }finally{await cx.close();}
 }
}finally{await browser.close();}
