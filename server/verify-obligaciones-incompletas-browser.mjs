import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const root = process.env.BASE_URL || "http://127.0.0.1:4173/panel-financiero/";
const today = new Date(2026,11,24,12);
const key = "panel-financiero-model-v1";
const model = seedToModel(initialData(today));
model.settings.windowDays = 3;
model.debts = [{id:1,name:"Saldo QA muy largo pero sin importe",currentBalance:null,minPayment:null,dueDay:null,apr:.1,sortOrder:1}];
model.budgetLines = [{id:2,group:"fijo",name:"Fijo QA mañana",monthlyAmount:null,dueDay:25,sortOrder:1},{id:3,group:"fijo",name:"Cuotas QA no cuadran",monthlyAmount:20.01,dueDay:null,sortOrder:2,plan:{repeat:false,parts:[{date:"2026-12-25",amount:20}]}}];
model.accounts = [{id:1,name:"Bank QA",kind:"banco",openingBalance:1000,sortOrder:1}];
model.txns=[];model.plans=[];
// En CI se perdió una vez un clic de aquí y no quedó con qué explicarlo: si una espera vence, se imprime qué recibió la página.
const seguir=page=>page.addInitScript(()=>{
  const pasos=window.__pasos=[],anota=texto=>{pasos.push(`${Math.round(performance.now())} ${texto}`);if(pasos.length>40)pasos.shift();};
  for(const tipo of ["pointerdown","pointerup","click"])addEventListener(tipo,e=>anota(`${tipo} y${Math.round(e.clientY)} ${e.target.closest?.("a,button")?.getAttribute("aria-label")||e.target.nodeName}`),true);
  addEventListener("click",e=>anota(`click ${e.defaultPrevented?"cancelado":"libre"}`));
  addEventListener("scroll",()=>anota(`scroll ${Math.round(scrollY)}`));
  addEventListener("hashchange",()=>anota(`ruta ${location.hash}`));
});
const llegar=async(page,destino)=>{
  try{await page.waitForURL(destino);}
  catch(error){console.log("RASTRO",page.url(),JSON.stringify(await page.evaluate(()=>window.__pasos)));throw error;}
};
const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN || "/usr/bin/chromium"});
try {
  for (const width of [320,390,430,1280]) {
    const ctx=await browser.newContext({viewport:{width,height:844}});
    await ctx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
    const page=await ctx.newPage();
    await seguir(page);
    await page.clock.setFixedTime(today);
    await page.addInitScript(({model,key})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));}},{model,key});
    for (const route of ["#/metas","#/metas/proximos","#/proximos"]) {
      await page.goto(root+route);
      const section=page.getByRole("region",{name:"Obligaciones por completar",exact:true});
      await section.waitFor();
      await section.getByText("3 obligaciones necesitan datos").waitFor();
      assert.equal(await section.getByRole("listitem").count(),3);
      await section.getByText("Plan de cuotas · Fecha de pago").waitFor();
      assert.equal(await page.getByText(/Nada pendiente|Nada por pagar en 3 días/).count(),0);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),0);
      const before=await page.evaluate(key=>{const m=JSON.parse(localStorage.getItem(key));return JSON.stringify([m.debts,m.budgetLines,m.txns])},key);
      const fixtureDebt=section.getByRole("link",{name:"Completar Saldo QA muy largo pero sin importe en Pasivos"});
      assert.ok(await fixtureDebt.evaluate(el=>el.getBoundingClientRect().height>=44));
      await fixtureDebt.click();
      await llegar(page,/#deuda-1$/);
      await page.locator("#deuda-1").waitFor();
      await page.goto(root+route);await section.waitFor();
      await section.getByRole("link",{name:"Completar Fijo QA mañana en Presupuesto"}).click();
      await llegar(page,/#budget-line-2$/);
      await page.locator("#budget-line-2").waitFor();
      const after=await page.evaluate(key=>{const m=JSON.parse(localStorage.getItem(key));return JSON.stringify([m.debts,m.budgetLines,m.txns])},key);
      assert.equal(after,before,"navigation to owner changes no records");
      console.log("PASS",width,route);
    }
    await ctx.close();
  }

  // Valid one-time plans from last month must not hide today's missing
  // payment dates or let Próximos certify a household with nothing due.
  const expired=structuredClone(model);
  expired.debts=[{id:11,name:"Cuota anterior deuda QA",currentBalance:500,minPayment:50.01,dueDay:null,apr:.1,sortOrder:1,plan:{repeat:false,parts:[{date:"2026-11-23",amount:50.01}]}}];
  expired.budgetLines=[{id:12,name:"Cuota anterior fijo QA",group:"fijo",monthlyAmount:25.01,dueDay:null,sortOrder:1,plan:{repeat:false,parts:[{date:"2026-11-10",amount:25.01}]}}];
  for(const [width,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]){
    const ctx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
    try {
      await ctx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
      const page=await ctx.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
      await seguir(page);
      await page.clock.setFixedTime(today);
      await page.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{model:expired,key,daily});
      for(const route of ["#/metas","#/metas/proximos","#/proximos"]){
        await page.goto(root+route);
        const section=page.getByRole("region",{name:"Obligaciones por completar",exact:true});
        await section.waitFor();
        await section.getByText("2 obligaciones necesitan datos").waitFor();
        assert.equal(await section.getByText("Fecha de pago",{exact:true}).count(),2);
        assert.equal(await page.getByText(/Nada pendiente|Nada por pagar en 3 días/).count(),0);
        const stored=()=>page.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));return JSON.stringify([m.debts,m.budgetLines,m.txns])},key);
        const before=await stored();
        const debtLink=section.getByRole("link",{name:"Completar Cuota anterior deuda QA en Pasivos"});
        const billLink=section.getByRole("link",{name:"Completar Cuota anterior fijo QA en Presupuesto"});
        assert.ok(await debtLink.evaluate(el=>el.getBoundingClientRect().height>=44));
        assert.ok(await billLink.evaluate(el=>el.getBoundingClientRect().height>=44));
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
        await debtLink.click();await llegar(page,/#deuda-11$/);await page.locator("#deuda-11").waitFor();
        await page.goto(root+route);await section.waitFor();
        await billLink.click();await llegar(page,/#budget-line-12$/);await page.locator("#budget-line-12").waitFor();
        assert.equal(await stored(),before,"repair navigation never moves money");
        console.log("PASS expired once",width,daily,route);
      }
      assert.deepEqual(errors,[]);
    } finally {await ctx.close();}
  }

} finally { await browser.close(); }
