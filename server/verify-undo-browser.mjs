/**
 * Deshacer por fila en el navegador, contra la build de Pages. Solo en CI.
 *
 * Lo que fija este archivo, y que ningún test de Node puede ver:
 *  - La barra «Se quitó … / Deshacer / Descartar» aparece tras una baja real,
 *    hecha con el botón de la fila, no llamando a la API.
 *  - Deshacer devuelve la fila y la barra se va.
 *  - El borrado múltiple del libro es UN gesto: la barra dice cuántas filas
 *    cayeron y deshacer las devuelve todas, no la última.
 *  - El texto concuerda: «Se quitó el movimiento» / «Se quitaron 8 movimientos».
 *  - Ctrl/⌘+Z deshace la baja SOLO fuera de un campo de texto: dentro, esa
 *    tecla tiene que seguir deshaciendo lo tecleado.
 */
import "./browserFailureAnnotation.mjs";
import { waitForPageState } from "./browserWait.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = "http://127.0.0.1:4173/panel-financiero/";
const key = "panel-financiero-model-v1";
const ROWS = 8;

const seed = initialData();
const model = seedToModel(seed);
const month = model.months.find((entry) => entry.kind === "plan") || model.months[0];
let nextId = 1 + model.txns.reduce((top, txn) => Math.max(top, txn.id), 0);
for (let i = 0; i < ROWS; i += 1) {
  model.txns.push({
    id: nextId++,
    monthId: month.id,
    week: 1,
    section: "variable",
    name: `Prueba ${i}`,
    date: `${month.year}-${String(month.month).padStart(2, "0")}-0${(i % 9) + 1}`,
    amount: 10 + i,
    notes: null,
    paid: null,
    method: null,
    sortOrder: 900 + i,
    accountId: null,
    transferGroupId: null,
    transferLeg: null,
  });
}

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
const page = await context.newPage();
const pageErrors = [];
page.on("pageerror", (error) => pageErrors.push(String(error)));
// El borrado múltiple pide confirmación.
page.on("dialog", (dialog) => dialog.accept());
await page.addInitScript(({ storageKey, payload }) => {
  localStorage.setItem(storageKey, JSON.stringify(payload));
}, { storageKey: key, payload: model });

/** Cuántas filas de prueba quedan EN EL ALMACÉN, no en pantalla. */
const remaining = () => page.evaluate((storageKey) => JSON.parse(localStorage.getItem(storageKey))
  .txns.filter((txn) => (txn.name || "").startsWith("Prueba ")).length, key);

const barText = async () => (await page.textContent(".undo-bar").catch(() => null) || "").replace(/\s+/g, " ").trim();

