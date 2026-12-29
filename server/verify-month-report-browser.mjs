/**
 * Reporte del mes en navegador: cifras iguales a Mes, Presupuesto y Pasivos,
 * y en impresión no quedan menús ni botones.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { compute } from "./finance.js";
import { money } from "../src/format.js";

const base = process.env.BASE_URL ? process.env.BASE_URL.replace(/#?$/, "#") : "http://127.0.0.1:4173/panel-financiero/#";
const key = "panel-financiero-model-v1";
const raw = initialData();
const first = raw.months[0];
const today = `${first.year}-${String(first.month).padStart(2, "0")}-16`;
raw.debts.push({ name: "Deuda QA", currentBalance: 1500, originalBalance: 2000, apr: 0.16, minPayment: 80, dueDay: 16, sortOrder: 1 });
raw.transactions.push(
  { monthLabel: first.label, week: 1, section: "ingreso", name: "Salario QA", date: today, amount: 540, sortOrder: 1 },
  { monthLabel: first.label, week: 1, section: "variable", name: "Comida QA", date: today, amount: 25.5, notes: "Nota QA del mes", sortOrder: 2 },
  { monthLabel: first.label, week: 2, section: "deuda", name: "Deuda QA", date: today, amount: 80, sortOrder: 3 },
);
raw.budget.push({ group: "ingreso", name: "Salario QA", monthlyAmount: 2000, sortOrder: 1 });
raw.budget.push({ group: "fijo", name: "Renta QA", monthlyAmount: 600, dueDay: 5, sortOrder: 2 });
raw.budget.push({ group: "variable", name: "Comida QA", monthlyAmount: 200, sortOrder: 3 });
raw.budget.push({ group: "deuda", name: "Deuda QA", monthlyAmount: 80, sortOrder: 4 });
const model = seedToModel(raw);
const state = compute(model, today);
const monthId = state.activeMonth.id;
const ledger = state.ledger.find((row) => row.month.id === monthId);

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });

async function open(width, height, fixture = model, fixedDay = today) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(`${fixedDay}T12:00:00`));
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.addInitScript(({ key, model, daily }) => {
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, JSON.stringify(model));
      localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily, full: "actual" }));
    }
  }, { key, model:fixture, daily: width===320 || width===430 ? "v3" : "actual" });
  return { context, page, errors };
}

async function textOf(page, selector) {
  return (await page.locator(selector).innerText()).replace(/\s+/g, " ").trim();
}

try {
  for (const [width, height] of [[320, 844], [390, 844], [430, 844], [1280, 800]]) {
    const { context, page, errors } = await open(width, height);
    try {
      await page.goto(`${base}/mes/${monthId}`);
      await page.getByRole("heading", { name: state.activeMonth.label, exact: true }).waitFor();
      await page.getByRole("link", { name: "Reporte del mes" }).waitFor();
      const mesIngreso = await textOf(page, '[aria-label="Totales del mes"] .ops-cell:nth-child(1) .ops-value');
      const mesFijo = await textOf(page, '[aria-label="Totales del mes"] .ops-cell:nth-child(2) .ops-value');
      const mesVariable = await textOf(page, '[aria-label="Totales del mes"] .ops-cell:nth-child(3) .ops-value');
      const mesAhorro = await textOf(page, '[aria-label="Totales del mes"] .ops-cell:nth-child(4) .ops-value');
      const mesDeuda = await textOf(page, '[aria-label="Totales del mes"] .ops-cell:nth-child(5) .ops-value');
      const mesFlow = await textOf(page, '[aria-label="Totales del mes"] .ops-cell:nth-child(6) .ops-value');
      assert.equal(mesIngreso, money(ledger.ingreso));
      assert.equal(mesDeuda, money(ledger.deuda));

      await page.goto(`${base}/presupuesto`);
      await page.getByRole("heading", { name: "Presupuesto", exact: true }).waitFor();
      const budgetPlanned = await textOf(page, '[aria-label="Indicadores de presupuesto"] .ops-cell:nth-child(2) .ops-value');
      const budgetMeta = await textOf(page, '[aria-label="Indicadores de presupuesto"] .ops-cell:nth-child(2) .ops-meta');
      const budgetSpentMatch = budgetMeta.match(/Gastado\s+(\$[0-9,.]+)/);
      assert.ok(budgetSpentMatch, `Presupuesto muestra el gastado: ${budgetMeta}`);
      const budgetSpent = budgetSpentMatch[1];
      const budgetLeftLabel = await textOf(page, '[aria-label="Indicadores de presupuesto"] .ops-cell:nth-child(3) .ops-label');
      const budgetLeft = await textOf(page, '[aria-label="Indicadores de presupuesto"] .ops-cell:nth-child(3) .ops-value');

      await page.goto(`${base}/deudas`);
      await page.getByRole("heading", { name: "Pasivos", exact: true }).waitFor();
      const debt = state.debts.rows.find((row) => row.name === "Deuda QA");
      assert.ok(debt, "la deuda QA está en Pasivos");
      const deudasPaidMonth = await page.locator(".liability-stats div").filter({ hasText: "Pagado este mes" }).locator("dd").innerText();
      const deudasMonth = (await page.locator(`tr:has-text("Deuda QA") td[data-col="month"]`).innerText()).replace(/\s+/g, " ").trim();
      const deudasStatus = (await page.locator(`tr:has-text("Deuda QA") td[data-col="status"]`).innerText()).replace(/\s+/g, " ").trim();

      await page.goto(`${base}/anual`);
      await page.getByRole("heading", { name: "Resumen anual", exact: true }).waitFor();
      await page.locator(`a.anual-report[href="#/mes/${monthId}/reporte"]`).first().click();
      await page.locator("main.month-report").waitFor();
      await page.getByRole("heading", { name: `Reporte de ${state.activeMonth.label}` }).waitFor();
      const reportText = await page.locator("main.month-report").innerText();
      assert.match(reportText, new RegExp(mesIngreso.replace("$", "\\$")));
      assert.equal(await textOf(page, '[data-report-section="ingreso"]'), mesIngreso);
      assert.equal(await textOf(page, '[data-report-section="fijo"]'), mesFijo);
      assert.equal(await textOf(page, '[data-report-section="variable"]'), mesVariable);
      assert.equal(await textOf(page, '[data-report-section="ahorro"]'), mesAhorro);
      assert.equal(await textOf(page, '[data-report-section="deuda"]'), mesDeuda);
      assert.match(reportText, new RegExp(mesFlow.replace("$", "\\$")));
      assert.match(reportText, new RegExp(`Planeado ${budgetPlanned.replace("$", "\\$")}`));
      assert.match(reportText, new RegExp(`Gastado ${budgetSpent.replace("$", "\\$")}`));
      if (budgetLeftLabel.includes("pasaste")) {
        assert.match(reportText, new RegExp(`te pasaste ${budgetLeft.replace("$", "\\$")}`));
      } else {
        assert.match(reportText, new RegExp(`quedan ${budgetLeft.replace("$", "\\$")}`));
      }
      assert.match(reportText, new RegExp(`Pagado este mes ${deudasPaidMonth.replace("$", "\\$")}`));
      assert.equal(await textOf(page, `[data-report-debt="${debt.id}"]`), deudasMonth);
      assert.equal(await textOf(page, `[data-report-debt-status="${debt.id}"]`), deudasStatus);
      assert.match(reportText, /Nota QA del mes/);
      await page.getByRole("button", { name: "Imprimir / Guardar PDF" }).waitFor();

      await page.emulateMedia({ media: "print" });
      const printed = await page.evaluate(() => {
        const hidden = (selector) => {
          const nodes = [...document.querySelectorAll(selector)];
          return nodes.every((node) => {
            const style = getComputedStyle(node);
            return style.display === "none" || style.visibility === "hidden" || node.getClientRects().length === 0;
          });
        };
        const visibleButtons = [...document.querySelectorAll("button")].filter((node) => {
          const style = getComputedStyle(node);
          return style.display !== "none" && style.visibility !== "hidden" && node.getClientRects().length > 0;
        });
        const visibleNav = [...document.querySelectorAll("nav, .side-panel, .nav-toggle, .shell-top, .s-top, .s-flows")].filter((node) => {
          const style = getComputedStyle(node);
          return style.display !== "none" && style.visibility !== "hidden" && node.getClientRects().length > 0;
        });
        return {
          buttons: visibleButtons.map((node) => node.innerText.trim()).filter(Boolean),
          nav: visibleNav.map((node) => node.className || node.tagName),
          menusHidden: hidden(".shell-top") && hidden(".side-panel") && hidden(".nav-toggle") && hidden("nav"),
          reportVisible: Boolean(document.querySelector("main.month-report")?.getClientRects().length),
          ingreso: document.querySelector('[data-report-section="ingreso"]')?.textContent?.trim(),
        };
      });
      assert.equal(printed.reportVisible, true, "el reporte sigue visible al imprimir");
      assert.equal(printed.ingreso, money(ledger.ingreso));
      assert.deepEqual(printed.buttons, [], `botones visibles al imprimir: ${printed.buttons.join(", ")}`);
      assert.deepEqual(printed.nav, [], `menús visibles al imprimir: ${printed.nav.join(", ")}`);
      assert.equal(printed.menusHidden, true);
      await page.emulateMedia({ media: "screen" });

      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), true);
      const tableFit = await page.evaluate(() => [...document.querySelectorAll("main.month-report table")].every((table) => table.scrollWidth <= table.clientWidth + 2));
      assert.equal(tableFit, true, "las tablas del reporte caben sin recortar columnas");
      assert.deepEqual(errors, []);
      // Reporte visible desde el Mes nativo, no solo desde la tabla clásica.
      await page.goto(`${base}/plan/mes/${monthId}`);
      const nativeLink = page.getByRole("link", { name: "Reporte del mes", exact: true });
      await nativeLink.waitFor();
      const touch = await nativeLink.boundingBox();
      assert.ok(touch.height >= 44 && touch.width >= 44, "enlace reporte >=44px");
      const bytes = await page.evaluate(modelKey => localStorage.getItem(modelKey), key);
      await nativeLink.click();
      const main = page.locator("main.month-report");
      await main.waitFor();
      assert.match(page.url(), new RegExp(`/plan/mes/${monthId}/reporte$`));
      assert.equal(await textOf(page, '[data-report-section="deuda"]'), mesDeuda);
      assert.equal(await main.getByRole("link", { name: "Volver al mes" }).getAttribute("href"), `#/plan/mes/${monthId}`);
      await page.emulateMedia({ media:"print" });
      assert.equal(await page.locator("button:visible, nav:visible").count(),0,"impresión nativa sin controles");
      assert.ok(await main.isVisible());
      await page.emulateMedia({media:"screen"});
      if(width===320){
        await page.evaluate(()=>{ document.documentElement.style.fontSize = "200%"; });
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"reporte nativo a 200% sin desborde");
      }
      assert.equal(await page.evaluate(modelKey => localStorage.getItem(modelKey),key),bytes,"solo lectura");
      assert.deepEqual(errors, []);
      console.log("PASS month-report browser + native report/print", width);
    } finally {
      await context.close();
    }
  }


  // El mes anterior elegido como activo no cambia la naturaleza del saldo
  // actual. Un pendiente legado de texto no se puede imprimir como dinero.
  const pastModel=structuredClone(model);
  const pastDate=new Date(`${today}T12:00:00`);
  pastDate.setDate(1);pastDate.setMonth(pastDate.getMonth()-1);
  const pastMonth={id:Math.max(...pastModel.months.map(m=>m.id))+1,year:pastDate.getFullYear(),month:pastDate.getMonth()+1,label:"QA Mes anterior",kind:"plan"};
  pastModel.months.push(pastMonth);
  pastModel.settings.monthChoice=pastMonth.label;
  const datePrefix=`${pastMonth.year}-${String(pastMonth.month).padStart(2,"0")}`;
  const moveId=Math.max(0,...pastModel.txns.map(t=>t.id))+1;
  pastModel.txns.push(
    {id:moveId,monthId:pastMonth.id,week:1,section:"variable",name:"",amount:"91.02",date:`${datePrefix}-01`,sortOrder:1},
    {id:moveId+1,monthId:pastMonth.id,week:1,section:"fijo",name:"",amount:.01,date:`${datePrefix}-02`,sortOrder:2}
  );
  assert.equal(compute(pastModel,today).activeMonth.id,pastMonth.id);
  for(const [width,path] of [[320,"/plan/mes"],[390,"/mes"],[430,"/plan/mes"]]){
    const {context,page,errors}=await open(width,844,pastModel);
    try{
      await page.goto(`${base}${path}/${pastMonth.id}/reporte`);
      const main=page.locator("main.month-report");
      await main.waitFor();
      await main.getByRole("heading",{name:`Reporte de ${pastMonth.label}`}).waitFor();
      const stored=await page.evaluate(k=>localStorage.getItem(k),key);
      for(const media of ["screen","print"]){
        await page.emulateMedia({media});
        const debtSection=main.getByRole("region",{name:"Estado de pagos de deudas"});
        assert.match(await debtSection.innerText(),/Saldos, mínimos y estado corresponden a la situación actual/);
        const pending=main.getByRole("region",{name:"Pendientes del mes"}),text=await pending.innerText();
        assert.match(text,/Variable sin categoría · Importe por confirmar/);
        assert.doesNotMatch(text,/\$91\.02/);
        assert.match(text,/Fijo sin categoría · \$0\.01/);
        assert.ok(await main.isVisible());
        if(media==="print") assert.equal(await page.locator("button:visible, nav:visible").count(),0);
      }
      assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),stored);
      assert.deepEqual(errors,[]);
      console.log("PASS selected past month, provisional pending, screen and print",width);
    }finally{await context.close();}
  }

  // The annual projection uses observed months, not invalid dates entered in
  // a planned bucket. The plan itself and the user's ledger remain untouched.
  await mkdir("qa-screenshots",{recursive:true});
  const annualRaw=initialData(new Date(2026,11,1)),annualFixture=seedToModel(annualRaw);
  const planMonths=annualFixture.months.filter(m=>m.kind==="plan");
  annualFixture.txns=[];annualFixture.settings.monthChoice="AUTO";annualFixture.settings.emergencyFund=6000;
  let nextId=1;
  for(let i=0;i<3;i++){
    const m=planMonths[i],date=`${m.year}-${String(m.month).padStart(2,"0")}-08`;
    annualFixture.txns.push({id:nextId++,monthId:m.id,week:2,section:"ingreso",name:"Sueldo QA",amount:1000,date,sortOrder:nextId},
      {id:nextId++,monthId:m.id,week:2,section:"fijo",name:"Renta QA",amount:900-100*i,date,sortOrder:nextId});
  }
  const wrongId=nextId++;
  annualFixture.txns.push({id:wrongId,monthId:planMonths[1].id,week:2,section:"ingreso",name:"Futuro QA",amount:10000,date:"2027-04-10",sortOrder:nextId});
  const fixedDay="2027-03-05";
  for(const [width,path] of [[320,"/anual"],[390,"/metas/anual"],[430,"/anual"]]){
    const {context,page,errors}=await open(width,844,annualFixture,fixedDay);
    try{
      await page.goto(`${base}${path}`);
      const main=page.locator("main.anual-tower");await main.waitFor();
      const warning=main.getByRole("region",{name:"Evidencia histórica pendiente"});await warning.waitFor();
      assert.match(await warning.innerText(),/1 movimiento/);assert.match(await warning.innerText(),/no entran en el promedio ni en el pronóstico/);
      const monthHref=`#${path==="/metas/anual"?"/plan/mes":"/mes"}/${planMonths[1].id}`;
      assert.equal(await warning.getByRole("link").getAttribute("href"),monthHref);
      assert.ok(await warning.getByRole("link").evaluate(n=>n.getBoundingClientRect().height>=44));
      const average=main.locator(".ops-cell").filter({hasText:"Sobrante promedio"});
      assert.equal(await average.locator(".ops-value").innerText(),"$200");
      assert.match(await average.innerText(),/Base por confirmar/);
      assert.equal(await average.evaluate(n=>n.classList.contains("ops-good")),false);
      assert.ok(await average.evaluate(n=>n.classList.contains("ops-caution")&&!n.classList.contains("ops-warn")),"unknown is caution, not a negative actual flow");
      await main.getByText("Pronóstico por confirmar",{exact:true}).waitFor();
      await main.getByText("Tendencia: historial por confirmar",{exact:true}).waitFor();
      const january=main.locator(`table a[href="${monthHref}"]`).first().locator("../..");
      assert.match(await january.innerText(),/11,000/);
      assert.match(await january.innerText(),/Por confirmar/);
      const bytes=await page.evaluate(k=>localStorage.getItem(k),key);
      if(width===390){await warning.scrollIntoViewIfNeeded();await page.screenshot({path:"qa-screenshots/annual-evidence-390.png"});}
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
      if(width===320){
        await page.evaluate(()=>document.documentElement.style.fontSize="200%");
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"annual evidence at 200% text");
        await page.evaluate(()=>document.documentElement.style.fontSize="");
      }
      assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),bytes);
      if(width===430){
        await warning.getByRole("link").click();
        await page.waitForURL(url=>url.hash===monthHref);
        await page.goto(`${base}${path}`);await warning.waitFor();
        assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),bytes);
      }
      // Repair the single test fixture row without touching the amounts on the
      // remaining transactions, then verify the clean observed basis returns.
      await page.evaluate(({key,wrongId})=>{const m=JSON.parse(localStorage.getItem(key));m.txns=m.txns.filter(t=>t.id!==wrongId);localStorage.setItem(key,JSON.stringify(m));},{key,wrongId});
      await page.reload();await main.waitFor();await warning.waitFor({state:"detached"});
      assert.match(await average.innerText(),/\$200/);await main.getByText(/Estimado para Abr-2027/).waitFor();
      assert.deepEqual(errors,[]);
      console.log("PASS annual observation evidence, repair and no writes",width,path);
    }finally{await context.close();}
  }

  const dailyFixture=seedToModel(initialData(new Date(2026,11,1))),dailyMonth=dailyFixture.months.find(m=>m.kind==="plan");
  dailyFixture.txns=[{id:1,monthId:dailyMonth.id,section:"variable",name:"QA actual",amount:50.01,date:"2026-12-05",week:1,sortOrder:1},
    {id:2,monthId:dailyMonth.id,section:"fijo",name:"QA futuro",amount:500.05,date:"2026-12-25",week:4,sortOrder:2}];
  for(const width of [320,390,430]){
    const {context,page,errors}=await open(width,844,dailyFixture,"2026-12-10");
    try{
      await page.goto(`${base}/detalle`);
      const metric=page.locator(".metric").filter({hasText:"Gasto real por día"});await metric.waitFor();
      assert.match(await metric.innerText(),/\$5\.00/);
      await page.getByText("Presupuesto diario del plan",{exact:true}).waitFor();
      await page.getByText("Margen diario del plan",{exact:true}).waitFor();
      const bytes=await page.evaluate(k=>localStorage.getItem(k),key);
      assert.equal(JSON.parse(bytes).txns.length,2);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
      if(width===390){await metric.scrollIntoViewIfNeeded();await page.screenshot({path:"qa-screenshots/daily-evidence-390.png"});}
      await page.evaluate(({key,dailyMonth})=>{const m=JSON.parse(localStorage.getItem(key));m.txns.push({id:3,monthId:dailyMonth.id,section:"variable",name:"QA fecha dudosa",amount:100.07,date:"2026-12-32",week:4,sortOrder:3});localStorage.setItem(key,JSON.stringify(m));},{key,dailyMonth});
      await page.reload();await metric.waitFor();assert.match(await metric.innerText(),/Por confirmar/);
      const uncertain=await page.evaluate(k=>localStorage.getItem(k),key);assert.equal(JSON.parse(uncertain).txns.length,3);
      if(width===320){await page.evaluate(()=>document.documentElement.style.fontSize="200%");assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));}
      assert.deepEqual(errors,[]);console.log("PASS daily observed expense distinguishes future and unknown",width);
    }finally{await context.close();}
  }
 } finally {
  await browser.close();
}
