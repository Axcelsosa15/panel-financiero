/**
 * Que el movimiento se sienta rápido:
 *  - Cada pantalla entra una sola vez, corta y sin partir de invisible.
 *  - Gasto rápido sube al abrir y baja al cerrar; al terminar no queda nada tapando.
 *  - Reabrir mientras sale da una hoja nueva que se queda.
 *  - Con «reducir movimiento», la hoja aparece y se va al instante.
 *  - Colapsar el menú lateral no anima las columnas (recolocaba toda la página).
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { assertPreview, heavyModel } from "./verify-perf-model.mjs";

const base = "http://127.0.0.1:4173/panel-financiero/";
const model = JSON.stringify(heavyModel(20));
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });

async function open(hash, { reducedMotion = "no-preference", viewport = { width: 390, height: 844 } } = {}) {
  const context = await browser.newContext({ viewport, reducedMotion });
  const page = await context.newPage();
  const errores = [];
  page.on("pageerror", (error) => errores.push(String(error)));
  await page.addInitScript((value) => localStorage.setItem("panel-financiero-model-v1", value), model);
  await page.goto(`${base}${hash}`);
  await page.locator("h1").first().waitFor();
  await page.waitForTimeout(400);
  return { context, page, errores };
}

/** Animaciones de entrada (no transiciones de color) que arrancan al cambiar de pantalla. */
const entradas = (page, hash) => page.evaluate((to) => new Promise((resolve) => {
  const vistas = [];
  document.addEventListener("animationstart", (event) => {
    const style = getComputedStyle(event.target);
    vistas.push({ nombre: event.animationName, ms: parseFloat(style.animationDuration) * 1000 });
  });
  location.hash = to;
  setTimeout(() => resolve(vistas), 900);
}), hash);

try {
  await assertPreview(base);
  for (const [desde, hasta] of [["#/hoy", "#/plan"], ["#/hoy", "#/patrimonio"], ["#/hoy", "#/deudas"], ["#/panorama", "#/mes"]]) {
    const { context, page, errores } = await open(desde);
    const vistas = await entradas(page, hasta);
    assert.equal(vistas.length, 1, `${desde} → ${hasta}: una sola entrada (${JSON.stringify(vistas)})`);
    assert.ok(vistas[0].ms <= 200, `${desde} → ${hasta}: entrada corta (${vistas[0].ms} ms)`);
    assert.deepEqual(errores, []);
    await context.close();
  }

  const { context, page, errores } = await open("#/hoy");
  const mas = page.locator(".s-bottom-add");
  const hoja = page.locator(".s-sheet");
  const animacion = () => hoja.evaluate((node) => getComputedStyle(node).animationName);
  await mas.click();
  assert.equal(await animacion(), "s-hoja-sube", "la hoja sube");
  await page.waitForTimeout(350);
  const caja = await hoja.boundingBox();
  assert.ok(Math.abs(caja.y + caja.height - 844) < 2, "la hoja termina pegada abajo");
  await page.getByRole("button", { name: "Cerrar" }).click();
  await page.locator(".s-sheet-backdrop.is-saliendo").waitFor({ timeout: 1000 }).catch(() => {});
  await hoja.waitFor({ state: "detached", timeout: 1500 });
  assert.equal(await mas.evaluate((node) => node === document.activeElement), true, "el foco vuelve al +");

  // Salida y reapertura, sin depender de lo rápido que sea el equipo de pruebas.
  await mas.click();
  const salida = await page.evaluate(() => new Promise((resolve) => {
    document.querySelector(".s-sheet .s-card-head button").click();
    requestAnimationFrame(() => {
      const tapa = document.querySelector(".s-sheet-backdrop");
      const visto = tapa && { clase: tapa.classList.contains("is-saliendo"), toques: getComputedStyle(tapa).pointerEvents };
      document.querySelector(".s-bottom-add").click();
      resolve(visto);
    });
  }));
  assert.deepEqual(salida, { clase: true, toques: "none" }, "al cerrar baja y deja pasar los toques");
  await page.waitForTimeout(500);
  assert.equal(await page.locator(".s-sheet-backdrop:not(.is-saliendo)").count(), 1, "reabierta, la hoja se queda");
  assert.deepEqual(errores, []);
  await context.close();

  const quieto = await open("#/hoy", { reducedMotion: "reduce" });
  await quieto.page.locator(".s-bottom-add").click();
  await quieto.page.getByRole("button", { name: "Cerrar" }).click();
  assert.equal(await quieto.page.locator(".s-sheet").count(), 0, "sin movimiento, se va al instante");
  await quieto.context.close();

  const ancho = await open("#/panorama", { viewport: { width: 1440, height: 900 } });
  const columnas = await ancho.page.locator(".app-body").evaluate((node) => getComputedStyle(node).transitionProperty);
  assert.ok(!columnas.includes("grid-template-columns"), "las columnas no se animan");
  await ancho.context.close();
  console.log("PASS movimiento: una entrada corta por pantalla y hojas que suben y bajan");
} finally {
  await browser.close();
}
