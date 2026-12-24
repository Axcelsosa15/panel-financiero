import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {FLOWS} from "../src/simple/routes.js";
const base="http://127.0.0.1:4173/panel-financiero/",m=seedToModel(initialData(new Date(2026,11,24,12))),key="panel-financiero-model-v1";
m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1}];
const all=[...new Set(FLOWS.flatMap(f=>f.tabs.map(t=>t.path)))];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{for(const width of [320,390,430,1280]){
 const c=await b.newContext({viewport:{width,height:width===320?568:844},isMobile:width<760,hasTouch:width<760,reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/New_York"});
 await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());const p=await c.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.addInitScript(({m,key})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));},{m,key});
 const routes=width===390?[...all,"/mas"]:["/hoy","/plan/cheque","/metas/resumen","/patrimonio","/herramientas/ajustes"];
 for(const route of routes){
  await p.goto(base+"#"+route);await p.locator(".simple .s-foot").waitFor();await p.locator(".simple .s-view").waitFor();
  assert.equal(await p.locator(".s-conexiones,.s-conexion").count(),0,`${route} tags removed`);
  assert.equal(await p.locator(".s-foot").getByRole("link",{name:"Panel completo →",exact:true}).count(),1);
  assert.equal(await p.locator(".simple .s-top").count(),1);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),`${route} no overflow`);
 }
 await p.goto(base+"#/herramientas/ajustes");await p.getByRole("heading",{name:"Conexiones",exact:true}).waitFor();
 const nav=p.getByRole("navigation",{name:width<760?"Flujos (abajo)":"Flujos",exact:true});await nav.getByRole("link",{name:"Presupuesto",exact:true}).click();
 const tabs=p.getByRole("navigation",{name:"Pestañas de Presupuesto",exact:true});await tabs.getByRole("link",{name:"Cheque",exact:true}).click();await p.waitForURL("**/#/plan/cheque");
 assert.equal(await p.locator(".s-conexiones").count(),0);assert.deepEqual(errors,[]);console.log("PASS no footer tags",width,routes.length,"settings catalog and tabs intact");await c.close();
}}finally{await b.close();}
