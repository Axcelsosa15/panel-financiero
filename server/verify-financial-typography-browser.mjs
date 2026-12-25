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
}finally{await browser.close();}
