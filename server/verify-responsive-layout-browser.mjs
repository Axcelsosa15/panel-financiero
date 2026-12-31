import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import assert from "node:assert/strict";
import "./browserFailureAnnotation.mjs";
const today=new Date(2026,11,24,12),raw=initialData(today),key="panel-financiero-model-v1",root="http://127.0.0.1:4173/panel-financiero/";
const m=seedToModel(raw);m.settings.householdName="Auditoría · datos sintéticos";m.accounts=[{id:1,name:"Cuenta de ejemplo",kind:"banco",openingBalance:125,sortOrder:1},{id:2,name:"Tarjeta ejemplo",kind:"tarjeta",openingBalance:0,sortOrder:2}];
m.debts=[{id:1,name:"Préstamo ejemplo con nombre largo",currentBalance:1200,minPayment:65,apr:.16,dueDay:16,sortOrder:1},{id:2,name:"Tarjeta ficticia",currentBalance:2500,minPayment:100,apr:.24,dueDay:26,sortOrder:2}];
m.budgetLines=[{id:1,group:"fijo",name:"Internet de ejemplo",monthlyAmount:65,dueDay:18,sortOrder:1},{id:2,group:"variable",name:"Supermercado con descripción larga",monthlyAmount:200,week:1,sortOrder:2}];
m.txns=[{id:1,monthId:m.months[0].id,week:3,section:"variable",name:"Supermercado con descripción larga",date:"2026-12-24",amount:19.25,accountId:1,sortOrder:1},{id:2,monthId:m.months[0].id,week:3,section:"variable",name:"Movimiento sin cuenta (QA)",date:"2026-12-23",amount:30,accountId:null,sortOrder:2}];
m.plans=[];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN}); const results=[];
try { for (const width of [320,390,430,1280]) {
const cx=await b.newContext({viewport:{width,height:width===320?568:width===390?844:width===430?932:900},deviceScaleFactor:1,isMobile:width<600,hasTouch:width<600,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
const p=await cx.newPage();await p.clock.setFixedTime(today);await p.addInitScript(({m,key})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));localStorage.setItem("panel-financiero-simple-density","original");localStorage.setItem("panel-financiero-vidrio","on");}},{m,key});
const errors=[];p.on("pageerror",e=>errors.push(e.message));
for(const route of ["/plan/pagos-fijos","/metas/etapas"]){
if(route.includes("etapas")) { await p.evaluate(({m,key})=>localStorage.setItem(key,JSON.stringify({...m,debts:[],accounts:[],budgetLines:[],txns:[]})),{m,key}); await p.reload(); }
await p.goto(root+"#"+route);const mark=route.includes("pagos-fijos")?".s-pagos-fijos .s-stats":".etapas-focus";await p.locator(mark).waitFor().catch(async(error)=>{const seen=await p.evaluate(()=>({url:location.href,body:document.body.innerText.slice(0,600)})).catch(()=>null);throw new Error(`${width}px ${route}: no apareció ${mark}; página=${JSON.stringify(seen)}`,{cause:error});});await p.evaluate(()=>document.fonts.ready);
const data=await p.evaluate(()=>{
const rect=e=>{if(!e)return null;const r=e.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),bottom:Math.round(r.bottom)}};
const info=e=>({text:e.textContent.trim(),rect:rect(e),scrollWidth:e.scrollWidth,clientWidth:e.clientWidth});
return {overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth, stats:rect(document.querySelector(".s-pagos-fijos .s-stats")), cards:[...document.querySelectorAll(".s-pagos-fijos .s-stat")].map(info), actions:[...document.querySelectorAll(".s-pf-list button")].map(info), criteria:[...document.querySelectorAll(".etapas-missing li")].map(e=>({badge:info(e.querySelector("span")),link:info(e.querySelector("a"))}))};
}); results.push({width,route,errors:[...errors],...data});
assert.ok(data.overflow <= 2, JSON.stringify({width,route,overflow:data.overflow}));
assert.deepEqual(errors, []);
if(route.includes("pagos-fijos")){
  assert.equal(data.cards.length,3);
  if(width<=430){ assert.ok(data.stats.h<=205, JSON.stringify(data.stats)); assert.ok(data.cards[2].rect.w>data.cards[0].rect.w*1.8); }
  assert.ok(data.actions.every(a=>a.rect.h>=44));
  for(const label of ["pagos fijos del mes","ya pagado","falta según registro"]){
    const detailId=await p.getByRole("button",{name:"Ver detalle de "+label,exact:true}).getAttribute("aria-controls");
    const detail=p.locator(`button[aria-controls="${detailId}"]`);
    const box=await detail.boundingBox();
    assert.ok(box.width>=44 && box.height>=44,JSON.stringify({width,label,box}));
    await detail.click();
    assert.equal(await detail.getAttribute("aria-expanded"),"true");
    const body=p.locator(`[id="${detailId}"]`);
    assert.ok(await body.isVisible());
    assert.ok(await body.evaluate(e=>e.scrollWidth<=e.clientWidth+2));
    if(process.env.CAPTURAS && width===320 && label==="pagos fijos del mes") await p.screenshot({path:process.env.CAPTURAS+"/pagos-fijos-detalle-320.png"});
    await detail.press("Space");
    assert.equal(await detail.getAttribute("aria-expanded"),"false");
  }
  if(process.env.CAPTURAS && [320,390].includes(width)) await p.screenshot({path:process.env.CAPTURAS+"/pagos-fijos-compacto-"+width+".png"});
}else{
  assert.equal(data.criteria.length,4);
  for(const {badge,link} of data.criteria){
    assert.ok(badge.rect.y < link.rect.bottom && link.rect.y < badge.rect.bottom);
    if(width<=430) assert.ok(link.rect.h>=44);
  }
}
console.log("PASS responsive layout",width,route);
} await cx.close(); }
}finally{await b.close();}
