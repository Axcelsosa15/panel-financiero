/** Financial typography: exact, readable today/forecast figures; synthetic data only. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/";
const clock=new Date("2026-12-24T12:00:00-05:00"), key="panel-financiero-model-v1", model=seedToModel(initialData(clock));
const monthId=model.months.find(m=>m.year===2026&&m.month===12).id;
model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:4298.76,sortOrder:1},{id:2,name:"Efectivo QA",kind:"efectivo",openingBalance:100.15,sortOrder:2},{id:3,name:"Reserva QA",kind:"otro",openingBalance:2900.12,sortOrder:3}];
model.txns=[
 {id:1,monthId,week:4,date:"2026-12-24",section:"ingreso",name:"Ingreso QA",amount:780.11,accountId:1,sortOrder:1},
 {id:2,monthId,week:4,date:"2026-12-24",section:"variable",name:"Alimentos QA",amount:11.11,accountId:1,sortOrder:2},
 {id:3,monthId,week:4,date:"2026-12-26",section:"fijo",name:"Seguro QA",amount:450.18,accountId:1,sortOrder:3},
];
model.budgetLines=[{id:1,group:"fijo",name:"Seguro QA",monthlyAmount:450.18,sortOrder:1,dueDay:26},{id:2,group:"variable",name:"Alimentos QA",monthlyAmount:420.15,sortOrder:2}];
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try {
  for (const [width,height,dpr,daily,glass,zoom] of [
    [390,844,3,"v3",false,100],[430,932,3,"v3",false,100],[1280,900,2,"v3",false,100],
    [390,844,3,"actual",true,100],[390,844,3,"v3",true,200],
  ]) {
    const c=await browser.newContext({viewport:{width,height},deviceScaleFactor:dpr,hasTouch:width<760,isMobile:width<760,reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/New_York"});
    await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
    const p=await c.newPage(), errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    await p.clock.setFixedTime(clock);
    await p.addInitScript(({model,key,daily,glass})=>{
      if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));if(glass){localStorage.setItem("panel-financiero-vidrio","on");/* Relieve viene apagado de inicio desde el 25 dic: este caso lo prueba encendido. */localStorage.setItem("panel-financiero-fondo","relieve");}}
      if(glass){
        const original=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(type,opts){
          if(type!=="webgl2")return original.call(this,type,opts);
          const gl=original.call(this,type,{...opts,failIfMajorPerformanceCaveat:false});
          if(!gl)return null;
          const get=gl.getParameter.bind(gl), name=gl.getExtension("WEBGL_debug_renderer_info")?.UNMASKED_RENDERER_WEBGL;
          gl.getParameter=x=>x===name||x===gl.RENDERER?"GPU de prueba":get(x);
          return gl;
        };
      }
    },{model,key,daily,glass});
    await p.goto(base+"#/panorama");
    await p.locator(".pat-overview").waitFor();
    await p.evaluate(zoom=>document.documentElement.style.fontSize=zoom+"%",zoom);
    await p.evaluate(()=>document.fonts.ready);
    assert.equal(await p.evaluate(()=>devicePixelRatio),dpr);
    const table=p.getByRole("region",{name:"Cuentas financieras · tabla desplazable"});
    const data=await table.evaluate(el=>{
      const rows=[...el.querySelectorAll("tbody tr:not(.pat-total)")]
        .map(tr=>{
          const td=tr.cells[3], node=[...td.childNodes].find(n=>n.nodeType===Node.TEXT_NODE&&n.textContent.trim());
          const r=document.createRange();r.selectNodeContents(node);const text=r.getBoundingClientRect();
          const forecast=td.querySelector("small.hint"), f=forecast?.getBoundingClientRect();
          return {value:node.textContent.trim(),right:text.right,bottom:text.bottom,forecast:forecast?.textContent,display:forecast&&getComputedStyle(forecast).display,forecastTop:f?.top};
        });
      return {rows,headers:[...el.querySelectorAll("th")].map(n=>getComputedStyle(n).textAlign),doc:document.documentElement.scrollWidth};
    });
    assert.ok(data.doc<=width+2,JSON.stringify(data));
    assert.deepEqual(data.rows.map(r=>r.value),["$5,067.76","$100.15","$2,900.12"]);
    assert.match(data.rows[0].forecast,/\$4,617\.58/);
    assert.equal(data.rows[0].display,"block");
    assert.ok(data.rows[0].forecastTop>=data.rows[0].bottom-2,JSON.stringify(data.rows[0]));
    assert.ok(Math.max(...data.rows.map(r=>r.right))-Math.min(...data.rows.map(r=>r.right))<=1.1,JSON.stringify(data.rows));
    assert.deepEqual(data.headers.slice(2,4),["right","right"]);
    const nums=await p.locator(".pat-overview :is(.pat-metric strong,.pat-line b,.pat-one-month b)").evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).fontVariantNumeric));
    assert.ok(nums.length>5&&nums.every(s=>s.includes("tabular-nums")&&s.includes("lining-nums")));
    if(process.env.EVIDENCE_DIR)await p.screenshot({path:process.env.EVIDENCE_DIR+"/typography-panorama-"+width+"-"+daily+"-"+zoom+".png"});

    await p.goto(base+"#/plan/presupuesto");
    await p.locator(".s-budget-simple").waitFor();
    await p.evaluate(zoom=>document.documentElement.style.fontSize=zoom+"%",zoom);
    await p.evaluate(()=>document.fonts.ready);
    if(glass){await p.locator("html[data-vidrio][data-relieve]").waitFor();}
    const remaining=p.locator(".s-budget-simple .s-bars-head > span:not(.s-actions-inline)").first();
    const style=await remaining.evaluate(n=>({numeric:getComputedStyle(n).fontVariantNumeric,weight:getComputedStyle(n).fontWeight,muted:getComputedStyle(n.querySelector(".s-muted")).fontWeight}));
    assert.match(style.numeric,/tabular-nums/);assert.ok(Number(style.weight)>Number(style.muted),JSON.stringify(style));
    const detail=p.getByRole("button",{name:"Ver detalle de Seguro QA"});await detail.waitFor();
    assert.ok((await detail.boundingBox()).height>=43);
    const before=await p.evaluate(k=>localStorage.getItem(k),key);
    await detail.click();await p.getByRole("region",{name:"Detalle de Seguro QA"}).waitFor();
    await p.getByRole("button",{name:"Ocultar detalle de Seguro QA"}).click();
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth)<=width+2);
    assert.deepEqual(errors,[]);
    if(process.env.EVIDENCE_DIR)await p.screenshot({path:process.env.EVIDENCE_DIR+"/typography-budget-"+width+"-"+daily+"-"+zoom+".png"});
    console.log("PASS financial typography",width,dpr,daily,glass,zoom,JSON.stringify(data.rows));
    await c.close();
  }
