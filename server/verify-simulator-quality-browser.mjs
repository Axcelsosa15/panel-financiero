/** Debt payoff projection remains explicitly conditional under incomplete data. */
import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root=process.env.PANEL_TEST_URL || "http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",now=new Date("2026-12-22T12:00:00-05:00");
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
for(const [full,daily,width,route] of [["actual","actual",1440,"/simulador"],["patrimonial","v3",390,"/simulador"],["patrimonial","v3",390,"/plan/simulador"]])for(const kind of ["empty","complete","partial"]){
 const m=seedToModel(initialData(now));
 if(kind!=="empty")m.debts=[{id:1,name:"Préstamo QA",originalBalance:1000,currentBalance:750,apr:.12,minPayment:100,dueDay:15,sortOrder:1}];
 if(kind==="partial")m.debts.push({id:2,name:"Saldo ausente QA",currentBalance:null,apr:null,minPayment:10,sortOrder:2},{id:3,name:"Liquidada QA",currentBalance:0,apr:null,minPayment:null,sortOrder:3},{id:4,name:"Sin interés anotado QA",currentBalance:450,apr:null,minPayment:0,sortOrder:4});
 const cx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 const p=await cx.newPage();await p.clock.setFixedTime(now);const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({key,m,full,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full,daily}));}},{key,m,full,daily});
 await p.goto(root+"#"+route);const sim=p.locator(".simulador-tower");await sim.waitFor();
 const text=await sim.innerText();
 assert.match(text,/Supone APR y pagos constantes/);
 if(kind==="empty")assert.match(text,/Sin proyección/);
 if(kind==="complete"){assert.match(text,/Fin estimado:/);assert.equal(await sim.getByText("Resultado provisional",{exact:true}).count(),0);}
 if(kind==="partial"){
  assert.match(text,/Resultado provisional/);assert.match(text,/Saldos por completar: Saldo ausente QA/);
  assert.match(text,/Saldos en cero, sin pago proyectado: Liquidada QA/);assert.match(text,/Sin pago mínimo positivo: Sin interés anotado QA/);
  assert.equal(await sim.getByText(/Fin estimado:/).count(),0);
 }
 const dims=await p.evaluate(()=>[document.documentElement.clientWidth,document.documentElement.scrollWidth]);assert.ok(dims[1]<=dims[0]+2,route+" "+width+" "+dims);
 if(route==="/plan/simulador"){
  await p.goto(root+"#/plan/pasivos");
  const hero=p.locator(".s-deudas-hero");await hero.waitFor();
  if(kind==="partial"){
   assert.match(await hero.innerText(),/Plazo provisional/i);
   assert.match(await p.locator(".s-deudas-falta").first().innerText(),/Saldo ausente QA/);
  }else if(kind==="complete")assert.match(await hero.innerText(),/Plazo estimado/i);
  else assert.match(await hero.innerText(),/Sin deudas con saldo positivo/);
 }else if(kind==="partial"){
  await p.goto(root+"#/deudas");
  await p.locator(".deudas-tower").waitFor();
  assert.match(await p.locator(".shell-strip").innerText(),/Plazo provisional/i);
 }
 assert.deepEqual(errors,[]);await cx.close();console.log("PASS",full,daily,width,route,kind);
}
// El motor calcula este medio centavo de interés como $0.01; ninguna
// tarjeta, columna o fila puede ocultarlo con redondeo a dólar entero.
for (const [width, daily, route, font] of [[320,"actual","/simulador",null],[390,"v3","/plan/simulador",null],[430,"actual","/plan/simulador",null],[320,"v3","/plan/simulador","200%"]]) {
 const m=seedToModel(initialData(now));
 m.settings.extraPayment=0;
 m.debts=[{id:1,name:"Medio centavo QA",currentBalance:1,originalBalance:1,apr:.06,minPayment:2,dueDay:15,sortOrder:1}];
 const cx=await browser.newContext({viewport:{width,height:844},hasTouch:true,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(now);const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({key,m,daily,font})=>{if(font)addEventListener("DOMContentLoaded",()=>{document.documentElement.style.fontSize=font;});if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"actual",daily}));}},{key,m,daily,font});
 await p.goto(root+"#"+route);const sim=p.locator(".simulador-tower");await sim.waitFor();
 assert.equal(await sim.locator('[data-col="plan"] [data-dato="interes"]').innerText(),"$0.01",`${width}: intereses en comparación`);
 const actual=sim.locator(".ops-cell").filter({has:p.getByText("Interés con tu plan",{exact:true})});
 assert.equal(await actual.locator(".ops-value").innerText(),"$0.01",`${width}: indicador de interés`);
 const projection=sim.locator("table").filter({has:p.locator("th").filter({hasText:/^Mes #$/})});
 assert.equal(await projection.locator('tbody tr').first().locator('[data-label="Interés"]').innerText(),"$0.01",`${width}: interés proyectado`);
 assert.equal(await projection.locator('tbody tr').first().locator('[data-label="Pagado"]').innerText(),"$1.01",`${width}: pago proyectado`);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),0);
 assert.deepEqual(errors,[]);await cx.close();console.log("PASS interest and payment shown at exact cent",width,route,font||"100%");
}
}finally{await browser.close();}
