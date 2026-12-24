import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {mkdir} from "node:fs/promises";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {presentationKey} from "../src/master/presentationStorage.js";
import {ACCOUNT_WIDGET_PREFS_KEY} from "../src/accountWidgetPrefs.js";
const root="http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1";
const today=new Date("2027-01-03T12:00:00-05:00");
const m=seedToModel(initialData(today));
m.months=[{id:1,year:2026,month:12,label:"Dic 2026",kind:"history",sortOrder:1},{id:2,year:2027,month:1,label:"Ene 2027",kind:"plan",sortOrder:2}];
m.accounts=[{id:1,name:"Banco QA con nombre suficientemente largo",kind:"banco",openingBalance:100,sortOrder:1},{id:2,name:"Efectivo QA",kind:"efectivo",openingBalance:20,sortOrder:2},{id:3,name:"Tarjeta QA",kind:"tarjeta",openingBalance:0,sortOrder:3}];
const t=(id,section,name,amount,date,accountId,extra={})=>({id,monthId:date?.startsWith("2026-")?1:2,week:1,section,name,amount,date,accountId,sortOrder:id,...extra});
m.txns=[t(1,"ingreso","Inicio exacto",100.01,"2026-12-28",1),t(2,"variable","Comida hoy",10.02,"2027-01-03",2),t(3,"variable","Gas repetido",3.03,"2027-01-02",1),t(4,"variable","Gas repetido",3.03,"2027-01-02",1),t(5,"variable","Compra tarjeta",7.04,"2027-01-02",3),t(6,"ingreso","Sin cuenta",1.05,"2027-01-02",null),t(7,"variable","Sin monto",null,"2027-01-01",1),t(8,"transferencia","Traslado",5.06,"2027-01-01",1,{transferGroupId:1,transferLeg:"out"}),t(9,"transferencia","Traslado",5.06,"2027-01-01",2,{transferGroupId:1,transferLeg:"in"}),t(10,"variable","Internet",25.01,"2027-01-04",1),t(11,"ingreso","Fin horizonte",50.02,"2027-01-17",1),t(12,"ingreso","Fuera futuro",999,"2027-01-18",1),t(13,"variable","Compra futura tarjeta",7.07,"2027-01-05",3),t(14,"variable","Sin fecha",2.03,null,1)];
m.plans=[{id:101,name:"Internet",section:"variable",amount:25.01,dueDate:"2027-01-04",accountId:null,saved:0,sortOrder:1},{id:102,name:"Futuro banco",section:"ingreso",amount:33.33,dueDate:"2027-01-17",accountId:1,saved:0,sortOrder:2},{id:103,name:"Tarjeta sin monto",section:"variable",amount:null,dueDate:"2027-01-05",accountId:3,saved:0,sortOrder:3}];
const cases=[{width:320,height:568,daily:"v3",full:"patrimonial",route:"/patrimonio/cuentas"},{width:390,height:844,daily:"actual",full:"actual",route:"/patrimonio/cuentas"},{width:1280,height:900,daily:"v3",full:"patrimonial",route:"/cuentas"}];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {
 for(const c of cases){
  const cx=await b.newContext({viewport:{width:c.width,height:c.height},serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  await cx.addInitScript(({m,key,c})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));if(!localStorage.getItem("panel-financiero-layout-prefs-v1"))localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:c.daily,full:c.full}));},{m,key,c});
  const p=await cx.newPage();await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.goto(root+"#"+c.route);
  const panel=id=>p.locator(`[data-page-layout="cuentas"] [data-panel="${id}"]`);
  const detail=panel("account-activity-details"),filter=detail.getByLabel("Filtrar actividad por cuenta");
  await detail.waitFor();
  const before=await p.evaluate(key=>localStorage.getItem(key),key);
  assert.match(await detail.innerText(),/Mostrando 6 de 8 registros/);
  assert.match(await detail.innerText(),/\$101\.06[\s\S]*\$23\.12[\s\S]*\$77\.94/);
  assert.match(await detail.innerText(),/1 transferencia.*\$5\.06/);
  await filter.selectOption("3");await detail.getByText("Compra tarjeta",{exact:true}).waitFor();
  assert.match(await detail.innerText(),/no efectivo disponible/);
  assert.equal(await detail.getByRole("list",{name:"Detalle de movimientos por cuenta"}).getByRole("listitem").count(),1);
  await filter.selectOption("unassigned");
  assert.match(await detail.innerText(),/1 registro sin cuenta válida/);
  await filter.selectOption("all");
  await detail.getByRole("button",{name:"Próximos 14 días"}).click();
  assert.equal(await detail.getByRole("button",{name:"Próximos 14 días"}).getAttribute("aria-pressed"),"true");
  assert.match(await detail.innerText(),/En el libro[\s\S]*\$50\.02[\s\S]*Previstos pendientes[\s\S]*\$33\.33/);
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
}finally{await b.close();}