try {
  await page.goto(`${base}#/mes`);
  // El encabezado del mes es su etiqueta («Enero 2027»), no la palabra «Mes»,
  // así que la señal de que la página cargó son las filas del libro.
  await page.waitForSelector(".txn");
  assert.equal(await remaining(), ROWS, "el libro de prueba no se sembró");

  // --- una fila ------------------------------------------------------------
  const clickedRow = await page.evaluate(() => {
    const target = [...document.querySelectorAll(".txn button.danger")].find((button) => {
      const row = button.closest(".txn");
      // El nombre vive dentro de un <input>, así que innerText no lo ve.
      return row && [...row.querySelectorAll("input")].some((field) => field.value === "Prueba 0");
    });
    if (!target) return false;
    target.click();
    return true;
  });
  assert.ok(clickedRow, "no encontré el botón de quitar de la fila «Prueba 0»");
  await page.waitForSelector(".undo-bar");
  assert.equal(await remaining(), ROWS - 1, "la fila no se fue");

  const single = await barText();
  assert.match(single, /Se quitó el movimiento/, `la barra dice «${single}»`);

  await page.click(".undo-bar button:has-text('Deshacer')");
  await page.waitForSelector(".undo-bar", { state: "detached" });
  assert.equal(await remaining(), ROWS, "deshacer no devolvió la fila");
  const restored = await page.evaluate((storageKey) => JSON.parse(localStorage.getItem(storageKey))
    .txns.find((txn) => txn.name === "Prueba 0")?.amount ?? null, key);
  assert.equal(restored, 10, "la fila volvió sin su importe");

  // --- borrado múltiple: un gesto, muchas bajas ----------------------------
  const marked = await page.evaluate(() => {
    let count = 0;
    for (const box of document.querySelectorAll(".txn-select input[type=checkbox]")) {
      const row = box.closest(".txn");
      if (row && [...row.querySelectorAll("input")].some((field) => /^Prueba /.test(field.value || ""))) {
        box.click();
        count += 1;
      }
    }
    return count;
  });
  assert.equal(marked, ROWS, `esperaba marcar ${ROWS} filas, marqué ${marked}`);

  const clickedBulk = await page.evaluate(() => {
    // El botón del borrado múltiple vive en la barra de herramientas, no en una fila.
    const button = document.querySelector(".ledger-tools button.danger");
    if (!button) return false;
    button.click();
    return true;
  });
  assert.ok(clickedBulk, "no encontré el botón del borrado múltiple");
  await page.waitForSelector(".undo-bar");
  assert.equal(await remaining(), 0, "el borrado múltiple dejó filas");

  const bulk = await barText();
  assert.match(bulk, new RegExp(`Se quitaron ${ROWS} movimientos`), `la barra dice «${bulk}»`);

  await page.click(".undo-bar button:has-text('Deshacer')");
  await page.waitForSelector(".undo-bar", { state: "detached" });
  assert.equal(await remaining(), ROWS, "deshacer devolvió una fila en vez de todas");

  // --- descartar no revive nada -------------------------------------------
  await page.evaluate(() => {
    const target = [...document.querySelectorAll(".txn button.danger")].find((button) => {
      const row = button.closest(".txn");
      return row && [...row.querySelectorAll("input")].some((field) => field.value === "Prueba 1");
    });
    target?.click();
  });
  await page.waitForSelector(".undo-bar");
  await page.click(".undo-bar button:has-text('Descartar')");
  await page.waitForSelector(".undo-bar", { state: "detached" });
  assert.equal(await remaining(), ROWS - 1, "descartar no debe revivir la fila");

  // --- atajo Ctrl/⌘+Z -------------------------------------------------------
  // Lo que de verdad puede salir mal aquí es secuestrar la tecla: dentro de un
  // campo, Ctrl+Z tiene que deshacer lo tecleado, no borrar la última baja.
  await page.evaluate(() => {
    const target = [...document.querySelectorAll(".txn button.danger")].find((button) => {
      const row = button.closest(".txn");
      return row && [...row.querySelectorAll("input")].some((field) => field.value === "Prueba 2");
    });
    target?.click();
  });
  await page.waitForSelector(".undo-bar");
  const beforeShortcut = await remaining();

  const field = page.locator(".txn input").first();
  await field.focus();
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(400);
  assert.ok(await page.isVisible(".undo-bar"), "con el foco en un campo, Ctrl+Z no debe deshacer la baja");
  assert.equal(await remaining(), beforeShortcut, "Ctrl+Z dentro de un campo tocó el libro");

  // Fuera del campo sí: el atajo es el mismo botón.
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Control+z");
  await page.waitForSelector(".undo-bar", { state: "detached" });
  assert.equal(await remaining(), beforeShortcut + 1, "Ctrl+Z fuera de un campo no deshizo");

  // --- recargar no pierde el deshacer --------------------------------------
  const otra = await (await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" })).newPage();
  otra.on("pageerror", (error) => pageErrors.push(String(error)));
  otra.on("dialog", (dialog) => dialog.accept());
  await otra.addInitScript(({ storageKey, payload }) => {
    if (!localStorage.getItem(storageKey)) localStorage.setItem(storageKey, JSON.stringify(payload));
  }, { storageKey: key, payload: model });
  const filas = () => otra.evaluate((storageKey) => JSON.parse(localStorage.getItem(storageKey)).txns.length, key);
  await otra.goto(`${base}#/plan/mes`);
  await otra.locator(".s-mrow-more").first().click();
  const antes = await filas();
  await otra.getByRole("button", { name: "Quitar", exact: true }).first().click();
  await otra.getByRole("button", { name: "Deshacer" }).waitFor();
  assert.equal(await filas(), antes - 1);
  await otra.reload();
  await otra.getByRole("button", { name: "Deshacer" }).click();
  await waitForPageState(otra, ([storageKey, total]) => JSON.parse(localStorage.getItem(storageKey)).txns.length === total, [key, antes], 30000);

  assert.deepEqual(pageErrors, [], "la página lanzó errores");
  console.log("PASS deshacer en el navegador: fila, borrado múltiple, descartar, Ctrl+Z y recargar");
} finally {
  await browser.close();
}
