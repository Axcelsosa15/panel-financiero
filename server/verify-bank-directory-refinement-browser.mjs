/** Large bank directory: progressive detail, keyboard return and independent period. */
import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {waitForPageState} from "./browserWait.mjs";
const {chromium}=await import(process.env.PW_MODULE||"playwright");
const root=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/";
const evidence=process.env.EVIDENCE_DIR;
const baseline=process.env.BASELINE==="1";
const key="panel-financiero-model-v1",today=new Date("2026-12-24T12:00:00-05:00");
const model=seedToModel(initialData(today));
model.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic 2026",sortOrder:1}];
model.accounts=Array.from({length:38},(_,i)=>({id:i+1,name:i===0?"Cuenta corriente personal de cooperativa con nombre extenso":"Cuenta de ejemplo "+(i+1)+" con descripción larga",kind:i===2?"tarjeta":"banco",openingBalance:i===0?12345678.90:i===3?null:i*12.34,sortOrder:i+1}));
model.settings.bankDirectory={version:1,institutions:Array.from({length:11},(_,i)=>({id:"inst-"+(i+1),name:i===0?"Cooperativa de ejemplo financiera local":"Institución de ejemplo "+(i+1)})),assignments:model.accounts.slice(0,37).map(a=>({accountId:a.id,institutionId:"inst-"+(a.id<=8?1:2+((a.id-9)%10))})),cards:Array.from({length:14},(_,i)=>({id:"card-"+(i+1),name:i===0?"Tarjeta personal para compras y gastos del hogar":"Alias de tarjeta de prueba "+(i+1),accountId:i+1}))};
const txn=(id,amount,section,accountId,extra={})=>({id,monthId:1,week:4,date:"2026-12-22",name:"Registro QA "+id,section,amount,accountId,sortOrder:id,...extra});
model.txns=[txn(1,.01,"variable",1),txn(2,1234567.89,"ingreso",1),txn(3,.02,"transferencia",1,{transferGroupId:1,transferLeg:"out"}),txn(4,.02,"transferencia",2,{transferGroupId:1,transferLeg:"in"}),txn(5,.03,"variable",null)];
if(evidence)await mkdir(evidence,{recursive:true});
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
for(const [width,daily,glass] of [[320,"v3",true],[390,"actual",false],[430,"v3",false]]){
 const cx=await b.newContext({viewport:{width,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(today);
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({model,key,daily,glass})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));if(glass)localStorage.setItem("panel-financiero-vidrio","on");}},{model,key,daily,glass});
 await p.goto(root+"#/patrimonio/mapa-bancario");
 const page=p.locator(".s-mapa-bancario");await page.waitFor();await p.evaluate(()=>document.fonts.ready);
 const storage=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 const before=await storage(),group=page.getByRole("region",{name:"Cooperativa de ejemplo financiera local",exact:true});
 const toggle=group.locator(".mb-group-toggle");await toggle.click();
 const first=group.locator(".mb-account").first();await first.scrollIntoViewIfNeeded();
 const firstHeight=await first.evaluate(el=>el.getBoundingClientRect().height),groupHeight=await group.evaluate(el=>el.getBoundingClientRect().height);
 const controls=await toggle.getAttribute("aria-controls");
 if(evidence)await first.screenshot({path:`${evidence}/${baseline?"before":"after"}-account-${width}.png`});
 const geometry=await page.evaluate(el=>({doc:document.documentElement.scrollWidth,view:innerWidth,short:[...el.querySelectorAll("button,a,summary,input,select")].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.height&&r.height<43.9}).map(e=>[e.textContent,e.getBoundingClientRect().height]),overflow:[...el.querySelectorAll(".mb-flow,.mb-account,.mb-group,.mb-figure,.mb-filters")].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>[e.className,e.scrollWidth,e.clientWidth])}));
 console.log("DENSITY",width,{firstHeight,groupHeight,controls,geometry});
 if(!baseline){
  assert.equal(geometry.doc,geometry.view);assert.deepEqual(geometry.short,[]);assert.deepEqual(geometry.overflow,[]);
  assert.ok(controls&&await p.locator("#"+controls).count()===1,"disclosure target exists");
  assert.ok(await toggle.locator(".mb-disclosure-chevron").evaluate(el=>parseFloat(getComputedStyle(el).transitionDuration))<=.001,"reduced motion has no perceptible rotation transition");
  const flow=first.locator(".mb-flow-disclosure");
  await flow.getByRole("button",{name:/Desglose del periodo/}).click();
  assert.ok(await flow.getByText("$1,234,567.89",{exact:true}).isVisible(),"exact amount preserved on demand");
  await flow.getByRole("button",{name:/Desglose del periodo/}).click();
 }
 const search=page.getByRole("searchbox");await search.fill("Tarjeta personal para compras");
 const edit=page.getByRole("button",{name:"Editar tarjeta Tarjeta personal para compras y gastos del hogar"});
 await edit.click();const editor=page.getByRole("form",{name:"Editar tarjeta vinculada"});
 await editor.getByLabel("Nombre de la tarjeta (alias)").fill("Alias renombrado");
 await editor.getByRole("button",{name:"Guardar",exact:true}).click();
 await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)).settings.bankDirectory.cards[0].name==="Alias renombrado",key,8000);
 await editor.waitFor({state:"detached"});
 if(!baseline)await search.and(p.locator(":focus")).waitFor({timeout:3000});
 const focus=await p.evaluate(()=>({tag:document.activeElement?.tagName,label:document.activeElement?.getAttribute("aria-label"),type:document.activeElement?.getAttribute("type")}));
 console.log("FOCUS",width,focus);
 if(!baseline)assert.equal(focus.type,"search","focus falls back to search when renamed alias no longer matches");
 if(baseline)await search.fill("");
 else {await page.getByRole("button",{name:"Limpiar filtros",exact:true}).click();assert.equal(await search.inputValue(),"");assert.equal(await toggle.getAttribute("aria-expanded"),"true","restore user expansion when search clears");}
 const until=page.getByLabel("Hasta",{exact:true});await until.fill("2026-11-01");
 const remains=await page.getByRole("heading",{name:"Instituciones y cuentas",exact:true}).isVisible();
 console.log("INVALID RANGE",width,{remains});
 if(!baseline){assert.ok(remains,"bad period input does not hide directory");assert.ok(await page.getByRole("alert").filter({hasText:/último periodo válido/i}).isVisible());}
 await until.fill("2026-12-24");await page.getByRole("heading",{name:"Instituciones y cuentas",exact:true}).waitFor();
 assert.deepEqual((await storage()).accounts,before.accounts);assert.deepEqual((await storage()).txns,before.txns);assert.deepEqual(errors,[]);
 await cx.close();
}
}finally{await b.close();}
