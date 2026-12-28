/** Evidence-backed bank flow drilldown, no financial writes. */
import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const {chromium}=await import(process.env.PW_MODULE||"playwright");
const root=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/";
const baseline=process.env.BASELINE==="1",evidence=process.env.EVIDENCE_DIR;
const key="panel-financiero-model-v1",today=new Date("2026-12-24T12:00:00-05:00");
const m=seedToModel(initialData(today));
m.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic 2026",sortOrder:1},{id:2,year:2026,month:11,kind:"history",label:"Nov 2026",sortOrder:2}];
m.accounts=[{id:1,name:"Cuenta corriente principal con nombre largo",kind:"banco",openingBalance:100,sortOrder:1},{id:2,name:"Ahorro de emergencia",kind:"banco",openingBalance:25,sortOrder:2},{id:3,name:"Cuenta sin institución",kind:"banco",openingBalance:null,sortOrder:3},{id:4,name:"Crédito personal",kind:"tarjeta",openingBalance:30,sortOrder:4}];
for(let n=5;n<=38;n++)m.accounts.push({id:n,name:"Cuenta de prueba "+n,kind:"banco",openingBalance:n,sortOrder:n});
m.settings.bankDirectory={version:1,institutions:Array.from({length:11},(_,i)=>({id:"inst-"+(i+1),name:i===0?"Cooperativa de prueba":"Institución "+(i+1)})),assignments:m.accounts.filter(a=>a.id!==3).map(a=>({accountId:a.id,institutionId:"inst-"+(a.id<=4?1:2+((a.id-5)%10))})),cards:Array.from({length:14},(_,i)=>({id:"card-"+(i+1),name:"Alias QA "+(i+1),accountId:i+1}))};
const t=(id,section,amount,accountId,extra={})=>({id,monthId:1,week:4,date:"2026-12-22",name:"Registro QA "+id,section,amount,accountId,sortOrder:id,...extra});
m.txns=[t(1,"ingreso",.03,1),t(2,"variable",.01,1),t(3,"transferencia",.02,1,{transferGroupId:1,transferLeg:"out"}),t(4,"transferencia",.02,2,{transferGroupId:1,transferLeg:"in"}),t(5,"transferencia",.04,1,{transferGroupId:2,transferLeg:"out"}),t(6,"transferencia",.04,3,{transferGroupId:2,transferLeg:"in"}),t(7,"variable",.05,1,{date:"2026-12-26"}),t(8,"variable",.02,null),t(9,"variable",.06,1,{date:"2026-11-21",monthId:2}),t(10,"variable",.07,1,{date:null}),t(11,"transferencia",.08,1,{transferGroupId:9,transferLeg:"out"})];
if(evidence)await mkdir(evidence,{recursive:true});
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [width,daily,glass] of [[320,"v3",true],[390,"actual",false],[430,"v3",false]]){
  const cx=await b.newContext({viewport:{width,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(today);
  await p.addInitScript(({m,key,daily,glass})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));if(glass)localStorage.setItem("panel-financiero-vidrio","on");}},{m,key,daily,glass});
  const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.goto(root+"#/patrimonio/mapa-bancario");
  const page=p.locator(".s-mapa-bancario");await page.waitFor();
  const read=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),before=await read();
  await page.getByLabel("Hasta",{exact:true}).fill("2026-12-31");
  const group=page.getByRole("region",{name:"Cooperativa de prueba",exact:true});await group.locator(".mb-group-toggle").click();
  const account=group.locator(".mb-account").first(),flow=account.locator(".mb-flow-disclosure");
  await flow.getByRole("button",{name:/Desglose del periodo/}).click();
  if(evidence)await flow.screenshot({path:`${evidence}/${baseline?"before":"after"}-flow-${width}.png`});
  if(baseline){console.log("GAP",width,{inspect:await flow.getByRole("button",{name:/Ver movimientos de entradas/i}).count(),balance:await account.getByRole("button",{name:/Ver origen del saldo/i}).count(),edgeDetail:await page.getByRole("button",{name:/Ver transferencias de esta ruta/i}).count(),links:await account.locator("a[href*='#mov-']").count()});await cx.close();continue;}
  await flow.getByRole("button",{name:/Ver movimientos de entradas externas.*realizados/i}).click();
  const trace=flow.locator(".mb-trace");assert.ok(await trace.getByText("Registro QA 1",{exact:true}).isVisible());assert.ok(await trace.getByRole("link",{name:/Abrir registro 1/}).isVisible());
  assert.equal(await trace.getByRole("link",{name:/Abrir registro 1/}).getAttribute("href"),"#/plan/mes/1#mov-1");
  await trace.getByLabel("Tipo de movimiento",{exact:true}).selectOption("transfer-out");
  assert.ok(await trace.getByText("Ahorro de emergencia",{exact:false}).first().isVisible());
  assert.ok(await trace.getByText(/Sin institución/).first().isVisible());
  await trace.getByLabel("Momento",{exact:true}).selectOption("future");
  await trace.getByLabel("Tipo de movimiento",{exact:true}).selectOption("out");
  assert.ok(await trace.getByText("Registro QA 7",{exact:true}).isVisible());
  assert.equal(await trace.getByText("Registro QA 2",{exact:true}).count(),0);
  const groupFlow=group.locator(".mb-flow-disclosure").first();await groupFlow.getByRole("button",{name:/Desglose del periodo/}).click();
  await groupFlow.getByRole("button",{name:/Ver movimientos de flujo neto.*realizados/i}).click();
  const groupTrace=groupFlow.locator(".mb-trace");assert.equal(await groupTrace.getByText(/Transferencia interna.*sin efecto neto/i).count(),1);
  let balance=account.locator(".mb-balance-trace");await account.getByRole("button",{name:/Ver origen del saldo/i}).click();
  assert.ok(await balance.getByText(/saldo inicial/i).first().isVisible());
  await balance.getByRole("button",{name:/Ver registros que afectan el saldo/i}).click();
  assert.ok(await balance.getByText("Registro QA 9",{exact:true}).isVisible());assert.ok(await balance.getByText("Registro QA 10",{exact:true}).isVisible());assert.ok(await balance.getByText(/Sin fecha válida/i).first().isVisible());
  if(evidence)await balance.screenshot({path:`${evidence}/after-balance-${width}.png`});
  await page.getByRole("button",{name:"Por cuenta",exact:true}).click();
  const edges=page.locator(".mb-edges").first();await edges.getByRole("button",{name:/Ver transferencias de esta ruta/i}).first().click();
  assert.ok(await edges.locator(".mb-edge-trace").first().isVisible());
  const geometry=await page.evaluate(el=>({doc:document.documentElement.scrollWidth,view:innerWidth,short:[...el.querySelectorAll("button,a,summary,input,select")].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.height&&r.height<43.9}).map(e=>e.textContent),over:[...el.querySelectorAll(".mb-trace,.mb-flow,.mb-account,.mb-group,.mb-edge-trace,.mb-balance-trace")].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className)}));
  assert.equal(geometry.doc,geometry.view);assert.deepEqual(geometry.short,[]);assert.deepEqual(geometry.over,[]);
  // Deep link must open the actual historical row, not merely a month.
  await balance.getByRole("link",{name:/Abrir registro 9/}).click();
  await p.locator("#mov-9").waitFor();
  assert.ok(await p.locator("#mov-9").evaluate(el=>el.textContent.includes("Registro QA 9")||[...el.querySelectorAll("input")].some(input=>input.value==="Registro QA 9")));
  assert.equal(await p.evaluate(()=>location.hash),"#/plan/mes/2#mov-9");
  assert.deepEqual(await read(),before);assert.deepEqual(errors,[]);
  console.log("PASS bank trace",width,daily,glass,geometry);
  await cx.close();
 }
 // Account-level confidence must remain provisional even when the
 // recorded arithmetic matches. Another account with clean evidence is not
 // downgraded just because it shares the same institution.
 for(const width of [320,390,430]){
  const fixture=structuredClone(m);fixture.accounts=fixture.accounts.slice(0,2);
  fixture.txns=[t(1,"variable",.01,1,{date:null})];
  fixture.settings.bankDirectory={version:1,institutions:[{id:"inst-a",name:"Banco QA"}],assignments:[{accountId:1,institutionId:"inst-a"},{accountId:2,institutionId:"inst-a"}],cards:[]};
  const cx=await b.newContext({viewport:{width,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(today);
  await p.addInitScript(({key,fixture})=>{localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));},{key,fixture});
  await p.goto(root+"#/patrimonio/mapa-bancario");const page=p.locator(".s-mapa-bancario");await page.waitFor();
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  const bank=page.getByRole("region",{name:"Banco QA",exact:true});await bank.locator(".mb-group-toggle").click();
  const affected=bank.locator(".mb-account").filter({hasText:"Cuenta corriente principal"}),clean=bank.locator(".mb-account").filter({hasText:"Ahorro de emergencia"});
  assert.match(await affected.locator(".mb-account-balance").innerText(),/\$99\.99[\s\S]*Provisional/);
  assert.equal(await clean.locator(".mb-account-balance").getByText(/Provisional/).count(),0);
  await affected.getByRole("button",{name:/Ver origen del saldo/}).click();
  const trace=affected.locator(".mb-balance-trace");
  assert.match(await trace.innerText(),/Saldo calculado desde el libro[\s\S]*\$99\.99[\s\S]*Provisional/);
  assert.equal(await trace.getByText(/Los importes coinciden/).count(),0);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  await cx.close();console.log("PASS undated cent balance remains provisional by account",width);
 }
 // A third snake_case leg must invalidate the apparent $7.25 route, never
 // hide an original balance record or downgrade an unrelated 1¢ transfer.
 for(const width of [320,390,430]){
  const fixture=structuredClone(m);fixture.accounts=[1,2,3,4].map(id=>({id,name:"Banco grupo QA "+id,kind:"banco",openingBalance:100,sortOrder:id}));
  fixture.settings.bankDirectory={version:1,institutions:[{id:"inst-a",name:"Banco QA"}],assignments:fixture.accounts.map(a=>({accountId:a.id,institutionId:"inst-a"})),cards:[]};
  fixture.txns=[t(101,"transferencia",7.25,1,{transferGroupId:1,transferLeg:"out"}),t(102,"transferencia",7.25,2,{transferGroupId:1,transferLeg:"in"}),t(103,"transferencia",0.01,1,{transfer_group_id:width===320?1:width===390?"01":"1e0",transferLeg:"out"}),t(201,"transferencia",0.01,3,{transferGroupId:2,transferLeg:"out"}),t(202,"transferencia",0.01,4,{transferGroupId:2,transferLeg:"in"})];
  const cx=await b.newContext({viewport:{width,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  try{
   await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await cx.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));
   await p.addInitScript(({key,fixture,width})=>{localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:width===390?"actual":"v3",full:"patrimonial"}));},{key,fixture,width});
   await p.goto(root+"#/patrimonio/mapa-bancario");const page=p.locator(".s-mapa-bancario");await page.waitFor();const before=await p.evaluate(k=>localStorage.getItem(k),key);
   const bank=page.getByRole("region",{name:"Banco QA",exact:true});await bank.locator(".mb-group-toggle").click();
   for(const [id,amount,ids] of [[1,"$92.74",[101,103]],[2,"$107.25",[102]]]){
    const affected=bank.locator(".mb-account").filter({hasText:"Banco grupo QA "+id});
    assert.match(await affected.locator(".mb-account-balance").innerText(),new RegExp(amount.replace("$","\\$").replace(".","\\.")+".*Provisional","s"));
    await affected.getByRole("button",{name:/Ver origen del saldo/}).click();const trace=affected.locator(".mb-balance-trace");assert.match(await trace.innerText(),/Provisional/);assert.equal(await trace.getByText(/Los importes coinciden/).count(),0);
    await trace.getByRole("button",{name:/Ver registros que afectan el saldo/}).click();assert.equal(await trace.locator(".mb-movements li").count(),ids.length);
    for(const row of ids){const item=trace.locator(".mb-movements li").filter({hasText:"Registro QA "+row});assert.match(await item.innerText(),/transferencia por revisar/);assert.equal(await item.getByRole("link",{name:new RegExp("Abrir registro "+row+" →$")}).getAttribute("href"),"#/plan/mes/1#mov-"+row);assert.equal(await item.locator(".mb-counterpart").count(),0);}
   }
   for(const id of [3,4]){const clean=bank.locator(".mb-account").filter({hasText:"Banco grupo QA "+id});assert.equal(await clean.locator(".mb-account-balance").getByText(/Provisional/).count(),0);}
   await page.getByRole("button",{name:"Por cuenta",exact:true}).click();const edges=page.locator(".mb-edges").first();assert.equal(await edges.locator(":scope > li").count(),1);assert.match(await edges.innerText(),/Banco grupo QA 3[\s\S]*Banco grupo QA 4[\s\S]*\$0\.01/);assert.doesNotMatch(await edges.innerText(),/\$7\.25/);
   await edges.getByRole("button",{name:/Ver transferencias de esta ruta/i}).click();const edge=edges.locator(".mb-edge-trace");assert.match(await edge.innerText(),/Transferencia verificada/);const hrefs=await edge.locator("a[href*='#mov-']").evaluateAll(nodes=>nodes.map(n=>n.getAttribute("href")).sort());assert.deepEqual(hrefs,["#/plan/mes/1#mov-201","#/plan/mes/1#mov-202"]);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);assert.deepEqual(errors,[]);
   console.log("PASS legacy alias: 3 ambiguous legs preserved, independent 1¢ route only",width);
  }finally{await cx.close();}
 }
 // Duplicate immutable identity stays visible solely as recorded evidence,
 // never a verified flow or an ambiguous direct edit link.
 for(const width of [320,390,430]){
  const fixture=structuredClone(m), repeated="a".repeat(32),independent=["b".repeat(32),"c".repeat(32)];
  fixture.accounts=[{id:1,name:"Cuenta provisional QA",kind:"banco",openingBalance:100,sortOrder:1},{id:2,name:"Cuenta confirmada QA",kind:"banco",openingBalance:100,sortOrder:2}];
  fixture.settings.bankDirectory={version:1,institutions:[{id:"inst-a",name:"Banco QA"}],assignments:fixture.accounts.map(a=>({accountId:a.id,institutionId:"inst-a"})),cards:[]};
  fixture.txns=[t(101,"variable",7.25,1,{creationId:repeated}),t(102,"variable",7.25,1,{creationId:repeated}),t(201,"variable",0.01,2,{creationId:independent[0]}),t(202,"variable",0.01,2,{creationId:independent[1]})];
  const cx=await b.newContext({viewport:{width,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  try{
   await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await cx.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));
   await p.addInitScript(({key,fixture,width})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:width===390?"actual":"v3",full:"patrimonial"}));}},{key,fixture,width});
   await p.goto(root+"#/patrimonio/mapa-bancario");const page=p.locator(".s-mapa-bancario");await page.waitFor();const before=await p.evaluate(k=>localStorage.getItem(k),key);
   const bank=page.getByRole("region",{name:"Banco QA",exact:true});await bank.locator(".mb-group-toggle").click();
   const affected=bank.locator(".mb-account").filter({hasText:"Cuenta provisional QA"}),clean=bank.locator(".mb-account").filter({hasText:"Cuenta confirmada QA"});
   assert.match(await affected.locator(".mb-account-balance").innerText(),/\$85\.50[\s\S]*Provisional/);assert.match(await clean.locator(".mb-account-balance").innerText(),/\$99\.98/);assert.doesNotMatch(await clean.locator(".mb-account-balance").innerText(),/Provisional/);
   await affected.getByRole("button",{name:/Ver origen del saldo/}).click();const trace=affected.locator(".mb-balance-trace");assert.match(await trace.innerText(),/Saldo calculado desde el libro[\s\S]*\$85\.50[\s\S]*Provisional/);assert.equal(await trace.getByText(/Los importes coinciden/).count(),0);
   await trace.getByRole("button",{name:/Ver registros que afectan el saldo/}).click();assert.equal(await trace.locator(".mb-movements li").count(),2);
   for(const id of [101,102]){const item=trace.locator(".mb-movements li").filter({hasText:"Registro QA "+id});assert.match(await item.innerText(),/Registro sin enlace disponible/);assert.equal(await item.locator("a").count(),0);}
   if(evidence&&width===390)await affected.screenshot({path:`${evidence}/creation-identity-provisional-390.png`});
   const flow=clean.locator(".mb-flow-disclosure");await flow.getByRole("button",{name:/Desglose del periodo/}).click();await flow.getByRole("button",{name:/Ver movimientos de salidas externas.*realizados/i}).click();const verified=flow.locator(".mb-trace");assert.equal(await verified.locator(".mb-movements li").count(),2);
   for(const id of [201,202]){const item=verified.locator(".mb-movements li").filter({hasText:"Registro QA "+id});assert.match(await item.innerText(),/\$0\.01/);assert.equal(await item.locator("a").getAttribute("href"),"#/plan/mes/1#mov-"+id);}
   assert.doesNotMatch(await page.innerText(),/[a-f0-9]{32}/);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   await p.goto(root+"#/patrimonio");const detail=p.locator('[data-panel="account-activity-details"]');await detail.waitFor();assert.match(await detail.locator(".aw-detail-summaries").innerText(),/Salidas[\s\S]*\$0\.02/);assert.match(await detail.innerText(),/Lectura provisional/);
   await detail.getByRole("button",{name:"Ver 1 más",exact:true}).click();
   for(const id of [101,102]){const item=detail.locator(".aw-detail-list li").filter({hasText:"Registro QA "+id});assert.match(await item.innerText(),/Por confirmar/);assert.ok(["#/detalle","#/plan/movimientos"].includes(await item.locator("a").getAttribute("href")));}
   for(const id of [201,202]){const item=detail.locator(".aw-detail-list li").filter({hasText:"Registro QA "+id});assert.match(await item.innerText(),/\$0\.01/);assert.ok(["#/mes/1#mov-"+id,"#/plan/mes/1#mov-"+id].includes(await item.locator("a").getAttribute("href")));}
   assert.doesNotMatch(await detail.innerText(),/[a-f0-9]{32}/);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);assert.deepEqual(errors,[]);
   console.log("PASS immutable creation identity provisional $85.50, independent 2¢, ambiguous links withheld",width);
  }finally{await cx.close();}
 }
 // Ambiguous account identity cannot save a bank or card alias to a
 // different row, while a valid independent account remains editable.
 for(const width of [320,390,430]){
  const fixture=structuredClone(m);fixture.accounts=[{id:1,name:"Banco identidad QA",kind:"banco",openingBalance:100,sortOrder:1},{id:"01",name:"Banco alias QA",kind:"banco",openingBalance:10,sortOrder:2},{id:2,name:"Banco independiente QA",kind:"banco",openingBalance:25,sortOrder:3}];fixture.txns=[];
  fixture.settings.bankDirectory={version:1,institutions:[{id:"inst-a",name:"Banco de prueba"}],assignments:[{accountId:1,institutionId:"inst-a"},{accountId:2,institutionId:"inst-a"}],cards:[]};
  const cx=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  try{
   await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);
   await p.addInitScript(({key,fixture})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));}},{key,fixture});
   await p.goto(root+"#/mapa-bancario");await p.getByRole("button",{name:"Expandir todos",exact:true}).click();
   const before=await p.evaluate(k=>localStorage.getItem(k),key);
   for(const name of ["Banco identidad QA","Banco alias QA"]){
    const account=p.locator(".mb-account").filter({has:p.getByRole("heading",{name,exact:true})});await account.waitFor();
    assert.match(await account.innerText(),/Identidad de cuenta por confirmar/);
    assert.equal(await account.getByRole("button",{name:"Agregar tarjeta a "+name,exact:true}).isEnabled(),false);
    assert.equal(await account.getByRole("button",{name:"Cambiar institución de "+name,exact:true}).isEnabled(),false);
   }
   const independent=p.locator(".mb-account").filter({has:p.getByRole("heading",{name:"Banco independiente QA",exact:true})});
   assert.equal(await independent.getByRole("button",{name:"Agregar tarjeta a Banco independiente QA",exact:true}).isEnabled(),true);
   assert.equal(await independent.getByRole("button",{name:"Cambiar institución de Banco independiente QA",exact:true}).isEnabled(),true);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   await p.goto(root+"#/cuentas");const tree=p.locator(".ec-tree");await tree.waitFor();
   const group=tree.getByText("Banco de prueba",{exact:true}).first();if(!await tree.getByLabel("Banco de Banco independiente QA").isVisible())await group.click();
   for(const name of ["Banco identidad QA","Banco alias QA"]){const select=tree.getByLabel("Banco de "+name,{exact:true});await select.waitFor({state:"attached"});assert.equal(await select.isEnabled(),false);}
   assert.equal(await tree.getByLabel("Banco de Banco independiente QA",{exact:true}).isEnabled(),true);
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);assert.deepEqual(errors,[]);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   console.log("PASS bank directory ambiguous account association and valid independent account",width);
  }finally{await cx.close();}
 }
}finally{await b.close();}
