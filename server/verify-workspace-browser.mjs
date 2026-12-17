/** End-to-end QA with synthetic data, against the Pages build. Run only in browser CI. */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = "http://127.0.0.1:4173/panel-financiero/";
const model = seedToModel(initialData());
model.accounts.push({ id: 101, name: "Cuenta de prueba", kind: "banco", openingBalance: 450, sortOrder: 1 });
const key = "panel-financiero-model-v1";
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
await mkdir("qa-screenshots", { recursive: true });

async function openPage(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(String(error)));
  await page.addInitScript(({ key, model }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
  }, { key, model });
  await page.goto(base + "#/");
  await page.getByRole("heading", { name: "Panorama", exact: true }).waitFor();
  return { context, page, errors };
}

async function assertNoPageOverflow(page) {
  const sizes = await page.evaluate(() => ({ width: window.innerWidth, scroll: document.documentElement.scrollWidth }));
  assert.ok(sizes.scroll <= sizes.width + 2, `Horizontal overflow: ${JSON.stringify(sizes)}`);
}

try {
  const desktop = await openPage(1440, 900);
  const { page } = desktop;
  const readOrder = () => page.locator(".workspace-module").evaluateAll(nodes => nodes.map(node => node.dataset.module));
  assert.deepEqual(await readOrder(), ["kpis", "rooms", "actions", "signals"]);
  await assertNoPageOverflow(page);
  const original = await page.evaluate(key => localStorage.getItem(key), key);
  await page.screenshot({ path: "qa-screenshots/01-desktop-panorama.png", fullPage: true });
  await page.getByRole("button", { name: "Personalizar layout" }).click();
  await page.getByRole("button", { name: "Mover Indicadores después" }).click();
  assert.deepEqual(await readOrder(), ["rooms", "kpis", "actions", "signals"]);
  await page.getByRole("combobox", { name: "Ancho de Indicadores" }).selectOption("half");
  assert.equal(await page.locator('[data-module="kpis"]').evaluate(node => node.classList.contains("width-half")), true);
  await page.locator('[data-module="actions"] .module-drag').dragTo(page.locator('[data-module="rooms"]'));
  assert.deepEqual(await readOrder(), ["actions", "rooms", "kpis", "signals"]);
  await page.screenshot({ path: "qa-screenshots/02-desktop-customize.png", fullPage: true });
  await page.reload();
  await page.getByRole("heading", { name: "Panorama", exact: true }).waitFor();
  assert.deepEqual(await readOrder(), ["actions", "rooms", "kpis", "signals"]);
  assert.equal(await page.evaluate(key => localStorage.getItem(key), key), original);
  await page.getByRole("button", { name: "Personalizar layout" }).click();
  await page.getByRole("button", { name: "Restaurar", exact: true }).click();
  assert.deepEqual(await readOrder(), ["kpis", "rooms", "actions", "signals"]);
  await page.getByRole("button", { name: "Listo", exact: true }).click();
  await page.goto(base + "#/ajustes");
  await page.getByRole("heading", { name: "Ajustes", exact: true }).waitFor();
  await page.getByLabel("Ancho del workspace").selectOption("focused");
  assert.equal(await page.locator(".wrap").evaluate(node => node.classList.contains("workspace-focused")), true);
  await page.getByRole("button", { name: "Restaurar distribución" }).click();
  assert.equal(await page.locator(".wrap").evaluate(node => node.classList.contains("workspace-fluid")), true);
  assert.deepEqual(desktop.errors, []);
  await desktop.context.close();

  const mobile = await openPage(390, 844);
  await assertNoPageOverflow(mobile.page);
  await mobile.page.getByRole("button", { name: "Agregar ingreso o gasto de hoy" }).click();
  const quickDialog = mobile.page.getByRole("dialog", { name: "Captura rápida de hoy" });
  await quickDialog.waitFor();
  await quickDialog.getByRole("button", { name: "Cerrar" }).click();
  await quickDialog.waitFor({ state: "hidden" });
  await mobile.page.screenshot({ path: "qa-screenshots/03-mobile-panorama.png", fullPage: true });
  await mobile.page.getByRole("button", { name: "Personalizar layout" }).click();
  await mobile.page.getByRole("button", { name: "Mover Indicadores después" }).click();
  await assertNoPageOverflow(mobile.page);
  await mobile.page.getByRole("button", { name: "Listo", exact: true }).click();
  await mobile.page.locator(".nav-toggle").click();
  await mobile.page.locator(".side-panel.is-open").waitFor();
  await mobile.page.locator(".side-nav a[href='#/etapas']").click();
  await mobile.page.getByRole("heading", { name: "Plan financiero", exact: true }).waitFor();
  await assertNoPageOverflow(mobile.page);
  await mobile.page.screenshot({ path: "qa-screenshots/04-mobile-etapas.png", fullPage: true });
  assert.deepEqual(mobile.errors, []);
  await mobile.context.close();
  console.log("PASS workspace browser: desktop & mobile, reorder, resize, drag, persistence, reset, navigation and overflow");
} finally {
  await browser.close();
}