// At enlarged text the calendar dates, counts, Friday tags, connection
// badges, and view buttons must retain their complete content and 44px days.
const mapRaw=initialData(new Date(2027,0,15,12)),mapFirst=mapRaw.months[0];
const mapPrefix=`${mapFirst.year}-${String(mapFirst.month).padStart(2,"0")}`,mapDate=mapPrefix+"-03",mapToday=mapPrefix+"-15";
mapRaw.debts.push({name:"Deuda QA con nombre largo",currentBalance:1500,originalBalance:2000,apr:.16,minPayment:80,dueDay:16,sortOrder:1});
mapRaw.transactions.push({monthLabel:mapFirst.label,week:1,section:"ingreso",name:"Salario QA",date:mapDate,amount:540,sortOrder:1},{monthLabel:mapFirst.label,week:1,section:"variable",name:"Comida en el supermercado QA",date:mapDate,amount:25,sortOrder:2});
mapRaw.budget.push({group:"ingreso",name:"Salario QA",monthlyAmount:2000,sortOrder:1},{group:"fijo",name:"Renta QA",monthlyAmount:600,dueDay:5,sortOrder:2});
const mapModel=seedToModel(mapRaw);mapModel.accounts.push({id:101,name:"Banco QA",kind:"banco",openingBalance:900,sortOrder:1});
 for(const [width,font] of [[390,200],[320,200],[430,200],[390,100],[430,100]]){
  const c=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
   const p=await c.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(8000);await p.clock.setFixedTime(new Date(mapToday+"T12:00:00"));
   await p.addInitScript(({key,model,font})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));addEventListener("DOMContentLoaded",()=>document.documentElement.style.fontSize=font+"%",{once:true});},{key,model:mapModel,font});
   await p.goto(base+"#/mapa-financiero");const days=p.getByRole("region",{name:"Días del calendario",exact:true});await days.waitFor();const before=await p.evaluate(k=>localStorage.getItem(k),key);
   const read=async()=>p.locator(".fm-day-head strong,.fm-day-count,.fm-friday,.fm-node-icon,.fm-node-link-count,.fm-segment button").evaluateAll(els=>els.filter(el=>el.getBoundingClientRect().width>0).map(el=>({cls:el.className||el.tagName,text:el.innerText,width:el.getBoundingClientRect().width,client:el.clientWidth,scroll:el.scrollWidth})));
   const metrics=await read(),bad=metrics.filter(x=>x.scroll>x.client+1);
   assert.deepEqual(bad,[],"dates, counts, icon and view selectors must not spill");
   const views=p.getByRole("group",{name:"Vista de calendario"});await views.getByRole("button",{name:"Lista",exact:true}).click();await p.locator(".fm-cal-list").waitFor();
   await views.getByRole("button",{name:"Mes",exact:true}).click();await p.locator(".fm-cal-list").waitFor({state:"detached"});
   const grid=await days.locator(".fm-day").evaluateAll(els=>els.map(el=>({w:el.getBoundingClientRect().width,h:el.getBoundingClientRect().height})));
   const gridBad=(await read()).filter(x=>x.scroll>x.client+1);
   {assert.ok(grid.every(x=>x.w>=43.5&&x.h>=43.5),"all visible day targets remain 44px");assert.deepEqual(gridBad,[],"explicit grid stays readable");}
   const day=days.locator(".fm-day").filter({has:p.locator(".fm-day-count")}).first();await day.click();await p.waitForFunction(()=>!!document.querySelector(".fm-day.fm-selected"));
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);assert.deepEqual(errors,[]);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   console.log("PASS map navigation",width,font);
  }finally{await c.close();}
 }

