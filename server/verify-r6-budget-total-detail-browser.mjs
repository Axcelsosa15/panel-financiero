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
}}finally{await b.close();}
