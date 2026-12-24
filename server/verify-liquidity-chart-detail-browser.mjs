/** Synthetic visual QA: scale clarity, bar/date geometry and comparable numbers. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",now=new Date("2026-12-24T12:00:00-05:00");
const model=seedToModel(initialData(now)),monthId=model.months.find(m=>m.year===2026&&m.month===12).id;
model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:5218.33,sortOrder:1}];
model.txns=[
 {id:1,monthId,date:"2026-12-26",section:"variable",week:4,name:"Pago QA",amount:6500.12,accountId:1},
 {id:2,monthId,date:"2026-12-29",section:"ingreso",week:4,name:"Ingreso QA",amount:9988.85,accountId:1},
 {id:3,monthId,date:"2026-12-31",section:"fijo",week:4,name:"Pago QA 2",amount:8428.2,accountId:1}
];
const darkTokens={primary:"#8BC9A8",background:"#111819",surface:"#1B2426",textPrimary:"#E8EFEC",positive:"#77D6A0",warning:"#F1C36A",negative:"#FF9C96",editable:"#253537"};
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {
 for(const [width,height,dpr,route,glass,dark,zoom] of [
  [390,844,3,"/patrimonio/mapa-financiero",true,false,100],
  [430,932,3,"/mapa-financiero",false,true,100],
  [1280,900,2,"/mapa-financiero",false,false,100],
  [390,844,3,"/patrimonio/mapa-financiero",true,false,200],
 ]){
  const c=await browser.newContext({viewport:{width,height},deviceScaleFactor:dpr,isMobile:width<760,hasTouch:width<760,reducedMotion:"reduce",colorScheme:dark?"dark":"light",serviceWorkers:"block",timezoneId:"America/New_York"});
  await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
  const p=await c.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(now);
  await p.addInitScript(({model,key,glass,dark,darkTokens})=>{
   if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));
   localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));
   if(glass)localStorage.setItem("panel-financiero-vidrio","on");
   if(dark)localStorage.setItem("panel-financiero-patrimonial-prefs-v1:panel-financiero-ui-prefs-v1",JSON.stringify({paletteId:"patrimonial",paletteTokens:darkTokens}));
  },{model,key,glass,dark,darkTokens});
  await p.goto(base+"#"+route);const panel=p.locator(".lt-panel");await panel.locator(".lt-chart").waitFor();
  await p.evaluate(zoom=>document.documentElement.style.fontSize=zoom+"%",zoom);
  await p.evaluate(()=>document.fonts.ready);
  if(glass)await p.locator("html[data-vidrio]").waitFor();
  const scale=panel.getByRole("group",{name:"Rango vertical del gráfico"});
  assert.match(await scale.innerText(),/Máximo de escala\s*\$8,707\.06/);
  assert.match(await scale.innerText(),/Mínimo de escala\s*-\$1,281\.79/);
  const geometry=await panel.evaluate(el=>{
   const chart=el.querySelector(".lt-chart"),axis=el.querySelector(".lt-chart-dates"),axisRect=axis.getBoundingClientRect(),hits=[...chart.querySelectorAll(".lt-hit")];
   const ticks=[...axis.querySelectorAll(".lt-date-tick")].map(n=>{
    const index=Number(n.dataset.tickIndex),hit=hits[index],x=hit.x.baseVal.value+hit.width.baseVal.value/2;
    const expected=new DOMPoint(x,0).matrixTransform(chart.getScreenCTM()).x;
    const r=n.getBoundingClientRect(),l=n.querySelector(".lt-date-label").getBoundingClientRect();
    return{index,position:getComputedStyle(n).position,error:Math.abs(r.x-expected),left:l.left,right:l.right,top:l.top,bottom:l.bottom};
   });
   const head=[...el.querySelector(".lt-day-labels").children].map(n=>({align:getComputedStyle(n).textAlign,right:n.getBoundingClientRect().right}));
   const rows=[...el.querySelectorAll(".lt-day-row")].slice(0,8).map(n=>[...n.children].slice(1,3).map(e=>{
    const range=document.createRange();range.selectNodeContents(e);const ink=range.getBoundingClientRect();
    return {text:e.textContent,right:ink.right,cellRight:e.getBoundingClientRect().right,align:getComputedStyle(e).textAlign,numeric:getComputedStyle(e).fontVariantNumeric,scroll:e.scrollWidth,width:e.clientWidth};
   }));
   const rgb=s=>(s.match(/[\d.]+/g)||[]).slice(0,3).map(Number);
   const light=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
   const contrast=(a,b)=>{const v=[light(a),light(b)].sort((x,y)=>y-x);return(v[0]+.05)/(v[1]+.05);};
   const bg=rgb(getComputedStyle(el.querySelector(".lt-chart-wrap")).backgroundColor);
   const fg=rgb(getComputedStyle(el.querySelector(".lt-chart-scale strong")).color);
   const labelContrasts=[...el.querySelectorAll(".lt-chart-scale small,.lt-date-label")].map(n=>contrast(rgb(getComputedStyle(n).color),bg));
   return {ticks,head,rows,axisLeft:axisRect.left,axisRight:axisRect.right,doc:document.documentElement.scrollWidth,dpr:devicePixelRatio,font:getComputedStyle(document.documentElement).fontSize,scaleContrast:contrast(fg,bg),labelContrasts,surface:bg};
  });
  assert.equal(geometry.dpr,dpr);assert.ok(geometry.doc<=width+2,JSON.stringify(geometry));
  assert.ok(geometry.scaleContrast>=4.5&&geometry.labelContrasts.every(n=>n>=4.5),JSON.stringify(geometry));
  if(dark)assert.ok(geometry.surface.every(n=>n<80),"dark custom palette actually applied");
  assert.equal(geometry.head[1].align,"right");assert.equal(geometry.head[2].align,"right");
  assert.equal(geometry.ticks.length,4);
  for(const tick of geometry.ticks){
   assert.ok(tick.left>=geometry.axisLeft-1&&tick.right<=geometry.axisRight+1,JSON.stringify(tick));
   if(zoom===100){assert.equal(tick.position,"absolute");assert.ok(tick.error<1.1,JSON.stringify(tick));}
   else assert.notEqual(tick.position,"absolute","large text must use wrapping date labels");
  }
  for(const a of geometry.ticks)for(const b of geometry.ticks)if(a!==b)assert.ok(Math.min(a.right,b.right)-Math.max(a.left,b.left)<=1||Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)<=1,"date labels overlap");
  for(const row of geometry.rows)for(let i=0;i<2;i++){
   const n=row[i];assert.equal(n.align,"right");assert.match(n.numeric,/tabular-nums/);assert.ok(Math.abs(n.right-n.cellRight)<=1.1,JSON.stringify(n));assert.ok(n.scroll<=n.width+1);
   assert.ok(Math.abs(n.cellRight-geometry.head[i+1].right)<=1.1);
  }
  assert.ok(geometry.rows.flat().some(n=>n.text==="-$1,281.79"));
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  await panel.locator(".lt-hit").nth(2).click();
  assert.equal(await panel.locator('[data-liquidity-date="2026-12-26"]').getAttribute("aria-pressed"),"true");
  await panel.getByLabel("Solo riesgos").check();
  assert.equal(await panel.locator('[data-liquidity-date="2026-12-24"]').count(),0);
  await panel.getByLabel("Solo riesgos").uncheck();
  // Both shorter and longer horizons keep the original chart hit targets.
  for(const days of [7,90]){
   await panel.getByLabel("Horizonte de liquidez").selectOption(String(days));
   assert.equal(await panel.locator(".lt-hit").count(),days);
   assert.equal(await panel.locator(".lt-date-tick").count(),4);
   if(zoom===100){
    const errors=await panel.locator(".lt-chart-dates").evaluate(axis=>{
     const chart=axis.previousElementSibling,hits=[...chart.querySelectorAll(".lt-hit")];
     return [...axis.querySelectorAll(".lt-date-tick")].map(tick=>{
      const hit=hits[Number(tick.dataset.tickIndex)],x=hit.x.baseVal.value+hit.width.baseVal.value/2;
      return Math.abs(tick.getBoundingClientRect().x-new DOMPoint(x,0).matrixTransform(chart.getScreenCTM()).x);
     });
    });
    assert.ok(errors.every(e=>e<=1.1),JSON.stringify(errors));
   }
  }
  await panel.getByLabel("Horizonte de liquidez").selectOption("14");
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  assert.deepEqual(errors,[]);
  if(process.env.EVIDENCE_DIR){await panel.locator(".lt-chart-wrap").screenshot({path:process.env.EVIDENCE_DIR+"/verified-chart-"+width+"-"+dark+"-"+zoom+".png"});await panel.locator(".lt-day-list").screenshot({path:process.env.EVIDENCE_DIR+"/verified-list-"+width+"-"+dark+"-"+zoom+".png"});}
  console.log("PASS liquidity chart detail",width,dpr,glass,dark,zoom,"tick errors",geometry.ticks.map(t=>t.error),"contrast",geometry.scaleContrast.toFixed(2));
  await c.close();
 }
}finally{await browser.close();}