// Enlarged monetary axis values must remain inside the SVG, not lose their leading digits.
 for(const [width,font] of [[390,200],[320,200],[430,200],[390,100],[1280,100]]){
  const c=await browser.newContext({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700,serviceWorkers:"block",reducedMotion:"reduce"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
   const p=await c.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(8000);await p.clock.setFixedTime(new Date(mapToday+"T12:00:00"));
   await p.addInitScript(({key,model,font})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));addEventListener("DOMContentLoaded",()=>document.documentElement.style.fontSize=font+"%",{once:true});},{key,model:mapModel,font});
   for(const route of ["/balance","/simulador","/anual"]){
    await p.goto(base+"#"+route);await p.locator("svg.chart").first().waitFor();await p.waitForTimeout(300);
    const before=await p.evaluate(k=>localStorage.getItem(k),key);
    const metrics=await p.locator("svg.chart").evaluateAll(charts=>charts.filter(svg=>svg.getBoundingClientRect().width>0).map(svg=>{
      const b=svg.getBoundingClientRect(),ticks=[...svg.querySelectorAll("text.tick")].map(t=>{const r=t.getBoundingClientRect();return {s:t.textContent,x:r.left-b.left,y:r.top-b.top,w:r.width,h:r.height,axis:t.parentElement.tagName.toLowerCase()==="g"?"y":"x",font:getComputedStyle(t).fontSize};});
      const clipped=ticks.filter(t=>t.x<-1||t.y<-1||t.x+t.w>b.width+1||t.y+t.h>b.height+1);
      const overlap=[];for(let i=0;i<ticks.length;i++)for(let j=i+1;j<ticks.length;j++){const a=ticks[i],z=ticks[j];if(a.axis===z.axis&&Math.min(a.x+a.w,z.x+z.w)-Math.max(a.x,z.x)>1&&Math.min(a.y+a.h,z.y+z.h)-Math.max(a.y,z.y)>1)overlap.push([a.s,z.s]);}
      return {label:svg.getAttribute("aria-label"),width:b.width,height:b.height,ticks:ticks.length,clipped,overlap};
    }));
    for(const m of metrics){assert.deepEqual(m.clipped,[],"axis labels inside chart");assert.deepEqual(m.overlap,[],"axis labels do not overlap");}
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);assert.deepEqual(errors,[]);
    console.log("PASS chart axes",width,font,route);
   }
  }finally{await c.close();}
 }

// Live change of root text size must remeasure even without viewport resize.
{
 const c=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 try{
  await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
  const p=await c.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(8000);await p.clock.setFixedTime(new Date(mapToday+"T12:00:00"));
  await p.addInitScript(({key,model})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));},{key,model:mapModel});
  await p.goto(base+"#/balance");const chart=p.locator("svg.chart").first();await chart.waitFor();
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  const vb=await chart.getAttribute("viewBox"),desc=await chart.locator("desc").textContent();
  await chart.focus();await chart.press("Home");await chart.locator(".chart-inspect").waitFor();const inspect=await chart.locator(".chart-inspect text").textContent();
  await p.evaluate(()=>document.documentElement.style.fontSize="200%");
  for(let i=0;i<50&&(await chart.getAttribute("viewBox"))===vb;i++)await new Promise(r=>setTimeout(r,100));
  const after=await chart.getAttribute("viewBox");assert.notEqual(after,vb);assert.equal(await chart.locator("desc").textContent(),desc);
  await chart.press("Home");assert.equal(await chart.locator(".chart-inspect text").textContent(),inspect);
  await p.evaluate(()=>document.documentElement.style.fontSize="100%");
  for(let i=0;i<50&&(await chart.getAttribute("viewBox"))!==vb;i++)await new Promise(r=>setTimeout(r,100));
  assert.equal(await chart.getAttribute("viewBox"),vb);
  assert.equal(await chart.locator("desc").textContent(),desc);assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);assert.deepEqual(errors,[]);
  console.log("PASS actual live font resize",vb,after,"exact tooltip",inspect);
 }finally{await c.close();}

}

}finally{await browser.close();}
