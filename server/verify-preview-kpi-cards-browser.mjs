/** Added opt-in details for legacy debt, simulator, capital and funding cards. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root="http://127.0.0.1:4173/panel-financiero/", key="panel-financiero-model-v1",date=new Date("2026-12-24T12:00:00-05:00");
const fixture=seedToModel(initialData(date));
fixture.debts=[{id:1,name:"Tarjeta QA KPI",currentBalance:123.45,apr:.25,minPayment:10.01,inCollection:"Sí",settlementOffer:80.02,sortOrder:1},{id:2,name:"Préstamo QA KPI",currentBalance:400.05,apr:.12,minPayment:25.06,sortOrder:2}];
fixture.investments=[{id:1,name:"Posición QA KPI",currentValue:123.45,costBasis:100.01,sortOrder:1},{id:2,name:"Sin valor QA KPI",currentValue:null,costBasis:50,sortOrder:2}];
fixture.savings=[{id:1,name:"Fondo QA KPI",balance:25.02,apr:.05,sortOrder:1}];
fixture.investmentGoals=[{id:1,name:"Meta QA KPI",targetAmount:500.07,targetDate:"2027-04-01",sortOrder:1}];
fixture.propEvals=[{id:1,firmName:"Cuenta QA pagada",cost:15.03,purchaseDate:"2026-12-10",status:"pagada",payoutAmount:80.02,payoutDate:"2026-12-20",sortOrder:1},{id:2,firmName:"Cuenta QA quemada",cost:25.04,status:"quemada",sortOrder:2},{id:3,firmName:"Cuenta QA futura",cost:10.05,status:"pagada",payoutAmount:200,payoutDate:"2027-01-01",sortOrder:3}];
fixture.settings.strategy="Híbrida";fixture.settings.extraPayment=20.01;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [width,daily] of [[320,"actual"],[390,"v3"],[1280,"actual"]]){
  const cx=await browser.newContext({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(date);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));},{fixture,key,daily});
  const read=()=>p.evaluate(k=>localStorage.getItem(k),key);
  let before;
  try{
   for(const [route,region,n,detail,expected] of [
    ["/plan/simulador","Indicadores del simulador",6,"Deudas incluidas",/Tarjeta QA KPI[\s\S]*\$123\.45/],
    ["/deudas","Estrategia de pago",4,"Ofertas",/Tarjeta QA KPI[\s\S]*\$80\.02/],
    ["/patrimonio/capital","Indicadores Capital",6,"Ganancia o pérdida",/Posición QA KPI[\s\S]*\$23\.44/],
    ["/patrimonio/fondeo","Resumen fondeo",4,"Pagos recibidos",/Cuenta QA pagada[\s\S]*\$80\.02[\s\S]*Cuenta QA futura[\s\S]*Pago o fecha por confirmar/]
   ]){
    await p.goto(root+"#"+route);const cards=p.locator(`[aria-label="${region}"]`).first().locator(".pf-pressable-card");await cards.first().waitFor();
    if(!before)before=await read();
    assert.equal(await cards.count(),n,region);
    const hash=await p.evaluate(()=>location.hash);
    for(const card of await cards.all()){
      const toggle=card.locator(".pf-card-detail-toggle");await toggle.waitFor();
      await toggle.focus();await p.keyboard.press("Enter");
      assert.equal(await toggle.getAttribute("aria-expanded"),"true");
      assert.equal(await card.locator(".pf-card-detail").isVisible(),true);
      assert.equal(await p.evaluate(()=>location.hash),hash);
      assert.ok((await toggle.boundingBox()).height>=44);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),`${region} 1 ${width}`);
      await toggle.click();assert.equal(await toggle.getAttribute("aria-expanded"),"false");
    }
    const chosen=cards.filter({has:p.locator(".pf-card-toggle-label").filter({hasText:`de ${detail}`})});
    assert.equal(await chosen.count(),1,detail);
    await chosen.locator(".ops-label").click();
    assert.match(await chosen.locator(".pf-card-detail").innerText(),expected);
    if(width===320){await p.evaluate(()=>document.documentElement.style.fontSize="200%");assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),`${region} 200%`);await p.evaluate(()=>document.documentElement.style.fontSize="");}
    assert.equal(await read(),before);
   }
   assert.deepEqual(errors,[]);console.log("PASS 20 debt/capital/funding KPI detail cards",width,daily);
  }finally{await cx.close();}
 }
}finally{await browser.close();}
