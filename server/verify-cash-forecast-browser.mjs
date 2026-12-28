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
  for (const width of [390, 1280]) {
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
    await panel.getByText("Punto más bajo").waitFor();
    assert.match(await panel.locator("[data-forecast-low]").innerText(), /\$550/);
    assert.match(await panel.locator("[data-forecast-floor-date]").innerText(), /20/);
    const storedBefore = await page.evaluate((storageKey) => localStorage.getItem(storageKey), key);
    await panel.getByRole("button", { name: "90 días" }).click();
    assert.equal(await panel.getByRole("button", { name: "90 días" }).getAttribute("aria-pressed"), "true");
    await panel.getByLabel("Si gasto por semana").fill("40");
    await panel.getByLabel("Si gasto por semana").blur();
    const lowAfter = await panel.locator("[data-forecast-low]").innerText();
    assert.notEqual(lowAfter, "$550");
    assert.equal(await page.evaluate((storageKey) => localStorage.getItem(storageKey), key), storedBefore);
    const box = await panel.getByLabel("Si gasto por semana").boundingBox();
    assert.ok(box && box.height >= 44, "el escenario semanal mide al menos 44px");
    const horizonBtn = await panel.getByRole("button", { name: "30 días" }).boundingBox();
    assert.ok(horizonBtn && horizonBtn.height >= 44, "los horizontes miden al menos 44px");
    assert.equal(await page.locator(".lt-day-row").count(), 14, "la liquidez diaria conserva su horizonte inicial");
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log("PASS cash forecast browser: lowest point, floor date, 90-day horizon, weekly what-if without writes");
} finally {
  await browser.close();
}
