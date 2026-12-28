import {chromium} from "playwright";import assert from "node:assert/strict";import {initialData} from "./initial.js";import {seedToModel} from "../src/clientStore.js";
const base="http://127.0.0.1:4173/panel-financiero/",mode=process.argv[2]||"after",now=new Date(2026,11,24,12),m=seedToModel(initialData(now));
m.budgetLines=[{id:1,group:"fijo",name:"Internet",monthlyAmount:65.49,dueDay:26,sortOrder:1},{id:2,group:"fijo",name:"Vivienda",monthlyAmount:750.27,dueDay:28,sortOrder:2}];
m.txns=[{id:1,monthId:m.months[0].id,week:3,name:"Pago de ejemplo",section:"fijo",amount:40.02,date:"2026-12-24",sortOrder:1}];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{for(const w of [320,390,430,1280]){
 const c=await b.newContext({viewport:{width:w,height:844},hasTouch:w<760,isMobile:w<760,serviceWorkers:"block",reducedMotion:"reduce"});await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());const p=await c.newPage();await p.clock.setFixedTime(now);await p.addInitScript(m=>{localStorage.setItem("panel-financiero-model-v1",JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));},m);
 await p.goto(base+"#/presupuesto");await p.locator(".presupuesto-tower .budget-lines tfoot").first().waitFor();
 const rows=await p.locator(".presupuesto-tower .budget-lines tfoot").evaluateAll(nodes=>nodes.flatMap(n=>[...n.querySelectorAll("td[data-label]")].map(x=>{const r=x.getBoundingClientRect();const table=x.closest("table").getBoundingClientRect();return {label:x.dataset.label,text:x.textContent.trim(),x:Math.round(r.x),right:Math.round(r.right),width:Math.round(r.width),tableRight:Math.round(table.right),clipped:r.right>Math.min(innerWidth,table.right)+2||r.width<15||x.scrollWidth>x.clientWidth+2}})));
 console.log(mode,w,JSON.stringify(rows));if(mode==="after")assert.ok(rows.length>=4&&rows.every(x=>!x.clipped),JSON.stringify(rows));
 await c.close();
}
 // Full and daily budget tables must report the same recorded plan and disclose uncertain amounts.
 for(const [w,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]){
  const model=structuredClone(m),key="panel-financiero-model-v1";
  model.budgetLines=[
   {id:51,group:"variable",name:"Comida QA",monthlyAmount:100.01,sortOrder:1},
   {id:52,group:"variable",name:"Texto QA",monthlyAmount:"80.01",sortOrder:2},
   {id:53,group:"variable",name:"Legado QA",monthlyAmount:.005,sortOrder:3},
  ];
  model.txns=[
   {id:81,monthId:model.months[0].id,week:4,name:"Comida QA",section:"variable",amount:5.03,date:"2026-12-24",sortOrder:1},
   {id:82,monthId:model.months[0].id,week:4,name:"Texto QA",section:"variable",amount:5.01,date:"2026-12-24",sortOrder:2},
  ];
  const c=await b.newContext({viewport:{width:w,height:844},hasTouch:true,isMobile:true,serviceWorkers:"block",reducedMotion:"reduce"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());const p=await c.newPage();p.setDefaultTimeout(8000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
   await p.clock.setFixedTime(now);
   await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));}},{model,key,daily});
   let before;
   for(const path of ["#/plan/presupuesto/completo","#/presupuesto"]){
    await p.goto(base+path);const row=p.locator("#budget-line-52");await row.waitFor();before??=await p.evaluate(k=>localStorage.getItem(k),key);
    assert.match(await row.innerText(),/Monto por confirmar/);
    assert.equal(await row.locator('td[data-label="Diferencia"],td[data-label="Δ"]').innerText(),"—");
    const indicators=p.getByRole("region",{name:"Indicadores de presupuesto"});
    assert.match(await indicators.innerText(),/Margen provisional/);assert.match(await indicators.innerText(),/\$89\.98/);
    if(path==="#/presupuesto"){
     const footer=row.locator("xpath=ancestor::table").locator("tfoot");
     assert.equal(await footer.locator('td[data-label="Plan"]').innerText(),"$100.02");
     assert.equal(await footer.locator('td[data-label="% del plan"]').innerText(),"—");
    }
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   }
   assert.deepEqual(errors,[]);console.log("PASS tabla presupuesto evidencia legado",w,daily);
  }finally{await c.close();}
 }
}finally{await b.close();}
