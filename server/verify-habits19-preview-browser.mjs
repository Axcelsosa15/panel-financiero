import "./browserFailureAnnotation.mjs";
import {waitForPageState} from "./browserWait.mjs";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const prefix=process.argv[2]||"after";
const root=process.env.PREVIEW_ROOT || "http://127.0.0.1:4173/panel-financiero/";
const evidence=process.env.EVIDENCE_DIR||"qa-screenshots";
const key="panel-financiero-model-v1";
const date=new Date("2026-12-29T12:00:00");
const fixture=seedToModel(initialData(date));
const dec=fixture.months.find(m=>m.year===2026&&m.month===12).id;
fixture.txns=[{id:101,monthId:dec,week:4,section:"ingreso",name:"Cobro QA",amount:100.03,date:"2026-12-29",sortOrder:1},{id:102,monthId:dec,week:4,section:"variable",name:"Comida QA",amount:10.02,date:"2026-12-29",sortOrder:2}];
fixture.investmentAccounts=[{id:1,name:"Inversión QA",sortOrder:1}];
fixture.investments=[{id:1,name:"Acción QA",investmentAccountId:1,currentValue:123.45,costBasis:100,sortOrder:1}];
fixture.investmentGoals=[{id:1,name:"Meta QA",targetAmount:500,targetDate:"2027-04-01",investmentAccountId:1,sortOrder:1}];
fixture.settings.retos={retos:[{id:1,tipo:"sin-impulsos",inicio:"2026-12-28",dias:7,dejado:false}],espera:[]};
fixture.journal=[{date:"2026-12-28",mood:"planeado",note:"Día QA"}];
await mkdir(evidence,{recursive:true});
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {
 for(const [width,height,daily] of [[320,740,"actual"],[390,844,"actual"],[390,844,"v3"],[430,932,"actual"],[1280,900,"actual"]]) {
  const cx=await b.newContext({viewport:{width,height},isMobile:width<700,hasTouch:width<700,reducedMotion:"reduce",timezoneId:"America/New_York",serviceWorkers:"block"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.clock.setFixedTime(date);
  await p.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}))},{fixture,key,daily});
  for(const [path,selector] of [["hoy/cierre",".s-cierre"],["hoy/retos",".s-retos"],["metas/resumen",".s-resumen-metas"]]){
   await p.goto(root+"#/"+path);await p.locator(selector).waitFor();await p.screenshot({path:`${evidence}/${prefix}-${path.replace("/","-")}-${width}${daily==="v3"?"-v3":""}.png`});
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),path+" overflow "+width);
  }
  if(prefix!=="before"){
   const model=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   const before=await model();
   const goal=p.locator(".s-meta19-button").filter({hasText:"Meta QA"});
   await goal.click();await p.getByText(/No hay un historial de aportes vinculado/).waitFor();
   assert.match(await goal.innerText(),/\$123.45/);
   await p.screenshot({path:`${evidence}/${prefix}-goal-expanded-${width}${daily==="v3"?"-v3":""}.png`});
   await p.goto(root+"#/hoy/cierre");
   const day=p.getByLabel("Día del cierre");await day.waitFor();
   assert.equal(await day.inputValue(),"2026-12-29");
   await p.getByRole("button",{name:/Salió/}).click();await p.getByText(/Mayor gasto registrado: Comida QA/).waitFor();
   const evidenceCard=p.locator(".s-cierre-evidencia");
   assert.match(await evidenceCard.innerText(),/\$100.03/);
   assert.match(await evidenceCard.innerText(),/\$10.02/);
   assert.match(await evidenceCard.innerText(),/\$90.01/);
   await p.getByRole("button",{name:/Impulsivos/}).click();
   await p.getByRole("button",{name:"Guardar cierre"}).click();await p.getByRole("button",{name:"Cambiar",exact:true}).waitFor();
   await p.locator(".s-week-select").nth(5).click();assert.equal(await day.inputValue(),"2026-12-28");
   await p.getByRole("button",{name:"Cambiar",exact:true}).click();
   await p.getByRole("button",{name:"Confirmar que no gasté (nota personal)"}).click();
   await p.getByRole("button",{name:"Guardar cierre"}).click();await p.getByText(/Confirmo que no gasté/).waitFor();
   assert.equal((await model()).journal.length,2);
   await p.goto(root+"#/hoy/retos");const form=p.locator("form.s-reto-form");await form.waitFor();
   await p.getByRole("button",{name:"Crear el mío",exact:true}).click();await waitForPageState(p,()=>document.activeElement===document.querySelector("form.s-reto-form input[placeholder='Mi reto']"));
   await form.getByRole("button",{name:"Personal · manual"}).click();
   await form.getByLabel("Nombre",{exact:true}).fill("Comida casera QA");
   await form.getByLabel("Regla personal (qué se considera cumplido)").fill("Cocinar en casa");
   await form.getByLabel("Cuántos días").fill("5");
   await form.getByLabel("Criterio de cumplimiento").selectOption("conteo");await form.getByLabel("Días a cumplir").fill("2");
   await form.getByRole("button",{name:"Empezar reto"}).click();
   const row=p.locator(".s-reto19-row").filter({hasText:"Comida casera QA"});await row.waitFor();
   await row.locator(".s-reto19-main").click();
   await row.getByRole("button",{name:"Cumplido 2026-12-29",exact:true}).click();
   await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)).settings.retos.retos.some(r=>r.nombre==="Comida casera QA"&&r.marcas.length===1),key);
   await p.screenshot({path:`${evidence}/${prefix}-reto-manual-${width}${daily==="v3"?"-v3":""}.png`});
   await p.reload();await row.waitFor();
   assert.equal(await row.getByRole("button",{name:"Editar",exact:true}).count(),0);
   await row.locator(".s-reto19-main").click();
   await row.getByRole("button",{name:"Editar",exact:true}).click();
   assert.equal(await p.getByRole("button",{name:"Crear el mío",exact:true}).isDisabled(),true);
   await form.getByLabel("Nombre",{exact:true}).fill("Cocinar QA");
   await form.getByRole("button",{name:"Guardar cambios"}).click();
   const edited=p.locator(".s-reto19-row").filter({hasText:"Cocinar QA"});await edited.waitFor();
   assert.equal((await model()).settings.retos.retos.find(r=>r.nombre==="Cocinar QA").marcas.length,1);
   assert.equal((await model()).settings.retos.retos.find(r=>r.nombre==="Cocinar QA").objetivoDias,2);
   p.once("dialog",d=>d.accept());
   await edited.getByRole("button",{name:"Eliminar",exact:true}).click();
   await edited.waitFor({state:"detached"});
   assert.deepEqual((await model()).txns,before.txns);
   assert.deepEqual((await model()).investmentGoals,before.investmentGoals);
   assert.equal((await model()).settings.retos.retos.length,1);
   if(width===320){
    await p.evaluate(()=>document.documentElement.style.fontSize="200%");
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"200% reto overflow");
   }
  }
  assert.deepEqual(errors,[]);await cx.close();console.log("PASS",prefix,width,daily);
 }
} finally {await b.close()}
