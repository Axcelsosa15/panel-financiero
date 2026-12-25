/**
 * «Para gastar» en los cuatro diseños, en 320/390/430 y escritorio: la misma
 * cifra en todas partes, sin desbordes, con lo que falta dicho en palabras y
 * sin tocar los datos. Hogares inventados. CAPTURAS=carpeta guarda imágenes.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const KEY = "panel-financiero-model-v1";
const BASE = "http://127.0.0.1:4173/panel-financiero/#";
const HOY = "2026-12-16T12:00:00-05:00"; // miércoles; cobro sugerido el viernes 18

function hogar({ paycheck = { net: 900, hourlyNet: 0, essentials: 120, weekly: 200, floor: 100 }, rentaDia = 20, renta = 950, saldo = 1400, cuentas = true, previsto = true } = {}) {
  const model = seedToModel(initialData(new Date(2026, 11, 16)));
  model.months = [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic 2026", sortOrder: 1 }];
  model.settings.monthChoice = "Dic 2026";
  if (paycheck) model.settings.paycheck = paycheck;
  model.accounts = cuentas ? [
    { id: 1, kind: "banco", name: "Banco Demo", openingBalance: saldo, sortOrder: 1 },
    { id: 2, kind: "efectivo", name: "Efectivo", openingBalance: 60, sortOrder: 2 },
    { id: 3, kind: "tarjeta", name: "Tarjeta Demo", openingBalance: 400, sortOrder: 3 },
    { id: 4, kind: "ahorro", name: "Ahorro Demo", openingBalance: 3000, sortOrder: 4 },
  ] : [{ id: 4, kind: "ahorro", name: "Ahorro Demo", openingBalance: 3000, sortOrder: 4 }];
  model.budgetLines = [
    { id: 1, group: "fijo", name: "Renta", monthlyAmount: renta, dueDay: rentaDia, week: null, sortOrder: 1 },
    { id: 2, group: "fijo", name: "Luz", monthlyAmount: 90, dueDay: 17, week: null, sortOrder: 2 },
    { id: 3, group: "variable", name: "Comida", monthlyAmount: 600, dueDay: null, week: null, sortOrder: 3 },
  ];
  const txn = (id, date, section, name, amount, accountId) => ({ id, monthId: 1, week: 3, date, section, name, amount, accountId, time: null, mood: null, transferGroupId: null, transferLeg: null, sortOrder: id });
  model.txns = cuentas ? [
    txn(1, "2026-12-16", "variable", "Comida", 24.5, 1), // hoy
    txn(2, "2026-12-15", "fijo", "Luz", 40, 1), // pago parcial
    txn(3, "2026-12-16", "variable", "Comida", 30, 3), // tarjeta: no baja el efectivo
  ] : [];
  model.plans = previsto ? [{ id: 1, name: "Regalo", section: "variable", dueDate: "2026-12-18", amount: 80, saved: 0, paidTxnId: null, paidDate: null, note: null, sortOrder: 1 }] : [];
  return model;
}

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
async function abrir(ruta, model, { full = "actual", daily = "actual", width = 390, height = 900, scale = 1 } = {}) {
  const cx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, serviceWorkers: "block", reducedMotion: "reduce", timezoneId: "America/New_York" });
  await cx.route("**/*", (r) => (r.request().url().startsWith("http://127.0.0.1:4173/") ? r.continue() : r.abort()));
  const p = await cx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e)));
  p.setDefaultTimeout(10000);
  await p.clock.install({ time: new Date(HOY) });
  await p.addInitScript(({ KEY, model, full, daily }) => {
    if (localStorage.getItem(KEY)) return;
    localStorage.setItem(KEY, JSON.stringify(model));
    localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ full, daily }));
  }, { KEY, model, full, daily });
  await p.goto(BASE + ruta);
  const card = p.locator(".disp");
  await card.waitFor();
  return { cx, p, card, errores, modelo: () => p.evaluate((k) => localStorage.getItem(k), KEY) };
}
const cifras = (card) => card.locator("[data-disp]").allInnerTexts();

