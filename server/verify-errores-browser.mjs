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
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = "http://127.0.0.1:4173/panel-financiero/";
const key = "panel-financiero-model-v1";
const EVENT = "panel-financiero:probar-error";
const SCREEN_EVENT = "panel-financiero:probar-error-pantalla";
const SCREEN_MESSAGE = "Error de prueba del contenido de pantalla";
const model = seedToModel(initialData());

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", acceptDownloads: true });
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
const romperPantalla = () => page.evaluate((name) => window.dispatchEvent(new Event(name)), SCREEN_EVENT);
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

  // --- contained native screen, mobile first (not a shell failure) ---------
  const screenCount = async () => {
    const record = JSON.parse(await page.evaluate(() => localStorage.getItem("panel-financiero-errores-v1")));
    return record.cola.filter(f => f.mensaje === SCREEN_MESSAGE).reduce((n, f) => n + f.veces, 0);
  };
  const screenAlert = page.locator(".error-boundary--screen");
  const go = async (hash) => {
    await page.evaluate(h => { window.location.hash = h; }, hash);
    await page.waitForURL(url => url.hash === hash);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  await go("#/hoy");
  await hoy().waitFor();
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
    window.__qaShell = document.querySelector(".s-top");
    window.__qaContent = document.querySelector(".s-view > :first-child");
  });
  await go("#/hoy#qa-anchor");
  assert.ok(await page.evaluate(() => window.__qaContent && window.__qaContent === document.querySelector(".s-view > :first-child")), "un ancla sana no remonta contenido");
  await go("#/hoy");
  const countBefore = await screenCount();
  await romperPantalla();
  await screenAlert.waitFor();
  assert.equal(await aviso().count(), 1, "solo aparece el borde interior");
  assert.equal(await hoy().count(), 1, "cabecera de Hoy sigue visible");
  assert.ok(await page.evaluate(() => window.__qaShell === document.querySelector(".s-top")), "el cascarón no se desmontó");
  assert.ok(await page.getByRole("navigation", { name: "Flujos (abajo)", exact: true }).isVisible());
  assert.match(await screenAlert.innerText(), new RegExp(SCREEN_MESSAGE));
  for (const name of ["Volver a intentar", "Ir a Ajustes", "Recargar la app"]) {
    const button = screenAlert.getByRole("button", { name });
    assert.ok(await button.isVisible());
    const geometry = await button.evaluate(e => ({height:e.offsetHeight,width:e.offsetWidth}));
    assert.ok(geometry.height >= 44 && geometry.width >= 44, JSON.stringify({name,geometry}));
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), "sin desborde a 320px y texto 200%");
  assert.equal(await screenCount(), countBefore + 1, "el borde raíz no duplica el registro");
  await screenAlert.evaluate(e => { window.__qaScreenError = e; });
  await go("#/hoy#qa-anchor");
  assert.ok(await page.evaluate(() => window.__qaScreenError === document.querySelector(".error-boundary--screen")), "ancla no borra ni vuelve a montar el error");
  assert.equal(await screenCount(), countBefore + 1, "un ancla no vuelve a registrar el error");
  assert.ok(await screenAlert.getByRole("button", {name:"Ir a Ajustes"}).isVisible(), "Hoy con ancla conserva la salida correcta");
  await screenAlert.getByRole("button", {name:"Volver a intentar"}).click();
  await screenAlert.waitFor({state:"detached"});
  await hoy().waitFor();
  assert.ok(await page.evaluate(() => window.__qaShell === document.querySelector(".s-top")), "reintentar no remonta el cascarón");

  // Actual download from healthy search shell even while its screen failed.
  await go("#/hoy");
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
  await page.setViewportSize({width:390,height:844});
  await romperPantalla();
  await screenAlert.waitFor();
  await page.keyboard.press("Control+k");
  const search = page.getByRole("dialog", {name:"Buscar en el panel"});
  const input = search.getByRole("combobox", {name:"Buscar una pantalla"});
  await input.fill("descargar respaldo");
  await search.getByRole("option").filter({hasText:"Descargar respaldo (JSON)"}).waitFor();
  const backupEvent = page.waitForEvent("download");
  await input.press("Enter");
  const backup = await backupEvent;
  assert.match(backup.suggestedFilename(), /\.json$/);
  const backupJson = JSON.parse(await readFile(await backup.path(),"utf8"));
  for (const field of ["txns","accounts","debts","plans"]) assert.deepEqual(backupJson[field], JSON.parse(antes)[field]);
  await search.waitFor({state:"detached"});
  assert.ok(await screenAlert.isVisible(), "respaldo no desata otro render de fallo ni reinicia la pantalla");
  await screenAlert.getByRole("button", {name:"Ir a Ajustes"}).click();
  await page.waitForURL(url => url.hash === "#/ajustes");
  await screenAlert.waitFor({state:"detached"});
  await page.getByRole("button", {name:"Descargar JSON",exact:true}).waitFor();
  assert.equal(await screenCount(), countBefore + 2);
  console.log("ok  contenido nativo aislado, 320/200%, navegación y descarga real sin recargar");

  // A failed lazy page inside the daily frame must also keep the frame's shell.
  await go("#/herramientas/ajustes");
  await page.locator(".simple .ajustes-data").waitFor();
  await romperPantalla();
  await screenAlert.waitFor();
  assert.ok(await page.locator(".s-top").isVisible());
  assert.equal(await page.locator(".ajustes-data").count(),0);
  await page.getByRole("navigation",{name:"Flujos (abajo)",exact:true}).getByRole("link",{name:"Hoy",exact:true}).click();
  await hoy().waitFor();
  await screenAlert.waitFor({state:"detached"});
  assert.equal(await screenCount(), countBefore + 3);
  console.log("ok  fallo de página diferida dentro del marco, la barra permite salir");

  // The full panel's sidebar and command palette are outside the same boundary.
  await page.setViewportSize({width:1280,height:900});
  await go("#/panorama");
  await page.locator(".app-main h1").first().waitFor();
  await page.locator("#main-side-panel").waitFor();
  await romperPantalla();
  await screenAlert.waitFor();
  assert.ok(await page.locator("#main-side-panel").isVisible());
  await page.keyboard.press("Control+k");
  await page.getByRole("dialog",{name:"Salto rápido"}).waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("dialog",{name:"Salto rápido"}).waitFor({state:"detached"});
  await go("#/ajustes");
  await page.getByRole("button",{name:"Descargar JSON",exact:true}).waitFor();
  await screenAlert.waitFor({state:"detached"});
  assert.equal(await screenCount(), countBefore + 4, "una anotación por cada fallo de pantalla");
  console.log("ok  panel completo conserva menú, paleta y acceso a Ajustes");

  assert.equal(await stored(), antes, "el hogar sigue igual al final");
  const ajenos = pageErrors.filter((text) => !/Error de prueba del borde de errores|Error de prueba del contenido de pantalla|promesa rota|código roto/.test(text));
  assert.deepEqual(ajenos, [], `errores en la página: ${ajenos.join(" | ")}`);
  // Physical mobile viewport: innerWidth alone may expand to hide overflow.
  const phone=await browser.newContext({viewport:{width:320,height:568},isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:"reduce",serviceWorkers:"block"});
  try{
    await phone.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
    const mobile=await phone.newPage();mobile.setDefaultTimeout(12000);
    await mobile.addInitScript(({model,key})=>{localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",'{"daily":"v3","full":"patrimonial"}');},{model,key});
    await mobile.goto(base+"#/hoy");await mobile.locator("h1").first().waitFor();
    await mobile.evaluate(()=>document.documentElement.style.fontSize="200%");
    const original=await mobile.evaluate(k=>localStorage.getItem(k),key);
    await mobile.evaluate(name=>window.dispatchEvent(new Event(name)),SCREEN_EVENT);
    const contained=mobile.locator(".error-boundary--screen");await contained.waitFor();
    assert.deepEqual(await mobile.evaluate(()=>[innerWidth,outerWidth,document.documentElement.clientWidth,document.documentElement.scrollWidth,visualViewport.width,visualViewport.scale]),[320,320,320,320,320,1],"physical 320px viewport remains intact");
    for(const name of ["Volver a intentar","Ir a Ajustes","Recargar la app"]){const button=contained.getByRole("button",{name,exact:true});const bounds=await button.boundingBox();assert.ok(bounds.width>=44&&bounds.height>=44);}
    await contained.getByRole("button",{name:"Volver a intentar",exact:true}).tap();await contained.waitFor({state:"detached"});
    assert.equal(await mobile.evaluate(k=>localStorage.getItem(k),key),original);
    await mobile.evaluate(name=>window.dispatchEvent(new Event(name)),SCREEN_EVENT);await contained.waitFor();
    await contained.getByRole("button",{name:"Ir a Ajustes",exact:true}).tap();await mobile.waitForURL("**/#/ajustes");await contained.waitFor({state:"detached"});
    assert.equal(await mobile.evaluate(k=>localStorage.getItem(k),key),original);
    console.log("ok  viewport físico 320/200%, retry y Ajustes con toque real");
  }finally{await phone.close();}

  console.log("\nPASS borde de errores en el navegador");
} finally {
  await browser.close();
}
