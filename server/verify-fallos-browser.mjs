/**
 * «Fallos de la app» en Más, contra la build de Pages. Solo en CI.
 *
 * Fija lo que las pruebas de Node no ven:
 *  - Sin fallos, la tarjeta lo dice (estado vacío) y no inventa una lista.
 *  - Un fallo anotado en el aparato sale con su pantalla, sus veces y
 *    «todavía no sube a la nube», sin cuenta conectada.
 *  - En el teléfono (390 px) la tarjeta no desborda y sus botones se tocan
 *    con el dedo; en la computadora también se ve.
 *  - Abrir la tarjeta no cambia el hogar guardado.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = "http://127.0.0.1:4173/panel-financiero/#";
const key = "panel-financiero-model-v1";
const ERRORES_KEY = "panel-financiero-errores-v1";
const model = seedToModel(initialData());
const fallo = {
  ocurrio_at: "2026-12-25T19:05:00.000Z",
  origen: "pantalla",
  mensaje: "No se pudo pintar Mes",
  pila: null,
  ruta: "#/plan/mes",
  version: "index-QA.js",
  aparato: "móvil",
  veces: 3,
};

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
await mkdir("qa-screenshots", { recursive: true });

async function abrir({ width, conFallo }) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: "reduce", hasTouch: width < 700, isMobile: width < 700 });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  await page.addInitScript(({ key, model, ERRORES_KEY, cola }) => {
    if (!sessionStorage.getItem("qa-sembrado")) {
      localStorage.setItem(key, JSON.stringify(model));
      if (cola.length) localStorage.setItem(ERRORES_KEY, JSON.stringify({ cola, vistos: {} }));
      sessionStorage.setItem("qa-sembrado", "1");
    }
  }, { key, model, ERRORES_KEY, cola: conFallo ? [fallo] : [] });
  await page.goto(`${base}/mas`);
  const tarjeta = page.locator("section.s-fallos");
  await tarjeta.getByRole("heading", { name: "Fallos de la app" }).waitFor();
  await tarjeta.getByRole("button", { name: "Volver a buscar" }).waitFor();
  return { context, page, tarjeta, pageErrors };
}

try {
  // --- vacío ---------------------------------------------------------------
  {
    const { context, page, tarjeta, pageErrors } = await abrir({ width: 390, conFallo: false });
    await assert.doesNotReject(tarjeta.getByText("Sin fallos anotados en los últimos 90 días.").waitFor({ timeout: 5000 }));
    assert.equal(await tarjeta.locator(".s-fallo").count(), 0);
    assert.equal(await tarjeta.getByRole("button", { name: "Copiar la lista" }).count(), 0, "sin lista no hay nada que copiar");
    assert.deepEqual(pageErrors, []);
    await context.close();
    console.log("ok  sin fallos lo dice");
  }

  // --- con un fallo del aparato, en el teléfono ------------------------------
  {
    const { context, page, tarjeta, pageErrors } = await abrir({ width: 390, conFallo: true });
    const antes = await page.evaluate((k) => localStorage.getItem(k), key);
    const fila = tarjeta.locator(".s-fallo");
    await fila.first().waitFor();
    assert.equal(await fila.count(), 1);
    const texto = await fila.first().innerText();
    assert.match(texto, /No se pudo pintar Mes/);
    assert.match(texto, /Pantalla · #\/plan\/mes · 3 veces · móvil/);
    assert.match(texto, /todavía no sube a la nube/);
    assert.match(texto, /\b(AM|PM)\b/, "hora de 12 horas");
    await tarjeta.getByText("Entra a tu cuenta para ver también los de tus otros aparatos.").waitFor();

    await tarjeta.scrollIntoViewIfNeeded();
    const medidas = await page.evaluate(() => {
      const card = document.querySelector("section.s-fallos");
      const r = card.getBoundingClientRect();
      const botones = [...card.querySelectorAll("button")].map((b) => Math.round(b.getBoundingClientRect().height));
      return { right: r.right, ancho: innerWidth, scroll: document.documentElement.scrollWidth, botones };
    });
    assert.ok(medidas.right <= medidas.ancho + 0.5, `la tarjeta cabe: ${medidas.right} > ${medidas.ancho}`);
    assert.ok(medidas.scroll <= medidas.ancho, "la página no se desliza de lado");
    assert.ok(medidas.botones.length === 2 && medidas.botones.every((h) => h >= 40), `botones tocables: ${medidas.botones}`);
    await tarjeta.screenshot({ path: "qa-screenshots/fallos-movil.png" });

    await tarjeta.getByRole("button", { name: "Volver a buscar" }).click();
    await fila.first().waitFor();
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), key), antes, "mirar los fallos no cambia el hogar");
    assert.deepEqual(pageErrors, []);
    await context.close();
    console.log("ok  el fallo del aparato se ve en el teléfono, sin desborde");
  }

  // --- computadora -----------------------------------------------------------
  {
    const { context, page, tarjeta, pageErrors } = await abrir({ width: 1280, conFallo: true });
    await tarjeta.locator(".s-fallo").first().waitFor();
    assert.ok(await tarjeta.isVisible());
    await tarjeta.screenshot({ path: "qa-screenshots/fallos-escritorio.png" });
    assert.deepEqual(pageErrors, []);
    await context.close();
    console.log("ok  también en la computadora");
  }
} finally {
  await browser.close();
}

console.log("\nPASS fallos de la app en el navegador");
