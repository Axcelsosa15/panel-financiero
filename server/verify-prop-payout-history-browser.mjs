// A final account status must not erase a dated, positive recorded payout.
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
const origin=process.env.PROP_PREVIEW_ORIGIN||"http://127.0.0.1:4173",base=origin+"/panel-financiero/";
const key="panel-financiero-model-v1",today=new Date("2026-12-15T12:00:00-05:00");
const fixture=seedToModel(initialData(today));
fixture.propEvals=[
  {id:1,firmName:"Lucid QA",label:"Cuenta 1",cost:150,status:"pagada",purchaseDate:"2026-11-10",payoutAmount:1200,payoutDate:"2026-11-20",sortOrder:1},
  {id:2,firmName:"Alpha QA",label:"Cuenta 2",cost:150,status:"quemada",purchaseDate:"2026-11-11",payoutAmount:null,payoutDate:null,sortOrder:2}
];
fixture.txns=[];
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {
  for(const [width,height,font,full] of [[320,568,"200%","actual"],[390,844,null,"patrimonial"],[1280,900,null,"actual"]]){
    const cx=await browser.newContext({viewport:{width,height},hasTouch:width<700,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
    try{
      await cx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
      const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);
      await p.addInitScript(({fixture,key,font,full})=>{
        if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));
        localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full}));
        if(font)addEventListener("DOMContentLoaded",()=>document.documentElement.style.fontSize=font);
      },{fixture,key,font,full});
      await p.goto(base+"#/prop-firms");
      const payout=p.locator(".ops-cell").filter({has:p.getByText("Pagos recibidos",{exact:true})});
      const approved=p.locator(".ops-cell").filter({has:p.getByText("Aprobadas",{exact:true})});
      await payout.waitFor();const before=JSON.parse(await p.evaluate(k=>localStorage.getItem(k),key));
      const summary=async()=>[await payout.locator(".ops-value").innerText(),await payout.locator(".ops-meta").innerText(),await approved.locator(".ops-value").innerText(),await approved.locator(".ops-meta").innerText()];
      const old=await summary();
      assert.match(old[0],/\$1,200/);assert.match(old[1],/\$900/);assert.match(old[3],/50%/);
      await p.getByLabel("Estado de Lucid QA",{exact:true}).selectOption("quemada");
      for(let i=0;i<40;i++){const v=JSON.parse(await p.evaluate(k=>localStorage.getItem(k),key));if(v.propEvals.find(r=>r.id===1)?.status==="quemada")break;await p.waitForTimeout(100);}
      await p.getByText("Cobro registrado · la cuenta está quemada",{exact:true}).waitFor();
      const after=JSON.parse(await p.evaluate(k=>localStorage.getItem(k),key));
      const paid=after.propEvals.find(r=>r.id===1);
      assert.equal(paid.status,"quemada");assert.equal(paid.payoutAmount,1200);assert.equal(paid.payoutDate,"2026-11-20");
      assert.deepEqual(await summary(),old,"payout, net and approval stay consistent");
      assert.deepEqual(after.txns,before.txns);assert.deepEqual(after.accounts,before.accounts);
      await p.reload();await payout.waitFor();assert.deepEqual(await summary(),old);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
      if(width===390&&process.env.PAYOUT_SCREENSHOT)await p.screenshot({path:process.env.PAYOUT_SCREENSHOT});
      console.log("PASS burned evaluation preserves dated payout, net and approval at reload",width,full);
    }finally{await cx.close();}
  }
}finally{await browser.close();}
