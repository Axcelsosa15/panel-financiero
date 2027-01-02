import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
const key="panel-financiero-model-v1",root=process.env.QA_BASE_URL||"http://127.0.0.1:4173/panel-financiero/";
const today=new Date("2026-12-22T12:00:00-05:00"), model=seedToModel(initialData(today));
model.months=[{id:101,year:2026,month:11,kind:"plan",label:"Nov-2026",sortOrder:202611},{id:102,year:2026,month:12,kind:"history",label:"Hist Dic 2026 (legado)",sortOrder:302612}];
model.txns=[{id:301,creationId:"a".repeat(32),monthId:102,week:3,section:"variable",name:"QA historial",amount:25.01,date:"2026-12-18",sortOrder:1,time:null,mood:null,accountId:null,transferGroupId:null,transferLeg:null}];
model.settings.monthChoice="AUTO";delete model.settings.automaticPlanMonth;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [width,daily,full,route] of [[320,"actual","actual","/hoy"],[390,"v3","actual","/hoy"],[430,"actual","actual","/plan/mes/101"],[1280,"actual","actual","/mes/101"],[1440,"actual","patrimonial","/mes/101"]].filter(x=>!process.env.ONLY_CLASSIC||x[0]>=1280)){
   const c=await browser.newContext({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
   try {
    await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
    await c.addInitScript(({key,model,daily,full})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));}},{key,model,daily,full});
    const p=await c.newPage();p.setDefaultTimeout(12000);await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));
    await p.goto(root+"#"+route);
    if(route==="/hoy"){
      await p.getByText("Este mes está en Historial, no en el plan.",{exact:true}).waitFor();
      assert.equal(await p.getByRole("button",{name:/Crear Dic/i}).count(),0);
      await p.getByRole("link",{name:"Abrir mes",exact:true}).click();
    }else{
      const form=p.getByRole("button",{name:"Abrir mes",exact:true});
      await p.getByLabel("Mes nuevo").selectOption("12");
      await p.getByLabel("Año",{exact:true}).fill("2026");
      await form.waitFor();await form.click();
    }
    await p.waitForURL(u=>u.hash==="#/plan/mes/102"||u.hash==="#/mes/102");
    await p.getByRole("checkbox",{name:"Seleccionar QA historial",exact:true}).waitFor();
    const got=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    assert.deepEqual(got.months,model.months,"meses existentes intactos, no duplicación");
    assert.deepEqual(got.txns,model.txns,"movimientos históricos intactos");
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    assert.deepEqual(errors,[]);
    if(width===390 && process.env.CAPTURAS)await p.screenshot({path:`${process.env.CAPTURAS}/civil-month-history-390.png`});
    console.log("PASS mes civil",width,route,"abre existente y conserva ambos libros");
   } finally {await c.close();}
 }
}finally{await browser.close();}
