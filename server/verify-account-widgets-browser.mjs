/** Actual and Patrimonial account workspaces preserve saved layout and financial data. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {mkdir} from "node:fs/promises";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root="http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1";
const today=new Date("2026-12-24T12:00:00-05:00");
const fixture=()=> {
 const m=seedToModel(initialData(today));m.months=[{id:1,year:2026,month:12,label:"Dic 2026",kind:"plan",sortOrder:1}];
 const acc=(id,name,kind,openingBalance)=>({id,name,kind,openingBalance,sortOrder:id});
 const txn=(id,section,name,amount,date,accountId,extra={})=>({id,monthId:1,week:3,section,name,amount,date,accountId,sortOrder:id,...extra});
 m.accounts=[acc(1,"Banco QA","banco",100.01),acc(2,"Efectivo QA","efectivo",10.02),acc(3,"Tarjeta QA","tarjeta",30.04),acc(4,"Otro QA","otro",250.33)];
 m.txns=[txn(1,"ingreso","Nómina QA",25.03,"2026-12-24",1),txn(2,"variable","Comida QA",10.02,"2026-12-18",1),txn(3,"variable","Compra tarjeta QA",9.03,"2026-12-22",3),txn(4,"transferencia","Transferencia QA",5.01,"2026-12-20",1,{transferGroupId:1,transferLeg:"out"}),txn(5,"transferencia","Transferencia QA",5.01,"2026-12-20",2,{transferGroupId:1,transferLeg:"in"}),txn(6,"ingreso","Depósito futuro QA",50.08,"2026-12-25",1),txn(7,"variable","Gasto futuro QA",6.05,"2026-12-25",1),txn(8,"transferencia","Pago tarjeta futuro QA",7.07,"2026-12-26",1,{transferGroupId:2,transferLeg:"out"}),txn(9,"transferencia","Pago tarjeta futuro QA",7.07,"2026-12-26",3,{transferGroupId:2,transferLeg:"in"})];return m;
};
const cases=[
 {width:320,height:568,daily:"v3",full:"patrimonial",route:"/patrimonio/cuentas",case:"partial"},
 {width:390,height:844,daily:"v3",full:"patrimonial",route:"/patrimonio/cuentas",case:"known"},
 {width:430,height:932,daily:"actual",full:"actual",route:"/patrimonio/cuentas",case:"empty"},
 {width:1280,height:900,daily:"actual",full:"actual",route:"/cuentas",case:"known",saved:true},
 {width:1280,height:900,daily:"v3",full:"patrimonial",route:"/cuentas",case:"partial"},
];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const c of cases){
  const m=fixture();
  if(c.case==="partial"){m.accounts[0].openingBalance=null;m.txns.push({id:11,monthId:1,week:3,section:"variable",name:"Sin cuenta QA",amount:7.05,date:"2026-12-23",accountId:null,sortOrder:11});}
  if(c.case==="empty"){m.accounts=[];m.txns=[];}
  // Stress million-value figures in the tightest mobile widget without a separate suite.
  if(c.case==="partial"&&c.width===320){m.accounts[1].openingBalance=12345678.90;m.txns[0].amount=1234567.89;}
  const cx=await b.newContext({viewport:{width:c.width,height:c.height},isMobile:c.width<600,hasTouch:c.width<600,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(today);
  await p.addInitScript(({m,key,c})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:c.daily,full:c.full}));if(c.saved&&!localStorage.getItem("panel-financiero-panel-layout-v2:cuentas"))localStorage.setItem("panel-financiero-panel-layout-v2:cuentas",JSON.stringify([{id:"accounts",span:12,start:0,minHeight:0},{id:"metrics",span:12,start:0,minHeight:0},{id:"transfer",span:6,start:0,minHeight:0},{id:"history",span:6,start:0,minHeight:0}]));},{m,key,c});
  const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.goto(root+"#"+c.route);
  const panel=id=>p.locator(`[data-page-layout="cuentas"] [data-panel="${id}"]`);
  const cash=panel("cash-today"),dist=panel("distribution"),activity=panel("activity-week"),quality=panel("account-quality");
  await cash.waitFor();await dist.waitFor();await activity.waitFor();await quality.waitFor();
  const before=await p.evaluate(key=>localStorage.getItem(key),key);
  assert.equal(await p.locator('[data-page-layout="cuentas"] [data-panel]').count(),10);
  assert.equal(await panel("accounts").getByRole("button",{name:"Agregar cuenta"}).count(),1);
  assert.equal(await panel("transfer").getByRole("button",{name:"Transferir",exact:true}).count(),1);
  if(c.case==="known"){
   assert.equal(await cash.locator(".aw-hero").innerText(),"$125.04");
   assert.equal(await dist.locator(".aw-bar").count(),3);
   assert.match(await dist.innerText(),/\$146\.97/);
   assert.match(await dist.innerText(),/\$32\.00/);
   assert.match(await activity.innerText(),/\$25\.03[\s\S]*\$19\.05[\s\S]*\$5\.98/);
   assert.match(await cash.innerText(),/\$162\.00[\s\S]*\+\$36\.96/);
   assert.match(await quality.innerText(),/Entradas con fecha futura/);
  }else if(c.case==="partial"){
   assert.match(await cash.innerText(),/Provisional/);
   assert.match(await cash.innerText(),/saldo inicial/i);
   assert.equal(await dist.locator(".aw-bar").count(),0);
   assert.match(await quality.innerText(),/Movimientos sin cuenta/);
   assert.match(await activity.innerText(),/Actividad provisional/);
  }else{
   assert.equal(await cash.locator(".aw-hero").innerText(),"—");
   assert.equal(await dist.locator(".aw-bar").count(),0);
   assert.match(await activity.innerText(),/Sin movimientos registrados/);
   assert.match(await quality.innerText(),/Agrega cuentas/);
  }
  if(c.saved){
   assert.equal(await p.locator('[data-page-layout="cuentas"] [data-panel]').first().getAttribute("data-panel"),"accounts");
   await p.getByRole("button",{name:"Personalizar layout"}).click();
   await p.getByLabel("Ancho de Efectivo y banco hoy",{exact:true}).selectOption("8");
   await p.getByRole("button",{name:"Listo",exact:true}).click();
   await p.reload();await cash.waitFor();
   assert.equal(await cash.getAttribute("data-span"),"8");
  }
  await p.getByRole("button",{name:"Ir a nueva cuenta",exact:true}).click();
  assert.ok(await panel("accounts").evaluate(el=>document.activeElement===el));
  await p.getByRole("button",{name:"Ir a transferencia",exact:true}).click();
  assert.ok(await panel("transfer").evaluate(el=>document.activeElement===el));
  await p.getByRole("button",{name:"Ver widgets",exact:true}).click();
  assert.ok(await cash.evaluate(el=>document.activeElement===el));
  const jump=p.getByLabel("Ir a panel",{exact:true});
  await jump.selectOption("cash-today");
  assert.ok(await cash.evaluate(el=>document.activeElement===el),"jump focuses widget");
  const sizes=await p.evaluate(()=>({w:innerWidth,doc:document.documentElement.scrollWidth,links:[...document.querySelectorAll(".account-widget a")].map(a=>a.getBoundingClientRect().height)}));
  if(c.width===320){
   const numbers=await p.locator(".aw-hero,.aw-kpis strong,.aw-detail-totals dd").evaluateAll(nodes=>nodes.map(el=>({text:el.textContent,h:el.getBoundingClientRect().height,line:parseFloat(getComputedStyle(el).lineHeight),overflow:el.scrollWidth-el.clientWidth})));
   assert.ok(numbers.some(n=>n.text.includes("1,234,567.89")),"stress fixture appears in financial widgets");
   assert.ok(numbers.every(n=>n.overflow<=2&&(!Number.isFinite(n.line)||n.h<=Math.ceil(n.line)+2)),JSON.stringify(numbers));
  }
  assert.ok(sizes.doc<=sizes.w+2,JSON.stringify(sizes));assert.ok(sizes.links.every(h=>h>=43));
  assert.equal(await p.evaluate(key=>localStorage.getItem(key),key),before,"widgets and layout preference are read-only to finances");
  assert.deepEqual(errors,[]);
  await mkdir("qa-screenshots",{recursive:true});await p.screenshot({path:`qa-screenshots/accounts-widgets-${c.case}-${c.width}-${c.full}.png`,fullPage:true});
  await cx.close();console.log("PASS accounts widgets",c.case,c.width,c.full);
 }
 // Duplicate labels created independently are evidence, not confirmed cash.
 // The recorded total is visible, but Cheque must not suggest it as spendable.
 for(const width of [320,390,430,1280]){
  const m=fixture();m.accounts=[{id:11,name:"Cuenta QA",kind:"banco",openingBalance:7.25,sortOrder:1},{id:12,name:"Cuenta QA",kind:"banco",openingBalance:7.25,sortOrder:2}];m.txns=[];
  const cx=await b.newContext({viewport:{width,height:900},isMobile:width<760,hasTouch:width<760,serviceWorkers:"block",reducedMotion:"reduce"});
  const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(8000);
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  await p.addInitScript(({key,model})=>{localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"actual"}));},{key,model:m});
  await p.goto(root+"#/cuentas");const cash=p.locator('[data-panel="cash-today"]');await cash.locator(".aw-hero").waitFor();
  assert.equal((await cash.locator(".aw-hero").innerText()).trim(),"$14.50");
  await cash.getByText("Provisional",{exact:true}).waitFor();await cash.getByText(/Nombres de cuenta repetidos/).waitFor();
  const before=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).accounts,key);
  await p.goto(root+"#/plan/cheque");await p.locator(".s-cheque-warn-list summary").click();await p.getByText(/Nombres de cuenta repetidos: confirma/).waitFor();
  assert.ok(await p.getByRole("region",{name:"Para gastar hasta el cobro"}).getByText("—",{exact:true}).count()>=1);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).accounts,key),before);
  await cx.close();console.log("PASS duplicate account evidence UI, registered $14.50 but no confirmed margin",width);
 }
 // A date mismatch must not hide the transfer from the account's daily
 // activity. Each window shows one incomplete group, never a confirmed total.
 for(const width of [320,390,430]){
  const m=fixture();m.plans=[];m.txns=[
   {id:31,monthId:1,week:3,section:"transferencia",name:"Salida QA",amount:7.25,date:"2026-12-25",accountId:1,sortOrder:31,transferGroupId:31,transferLeg:"out"},
   {id:32,monthId:1,week:3,section:"transferencia",name:"Entrada QA",amount:7.25,date:"2026-12-24",accountId:2,sortOrder:32,transferGroupId:31,transferLeg:"in"}
  ];
  const cx=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(today);
  await p.addInitScript(({key,m})=>{localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));},{key,m});
  await p.goto(root+"#/cuentas");const detail=p.locator('[data-panel="account-activity-details"]');await detail.waitFor();
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  await detail.getByLabel("Filtrar actividad por cuenta").selectOption("2");
  const list=detail.getByRole("list",{name:"Detalle de movimientos por cuenta"});
  assert.equal(await list.getByRole("listitem").count(),1);
  assert.match(await list.innerText(),/24\/12[\s\S]*Transferencia incompleta[\s\S]*Por confirmar/);
  assert.equal(await list.locator("a").getAttribute("href"),"#/mes/1#mov-32");
  await detail.getByRole("button",{name:"Próximos 14 días"}).click();
  assert.equal(await list.getByRole("listitem").count(),1);
  assert.match(await list.innerText(),/25\/12[\s\S]*Transferencia incompleta[\s\S]*Por confirmar/);
  assert.equal(await list.locator("a").getAttribute("href"),"#/mes/1#mov-31");
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  await cx.close();console.log("PASS transfer date mismatch visible in both activity windows",width);
 }
 // A questionable in-window leg cannot redirect to a different period and
 // numerical aliases of pending plans show no confirmed amount or edit link.
 for(const width of [320,390,430]){
  const m=fixture();m.txns=[{id:31,monthId:1,week:3,section:"transferencia",name:"Salida QA",amount:7.25,date:"2026-12-25",accountId:1,sortOrder:31,transferGroupId:31,transferLeg:"out"},
   {id:32,monthId:1,week:3,section:"transferencia",name:"Entrada QA",amount:7.25,date:"2026-12-24",accountId:2,sortOrder:32,transferGroupId:31,transferLeg:"in"},
   {id:"032",monthId:1,week:3,section:"variable",name:"Alias legado QA",amount:.01,date:"2026-12-24",accountId:2,sortOrder:33}];
  m.plans=[{id:51,name:"Plan original QA",section:"variable",amount:2.01,dueDate:"2026-12-26",accountId:2,saved:0,sortOrder:1},{id:"051",name:"Plan alias QA",section:"variable",amount:3.02,dueDate:"2026-12-27",accountId:2,saved:0,sortOrder:2}];
  const c=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await c.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(today);
   await p.addInitScript(({key,m})=>{localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));},{key,m});
   await p.goto(root+"#/cuentas");const detail=p.locator('[data-panel="account-activity-details"]');await detail.waitFor();const before=await p.evaluate(k=>localStorage.getItem(k),key);
   await detail.getByLabel("Filtrar actividad por cuenta").selectOption("2");const list=detail.getByRole("list",{name:"Detalle de movimientos por cuenta"});
   const transfer=list.getByRole("listitem").filter({hasText:"Transferencia incompleta"});await transfer.waitFor();
   assert.equal(await transfer.locator("a").getAttribute("href"),"#/cuentas#transferencia");
   await detail.getByRole("button",{name:"Próximos 14 días"}).click();
   for(const label of ["Plan original QA","Plan alias QA"]){const item=list.getByRole("listitem").filter({hasText:label});await item.waitFor();assert.match(await item.innerText(),/Por confirmar/);assert.equal(await item.locator("a").getAttribute("href"),"#/metas");}
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   console.log("PASS activity aliases and in-window direct link protection",width);
  }finally{await c.close();}
 }
 // Numeric accounts with different names but the same immutable creation
 // identity cannot confirm the cash amount or a transfer target.
 for(const width of [320,390,430]){
  const m=fixture(),op="000000000000000000000000000000a1";m.accounts=[
    {id:1,creationId:op,name:"Banco identidad A QA",kind:"banco",openingBalance:100.01,sortOrder:1},
    {id:2,creationId:op,name:"Banco identidad B QA",kind:"banco",openingBalance:10.01,sortOrder:2},
    {id:3,creationId:"000000000000000000000000000000a2",name:"Banco independiente QA",kind:"banco",openingBalance:50,sortOrder:3}];m.txns=[];m.plans=[];
  const cx=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  try{
   await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);
   await p.addInitScript(({key,m})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));}},{key,m});
   await p.goto(root+"#/cuentas");const cash=p.locator('[data-panel="cash-today"]');await cash.locator(".aw-hero").waitFor();const before=await p.evaluate(k=>localStorage.getItem(k),key);
   assert.equal((await cash.locator(".aw-hero").innerText()).trim(),"$160.02");await cash.getByText("Provisional",{exact:true}).waitFor();await cash.getByText(/Identidades de cuenta por confirmar/).waitFor();
   for(const id of [1,2]){const row=p.locator("#cuenta-"+id);assert.match(await row.innerText(),/Identidad de cuenta por confirmar/);assert.equal(await row.locator("input,select").count(),0);assert.equal(await row.getByRole("button",{name:/Quitar/}).isEnabled(),false);}
   assert.equal(await p.locator("#cuenta-3 [data-saldo-provisional]").count(),0);
   const origin=p.getByLabel("Cuenta origen"),destination=p.getByLabel("Cuenta destino");await origin.selectOption("1");await destination.selectOption("3");
   await p.getByLabel("Monto a transferir").fill("1");assert.match(await p.locator('[data-panel="transfer"]').innerText(),/Confirma la identidad de la cuenta de origen/);
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);assert.deepEqual(errors,[]);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   console.log("PASS immutable account identity provisional with raw dollars preserved",width);
  }finally{await cx.close();}
 }
 // Two distinct numeric plan records with the same immutable identity
 // do not certify an amount; independent same-value pennies stay distinct.
 for(const width of [320,390,430]){
  const m=fixture(),op="000000000000000000000000000000a1";m.txns=[];
  m.plans=[
   {id:61,creationId:op,name:"Previsto repetido A QA",section:"variable",amount:7.25,dueDate:"2026-12-26",accountId:2,saved:0,sortOrder:1},
   {id:62,creationId:op,name:"Previsto repetido B QA",section:"variable",amount:7.25,dueDate:"2026-12-27",accountId:2,saved:0,sortOrder:2},
   {id:63,creationId:"000000000000000000000000000000a2",name:"Centavo independiente A QA",section:"variable",amount:.01,dueDate:"2026-12-26",accountId:2,saved:0,sortOrder:3},
   {id:64,creationId:"000000000000000000000000000000a3",name:"Centavo independiente B QA",section:"variable",amount:.01,dueDate:"2026-12-27",accountId:2,saved:0,sortOrder:4}
  ];
  const c=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await c.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(today);
   await p.addInitScript(({key,m})=>{localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));},{key,m});
   await p.goto(root+"#/cuentas");const detail=p.locator('[data-panel="account-activity-details"]');await detail.waitFor();const before=await p.evaluate(k=>localStorage.getItem(k),key);
   await detail.getByLabel("Filtrar actividad por cuenta").selectOption("2");await detail.getByRole("button",{name:"Próximos 14 días"}).click();
   const list=detail.getByRole("list",{name:"Detalle de movimientos por cuenta"});
   for(const label of ["Previsto repetido A QA","Previsto repetido B QA"]){const item=list.getByRole("listitem").filter({hasText:label});await item.waitFor();assert.match(await item.innerText(),/Por confirmar/);assert.equal(await item.locator("a").getAttribute("href"),"#/metas");}
   const more=detail.getByRole("button",{name:"Ver 1 más",exact:true});if(await more.count())await more.click();
   for(const [id,label] of [[63,"Centavo independiente A QA"],[64,"Centavo independiente B QA"]]){const item=list.getByRole("listitem").filter({hasText:label});await item.waitFor();assert.match(await item.innerText(),/\$0\.01/);assert.equal(await item.locator("a").getAttribute("href"),"#/metas#plan-"+id);}
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   console.log("PASS planned immutable identity unknown and two independent pennies",width);
  }finally{await c.close();}
 }
}finally{await b.close();}
