/** Standalone mobile stress regression; no real financial data.
 * Run with a local CLIENT_STORE Pages build:
 * BASE_URL=http://127.0.0.1:4178/panel-financiero/ CHROME_BIN=/tmp/chromium node server/verify-layout-volume-stress-browser.mjs
 */
import "./browserFailureAnnotation.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = process.env.BASE_URL || "http://127.0.0.1:4173/panel-financiero/";
const today = "2026-12-24";
const clock = new Date("2026-12-24T12:00:00-05:00");
const key = "panel-financiero-model-v1";
const model = seedToModel(initialData(clock));
const readable = "Institución de prueba para obligaciones y servicios financieros con descripción extensa ref. ";
const unbroken = "REFERENCIABANCARIA-SIN-ESPACIOS-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-";
const long = i => (i % 4 === 0 ? unbroken : readable) + i;
model.settings.paycheck={net:680,hourlyNet:17,essentials:95,weekly:110,floor:50};
model.accounts = Array.from({length:40},(_,j)=>{const i=j+1;return {id:i,name:"Cuenta "+long(i),kind:["banco","efectivo","tarjeta","otro"][j%4],openingBalance:i===1?12345678.90:(i===3?9876543.21:1000+i*53.37),sortOrder:i};});
model.debts = Array.from({length:32},(_,j)=>{const i=j+1;return {id:i,name:"Acreedor "+long(i),debtType:"Personal",currentBalance:i===1?23456789.01:1000+i*153.53,originalBalance:i===1?25000000:2000+i*135.33,minPayment:i===1?1234567.89:50+i*2.37,apr:.12,dueDay:(i%28)+1,sortOrder:i};});
const groups=["ingreso","fijo","variable","ahorro","deuda"];
model.budgetLines=Array.from({length:60},(_,i)=>({id:i+1,group:groups[i%5],name:groups[i%5]==="deuda"?model.debts[i%32].name:"Categoría "+long(i+1),monthlyAmount:i===1?1234567.89:100+i*1.73,dueDay:groups[i%5]==="fijo"?(i%28)+1:null,week:groups[i%5]==="variable"?(i%4)+1:null,sortOrder:i+1}));
model.categories=model.budgetLines.map((line,i)=>({id:i+1,name:line.name,group:line.group,sortOrder:i+1}));
model.txns=Array.from({length:512},(_,i)=>{const line=model.budgetLines[i%60];return{id:i+1,monthId:model.months[0].id,week:4,section:line.group,name:line.name,amount:i===1?999999.99:10+(i%43)*.37,date:today,accountId:(i%40)+1,sortOrder:i+1};});
model.plans=Array.from({length:36},(_,i)=>({id:i+1,name:"Objetivo "+long(i+1),section:i%3===0?"ingreso":i%3===1?"variable":"ahorro",amount:i===1?2345678.90:100+i*5.21,dueDate:i%9===0?null:today,saved:i%3===0?0:10,accountId:(i%40)+1,sortOrder:i+1}));

const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
let amountChecks=0,targetChecks=0;
try{
  for(const [w,h] of [[320,568],[360,780],[390,844],[430,932]]){
    const context=await browser.newContext({viewport:{width:w,height:h},hasTouch:true,isMobile:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
    await context.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
    const page=await context.newPage(),errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.clock.setFixedTime(clock);
    await page.addInitScript(({model,key})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));localStorage.setItem("panel-financiero-simple-density","compact");localStorage.setItem("panel-financiero-vidrio","on");}},{model,key});
    const go=async(route,selector)=>{
      await page.goto(base+"#"+route);
      await page.locator(selector).first().waitFor();
      await page.evaluate(()=>document.fonts.ready);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),w,route+" document overflow");
    };
    const checkAmounts=async(locator)=>{
      const amounts=await locator.evaluateAll(nodes=>nodes.filter(el=>/^[+−-]?\s*\$[\d,.]+$/.test(el.textContent.trim())&&el.checkVisibility({checkVisibilityCSS:true})).map(el=>{
        // Solo las cajas del texto: si la cifra se toca (CifraTraza), la caja de su
        // botón de 44 px no es otra línea del importe.
        const tops=new Set(),walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
        for(let node=walker.nextNode();node;node=walker.nextNode()){const range=document.createRange();range.selectNodeContents(node);for(const r of range.getClientRects())if(r.width>1&&r.height>1)tops.add(Math.round(r.top));}
        const lines=tops.size;
        return {name:el.textContent.trim(),lines,overflow:el.scrollWidth-el.clientWidth};
      }));
      assert.ok(amounts.length,"fixture should render currency amounts");
      for(const amount of amounts){assert.equal(amount.lines,1,JSON.stringify({w,amount}));assert.ok(amount.overflow<=1,JSON.stringify({w,amount}));}
      amountChecks+=amounts.length;
    };
    const checkTargets=async(locator)=>{
      const controls=await locator.evaluateAll(nodes=>nodes.filter(el=>el.checkVisibility({checkVisibilityCSS:true})&&!el.disabled).map(el=>({label:el.getAttribute("aria-label")||el.textContent.trim(),h:Math.round(el.getBoundingClientRect().height)})));
      assert.ok(controls.length,"fixture should produce controls");
      assert.ok(controls.every(el=>el.h>=43),JSON.stringify({w,small:controls.filter(el=>el.h<43)}));
      targetChecks+=controls.length;
    };
    await go("/plan/presupuesto",".s-budget-simple");
    const initial=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    await checkAmounts(page.locator(".s-stats-main .s-stat:not(.is-main) strong"));
    await go("/metas",".s-proximos");
    await checkAmounts(page.locator(".s-stats-main .s-stat:not(.is-main) strong"));
    await go("/patrimonio",".s-patrimonio-head");
    await checkAmounts(page.locator(".s-patrimonio-head .s-stat strong,.cuentas-tower [data-panel='metrics'] .ops-value"));
    for(const [route,selector] of [["/plan/cheque",".s-cheque"],["/cheque",".tower.paycheck"]]){
      await go(route,selector);
      await page.getByText("Distribuir los próximos cuatro cheques",{exact:true}).click();
      const section=page.locator("details.pay-box[open]").filter({hasText:"Distribuir los próximos cuatro cheques"}).first();
      await checkAmounts(section.locator(".pay-line b"));
      await checkTargets(page.locator(".pay-box summary,.pay-box input.edit,.pay-box select.edit,.pay-box button"));
    }
    await go("/plan/movimientos",".detalle-tower");
    await checkTargets(page.locator(".detalle-tower .tw-configure"));
    await go("/plan/mes",".s-mes");
    await page.getByText(/Vencimientos de Próximos/).first().click();
    await page.getByText(/Solo esta cuota · editar saldo/).first().click();
    await checkTargets(page.locator(".s-mes details.pay-box summary,.s-mes details.pay-box input.edit,.s-mes details.pay-box button"));
    await go("/patrimonio/mapa-financiero",".fm-page");
    await checkTargets(page.locator(".fm-page button.fm-small"));
    assert.deepEqual(errors,[]);
    const current=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    for(const name of ["accounts","debts","budgetLines","txns","plans"]) assert.deepEqual(current[name],initial[name],"layout interactions cannot edit "+name);
    await context.close();
    console.log("PASS volume layout",w);
  }
}finally{await browser.close();}
console.log("PASS all 4 widths, currency checks:",amountChecks,"target checks:",targetChecks);
