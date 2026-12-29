/** End-to-end QA with synthetic data, against the Pages build. Run only in browser CI. */
import "./browserFailureAnnotation.mjs";
import { waitForPageState } from "./browserWait.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = process.env.BASE_URL || "http://127.0.0.1:4173/panel-financiero/";
const seed = initialData();
seed.debts.push(
  { name: "Banco prueba A", currentBalance: 1200, originalBalance: 1400, apr: .15, minPayment: 50, dueDay: 15, sortOrder: 1 },
  { name: "Banco prueba B", currentBalance: 2400, originalBalance: 3000, apr: .24, minPayment: 90, dueDay: 25, sortOrder: 2 },
);
const firstMonth = seed.months[0];
const firstDate = `${firstMonth.year}-${String(firstMonth.month).padStart(2,"0")}-01`;
seed.transactions.push(
  { monthLabel: firstMonth.label, week: 1, section: "ingreso", name: "Salario prueba", date: firstDate, amount: 550, sortOrder: 1 },
  { monthLabel: firstMonth.label, week: 1, section: "fijo", name: "Vivienda prueba", date: firstDate, amount: 160, sortOrder: 2 },
);
const model = seedToModel(seed);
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
  await page.goto(base + "#/panorama");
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
  const readOrder = () => page.locator(".pw-panel").evaluateAll(nodes => nodes.map(node => node.dataset.panel));
  assert.deepEqual(await readOrder(), ["kpis", "rooms", "actions", "signals"]);
  await assertNoPageOverflow(page);
  const original = await page.evaluate(key => localStorage.getItem(key), key);
  await page.screenshot({ path: "qa-screenshots/01-desktop-panorama.png", fullPage: true });
  const disclosure = page.locator('[data-panel="kpis"] .pf-card-detail-toggle').first();
  await disclosure.waitFor();
  await page.getByRole("button", { name: "Personalizar layout" }).click();
  assert.equal(await disclosure.isVisible(),false,"card disclosures must not compete with drag controls");
  await page.getByRole("button", { name: "Mover Indicadores después" }).click();
  assert.deepEqual(await readOrder(), ["rooms", "kpis", "actions", "signals"]);
  await page.getByRole("combobox", { name: "Ancho de Indicadores" }).selectOption("6");
  assert.equal(await page.locator('[data-panel="kpis"]').evaluate(node => node.dataset.span === "6"), true);
  // The source handle initially sits below the viewport. Scroll it into view
  // before Playwright begins the native pointer gesture; a mid-gesture scroll
  // can otherwise prevent dragstart entirely. Drop on the visible target card.
  const dragHandle = page.locator('[data-panel="actions"] .pw-drag');
  const targetPanel = page.locator('[data-panel="rooms"]');
  await dragHandle.evaluate(el => {
    const r = el.getBoundingClientRect();
    window.scrollBy({top:r.y+r.height/2-innerHeight*.73,behavior:"instant"});
  });
  const targetControl = targetPanel.locator(".pw-control-top");
  const point = loc => loc.evaluate(el => {
    const r=el.getBoundingClientRect(), x=r.x+r.width/2, y=r.y+r.height/2;
    const hit=document.elementFromPoint(x,y);
    if (!hit || !el.contains(hit)) return null;
    return {x,y};
  });
  const from=await point(dragHandle), to=await point(targetControl);
  assert.ok(from&&to,"Both drag endpoints must be simultaneously visible and unobstructed");
  await page.evaluate(() => { window.__workspaceDrop = null; document.addEventListener("drop", event => {
    window.__workspaceDrop = event.target.closest(".pw-panel")?.dataset.panel;
  }, {capture:true,once:true}); });
  await page.mouse.move(from.x,from.y);
  await page.mouse.down();
  await page.mouse.move(from.x+8,from.y,{steps:4});
  await page.mouse.move(to.x,to.y,{steps:12});
  await page.mouse.move(to.x+1,to.y);
  await page.mouse.up();
  assert.equal(await page.evaluate(() => window.__workspaceDrop), "rooms", "Native drag must deliver a drop to the intended panel");
  assert.deepEqual(await readOrder(), ["actions", "rooms", "kpis", "signals"]);
  await page.screenshot({ path: "qa-screenshots/02-desktop-customize.png", fullPage: true });
  await page.reload();
  await page.getByRole("heading", { name: "Panorama", exact: true }).waitFor();
  assert.deepEqual(await readOrder(), ["actions", "rooms", "kpis", "signals"]);
  await disclosure.waitFor();
  assert.equal(await page.evaluate(key => localStorage.getItem(key), key), original);
  await page.getByRole("button", { name: "Personalizar layout" }).click();
  await page.getByRole("button", { name: "Restaurar layout", exact: true }).click();
  assert.deepEqual(await readOrder(), ["kpis", "rooms", "actions", "signals"]);
  await page.getByRole("button", { name: "Listo", exact: true }).click();
  await page.goto(base + "#/ajustes");
  await page.getByRole("heading", { name: "Ajustes", exact: true }).waitFor();
  await page.getByLabel("Ancho del área de trabajo").selectOption("focused");
  assert.equal(await page.locator(".wrap").evaluate(node => node.classList.contains("workspace-focused")), true);
  await page.getByRole("button", { name: "Restaurar distribución" }).click();
  assert.equal(await page.locator(".wrap").evaluate(node => node.classList.contains("workspace-fluid")), true);
  assert.deepEqual(desktop.errors, []);
  await desktop.context.close();

  const mobile = await openPage(390, 844);
  await assertNoPageOverflow(mobile.page);
  await mobile.page.getByRole("button", { name: "Agregar movimiento" }).click();
  const quickDialog = mobile.page.getByRole("dialog", { name: "Captura rápida" });
  await quickDialog.waitFor();
  await quickDialog.getByLabel("Fecha del movimiento").waitFor();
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
  // Table UI: real DOM interactions, real client store, synthetic model only.
  const tables = await openPage(1440, 900);
  const tp = tables.page;
  const modelBefore = await tp.evaluate(key => localStorage.getItem(key), key);
  await tp.goto(base + "#/deudas");
  await tp.getByRole("heading", { name: "Pasivos", exact: true }).waitFor();
  const creditors = tp.locator('[data-table-id="creditors"]');
  const headers = () => creditors.locator("thead th").evaluateAll(nodes => nodes.map(node => node.dataset.col));
  const initialColumns = ["name","balance","apr","min","day","month","paid","status","months","overdue","actions"];
  assert.deepEqual(await headers(), initialColumns);
  const names = () => creditors.locator('tbody tr:not(.table-total) td[data-col="name"] input').evaluateAll(nodes => nodes.map(node => node.value));
  assert.deepEqual(await names(), ["Banco prueba A","Banco prueba B"]);
  await creditors.getByLabel("Orden de acreedores").selectOption("balance");
  assert.deepEqual(await names(), ["Banco prueba B","Banco prueba A"]);
  await creditors.getByLabel("Buscar acreedor").fill("prueba B");
  assert.deepEqual(await names(), ["Banco prueba B"]);
  assert.equal(await creditors.locator('tr.table-total td[data-col="balance"]').innerText(), "$3,600");
  await creditors.getByLabel("Buscar acreedor").fill("no existe");
  await creditors.getByText("No hay acreedores con esos filtros.").waitFor();
  await creditors.getByLabel("Buscar acreedor").fill("");
  await creditors.getByLabel("Orden de acreedores").selectOption("original");
  await assertNoPageOverflow(tp);
  await creditors.scrollIntoViewIfNeeded();
  await tp.screenshot({ path: "qa-screenshots/05-desktop-creditors.png", fullPage: true });
  await creditors.getByRole("button", { name: /Columnas/ }).click();
  await creditors.getByRole("button", { name: "Mover APR % antes" }).click();
  assert.deepEqual(await headers(), ["name","apr","balance","min","day","month","paid","status","months","overdue","actions"]);
  await creditors.getByLabel("Mostrar Día").uncheck();
  assert.equal(await creditors.locator('th[data-col="day"]').count(), 0);
  assert.equal(await creditors.locator('tbody td[data-col="day"]').count(), 0);
  await creditors.locator('[data-config-col="paid"] .tw-grip').dragTo(creditors.locator('[data-config-col="min"]'));
  assert.ok((await headers()).indexOf("paid") < (await headers()).indexOf("min"));
  await creditors.getByLabel("Ancho de Balance", { exact: true }).press("End");
  assert.equal(await creditors.locator('th[data-col="balance"] .tw-resize').getAttribute("aria-valuenow"), "440");
  await tp.evaluate(() => window.scrollTo(0, 0));
  await tp.screenshot({ path: "qa-screenshots/06-desktop-columns.png", fullPage: true });
  await creditors.getByRole("button", { name: "Listo", exact: true }).click();
  const resizeGrip = creditors.locator('th[data-col="name"] .tw-resize');
  await resizeGrip.scrollIntoViewIfNeeded();
  const gripBox = await resizeGrip.boundingBox();
  await tp.mouse.move(gripBox.x + gripBox.width / 2, gripBox.y + gripBox.height / 2);
  await tp.mouse.down();
  await tp.mouse.move(gripBox.x + gripBox.width / 2 + 32, gripBox.y + gripBox.height / 2, { steps: 5 });
  await tp.mouse.up();
  assert.equal(await resizeGrip.getAttribute("aria-valuenow"), "220");
  await resizeGrip.focus();
  await resizeGrip.press("ArrowLeft");
  assert.equal(await resizeGrip.getAttribute("aria-valuenow"), "210");
  // UI operations must not mutate any finance field.
  assert.equal(await tp.evaluate(key => localStorage.getItem(key), key), modelBefore);
  await tp.reload();
  await tp.getByRole("heading", { name: "Pasivos", exact: true }).waitFor();
  assert.equal(await creditors.locator('th[data-col="day"]').count(), 0);
  assert.equal(await resizeGrip.getAttribute("aria-valuenow"), "210");
  await creditors.getByRole("button", { name: /Columnas/ }).click();
  await creditors.getByRole("button", { name: "Restaurar columnas" }).click();
  assert.deepEqual(await headers(), initialColumns);
  await creditors.getByRole("button", { name: "Listo", exact: true }).click();
  const balance = creditors.getByLabel("Balance de Banco prueba A", { exact: true });
  await balance.fill("1250");
  await balance.press("Enter");
  await waitForPageState(tp, key => JSON.parse(localStorage.getItem(key)).debts.find(d => d.name === "Banco prueba A")?.currentBalance === 1250, key, 30000);
  await tp.reload();
  await tp.getByRole("heading", { name: "Pasivos", exact: true }).waitFor();
  assert.equal(await balance.inputValue(), "1250");
  await tp.goto(base + "#/detalle");
  await tp.getByRole("heading", { name: "Movimientos", exact: true }).waitFor();
  const trends = tp.locator('[data-table-id="trends"]');
  await trends.getByRole("button", { name: /Columnas/ }).click();
  await trends.getByLabel("Mostrar Fijos").uncheck();
  assert.equal(await trends.locator('th[data-col="fixed"]').count(), 0);
  await tp.getByRole("link", { name: /Editar transacciones del mes/ }).click();
  await tp.getByRole("heading", { name: firstMonth.label, exact: true }).waitFor();
  await tp.locator(".txn-workspace").first().waitFor();
  await tp.locator('[data-table-id="weeks"]').waitFor();
  await assertNoPageOverflow(tp);
  const rowStyles = await tp.locator(".txn-workspace").evaluateAll(rows => rows.map(row => { const c = getComputedStyle(row); return [c.gridTemplateColumns, c.borderTopWidth, c.paddingLeft]; }));
  assert.equal(rowStyles.length, 2);
  assert.deepEqual(rowStyles[0], rowStyles[1], "Income and fixed expenses must share the transaction grid");
  await tp.evaluate(() => window.scrollTo(0,0));
  await tp.screenshot({ path: "qa-screenshots/07-desktop-month.png", fullPage: true });
  const amount = tp.locator(".txn-workspace").first().getByLabel("Monto", { exact: true });
  await amount.fill("575");
  await amount.press("Enter");
  await waitForPageState(tp, key => JSON.parse(localStorage.getItem(key)).txns.find(t => t.name === "Salario prueba")?.amount === 575, key, 30000);
  assert.deepEqual(tables.errors, []);
  await tables.context.close();

  const mobileTables = await openPage(390, 844);
  const mp = mobileTables.page;
  await mp.goto(base + "#/deudas");
  await mp.getByRole("heading", { name: "Pasivos", exact: true }).waitFor();
  const mc = mp.locator('[data-table-id="creditors"]');
  assert.equal(await mp.locator('[data-panel="creditors"]').count(), 1);
  assert.equal(await mp.locator('[data-panel="details"]').count(), 0);
  const detailButton = name => mc.getByRole("button", { name: "Detalle de Banco prueba " + name });
  await detailButton("A").click();
  await mc.getByLabel("Notas de Banco prueba A").waitFor();
  await detailButton("B").click();
  assert.equal(await mc.locator(".credit-extra").count(), 1);
  await mc.getByLabel("Notas de Banco prueba B").waitFor();
  await detailButton("B").click();
  await mc.getByRole("button", { name: "Filtros" }).click();
  await mc.getByLabel("Orden de acreedores").selectOption("balance");
  assert.equal(await mc.locator(".credit-toggle").first().getAttribute("aria-label"), "Detalle de Banco prueba B");
  await mc.getByLabel("Orden de acreedores").selectOption("original");
  await mc.getByRole("button", { name: "Filtros" }).click();
  await assertNoPageOverflow(mp);
  await mp.evaluate(() => window.scrollTo(0,0));
  await mp.screenshot({ path: "qa-screenshots/08-mobile-creditors.png", fullPage: true });
  await mc.getByRole("button", { name: /Columnas/ }).click();
  await mc.getByRole("button", { name: "Mover APR % antes" }).click();
  await mc.getByLabel("Mostrar Día").uncheck();
  await assertNoPageOverflow(mp);
  await mp.evaluate(() => window.scrollTo(0,0));
  await mp.screenshot({ path: "qa-screenshots/09-mobile-columns.png", fullPage: true });
  await mc.getByRole("button", { name: "Listo", exact: true }).click();
  await mp.goto(base + "#/mes");
  await mp.getByRole("heading", { name: firstMonth.label, exact: true }).waitFor();
  await mp.locator(".txn-workspace").first().waitFor();
  await assertNoPageOverflow(mp);
  const mobileStyles = await mp.locator(".txn-workspace").evaluateAll(rows => rows.map(row => { const c = getComputedStyle(row); return [c.gridTemplateColumns, c.borderTopWidth, c.paddingLeft]; }));
  assert.deepEqual(mobileStyles[0], mobileStyles[1], "Mobile fixed expenses must match income cards");
  await mp.screenshot({ path: "qa-screenshots/10-mobile-month.png", fullPage: true });
  await mp.goto(base + "#/proximos");
  const beforePlan = await mp.evaluate(key => localStorage.getItem(key), key);
  await mp.getByRole("button", { name: "+ Gasto fijo", exact: true }).click();
  const plan = mp.getByRole("dialog", { name: "Nuevo gasto fijo" });
  const submit = plan.getByRole("button", { name: "Guardar plan" });
  await plan.getByLabel("Concepto", { exact: true }).fill("Prueba de cuotas");
  await plan.getByLabel("Total mensual").fill("100.01");
  await plan.getByLabel("Fecha 1").fill("2026-12-05");
  await plan.getByText("+ Fecha", { exact: true }).click();
  await plan.getByText("Cuota 2 sin fecha").waitFor();
  await plan.locator('input[type="date"]:focus').waitFor();
  assert.ok(await plan.getByLabel("Fecha 2").evaluate(n => n === document.activeElement));
  assert.ok(await submit.isDisabled());
  await plan.getByText("Repartir por igual").click();
  assert.equal(await plan.getByLabel("Cuota 1 ($)").inputValue(), "50.01");
  assert.equal(await plan.getByLabel("Cuota 2 ($)").inputValue(), "50");
  await plan.getByLabel("Fecha 2").fill("2027-01-12");
  await plan.getByText("Cuota 2 fuera del mes").waitFor();
  assert.ok(await submit.isDisabled());
  await plan.getByLabel("Fecha 2").fill("2026-12-12");
  assert.ok(await submit.isEnabled());
  for (const [width, height] of [[320,568], [390,844], [390,460], [430,932], [568,320], [844,390], [1024,620]]) {
    await mp.setViewportSize({ width, height });
    await plan.getByLabel("Concepto", { exact: true }).focus();
    const top = await submit.boundingBox();
    await plan.getByLabel("Frecuencia del plan").focus();
    const bottom = await submit.boundingBox();
    assert.ok(top.y > 0 && top.y + top.height <= height && top.y === bottom.y);
    assert.ok(await plan.locator(".pf-content").evaluate(n => n.scrollWidth <= n.clientWidth + 1));
  }
  await plan.getByRole("button", { name: "Cerrar" }).click();
  assert.equal(await mp.evaluate(key => localStorage.getItem(key), key), beforePlan);
  assert.deepEqual(mobileTables.errors, []);
  await mobileTables.context.close();
  console.log("PASS configurable tables: search, sort, reorder, hide, pointer and keyboard resize, persistence, reset, real edits, mobile overflow and isolated finance data");
  console.log("PASS workspace browser: desktop & mobile, reorder, resize, drag, persistence, reset, navigation and overflow");
} finally {
  await browser.close();
}
