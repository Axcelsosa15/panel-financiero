/** Read-only cash forecast on Mapa financiero: horizons, lowest point, weekly what-if. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = process.env.BASE_URL || "http://127.0.0.1:4173/panel-financiero/";
const key = "panel-financiero-model-v1";
const now = new Date("2026-12-16T12:00:00-05:00");
const model = seedToModel(initialData(now));
model.accounts = [{ id: 1, name: "Banco QA", kind: "banco", openingBalance: 800, sortOrder: 1 }];
model.budgetLines = [{ id: 1, name: "Renta QA", group: "fijo", monthlyAmount: 250, dueDay: 20, sortOrder: 1 }];
model.settings = { ...model.settings, paycheck: { net: 0, weekly: 0, floor: 600, essentials: 0, extra: 0, hourlyNet: 0 } };

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
try {
  for (const width of [320, 390, 430, 1280]) {
    const context = await browser.newContext({
      viewport: { width, height: width < 760 ? 844 : 900 },
      isMobile: width < 760,
      hasTouch: width < 760,
      reducedMotion: "reduce",
      serviceWorkers: "block",
      timezoneId: "America/New_York",
    });
    await context.route("**/*", (route) => route.request().url().startsWith(base) ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.clock.setFixedTime(now);
    await page.addInitScript(({ model, key }) => {
      localStorage.setItem(key, JSON.stringify(model));
    }, { model, key });
    await page.goto(base + "#/mapa-financiero");
    const panel = page.getByRole("region", { name: "Pronóstico de flujo de caja" });
    await panel.waitFor();
    await panel.getByText("Punto más bajo",{exact:true}).waitFor();
    assert.match(await panel.locator("[data-forecast-low]").innerText(), /\$550/);
    assert.match(await panel.locator("[data-forecast-floor-date]").innerText(), /20/);
    const storedBefore = await page.evaluate((storageKey) => localStorage.getItem(storageKey), key);
    const weeklyInput=panel.getByLabel("Si gasto por semana");
    const syncWeekly=async (weekly,net=0)=>{
      await page.evaluate(({key,weekly,net})=>{
        const old=localStorage.getItem(key),value=JSON.parse(old);
        value.settings.paycheck.weekly=weekly;
        value.settings.paycheck.net=net;
        localStorage.setItem(key,JSON.stringify(value));
        window.dispatchEvent(new Event("panel-sync-applied"));
      },{key,weekly,net});
    };
    await syncWeekly(17.02);
    await page.waitForFunction(()=>document.activeElement !== null && document.querySelector('input[aria-label="Si gasto por semana"]')?.value === "17.02");
    await panel.getByLabel("Si gasto por semana").fill("40");
    await syncWeekly(20.03,123.45);
    // Wait for a different synchronized field to render, rather than only
    // the synchronous storage write, before checking the local override.
    await panel.getByText("Neto habitual $123.45.",{exact:true}).waitFor();
    assert.equal(await weeklyInput.inputValue(),"40");
    await panel.getByRole("button",{name:"Usar gasto semanal de Cheque"}).click();
    await page.waitForFunction(()=>document.querySelector('input[aria-label="Si gasto por semana"]')?.value === "20.03");
    await syncWeekly(0);
    await panel.getByText(/Sin cheque neto guardado/).waitFor();
    await page.waitForFunction(()=>document.querySelector('input[aria-label="Si gasto por semana"]')?.value === "0");
    const storedAfterSync=await page.evaluate(storageKey=>localStorage.getItem(storageKey),key);
    await panel.getByRole("button", { name: "90 días", exact: true }).click();
    assert.equal(await panel.getByRole("button", { name: "90 días", exact: true }).getAttribute("aria-pressed"), "true");
    await panel.getByLabel("Si gasto por semana").fill("40");
    await panel.getByLabel("Si gasto por semana").blur();
    const lowAfter = await panel.locator("[data-forecast-low]").innerText();
    assert.notEqual(lowAfter, "$550");
    assert.equal(await page.evaluate((storageKey) => localStorage.getItem(storageKey), key), storedAfterSync);
    assert.notEqual(storedBefore,null);
    await panel.getByLabel("Próximo cobro restante").fill("12.34");
    assert.equal(await panel.getByLabel("Próximo cobro restante").inputValue(),"12.34");
    assert.equal(await page.evaluate((storageKey) => localStorage.getItem(storageKey), key), storedAfterSync);
    await panel.getByLabel("Próximo cobro restante").fill("bad");
    await panel.getByText("Pronóstico provisional.",{exact:true}).waitFor();
    assert.equal(await panel.locator("[data-forecast-low]").innerText(),"Por confirmar");
    await panel.getByLabel("Próximo cobro restante").fill("");
    const nextBox=await panel.getByLabel("Próximo cobro restante").boundingBox();
    assert.ok(nextBox&&nextBox.height>=44);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    const box = await panel.getByLabel("Si gasto por semana").boundingBox();
    assert.ok(box && box.height >= 44, "el escenario semanal mide al menos 44px");
    const horizonBtn = await panel.getByRole("button", { name: "30 días", exact: true }).boundingBox();
    assert.ok(horizonBtn && horizonBtn.height >= 44, "los horizontes miden al menos 44px");
    assert.equal(await page.locator(".lt-day-row").count(), 14, "la liquidez diaria conserva su horizonte inicial");
    assert.deepEqual(errors, []);
    await context.close();
  }
  // A known bill without a due day cannot certify coverage. A verified
  // card-to-bank transfer does increase the future cash balance once.
  for (const width of [320,390,430]) {
    const fixture=structuredClone(model);
    fixture.budgetLines=[{id:1,name:"Renta sin fecha QA",group:"fijo",monthlyAmount:250,dueDay:null,sortOrder:1}];
    fixture.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:800,sortOrder:1},{id:2,name:"Tarjeta QA",kind:"tarjeta",openingBalance:20,sortOrder:2}];
    const monthId=fixture.months.find(m=>m.year===2026&&m.month===12).id;
    fixture.txns=[{id:101,monthId,week:3,name:"Adelanto tarjeta QA",section:"transferencia",amount:100.01,date:"2026-12-18",accountId:2,transferGroupId:81,transferLeg:"out",sortOrder:1},
      {id:102,monthId,week:3,name:"Adelanto tarjeta QA",section:"transferencia",amount:100.01,date:"2026-12-18",accountId:1,transferGroupId:81,transferLeg:"in",sortOrder:2}];
    const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/New_York"});
    try {
      await cx.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
      const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(now);
      await p.addInitScript(({fixture,key})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));},{fixture,key});
      await p.goto(base+"#/mapa-financiero");
      const panel=p.getByRole("region",{name:"Pronóstico de flujo de caja"});await panel.waitFor();
      assert.equal(await panel.locator("[data-forecast-floor-date]").innerText(),"Por confirmar");
      await panel.getByText(/Obligaciones sin calendarizar: Renta sin fecha QA/).waitFor();
      const closing=panel.locator(".cf-kpis article").filter({hasText:"Saldo al día 30"}).locator("strong");
      assert.equal(await closing.innerText(),"$900.01");
      const before=await p.evaluate(k=>localStorage.getItem(k),key);
      await panel.getByRole("button",{name:"60 días",exact:true}).click();
      await panel.getByRole("button",{name:"30 días",exact:true}).click();
      assert.equal(await closing.innerText(),"$900.01");
      assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
      await p.evaluate(k=>{const f=JSON.parse(localStorage.getItem(k));f.budgetLines=[];localStorage.setItem(k,JSON.stringify(f));window.dispatchEvent(new Event("panel-sync-applied"));},key);
      await p.waitForFunction(()=>document.querySelector("[data-forecast-floor-date]")?.textContent==="No baja");
      assert.equal(await closing.innerText(),"$900.01");
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
    }finally{await cx.close();}
  }
  console.log("PASS unscheduled coverage warning and verified signed transfer 320/390/430");
  console.log("PASS cash forecast browser: lowest point, floor date, 90-day horizon, weekly what-if without writes");
} finally {
  await browser.close();
}
