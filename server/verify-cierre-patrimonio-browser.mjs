/**
 * Patrimonio › Cuentas: abrir la app en enero cierra diciembre, el cierre se
 * puede corregir y todo cabe en un iPhone, en los dos diseños.
 */
import "./browserFailureAnnotation.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

mkdirSync("qa-screenshots", { recursive: true });
const diciembre = new Date("2026-12-26T12:00:00");
const raw = initialData(diciembre);
raw.settings.householdName = "QA cierre";
const model = seedToModel(raw);
model.accounts = [{ id: 1, name: "Banco", kind: "banco", openingBalance: 12500, sortOrder: 1 }];
model.savings = [{ id: 1, name: "Fondo", balance: 3000, apr: null, sortOrder: 1 }];
const key = "panel-financiero-model-v1";
const base = "http://127.0.0.1:4173/panel-financiero/#";
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
try {
  for (const daily of ["actual", "v3"]) {
    const cx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, serviceWorkers: "block" });
    await cx.route("**/*", (r) => (r.request().url().startsWith("http://127.0.0.1:4173/") ? r.continue() : r.abort()));
    const p = await cx.newPage();
    p.setDefaultTimeout(10000);
    await p.clock.setFixedTime(diciembre);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.addInitScript(({ model, key, daily }) => {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, JSON.stringify(model));
      localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily, full: "actual" }));
    }, { model, key, daily });
    const tarjeta = p.getByRole("region", { name: "Patrimonio al cierre de cada mes" });
    await p.goto(`${base}/patrimonio`);
    await tarjeta.getByText(/El cierre de diciembre se guarda solo cuando abras la app en enero/).waitFor();
    assert.equal(await tarjeta.locator("li").count(), 0, "sin cierres inventados");

    // Solo abrir, sin cambiar nada.
    await p.clock.setFixedTime(new Date("2027-01-03T09:00:00"));
    await p.reload();
    await tarjeta.getByText("diciembre 2026").waitFor();
    assert.match(await tarjeta.innerText(), /\$15,500/);
    const corregir = tarjeta.getByRole("button", { name: "Corregir diciembre 2026" });
    assert.ok((await corregir.boundingBox()).height >= 44, "se toca con el dedo (44px)");
    await corregir.click();
    await tarjeta.getByText(/El efectivo \(\$12,500\) sale de tus movimientos/).waitFor();
    const guardar = tarjeta.getByRole("button", { name: "Guardar cierre" });
    assert.equal(await guardar.isDisabled(), true, "sin cambios no hay nada que guardar");
    await tarjeta.getByLabel("Deudas").fill("2,000.50");
    for (const width of [320, 390]) {
      await p.setViewportSize({ width, height: 844 });
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `sin desborde a ${width}px`);
      const fuera = await tarjeta.evaluate((el) => { const caja = el.getBoundingClientRect(); return [...el.querySelectorAll("*")].filter((n) => n.getBoundingClientRect().right > caja.right + 1).length; });
      assert.equal(fuera, 0, `nada se sale de la tarjeta a ${width}px`);
    }
    await p.setViewportSize({ width: 390, height: 2400 });
    await tarjeta.screenshot({ path: `qa-screenshots/cierre-patrimonio-${daily}.png` });
    await guardar.click();
    await tarjeta.getByText("Corregido por ti").waitFor();
    assert.match(await tarjeta.innerText(), /\$13,499\.50/);
    await p.reload();
    await tarjeta.getByText("$13,499.50").waitFor();
    assert.deepEqual(errors, []);
    await cx.close();
  }
  console.log("PASS cierre del patrimonio: cierra al abrir, se corrige y cabe en iPhone");
} finally {
  await browser.close();
}
