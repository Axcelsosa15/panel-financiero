import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { captureRecurring } from "./recurring.js";

const root=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/";
const key="panel-financiero-model-v1";
const today=new Date("2026-12-30T12:00:00-05:00");
const model=seedToModel(initialData(today));
Object.assign(model,{months:[{id:1,year:2026,month:12,kind:"plan",label:"Dic-2026",sortOrder:1}],accounts:[{id:1,kind:"banco",name:"Banco QA",openingBalance:1250,sortOrder:1}],debts:[],budgetLines:[],debtPayments:[],manualPayments:[],plans:[],txns:[{id:1,monthId:1,week:1,section:"fijo",name:"Vivienda QA",amount:450,date:"2026-12-05",accountId:1,paid:1,sortOrder:1}]});
model.settings={...model.settings,windowDays:30,monthChoice:"AUTO",paycheck:{net:0,weekly:0,floor:0,essentials:0,extra:0,hourlyNet:0}};
Object.assign(model,captureRecurring([],[],"monthly",model.txns[0]));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
  for(const [width,full,daily] of [[320,"actual","actual"],[390,"patrimonial","v3"],[430,"actual","actual"],[1280,"actual","actual"]]){
    const c=await browser.newContext({viewport:{width,height:844},isMobile:width<600,hasTouch:width<600,timezoneId:"America/New_York",serviceWorkers:"block",reducedMotion:"reduce"});
    try{
      await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
      await c.addInitScript(({model,key,full,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));}},{model,key,full,daily});
      const p=await c.newPage();p.setDefaultTimeout(15000);await p.clock.setFixedTime(today);
      const errors=[];p.on("pageerror",e=>errors.push(e.message));
      const snapshot=()=>p.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));return [m.months,m.txns,m.recurring,m.recurringDrafts,m.plans];},key);
      const view=async route=>{await p.goto(root+"#"+route);await p.evaluate(()=>{document.documentElement.style.fontSize="200%";});};
      await view("/metas/proximos");
      let row=p.locator('[data-recurring-readonly="true"]').filter({hasText:"Vivienda QA"}).first();await row.waitFor();
      const before=await snapshot();
      assert.match(await row.innerText(),/450/);assert.equal(await row.locator("button,input,select,a,[draggable=true]").count(),0);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"simple upcoming overflow at 200%");
      if(width===390&&process.env.CAPTURAS)await row.screenshot({path:process.env.CAPTURAS+"/recurring-proximos-390.png"});
      await view("/proximos");
      row=p.locator('[data-recurring-readonly="true"]').filter({hasText:"Vivienda QA"}).first();await row.waitFor();
      assert.match(await row.innerText(),/Por confirmar/);assert.equal(await row.locator("button,input,select,a,[draggable=true]").count(),0);
      await view("/plan/pagos-fijos");
      row=p.locator('[data-recurring-readonly="true"]').filter({hasText:"Vivienda QA"}).first();await row.waitFor();
      assert.equal(await row.locator("button,input,select,a").count(),0);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"fixed payments overflow at 200%");
      await view("/mapa-financiero");
      const forecast=p.getByRole("region",{name:"Pronóstico de flujo de caja"});await forecast.waitFor();
      assert.match(await forecast.locator("[data-forecast-low]").innerText(),/\$350/,"reserve once, $800-$450");
      await p.getByRole("button",{name:"Período siguiente",exact:true}).click();
      const day=p.locator('[data-date="2027-01-05"].fm-day');await day.waitFor();await day.click();
      row=p.locator(".fm-agenda-event[data-recurring-readonly=true]").filter({hasText:"Vivienda QA"});await row.waitFor();
      assert.match(await row.innerText(),/Por confirmar/);
      assert.equal(await row.locator("button,input,select,a,[draggable=true]").count(),0,"calendar cannot edit/move provisional occurrence");
      assert.deepEqual(await snapshot(),before,"read-only views preserve all financial records");
      assert.equal((await snapshot())[0].length,1,"no auto-create next month");
      assert.deepEqual(errors,[]);
      console.log("PASS recurring browser",width,full,daily,"200%: upcoming/fixed/calendar, $350 forecast, no write");
    }finally{await c.close();}
  }
}finally{await browser.close();}
