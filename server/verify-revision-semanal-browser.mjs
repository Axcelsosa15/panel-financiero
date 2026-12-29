/**
 * Revisión semanal guiada, en Presupuesto › Varios (lista 1, punto 25):
 *  - Un paso a la vez: pendientes, límites y semana, con lo que de verdad falta.
 *  - Ir a otra pantalla y volver, o recargar, sigue en el mismo paso.
 *  - La semana nueva empieza de cero. No escribe ningún dato del panel.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const root = "http://127.0.0.1:4173/panel-financiero/";
const key = "panel-financiero-model-v1";
const now = new Date("2026-12-24T12:00:00-05:00");
const model = seedToModel(initialData(now));
const mes = model.months.find((m) => m.year === 2026 && m.month === 12);
model.categories = [{ id: 901, name: "Comida QA", group: "variable", sortOrder: 1 }];
model.budgetLines = [{ id: 801, group: "variable", name: "Comida QA", monthlyAmount: 50, sortOrder: 1 }];
model.txns = [
  { id: 1, monthId: mes.id, week: 4, section: "variable", name: null, notes: "Taxi QA", amount: 12, date: "2026-12-23", sortOrder: 1 },
  { id: 2, monthId: mes.id, week: 4, section: "variable", name: "Comida QA", amount: 60, date: "2026-12-22", sortOrder: 2 },
];

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
await mkdir("qa-screenshots", { recursive: true });
try {
  for (const daily of ["actual", "v3"]) for (const width of [320, 390]) {
    const label = `${daily} ${width}`;
    const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce", timezoneId: "America/New_York" });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errores = [];
    page.on("pageerror", (error) => errores.push(String(error)));
    await page.clock.setFixedTime(now);
    await page.addInitScript(({ key, model, daily }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
      localStorage.setItem("panel-financiero-layout-version", daily);
      localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily, full: "actual" }));
    }, { key, model, daily });
    const txns = () => page.evaluate((k) => JSON.stringify(JSON.parse(localStorage.getItem(k)).txns), key);
    const caja = page.locator(".s-revision");
    const boton = (name) => caja.getByRole("button", { name, exact: true });
    const paso = async (n, titulo) => {
      await caja.getByText(`Revisión semanal · paso ${n} de 3`, { exact: true }).waitFor();
      await caja.getByRole("heading", { name: titulo, exact: true }).waitFor();
      assert.ok(await caja.locator("button, a").evaluateAll((all) => all.every((x) => x.getBoundingClientRect().height >= 44)), `${label}: táctil en el paso ${n}`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: no se sale en el paso ${n}`);
    };

    await page.goto(`${root}#/plan`);
    await caja.getByText("Anotaste 2 gastos por $72 en los últimos 7 días.", { exact: false }).waitFor();
    await caja.screenshot({ path: `qa-screenshots/76-revision-inicio-${daily}-${width}.png` });
    const antes = await txns();
    await boton("Empezar la revisión").tap();
    await paso(1, "Pendientes");
    assert.equal(await page.evaluate(() => document.activeElement?.id), "s-revision-titulo", `${label}: el foco va al paso nuevo`);
    await caja.getByText("1 gasto sin categoría.", { exact: false }).waitFor();
    await caja.screenshot({ path: `qa-screenshots/76-revision-${daily}-${width}.png` });
    assert.equal(await txns(), antes, `${label}: recorrer no escribe datos`);

    // Resolverlo y volver: sigue en el paso 1, ya sin nada pendiente.
    await caja.getByRole("link", { name: "Abrir Pendientes →" }).tap();
    await page.locator(".s-pending select").first().selectOption("Comida QA");
    await page.getByText("Asignado a Comida QA", { exact: false }).waitFor();
    await page.goto(`${root}#/plan`);
    await paso(1, "Pendientes");
    await caja.getByText("Todo tiene categoría.", { exact: true }).waitFor();
    await boton("Siguiente").tap();

    await paso(2, "Límites");
    await caja.getByText("1 categoría pasada: Comida QA por $22.", { exact: true }).waitFor();
    await page.reload();
    await paso(2, "Límites");
    await boton("Atrás").tap();
    await paso(1, "Pendientes");
    await boton("Siguiente").tap();
    await boton("Seguir sin resolver").tap();

    await paso(3, "Tu semana");
    assert.equal(await caja.getByRole("link").getAttribute("href"), `#/plan/mes/${mes.id}/semana/4`);
    await boton("Terminar").tap();
    await caja.getByText("Hecha esta semana.", { exact: false }).waitFor();
    await boton("Repetir").waitFor();

    // El lunes siguiente vuelve a ofrecerse desde cero.
    await page.clock.setFixedTime(new Date("2026-12-28T12:00:00-05:00"));
    await page.reload();
    await boton("Empezar la revisión").waitFor();
    assert.deepEqual(errores, [], label);
    await context.close();
    console.log(`ok  revisión semanal ${label}`);
  }
  // A weekly-only overspend must not be certified as clean by the monthly review.
  for (const [daily,width,withLimit] of [["actual",320,true],["v3",390,true],["actual",430,false],["v3",430,"mixed"],["v3",320,"healthy"]]) {
    const fixture = structuredClone(model);
    fixture.budgetLines = withLimit ? [{id:811,group:"variable",name:"Comida QA",monthlyAmount:50,week:4,sortOrder:1}] : [];
    if(withLimit==="mixed")fixture.budgetLines.push({id:812,group:"variable",name:"Taxi QA",monthlyAmount:20,sortOrder:2});
    fixture.txns = [{id:99,monthId:mes.id,week:4,section:"variable",name:"Comida QA",amount:withLimit==="healthy"?49.99:60.01,date:"2026-12-22",sortOrder:1}];
    if(withLimit==="mixed") fixture.txns.push({id:98,monthId:mes.id,week:4,section:"variable",name:"Taxi QA",amount:25.02,date:"2026-12-22",sortOrder:2});
    const context = await browser.newContext({ viewport:{width,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce",timezoneId:"America/New_York",serviceWorkers:"block" });
    try {
      const page=await context.newPage();page.setDefaultTimeout(8000);await page.clock.setFixedTime(now);
      await context.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
      await page.addInitScript(({key,fixture,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));},{key,fixture,daily});
      await page.goto(root+"#/plan");
      const caja=page.locator(".s-revision");
      await caja.getByRole("button",{name:"Empezar la revisión"}).tap();
      const before=await page.evaluate(k=>localStorage.getItem(k),key);
      await caja.getByRole("button",{name:"Siguiente"}).tap();
      await caja.getByRole("heading",{name:"Límites"}).waitFor();
      if(withLimit==="healthy") {
        assert.match(await caja.innerText(),/Ningún límite semanal se superó/);
        assert.equal(await caja.getByRole("link").getAttribute("href"),"#/plan/presupuesto/completo/4");
      } else if(withLimit) {
        assert.match(await caja.innerText(),/Comida QA.*semana 4.*\$10\.01/i);
        if(withLimit==="mixed")assert.match(await caja.innerText(),/Taxi QA por \$5\.02/);
        assert.equal(await caja.getByRole("link").getAttribute("href"),withLimit==="mixed"?"#/plan/presupuesto/completo":"#/plan/presupuesto/completo/4");
      } else {
        assert.match(await caja.innerText(),/No tienes límites de gasto/i);
      }
      await caja.getByRole("button",{name:withLimit==="healthy"?"Siguiente":"Seguir sin resolver"}).waitFor();
      assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),before);
      assert.ok(await caja.locator("button,a").evaluateAll(xs=>xs.every(x=>x.getBoundingClientRect().height>=44)));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      console.log("PASS revisión distingue límite semanal y sin límites",daily,width,withLimit);
    }finally{await context.close();}
  }
  console.log("\nPASS revisión semanal");
} finally {
  await browser.close();
}
