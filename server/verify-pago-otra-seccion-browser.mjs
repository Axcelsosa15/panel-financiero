/**
 * AUD-032 en el navegador: un gasto «fijo» con el nombre de una deuda ya no
 * cuenta como pago, y Pasivos lo dice en vez de esconder la diferencia.
 * En el modo simple (v3, Pasivos) y en el panel completo (Deudas), a 390 y 1280 px.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium as chromiumEngine, webkit as webkitEngine } from "playwright";
// Solo en la rama de revisión de iPhone: PF_BROWSER=webkit corre la misma prueba con el motor de Safari.
const chromium = process.env.PF_BROWSER === "webkit" ? webkitEngine : chromiumEngine;
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = "http://127.0.0.1:4173/panel-financiero/";
const key = "panel-financiero-model-v1";
const NOMBRE = "Préstamo QA";
const AVISO = /1 movimiento con el nombre «Préstamo QA» \(\$220(\.00)?\) está en otra sección y no cuenta como pago/;

const now = new Date(2026, 11, 16);
const m = seedToModel(initialData(now));
m.months = [{ id: 1, year: 2026, month: 12, label: "Dic 2026", kind: "plan", sortOrder: 1 }];
m.settings.monthChoice = "Dic 2026";
m.accounts = [{ id: 1, kind: "banco", name: "Banco QA", openingBalance: 1000, sortOrder: 1 }];
m.debts = [{ id: 1, name: NOMBRE, currentBalance: 3000, apr: 0.1, minPayment: 220, dueDay: 20, overdueMonths: null, sortOrder: 1, sourceRow: 1 }];
m.txns = [{ id: 1, monthId: 1, week: 2, section: "fijo", name: NOMBRE, amount: 220, date: "2026-12-10", accountId: 1, sortOrder: 1, paid: 1 }];
m.manualPayments = []; m.budgetLines = [];

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
try {
  for (const { width, layout, route } of [
    { width: 390, layout: "v3", route: "#/plan/pasivos" },
    { width: 1280, layout: "v3", route: "#/plan/pasivos" },
    { width: 1280, layout: "actual", route: "#/deudas" },
    { width: 390, layout: "actual", route: "#/deudas" },
  ]) {
    const mobile = width < 600;
    const c = await browser.newContext({ viewport: { width, height: 900 }, isMobile: mobile, hasTouch: mobile, serviceWorkers: "block", reducedMotion: "reduce", timezoneId: "America/New_York" });
    await c.route("**/*", (r) => (r.request().url().startsWith("http://127.0.0.1:4173/") ? r.continue() : r.abort()));
    const p = await c.newPage(); p.setDefaultTimeout(10000);
    const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
    await p.clock.setFixedTime(new Date("2026-12-16T12:00:00-05:00"));
    await p.addInitScript(({ key, m, layout }) => {
      if (!localStorage.getItem(key)) {
        localStorage.setItem(key, JSON.stringify(m));
        localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify(layout === "v3" ? { full: "patrimonial", daily: "v3" } : { full: "actual", daily: "actual" }));
      }
    }, { key, m, layout });
    await p.goto(base + route);
    if (route === "#/deudas") {
      await p.locator(".deudas-tower, #deuda-1").first().waitFor();
      await p.locator("#deuda-1 .credit-toggle").click();
    } else {
      await p.getByRole("button", { name: `Detalle de ${NOMBRE}` }).click();
    }
    await p.getByText(AVISO).first().waitFor();
    const text = await p.locator("body").innerText();
    assert.match(text, /cámbialo a la sección «Deuda» en Movimientos/);
    const scroll = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(scroll <= 1, `sin scroll lateral (${scroll}px)`);
    assert.deepEqual(errors, []);
    await c.close();
    console.log(`PASS aviso de pago en otra sección ${layout} ${width}px`);
  }
} finally {
  await browser.close();
}