const SUPERFICIES = [
  ["/hoy", { daily: "actual" }, "hoy-actual"],
  ["/hoy", { daily: "v3" }, "hoy-v3"],
  ["/panorama", { full: "actual" }, "panorama-actual"],
  ["/panorama", { full: "patrimonial" }, "panorama-patrimonial"],
];

/** Cada diseño en su propio contexto, a la vez. */
const enParalelo = (fn) => Promise.all(SUPERFICIES.map(fn));

try {
  // 1435.50 − 40 = 1395.50 de saldo; compromisos 50 de luz; 120 de gastos y 100 protegidos
  // dejan 1125.50 hasta el cobro. La renta de 950 vence el 20, tras un cheque de 900 − 200.
  // Hoy: (875.50 + 24.50 ya gastado) ÷ 2 días − 24.50.
  const ESPERADO = ["$425.50", "$875.50", "$1,575.50"];
  await enParalelo(async ([ruta, prefs, nombre]) => { for (const width of [320, 390, 430, 1280]) {
    const { cx, p, card, errores, modelo } = await abrir(ruta, hogar(), { ...prefs, width });
    const antes = await modelo();
    assert.deepEqual(await cifras(card), ESPERADO, `${nombre} ${width}`);
    if (ruta === "/hoy" && width < 500) {
      // Con tres alertas, la cifra de hoy se ve sin deslizar y antes que ellas.
      assert.ok(await p.evaluate(() => {
        const cifra = document.querySelector('[data-disp="hoy"]').getBoundingClientRect();
        const encima = document.elementFromPoint(cifra.left + 8, cifra.bottom - 4);
        return scrollY === 0 && Boolean(encima?.closest(".disp"));
      }), `${nombre} ${width}: «Hoy» visible al abrir`);
      assert.ok(await p.getByRole("heading", { name: "Necesita atención" }).evaluate((h) => Boolean(document.querySelector(".disp").compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING)), `${nombre} ${width}: va antes de las alertas`);
    }
    await card.locator("summary").click();
    const texto = await card.innerText();
    for (const parte of [/Saldo real hoy/, /Compromisos por vencer/, /Reservado: pagos de después/, /Disponible neto/, /Por cobrar \(proyección\)/, /Provisional/, /No está restado/, /\$795\.50/]) assert.match(texto, parte, `${nombre} ${width}`);
    const caja = await card.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const fuera = [...el.querySelectorAll("*")].filter((n) => { const b = n.getBoundingClientRect(); return b.width && (b.right > r.right + 1 || b.left < r.left - 1); }).map((n) => n.className || n.tagName);
      const partidas = [...el.querySelectorAll(".disp-cifra, dd")].filter((n) => { const range = document.createRange(); range.selectNodeContents(n); return range.getClientRects().length > 1; }).map((n) => n.textContent);
      const bajos = [...el.querySelectorAll("a, summary")].filter((n) => n.getBoundingClientRect().height < 44).map((n) => n.textContent);
      return { fuera, partidas, bajos, desborda: document.documentElement.scrollWidth - innerWidth };
    });
    assert.deepEqual(caja, { fuera: [], partidas: [], bajos: [], desborda: Math.min(0, caja.desborda) }, `${nombre} ${width}`);
    assert.equal(await modelo(), antes, "mirar no cambia datos");
    assert.deepEqual(errores, []);
    await cx.close();
    if (process.env.CAPTURAS && [320, 390, 1280].includes(width)) {
      const c = await abrir(ruta, hogar(), { ...prefs, width, scale: 2 });
      await c.p.screenshot({ path: `${process.env.CAPTURAS}/${nombre}-${width}.png` });
      await c.card.locator("summary").click();
      await c.card.screenshot({ path: `${process.env.CAPTURAS}/${nombre}-${width}-detalle.png` });
      await c.cx.close();
    }
  } });
  console.log("ok  misma cifra y sin desbordes: 4 diseños × 320/390/430/1280");

  // Lo que falta se dice; ninguna cifra, ni siquiera $0.
  await enParalelo(async ([ruta, prefs, nombre]) => {
    const cheque = ruta === "/hoy" ? "#/plan/cheque" : "#/cheque";
    const cuentas = ruta === "/hoy" ? "#/patrimonio" : "#/cuentas";
    let t = await abrir(ruta, hogar({ paycheck: null }), { ...prefs, width: 320 });
    assert.equal((await cifras(t.card)).length, 0, nombre);
    assert.doesNotMatch(await t.card.innerText(), /\$/, nombre);
    assert.match(await t.card.innerText(), /Faltan datos[\s\S]*tus gastos hasta cobrar, tu cheque neto y tus gastos por semana/);
    assert.equal(await t.card.locator("a").getAttribute("href"), cheque);
    await t.cx.close();
    t = await abrir(ruta, hogar({ cuentas: false }), { ...prefs, width: 320 });
    assert.doesNotMatch(await t.card.innerText(), /\$/, nombre);
    assert.equal(await t.card.locator("a").getAttribute("href"), cuentas);
    await t.card.locator("a").click();
    await t.p.waitForURL((url) => url.hash === cuentas);
    await t.cx.close();
    // Sin cheque neto: la semana sale marcada, el mes no promete nada.
    t = await abrir(ruta, hogar({ paycheck: { essentials: 120, floor: 100, net: null, weekly: null, hourlyNet: 0 } }), { ...prefs, width: 320 });
    const [, semana, mes] = await cifras(t.card);
    assert.equal(semana, "$1,125.50");
    assert.match(mes, /Falta tu cheque neto y tus gastos por semana/);
    assert.match(await t.card.innerText(), /Provisional/);
    await t.cx.close();
    // Faltante: con signo, fecha y palabras.
    t = await abrir(ruta, hogar({ renta: 2600 }), { ...prefs, width: 320 });
    assert.deepEqual((await cifras(t.card)).slice(0, 2), ["$0.00", "−$774.50"]);
    assert.match(await t.card.innerText(), /Falta para el 20 dic/);
    if (process.env.CAPTURAS) await t.card.screenshot({ path: `${process.env.CAPTURAS}/${nombre}-320-falta.png` });
    await t.cx.close();
  });
  console.log("ok  datos que faltan y faltantes, en palabras");

  // Seis cifras no rompen la tarjeta a 320.
  await enParalelo(async ([ruta, prefs, nombre]) => {
    const t = await abrir(ruta, hogar({ saldo: 987654.32 }), { ...prefs, width: 320 });
    const partidas = await t.card.evaluate((el) => [...el.querySelectorAll(".disp-cifra")].filter((n) => { const range = document.createRange(); range.selectNodeContents(n); return range.getClientRects().length > 1; }).map((n) => n.textContent));
    assert.deepEqual(partidas, [], nombre);
    await t.cx.close();
  });
  console.log("ok  importes de seis cifras a 320");

  // V3: el ojo oculta también esta tarjeta. Quitar y deshacer, como cualquier widget.
  const v3 = await abrir("/hoy", hogar(), { daily: "v3" });
  await v3.p.getByRole("button", { name: "Ocultar saldo del cheque" }).click();
  await v3.card.locator("summary").click();
  assert.doesNotMatch(await v3.card.innerText(), /\$\d/);
  assert.deepEqual(await cifras(v3.card), ["••••", "••••", "••••"]);
  await v3.cx.close();
  const act = await abrir("/hoy", hogar());
  await act.p.evaluate(() => localStorage.setItem("panel-financiero-hoy-widgets-v1", JSON.stringify({ hidden: ["disponible"] })));
  await act.p.reload();
  await act.p.locator(".s-hoy-hero, .s-hero").first().waitFor();
  assert.equal(await act.card.count(), 0, "se puede quitar");
  await act.cx.close();
  console.log("ok  ocultar importes y quitar la tarjeta");
  console.log("PASS Para gastar: hoy, semana y mes en los cuatro diseños");
} finally {
  await browser.close();
}
