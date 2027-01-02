/**
 * Meses de atraso en el navegador, contra la build de Pages. Solo en CI.
 *
 * Lo que fija este archivo, y que ningún test de Node puede ver:
 *  - La columna «Meses atraso» es EDITABLE aunque la deuda no esté marcada
 *    como atrasada. Si solo apareciera con el ciclo vencido, no habría forma
 *    de apuntar un atraso viejo: el dato que falta es justo ese.
 *  - Teclear 4 cobra el mínimo por cuatro, no uno, y la fila lo dice.
 *  - Teclear 0 deja la deuda al día sin tener que registrar el pago.
 *  - El semáforo y la fila de totales muestran el peor atraso.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = "http://127.0.0.1:4173/panel-financiero/";
const key = "panel-financiero-model-v1";
const MIN = 150;

const model = seedToModel(initialData());
model.debts.push({
  id: 1 + model.debts.reduce((top, debt) => Math.max(top, debt.id), 0),
  name: "Tarjeta atrasada",
  debtType: null,
  originalBalance: null,
  currentBalance: 4800,
  apr: 0.24,
  minPayment: MIN,
  // Sin día de pago a propósito: el ciclo no puede marcarla, solo los meses.
  dueDay: null,
  status: null,
  notes: null,
  inCollection: null,
  collector: null,
  collectionDate: null,
  settlementOffer: null,
  settlementDeadline: null,
  decision: null,
  overdueOverride: null,
  overdueMonths: null,
  sourceRow: 18,
  sortOrder: 1,
});

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
const page = await context.newPage();
const pageErrors = [];
page.on("pageerror", (error) => pageErrors.push(String(error)));
await page.addInitScript(({ storageKey, payload }) => {
  localStorage.setItem(storageKey, JSON.stringify(payload));
}, { storageKey: key, payload: model });

/** Lo que el almacén guarda de verdad, no lo que se ve. */
const stored = () => page.evaluate((storageKey) => {
  const debt = JSON.parse(localStorage.getItem(storageKey)).debts.find((row) => row.name === "Tarjeta atrasada");
  return debt ? debt.overdueMonths : "no-está";
}, key);

const clean = (text) => (text || "").replace(/\s+/g, " ").trim();

async function escribirMeses(value) {
  const cell = page.locator('td[data-col="months"]').first();
  const input = cell.locator("input").first();
  await input.fill(String(value));
  await input.press("Enter");
  await page.waitForTimeout(350);
}

try {
  await page.goto(`${base}#/deudas`);
  await page.waitForSelector('td[data-col="months"]');

  // --- editable sin estar atrasada -----------------------------------------
  const antes = clean(await page.locator("tbody tr").first().innerText());
  assert.doesNotMatch(antes, /meses/, `la deuda no debería empezar atrasada: «${antes}»`);
  const editables = await page.locator('td[data-col="months"] input').count();
  assert.ok(editables >= 1, "la columna de meses tiene que ser editable aunque el ciclo no marque atraso");

  // --- cuatro meses cobran cuatro mínimos ----------------------------------
  await escribirMeses(4);
  assert.equal(await stored(), 4, "los meses no se guardaron");
  const fila = clean(await page.locator("tbody tr").first().innerText());
  assert.match(fila, /4 meses/, `la fila no dice los meses: «${fila}»`);
  const chip = clean(await page.locator(".liability-stats > div", { hasText: "Atrasado" }).innerText());
  assert.match(chip, new RegExp(`\\$${MIN * 4}`), `el semáforo no cobra 4 mínimos: «${chip}»`);
  assert.match(chip, /hasta 4 meses/, `el semáforo no dice el peor atraso: «${chip}»`);
  const total = clean(await page.locator("tr.table-total td[data-col='months']").innerText());
  assert.match(total, /4 m/, `la fila de totales no dice el peor atraso: «${total}»`);
  console.log(`ok  4 meses sin día de pago: fila «${fila.slice(0, 60)}», semáforo «${chip}»`);

  // --- cero meses es al día ------------------------------------------------
  await escribirMeses(0);
  assert.equal(await stored(), 0, "el cero no se guardó");
  const alDia = clean(await page.locator(".liability-stats > div", { hasText: "Atrasado" }).innerText());
  assert.match(alDia, /^Atrasado · 0(?!\d)/, `cero meses tiene que dejarla al día: «${alDia}»`);
  assert.doesNotMatch(alDia, /meses/, `cero meses no debe mostrar atraso: «${alDia}»`);
  console.log("ok  cero meses deja la deuda al día");

  assert.equal(pageErrors.length, 0, `errores en la página: ${pageErrors.join(" | ")}`);
  // AUD-106: never certify a remaining amount when the payment that lowered
  // the month count can no longer be found. No historical data is invented.
  for (const width of [320,390,430]) {
    const cx = await browser.newContext({viewport:{width,height:844},reducedMotion:"reduce"});
    const p = await cx.newPage();
    const errors=[];
    p.on("pageerror",e=>errors.push(String(e)));
    const fixture={...model,txns:[],debts:[{...model.debts.at(-1),overdueMonths:2,overdueApplied:[{key:"c:"+"a".repeat(32),amount:300}]}]};
    await p.addInitScript(({key,fixture})=>{
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));
      document.addEventListener("DOMContentLoaded",()=>{document.documentElement.style.fontSize="200%";},{once:true});
    },{key,fixture});
    try{
      await p.goto(base+"#/plan/pasivos");
      const card=p.locator(".s-stat").filter({hasText:"Atrasado"});
      await card.first().waitFor();
      assert.match(await card.first().innerText(),/Por confirmar/i);
      assert.doesNotMatch(await card.first().innerText(),/\$300/,"no presentar como conocido el atraso dudoso");
      const before=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).debts,key);
      await p.goto(base+"#/plan/cheque");
      const warning=p.locator("[data-paycheck-projection-provisional]");
      await warning.waitFor();
      assert.match(await warning.innerText(),/Atrasos con pagos por revisar/);
      await warning.getByRole("link",{name:"Revisar Pasivos →"}).click();
      await p.waitForURL(/#\/plan\/pasivos/);
      await card.first().waitFor();
      assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).debts,key),before);
      assert.equal(errors.length,0,errors.join("|"));
      console.log("PASS AUD106 provisional Pasivos → Cheque → Pasivos, no data changes",width);
      if(width===430){
        await p.setViewportSize({width:1440,height:900});
        await p.evaluate(()=>document.documentElement.style.fontSize="100%");
        await p.goto(base+"#/deudas");
        const classic=p.locator(".liability-stats > div").filter({hasText:"Atrasado"});
        await classic.first().waitFor();
        assert.match(await classic.first().innerText(),/Por confirmar/i);
        await p.goto(base+"#/cheque");
        await warning.waitFor();
        await warning.getByRole("link",{name:"Revisar Pasivos →"}).click();
        await p.waitForURL(/#\/deudas/);
        await classic.first().waitFor();
        assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).debts,key),before);
        assert.equal(errors.length,0,errors.join("|"));
        console.log("PASS AUD106 classic provisional debt and paycheck navigation");
      }
    }finally{await cx.close();}
  }
  console.log("\nPASS meses de atraso en el navegador");
} finally {
  await browser.close();
}
