/** Real Chromium, synthetic household, isolated contexts; no network outside preview. */
import "./browserFailureAnnotation.mjs";
import {waitForPageState} from "./browserWait.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {mkdir} from "node:fs/promises";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";

const root=(process.env.GOAL_PROGRESS_PREVIEW_ORIGIN||"http://127.0.0.1:4173")+"/panel-financiero/";
const key="panel-financiero-model-v1",today=new Date("2026-12-29T12:00:00-05:00");
const fixture=seedToModel(initialData(today));
const contribution=(letter,date,amount,kind="deposit")=>({id:letter.repeat(32),date,kind,amount,note:null});
const confirmed=[contribution("a","2026-10-15",100.01),contribution("b","2026-11-10",100.01),contribution("c","2026-11-20",.02,"withdrawal")];
fixture.investmentAccounts=[1,2,3,4,5].map(id=>({id,name:`Cuenta inversión ${id}`,sortOrder:id}));
fixture.investments=[200,50,50,null,600].map((currentValue,i)=>({id:i+1,name:`Inversión ${i+1}`,investmentAccountId:i+1,assetClass:"otro",currentValue,costBasis:100,sortOrder:i+1}));
fixture.investmentGoals=[
 {id:1,name:"Meta aporte QA",investmentAccountId:1,targetAmount:500,targetDate:"2027-06-01",sortOrder:1,contributions:confirmed},
 {id:2,name:"Meta pausada QA",investmentAccountId:2,targetAmount:100,targetDate:"2027-05-01",sortOrder:2,contributions:confirmed,paused:true},
 {id:3,name:"Meta nueva QA",investmentAccountId:3,targetAmount:100,targetDate:null,sortOrder:3},
 {id:4,name:"Meta por confirmar QA",investmentAccountId:4,targetAmount:100,targetDate:"2027-05-01",sortOrder:4,contributions:confirmed},
 {id:5,name:"Meta superada QA",investmentAccountId:5,targetAmount:500,targetDate:"2027-05-01",sortOrder:5,contributions:confirmed},
];
fixture.plans=[
 {id:901,name:"Previsto sin vínculo QA",amount:34.50,dueDate:"2027-01-05",saved:5,section:"variable",sortOrder:1},
 {id:902,name:"Vinculado día 30 QA",amount:12.34,dueDate:"2027-01-28",saved:0,section:"variable",investmentGoalId:1,sortOrder:2},
 {id:903,name:"Vinculado día 31 QA",amount:20,dueDate:"2027-01-29",saved:0,section:"variable",investmentGoalId:1,sortOrder:3},
 {id:904,name:"Meta aporte QA",amount:15,dueDate:"2027-01-06",saved:0,section:"variable",sortOrder:4}
].map(row=>({accountId:null,category:null,dueTime:null,notes:null,...row}));
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
await mkdir("qa-screenshots",{recursive:true});
try{
 for(const [width,height,daily] of [[320,740,"actual"],[390,844,"actual"],[390,844,"v3"],[430,932,"actual"],[1280,900,"actual"]]){
  const cx=await b.newContext({viewport:{width,height},isMobile:width<700,hasTouch:width<700,reducedMotion:"reduce",timezoneId:"America/New_York",serviceWorkers:"block"});
  try{
   await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   const p=await cx.newPage();const errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(today);
   await p.addInitScript(({key,fixture,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));},{key,fixture,daily});
   const read=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   const overflow=async(label)=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),label+" overflow "+width);
   await p.goto(root+"#/metas/resumen");
   const goal=p.locator("#goal-summary-1");await goal.waitFor();
   const initial=await read();
   assert.match(await goal.innerText(),/Fecha estimada: 31 mar 2027/);
   assert.match(await goal.innerText(),/Objetivo: 1 jun 2027/);
   assert.match(await goal.innerText(),/Faltan \$300/);
   assert.match(await p.locator("#goal-summary-2").innerText(),/Pausada/);
   for(const id of [2,3,4,5])assert.doesNotMatch(await p.locator("#goal-summary-"+id).innerText(),/Fecha estimada:/);
   assert.match(await p.locator("#goal-summary-5").innerText(),/Superada/);
   const stat=p.locator(".s-stats-main .s-stat").first();
   const detailBtn=stat.getByRole("button",{name:/(?:Ver|Ocultar) detalle de etapa actual/i});await detailBtn.focus();await detailBtn.press("Enter");assert.equal(await detailBtn.getAttribute("aria-expanded"),"true");
   await detailBtn.click();assert.equal(await detailBtn.getAttribute("aria-expanded"),"false");
   await goal.locator(".s-meta19-button").click();
   const detail=goal.locator(".s-goal-history");await detail.waitFor();
   assert.match(await detail.innerText(),/Aportado neto registrado\s*\$200\.00/);
   assert.match(await detail.innerText(),/octubre de 2026\s*\$100\.01/i);
   assert.match(await detail.innerText(),/noviembre de 2026\s*\$99\.99/i);
   assert.match(await detail.innerText(),/diciembre de 2026\s*Sin registros/i);
   const upcoming=detail.getByRole("list",{name:"Previstos vinculados en los próximos 30 días"});
   assert.equal(await upcoming.getByRole("listitem").count(),1);assert.match(await upcoming.innerText(),/Vinculado día 30 QA/);
   await detail.locator(".s-goal-history-metrics").first().scrollIntoViewIfNeeded();
   await p.screenshot({path:`qa-screenshots/goal-progress-${width}-${daily}.png`});
   assert.deepEqual(await read(),initial,"reading detail is not a write");
   await overflow("detail");

   await detail.getByRole("button",{name:"Registrar aporte o retiro",exact:true}).click();
   const amount=detail.getByLabel("Monto realizado"),date=detail.getByLabel("Fecha del aporte o retiro");
   await date.fill("2026-12-29");
   for(const raw of ["1e3","-0.01","1.234","0"]){
    await amount.fill(raw);await detail.getByRole("button",{name:"Guardar registro"}).click();
    await detail.getByRole("alert").waitFor();assert.equal(await amount.inputValue(),raw);
    assert.deepEqual(await read(),initial,"invalid amount must not write");
   }
   await amount.fill("12,34");await detail.getByLabel("Nota (opcional)").fill("Aporte navegador QA");
   await detail.getByRole("button",{name:"Guardar registro"}).click();
   await detail.getByText("Aporte navegador QA",{exact:true}).waitFor();
   let model=await read(),record=model.investmentGoals[0].contributions.find(row=>row.note==="Aporte navegador QA");
   assert.equal(record.amount,12.34);assert.equal(model.investmentGoals[0].contributions.length,4);
   assert.match(await goal.innerText(),/Faltan \$300/);
   const recordRow=detail.locator("li").filter({hasText:"Aporte navegador QA"});
   await recordRow.getByRole("button",{name:/Editar registro/}).click();
   await amount.fill("12.35");await detail.getByRole("button",{name:"Guardar registro"}).click();
   await waitForPageState(p,({key,id})=>JSON.parse(localStorage.getItem(key)).investmentGoals[0].contributions.some(row=>row.lineageId===id&&row.amount===12.35),{key,id:record.id});
   model=await read();const corrected=model.investmentGoals[0].contributions.find(row=>row.lineageId===record.id);
   assert.notEqual(corrected.id,record.id);assert.equal(model.investmentGoals[0].contributions.length,4);
   await p.reload();await goal.waitFor();await goal.locator(".s-meta19-button").click();
   await detail.getByText("Aporte navegador QA",{exact:true}).waitFor();
   p.once("dialog",d=>d.accept());
   await detail.locator("li").filter({hasText:"Aporte navegador QA"}).getByRole("button",{name:/Quitar aporte/}).click();
   await detail.getByText("Aporte navegador QA",{exact:true}).waitFor({state:"detached"});
   assert.deepEqual((await read()).investmentGoals[0].contributions,confirmed);
   await detail.getByRole("button",{name:"Pausar meta",exact:true}).click();
   await detail.getByRole("button",{name:"Reactivar meta",exact:true}).waitFor();
   assert.doesNotMatch(await goal.innerText(),/Fecha estimada:/);
   await detail.getByRole("button",{name:"Reactivar meta",exact:true}).click();
   await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)).investmentGoals[0].paused===false,key);
   assert.match(await goal.innerText(),/Fecha estimada: 31 mar 2027/);

   const select=detail.getByLabel("Vincular previsto a esta meta");
   await select.selectOption("901");await detail.getByRole("button",{name:"Vincular",exact:true}).click();
   await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)).plans.find(row=>row.id===901).investmentGoalId===1,key);
   assert.equal(await upcoming.getByRole("listitem").count(),2);
   await p.goto(root+"#/metas");const calendar=p.locator(".s-proximos");await calendar.waitFor();
   assert.equal(await calendar.locator("#plan-901").getByRole("link",{name:/Meta: Meta aporte QA/}).count(),1);
   assert.equal(await calendar.locator("#plan-904").getByRole("link",{name:/Meta: Meta aporte QA/}).count(),0,"equal name is not a relationship");
   await calendar.locator("#plan-901").getByRole("link",{name:/Meta: Meta aporte QA/}).click();
   await p.waitForURL(url=>url.hash==="#/metas/resumen#goal-summary-1");
   await detail.waitFor();await detail.getByText(/Gestionar vínculos/).click();
   await detail.getByRole("button",{name:"Desvincular Previsto sin vínculo QA"}).click();
   await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)).plans.find(row=>row.id===901).investmentGoalId==null,key);
   const final=await read();
   assert.deepEqual(final.txns,initial.txns);
   assert.deepEqual(final.investments,initial.investments);
   assert.deepEqual(final.accounts,initial.accounts);
   const samePlan=row=>{const copy={...row};delete copy.investmentGoalId;return copy;};
   assert.deepEqual(final.plans.map(samePlan),initial.plans.map(samePlan));
   await overflow("all goal actions");
   if(width===320){
    await p.evaluate(()=>document.documentElement.style.fontSize="200%");
    await overflow("200% goal history");
   }
   assert.deepEqual(errors,[]);
   console.log("PASS goal history, immutable correction, pause, 30-day explicit links, keyboard and no financial writes",daily,width);
  }finally{await cx.close();}
 }
}finally{await b.close();}
