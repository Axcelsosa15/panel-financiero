/**
 * El botón «Pagar» de Pasivos en el navegador, contra la build de Pages.
 * Solo en CI.
 *
 * Lo que fija este archivo, y que ningún test de Node puede ver:
 *  - El botón está en cada fila de acreedor y abre una hoja con el monto ya
 *    propuesto: lo atrasado si lo hay.
 *  - Un pago escribe UN movimiento de deuda en el almacén, no dos registros, y
 *    no un «pago suelto» además (eso sería el doble conteo que marca el motor).
 *  - El pago baja los meses de atraso en la misma acción.
 *  - El movimiento aparece de verdad en Mes, que es la prueba de que llegó al
 *    libro y no solo al total de la deuda.
 *  - Una fecha sin mes en el libro no se guarda a ciegas: el botón se bloquea.
 */
import "./browserFailureAnnotation.mjs";
import { waitForPageState } from "./browserWait.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { compute } from "./finance.js";
import { seedToModel } from "../src/clientStore.js";

const base = "http://127.0.0.1:4173/panel-financiero/";
const key = "panel-financiero-model-v1";
const NOMBRE = "Tarjeta con atraso";
const MIN = 150;
const MESES = 4;
// At this local evening UTC is already tomorrow. Payment dates are civil.
const CIVIL_TODAY = "2026-12-16";
const FIXED_TIME = new Date("2026-12-16T20:00:00-05:00");

const model = seedToModel(initialData(new Date(2026,11,16,12)));
model.debts.push({
  id: 1 + model.debts.reduce((top, debt) => Math.max(top, debt.id), 0),
  name: NOMBRE,
  debtType: null,
  originalBalance: null,
  currentBalance: 4800,
  apr: 0.24,
  minPayment: MIN,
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
  overdueMonths: MESES,
  plan: null,
  sourceRow: 18,
  sortOrder: 1,
});

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce", timezoneId: "America/New_York" });
const page = await context.newPage();
await page.clock.setFixedTime(FIXED_TIME);
const pageErrors = [];
page.on("pageerror", (error) => pageErrors.push(String(error)));
await page.addInitScript(({ storageKey, payload }) => {
  if(!localStorage.getItem(storageKey))localStorage.setItem(storageKey, JSON.stringify(payload));
}, { storageKey: key, payload: model });

/** Lo que el almacén guarda de verdad, no lo que se ve en pantalla. */
const stored = () => page.evaluate(({ storageKey, name }) => {
  const data = JSON.parse(localStorage.getItem(storageKey));
  const debt = data.debts.find((row) => row.name === name);
  return {
    meses: debt ? debt.overdueMonths : "no-está",
    balance: debt ? debt.currentBalance : null,
    txns: data.txns.filter((txn) => txn.name === name).map((txn) => ({ section: txn.section, amount: txn.amount, date: txn.date })),
    sueltos: (data.manualPayments || []).filter((row) => row.debtName === name || row.name === name).length,
  };
}, { storageKey: key, name: NOMBRE });

const clean = (text) => (text || "").replace(/\s+/g, " ").trim();

