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
}finally{await b.close();}
