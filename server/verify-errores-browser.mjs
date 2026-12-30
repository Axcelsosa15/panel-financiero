/**
 * Borde de errores en el navegador, contra la build de Pages. Solo en CI.
 *
 * Fija lo que ninguna prueba de Node puede ver:
 *  - Si una pantalla falla al pintarse, la app no queda en blanco: sale
 *    «Esta pantalla tuvo un error» con el detalle y tres salidas.
 *  - Ese error no cambia el hogar guardado.
 *  - «Volver a intentar» trae la pantalla de vuelta, y cambiar de pestaña
 *    también limpia el error.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = "http://127.0.0.1:4173/panel-financiero/";
const key = "panel-financiero-model-v1";
const EVENT = "panel-financiero:probar-error";
const model = seedToModel(initialData());

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
const page = await context.newPage();
const pageErrors = [];
page.on("pageerror", (error) => pageErrors.push(String(error)));
await page.addInitScript(({ storageKey, payload }) => {
  if (!sessionStorage.getItem("qa-sembrado")) {
    localStorage.setItem(storageKey, JSON.stringify(payload));
    sessionStorage.setItem("qa-sembrado", "1");
  }
}, { storageKey: key, payload: model });

const stored = () => page.evaluate((storageKey) => localStorage.getItem(storageKey), key);
const romper = () => page.evaluate((name) => window.dispatchEvent(new Event(name)), EVENT);
const aviso = () => page.getByRole("alert").filter({ has: page.getByRole("heading", { name: "Esta pantalla tuvo un error" }) });
const hoy = () => page.getByRole("heading", { name: "Hoy", exact: true, level: 1 });

try {
  await page.goto(`${base}#/hoy`);
  await hoy().waitFor();
  const antes = await stored();
  assert.ok(antes, "el hogar sintético está guardado");

  // --- el error se ve, no deja la app en blanco ---------------------------
  await romper();
  await aviso().waitFor();
  const texto = await aviso().innerText();
  assert.match(texto, /no cambia tus datos guardados/, `falta decir que los datos siguen: «${texto}»`);
  assert.match(texto, /Error de prueba del borde de errores/, `falta el detalle del error: «${texto}»`);
  // En Hoy, «Ir a Hoy» volvía a la misma pantalla rota: la salida es Ajustes (AUD-083).
  for (const name of ["Volver a intentar", "Ir a Ajustes", "Recargar la app"]) {
    assert.ok(await aviso().getByRole("button", { name }).isVisible(), `falta el botón ${name}`);
  }
  assert.equal(await hoy().count(), 0, "la pantalla rota no se sigue pintando debajo");
  assert.equal(await stored(), antes, "un error al pintar no puede cambiar el hogar guardado");
  console.log("ok  el error se enseña y el hogar no cambia");

  // --- volver a intentar ---------------------------------------------------
  await aviso().getByRole("button", { name: "Volver a intentar" }).click();
  await hoy().waitFor();
  assert.equal(await aviso().count(), 0);
  console.log("ok  Volver a intentar trae la pantalla");

  // --- desde Hoy, la salida lleva a Ajustes (Tus datos) --------------------
  await romper();
  await aviso().waitFor();
  assert.equal(await aviso().getByRole("button", { name: "Ir a Hoy" }).count(), 0, "en Hoy no ofrece volver a Hoy");
  await aviso().getByRole("button", { name: "Ir a Ajustes" }).click();
  await page.waitForURL(url => url.hash === "#/ajustes", {timeout:30000});
  await aviso().waitFor({ state: "detached" });
  await page.evaluate(() => { window.location.hash = "#/hoy"; });
  await hoy().waitFor();
  console.log("ok  desde Hoy, la salida es Ajustes");

  // --- cambiar de pestaña también lo limpia --------------------------------
  await romper();
  await aviso().waitFor();
  await page.evaluate(() => { window.location.hash = "#/plan"; });
  await page.waitForURL(url => url.hash === "#/plan", {timeout:30000});
  await aviso().waitFor({ state: "detached" });
  console.log("ok  cambiar de pestaña limpia el error");

  // --- lo que falla queda anotado en el aparato ----------------------------
  await page.evaluate(() => { Promise.reject(new Error("promesa rota de $1,250.00")); setTimeout(() => { throw new Error("código roto"); }); });
  await page.waitForTimeout(200);
  const { cola } = JSON.parse(await page.evaluate(() => localStorage.getItem("panel-financiero-errores-v1")));
  assert.deepEqual(cola.map((f) => [f.origen, f.mensaje, f.veces]).sort(), [
    ["codigo", "código roto", 1],
    ["pantalla", "Error de prueba del borde de errores", 3],
    ["promesa", "promesa rota de [monto]", 1],
  ], "pantalla, código y promesa quedan anotados, sin montos");
  assert.ok(cola.every((f) => f.aparato === "móvil" && /\.js$/.test(f.version) && f.pila && f.ruta), "cada fallo dice dónde y en qué versión");
  console.log("ok  los fallos quedan anotados sin montos");

  assert.equal(await stored(), antes, "el hogar sigue igual al final");
  const ajenos = pageErrors.filter((text) => !/Error de prueba del borde de errores|promesa rota|código roto/.test(text));
  assert.deepEqual(ajenos, [], `errores en la página: ${ajenos.join(" | ")}`);
  console.log("\nPASS borde de errores en el navegador");
} finally {
  await browser.close();
}
