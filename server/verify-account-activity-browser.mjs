import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {mkdir} from "node:fs/promises";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {presentationKey} from "../src/master/presentationStorage.js";
import {ACCOUNT_WIDGET_PREFS_KEY} from "../src/accountWidgetPrefs.js";
const root=process.env.ACCOUNT_ACTIVITY_ROOT||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1";
const today=new Date("2027-01-03T12:00:00-05:00");
const m=seedToModel(initialData(today));
m.months=[{id:1,year:2026,month:12,label:"Dic 2026",kind:"history",sortOrder:1},{id:2,year:2027,month:1,label:"Ene 2027",kind:"plan",sortOrder:2}];
m.accounts=[{id:1,name:"Banco QA con nombre suficientemente largo",kind:"banco",openingBalance:100,sortOrder:1},{id:2,name:"Efectivo QA",kind:"efectivo",openingBalance:20,sortOrder:2},{id:3,name:"Tarjeta QA",kind:"tarjeta",openingBalance:0,sortOrder:3}];
const t=(id,section,name,amount,date,accountId,extra={})=>({id,monthId:date?.startsWith("2026-")?1:2,week:1,section,name,amount,date,accountId,sortOrder:id,...extra});
m.txns=[t(1,"ingreso","Inicio exacto",100.01,"2026-12-28",1,{time:"00:00"}),t(2,"variable","Comida hoy",10.02,"2027-01-03",2,{time:"14:30"}),t(3,"variable","Gas repetido",3.03,"2027-01-02",1),t(4,"variable","Gas repetido",3.03,"2027-01-02",1),t(5,"variable","Compra tarjeta",7.04,"2027-01-02",3,{time:"12:00"}),t(6,"ingreso","Sin cuenta",1.05,"2027-01-02",null),t(7,"variable","Sin monto",null,"2027-01-01",1,{time:"25:00"}),t(8,"transferencia","Traslado",5.06,"2027-01-01",1,{transferGroupId:1,transferLeg:"out"}),t(9,"transferencia","Traslado",5.06,"2027-01-01",2,{transferGroupId:1,transferLeg:"in"}),t(10,"variable","Internet",25.01,"2027-01-04",1),t(11,"ingreso","Fin horizonte",50.02,"2027-01-17",1),t(12,"ingreso","Fuera futuro",999,"2027-01-18",1),t(13,"variable","Compra futura tarjeta",7.07,"2027-01-05",3),t(14,"variable","Sin fecha",2.03,null,1)];
m.plans=[{id:101,name:"Internet",section:"variable",amount:25.01,dueDate:"2027-01-04",accountId:null,saved:0,sortOrder:1},{id:102,name:"Futuro banco",section:"ingreso",amount:33.33,dueDate:"2027-01-17",accountId:1,saved:0,sortOrder:2},{id:103,name:"Tarjeta sin monto",section:"variable",amount:null,dueDate:"2027-01-05",accountId:3,saved:0,sortOrder:3}];
const cases=[{width:320,height:568,daily:"v3",full:"patrimonial",route:"/patrimonio/cuentas"},{width:390,height:844,daily:"actual",full:"actual",route:"/patrimonio/cuentas"},{width:430,height:932,daily:"v3",full:"patrimonial",route:"/patrimonio/cuentas"},{width:1280,height:900,daily:"v3",full:"patrimonial",route:"/cuentas"}];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {
 for(const c of cases){
  const cx=await b.newContext({viewport:{width:c.width,height:c.height},isMobile:c.width<600,hasTouch:c.width<600,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  await cx.addInitScript(({m,key,c})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));if(!localStorage.getItem("panel-financiero-layout-prefs-v1"))localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:c.daily,full:c.full}));},{m,key,c});
  const p=await cx.newPage();await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.goto(root+"#"+c.route);
  const panel=id=>p.locator(`[data-page-layout="cuentas"] [data-panel="${id}"]`);
  const detail=panel("account-activity-details"),filter=detail.getByLabel("Filtrar actividad por cuenta");
  await detail.waitFor();
  const before=await p.evaluate(key=>localStorage.getItem(key),key);
  assert.match(await detail.innerText(),/Mostrando 3 de 8 registros/);
  const list=detail.getByRole("list",{name:"Detalle de movimientos por cuenta"});
  assert.equal(await list.getByRole("listitem").count(),3);
  assert.equal(await detail.getByText("Inicio exacto",{exact:true}).count(),0,"the oldest row starts collapsed");
  const more=detail.getByRole("button",{name:"Ver 5 más",exact:true});
  if(c.width<600)await more.tap();else await more.click();
  assert.match(await detail.innerText(),/Mostrando 8 de 8 registros/);
  assert.equal(await list.getByRole("listitem").count(),8);
  await detail.getByText("Inicio exacto",{exact:true}).waitFor();
  for(const [name,expected] of [["Inicio exacto","12:00 AM"],["Comida hoy","2:30 PM"],["Compra tarjeta","12:00 PM"]]){const row=list.getByRole("listitem").filter({hasText:name});assert.equal(await row.locator(".aw-detail-date small").innerText(),expected,"AM/PM consistent without changing the date");}
  assert.equal(await list.getByRole("listitem").filter({hasText:"Sin monto"}).locator(".aw-detail-date small").count(),0,"invalid hour stays unreported");
  await detail.getByRole("button",{name:"Mostrar menos",exact:true}).press("Enter");
  assert.match(await detail.innerText(),/Mostrando 3 de 8 registros/);
  assert.equal(await list.getByRole("listitem").count(),3);
  assert.match(await detail.innerText(),/\$101\.06[\s\S]*\$23\.12[\s\S]*\$77\.94/);
  assert.match(await detail.innerText(),/1 transferencia.*\$5\.06/);
  await filter.selectOption("3");await detail.getByText("Compra tarjeta",{exact:true}).waitFor();
  assert.match(await detail.innerText(),/no efectivo disponible/);
  assert.equal(await detail.getByRole("list",{name:"Detalle de movimientos por cuenta"}).getByRole("listitem").count(),1);
  await filter.selectOption("unassigned");
  await detail.locator(".aw-detail-notice summary").click();
  assert.match(await detail.innerText(),/1 registro sin cuenta válida/);
  await filter.selectOption("all");
  await detail.getByRole("button",{name:"Próximos 14 días"}).click();
  assert.equal(await detail.getByRole("button",{name:"Próximos 14 días"}).getAttribute("aria-pressed"),"true");
  assert.match(await detail.innerText(),/En el libro[\s\S]*\$50\.02[\s\S]*Previstos pendientes[\s\S]*\$33\.33/);
  const notice=detail.locator(".aw-detail-notice");
  if(!await notice.evaluate(el=>el.open))await notice.locator("summary").click();
  assert.match(await detail.innerText(),/previsto posiblemente repetido en libro|previstos posiblemente repetidos en libro/);
  assert.equal(await detail.getByText("Fuera futuro",{exact:true}).count(),0);
  await filter.selectOption("1");
  assert.match(await detail.innerText(),/\$50\.02[\s\S]*\$25\.01/);
  await filter.selectOption("all");
  // New widget stays useful even when manually narrowed. Hide/reopen must not discard the saved span.
  await p.getByRole("button",{name:"Personalizar layout"}).click();
  await p.getByLabel("Ancho de Detalle de actividad por cuenta",{exact:true}).selectOption("6");
  await p.getByRole("button",{name:"Listo",exact:true}).click();
  // The daily frame intentionally uses the Actual workspace scope even when full layout preference is Patrimonial.
  const scope=c.route==="/cuentas"?c.full:"actual";
  const layoutBefore=await p.evaluate(full=>localStorage.getItem((full==="patrimonial"?"panel-financiero-patrimonial-prefs-v1:":"")+"panel-financiero-panel-layout-v2:cuentas"),scope);
  const controls=p.locator("details.account-widget-controls");
  await controls.locator("summary").click();
  await controls.getByRole("checkbox",{name:"Detalle de actividad por cuenta",exact:true}).uncheck();
  assert.equal(await detail.count(),0);
  assert.match(await controls.locator("summary").innerText(),/4 de 5 visibles/);
  for(const id of ["metrics","accounts","transfer","history"])assert.equal(await panel(id).count(),1);
  const scopeKey=presentationKey(ACCOUNT_WIDGET_PREFS_KEY,scope);
  assert.match(await p.evaluate(k=>localStorage.getItem(k),scopeKey),/account-activity-details/);
  assert.equal(await p.evaluate(full=>localStorage.getItem((full==="patrimonial"?"panel-financiero-patrimonial-prefs-v1:":"")+"panel-financiero-panel-layout-v2:cuentas"),scope),layoutBefore);
  await p.reload();
  await panel("accounts").waitFor();assert.equal(await detail.count(),0);
  await controls.locator("summary").click();await controls.getByRole("checkbox",{name:"Detalle de actividad por cuenta",exact:true}).check();await detail.waitFor();
  assert.equal(await detail.getAttribute("data-span"),"6","hidden panel remembers its width");
  assert.match(await controls.locator("summary").innerText(),/5 de 5 visibles/);
  // No financial mutation; only presentation preference changed.
  assert.equal(await p.evaluate(key=>localStorage.getItem(key),key),before);
  await detail.getByRole("button",{name:"Próximos 14 días"}).click();
  await detail.scrollIntoViewIfNeeded();
  const measure=await p.evaluate(()=>({overflow:document.documentElement.scrollWidth-innerWidth, controls:[...document.querySelectorAll(".aw-detail button,.aw-detail select,.aw-detail-row[href],.account-widget-controls fieldset label")].filter(e=>e.getBoundingClientRect().height>0).map(e=>e.getBoundingClientRect().height)}));
  assert.ok(measure.overflow<=2,JSON.stringify(measure));assert.ok(measure.controls.every(h=>h>=43));
  await mkdir("qa-screenshots",{recursive:true});await detail.screenshot({path:`qa-screenshots/account-activity-details-${c.full}-${c.width}.png`});
  assert.deepEqual(errors,[]);
  await cx.close();console.log("PASS activity/prefs",c.full,c.width);
 }
 // Malformed amounts and duplicated identity do not enter exact subtotals.
 for(const c of cases.filter(c=>c.width<600)){
  const broken=structuredClone(m);broken.plans=[];broken.txns=[
   t(31,"variable","Válido QA",7.25,"2027-01-03",1),
   t(32,"variable","Subcent QA",1.005,"2027-01-03",1),
   t(33,"variable","Hex QA","0x10","2027-01-03",1),
   t(34,"variable","Negativo QA",-0.01,"2027-01-03",1),
   t(35,"variable","Boolean QA",true,"2027-01-03",1),
   t(36,"variable","Identidad A QA",2.03,"2027-01-03",1),
   t(36,"variable","Identidad B QA",4.05,"2027-01-03",1),
   t(37,"variable","Cuenta de tipo distinto QA",0.05,"2027-01-03","1"),
  ];
  const cx=await b.newContext({viewport:{width:c.width,height:c.height},isMobile:true,hasTouch:true,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  await cx.addInitScript(({broken,key,c})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(broken));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:c.daily,full:c.full}));},{broken,key,c});
  const p=await cx.newPage();await p.clock.setFixedTime(today);await p.goto(root+"#"+c.route);
  const detail=p.locator('[data-panel="account-activity-details"]');await detail.waitFor();
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  const summary=p.locator('[data-panel="activity-week"]');
  assert.match(await summary.innerText(),/Salidas[\s\S]*\$7\.30[\s\S]*Flujo registrado[\s\S]*-\$7\.30/);
  assert.match(await detail.innerText(),/Salidas[\s\S]*\$7\.30/);
  assert.match(await summary.innerText(),/6 importes por confirmar/);
  await detail.getByLabel("Filtrar actividad por cuenta").selectOption("1");
  await detail.getByText("Mostrando 3 de 7 registros",{exact:true}).waitFor();
  assert.match(await detail.innerText(),/Salidas[\s\S]*\$7\.25/);
  await detail.getByRole("button",{name:"Ver 4 más",exact:true}).click();
  const list=detail.getByRole("list",{name:"Detalle de movimientos por cuenta"});
  assert.equal(await list.getByRole("listitem").count(),7);
  for(const name of ["Subcent QA","Hex QA","Negativo QA","Boolean QA","Identidad A QA","Identidad B QA"]){
   const row=list.getByRole("listitem").filter({hasText:name});
   assert.match(await row.innerText(),/por confirmar/i);
  }
  assert.equal(await list.getByText("Cuenta de tipo distinto QA",{exact:true}).count(),0);
  await detail.getByLabel("Filtrar actividad por cuenta").selectOption("unassigned");
  await list.getByText("Cuenta de tipo distinto QA",{exact:true}).waitFor();
  assert.match(await list.innerText(),/Cuenta por confirmar/);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  await cx.close();
 }
 console.log("PASS malformed activity amounts, typed account and repeated IDs 320/390/430");
 // Canonical account and numeric-looking legacy alias cannot be selected
 // as confirmed attribution. Both views preserve the recorded cent values.
 for(const c of cases.filter(c=>c.width<600)){
  const broken=structuredClone(m);broken.plans=[];broken.accounts.push({...broken.accounts[0],id:c.width===320?"01":c.width===390?"1e0":" 1",name:"Alias banco QA"});
  broken.txns=[t(51,"variable","Registro identidad ambigua QA",10,"2027-01-03",1),t(52,"variable","Centavo independiente QA",0.01,"2027-01-03",2)];
  const cx=await b.newContext({viewport:{width:c.width,height:c.height},isMobile:true,hasTouch:true,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  try{
   await cx.addInitScript(({broken,key,c})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(broken));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:c.daily,full:c.full}));},{broken,key,c});
   const p=await cx.newPage();const errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(today);await p.goto(root+"#"+c.route);
   const detail=p.locator('[data-panel="account-activity-details"]');await detail.waitFor();const before=await p.evaluate(k=>localStorage.getItem(k),key);
   const summary=p.locator('[data-panel="activity-week"]');assert.match(await summary.innerText(),/Salidas[\s\S]*\$10\.01/);assert.match(await detail.innerText(),/Salidas[\s\S]*\$10\.01/);
   const filter=detail.getByLabel("Filtrar actividad por cuenta");assert.equal(await filter.locator('option[value="1"]').count(),0);
   await filter.selectOption("unassigned");const list=detail.getByRole("list",{name:"Detalle de movimientos por cuenta"});
   await list.getByText("Registro identidad ambigua QA",{exact:true}).waitFor();assert.match(await list.innerText(),/Cuenta por confirmar/);
   assert.equal(await list.getByText("Centavo independiente QA",{exact:true}).count(),0);
   assert.match(await detail.innerText(),/Salidas[\s\S]*\$10\.00/);
   await detail.getByText("Lectura provisional",{exact:true}).waitFor();
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);
   if(c.width===390&&process.env.EVIDENCE_DIR){await detail.scrollIntoViewIfNeeded();await p.screenshot({path:process.env.EVIDENCE_DIR+"/cuenta-ambigua-390.png"});}
   console.log("PASS summary/detail canonical account alias and unassigned filter",c.width);
  }finally{await cx.close();}
 }
 // The same known amounts remain in both flows; account ambiguity makes a
 // potential duplicate visible in both summary and detail, not just one.
 for(const c of cases.filter(c=>c.width<600)){
  const broken=structuredClone(m);broken.plans=[];broken.accounts.push({...broken.accounts[0],id:"01",name:"Alias banco QA"});
  broken.txns=[t(71,"variable","Coincidencia QA",10.01,"2027-01-03",1),t(72,"variable","Coincidencia QA",10.01,"2027-01-03",2)];
  const cx=await b.newContext({viewport:{width:c.width,height:c.height},isMobile:true,hasTouch:true,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  try{
   await cx.addInitScript(({broken,key,c})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(broken));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:c.daily,full:c.full}));},{broken,key,c});
   const p=await cx.newPage();const errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(today);await p.goto(root+"#"+c.route);
   const detail=p.locator('[data-panel="account-activity-details"]');await detail.waitFor();const before=await p.evaluate(k=>localStorage.getItem(k),key);
   const summary=p.locator('[data-panel="activity-week"]');assert.match(await summary.innerText(),/Salidas[\s\S]*\$20\.02/);assert.match(await summary.innerText(),/2 coincidencias por revisar/);
   assert.match(await detail.innerText(),/Salidas[\s\S]*\$20\.02/);
   const list=detail.getByRole("list",{name:"Detalle de movimientos por cuenta"});assert.equal(await list.getByText("Posible coincidencia · revisar",{exact:true}).count(),2);
   await detail.getByText("Lectura provisional",{exact:true}).waitFor();
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);
   if(c.width===390&&process.env.EVIDENCE_DIR){await detail.scrollIntoViewIfNeeded();await p.screenshot({path:process.env.EVIDENCE_DIR+"/coincidencias-identidad-390.png"});}
   console.log("PASS matching review agrees across summary/detail with account alias",c.width);
  }finally{await cx.close();}
 }
}finally{await b.close();}