try {
  await page.goto(`${base}#/deudas`);
  await page.waitForSelector(".deudas-pagar");

  // --- la hoja propone lo atrasado -----------------------------------------
  await page.click(".deudas-pagar");
  await page.waitForSelector(".pago-sheet");
  const propuesto = await page.inputValue('.pago-sheet input[aria-label="Monto del pago"]');
  assert.equal(propuesto, String(MIN * MESES), `la hoja tiene que proponer lo atrasado, propuso «${propuesto}»`);
  const cabecera = clean(await page.locator(".pago-sheet .sub").innerText());
  assert.match(cabecera, /4 meses/, `la hoja no dice el atraso: «${cabecera}»`);

  // --- una fecha sin mes en el libro no se guarda a ciegas -----------------
  await page.fill('.pago-sheet input[aria-label="Fecha del pago"]', "1999-03-04");
  await page.waitForTimeout(150);
  assert.equal(
    await page.isDisabled(".pago-sheet button[type=submit]"),
    true,
    "una fecha sin mes del libro tiene que bloquear el guardado, no caer en el mes activo",
  );
  const aviso = clean(await page.locator(".pago-sheet .hint").innerText());
  assert.match(aviso, /No hay un mes del libro/, `falta el aviso de la fecha: «${aviso}»`);

  // --- el pago, por un solo camino -----------------------------------------
  // Deliberately exercise the UTC-vs-local boundary: tomorrow's movement
  // may be recorded, but it must not reduce the arrears until its civil date.
  assert.equal(await page.evaluate(()=>new Date().toISOString().slice(0,10)),"2026-12-17");
  const beforeFuture=await page.evaluate(k=>localStorage.getItem(k),key);
  await page.fill('.pago-sheet input[aria-label="Fecha del pago"]', "2026-12-17");
  await waitForPageState(page,()=>!document.querySelector(".pago-sheet button[type=submit]")?.disabled&&document.querySelector(".pago-sheet")?.textContent.includes("Se guarda como movimiento de deuda"),undefined,5000).catch(async error=>{console.error("Civil date QA",await page.locator(".pago-sheet").innerText(),await page.inputValue('.pago-sheet input[aria-label="Fecha del pago"]'),await page.isDisabled(".pago-sheet button[type=submit]"));throw error;});
  assert.doesNotMatch(clean(await page.locator(".pago-sheet").innerText()),/El atraso baja/);
  assert.equal((await stored()).meses,MESES,"reviewing a future date does not change overdue months");
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),beforeFuture,"reviewing tomorrow performs no local model write");
  await page.fill('.pago-sheet input[aria-label="Fecha del pago"]', CIVIL_TODAY);
  await waitForPageState(page,()=>document.querySelector(".pago-sheet")?.textContent.includes("El atraso baja de 4 meses a 0 meses"),undefined,5000).catch(async error=>{console.error("Local date QA",await page.locator(".pago-sheet").innerText(),await page.inputValue('.pago-sheet input[aria-label="Fecha del pago"]'));throw error;});
  assert.match(clean(await page.locator(".pago-sheet").innerText()),/El atraso baja de 4 meses a 0 meses/);
  await page.click(".pago-sheet button[type=submit]");
  await page.waitForSelector(".pago-sheet", { state: "detached" });
  await page.waitForTimeout(400);

  const after = await stored();
  assert.deepEqual(
    after.txns,
    [{ section: "deuda", amount: MIN * MESES, date: CIVIL_TODAY }],
    `tiene que quedar UN movimiento de deuda: ${JSON.stringify(after.txns)}`,
  );
  assert.equal(after.sueltos, 0, "un pago suelto además sería doble conteo");
  assert.equal(after.meses, 0, "el pago tiene que bajar el atraso");
  assert.equal(after.balance, 4800, "el balance de la deuda no se toca");
  console.log(`ok  un pago = un movimiento de deuda (${JSON.stringify(after.txns)}), atraso a ${after.meses}`);

  // --- y se ve en el libro --------------------------------------------------
  await page.goto(`${base}#/mes`);
  await page.waitForSelector(".txn");
  const enElMes = await page.evaluate((name) => [...document.querySelectorAll(".txn input")]
    .some((field) => field.value === name), NOMBRE);
  assert.ok(enElMes, "el pago no aparece en Mes: no llegó al libro");
  console.log("ok  el pago aparece en Mes");

  assert.equal(pageErrors.length, 0, `errores en la página: ${pageErrors.join(" | ")}`);
  console.log("\nPASS pago de deuda en el navegador");

  // An exact decimal multiple must reduce precisely three months, in the
  // mobile payment sheet, without decrementing the manual debt balance.
  for (const width of [320,390,430]) {
    const now=new Date(2026,11,16), today="2026-12-16";
    const m=seedToModel(initialData(now));
    m.months=[{id:1,year:2026,month:12,label:"Dic 2026",kind:"plan",sortOrder:1}];
    m.settings.monthChoice="Dic 2026";
    m.accounts=[{id:1,kind:"banco",name:"Banco QA",openingBalance:100,sortOrder:1}];
    m.debts=[{...model.debts.at(-1),id:1,name:"Acreedor QA centavos",minPayment:10.05,overdueMonths:8,sortOrder:1}];
    m.txns=[];m.manualPayments=[];m.budgetLines=[];
    const c=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
    await c.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
    const p=await c.newPage();p.setDefaultTimeout(10000);
    await p.clock.setFixedTime(new Date("2026-12-16T12:00:00-05:00"));
    await p.addInitScript(({key,m})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"patrimonial",daily:"v3"}));}},{key,m});
    await p.goto(base+"#/plan/pasivos");
    await p.getByRole("button",{name:"Detalle de Acreedor QA centavos"}).click();
    await p.getByRole("button",{name:"Registrar un pago de Acreedor QA centavos"}).click();
    const dialog=p.getByRole("dialog",{name:"Pago de Acreedor QA centavos"});
    await dialog.getByLabel("Monto del pago").fill("30.15");
    await dialog.getByLabel("Fecha del pago").fill(today);
    await dialog.getByLabel("Cuenta",{exact:true}).selectOption("1");
    assert.match(await dialog.innerText(),/El atraso baja de 8 meses a 5 meses/);
    await dialog.getByRole("button",{name:"Registrar pago"}).click();
    await dialog.waitFor({state:"detached"});
    const saved=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    assert.equal(saved.debts[0].overdueMonths,5);
    assert.equal(saved.debts[0].currentBalance,4800);
    assert.deepEqual(saved.txns.map(t=>[t.section,t.amount,t.accountId,t.date]),[["deuda",30.15,1,today]]);
    assert.equal(saved.manualPayments.length,0);
    const state=compute(saved,now);
    assert.equal(state.accounts.rows[0].balanceToday,69.85);
    assert.equal(state.debts.rows[0].paidViaMes,30.15);
    // PF-AUDIT-106: the sheet records which payment lowered the months, so the
    // same $30.15 is not subtracted again: 5 months × $10.05 remain overdue.
    assert.deepEqual(saved.debts[0].overdueApplied,[{key:"c:"+saved.txns[0].creationId,amount:30.15}]);
    assert.equal(state.debts.rows[0].overdueAmount,50.25);
    await c.close();
    console.log("PASS mobile exact arrears months and ledger cash",width);
  }
} finally {
  await browser.close();
}
