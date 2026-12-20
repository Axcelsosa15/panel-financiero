/**
 * Ajustes → «Buscar actualizaciones» en navegador real, escritorio y tamaño
 * iPhone. La versión publicada se simula interceptando la petición que hace
 * el botón; el resto lo sirve `vite preview` como siempre. Modelo sintético.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const root = "http://127.0.0.1:4173/panel-financiero/";
const base = `${root}#`;
const key = "panel-financiero-model-v1";
const model = seedToModel(initialData());

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
await mkdir("qa-screenshots", { recursive: true });

async function open(options) {
  const context = await browser.newContext({ deviceScaleFactor: 1, reducedMotion: "reduce", ...options });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.addInitScript(({ key, model }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
  }, { key, model });
  return { context, page, errors };
}

async function noOverflow(page, label) {
  const actual = await page.evaluate(() => ({ v: innerWidth, w: document.documentElement.scrollWidth }));
  assert.ok(actual.w <= actual.v + 2, `${label}: ${JSON.stringify(actual)}`);
}

/** La dirección de la página; dentro del manejador se separa la petición del botón (fetch) de la navegación. */
const isRoot = (url) => url.href.split("#")[0] === root;
/** Responde solo a la petición del botón; la carga normal de la página sigue igual. */
function onlyUpdateFetch(handler) {
  return (route) => (route.request().resourceType() === "fetch" ? handler(route) : route.fallback());
}

const status = (page) => page.locator(".ajustes-update-status");
const button = (page) => page.getByRole("button", { name: /Buscar actualizaciones|Buscando|Actualizando/ });

async function checkFlow(page, label) {
  // 1) Lo publicado es lo mismo que esta pestaña.
  await button(page).click();
  await status(page).filter({ hasText: "Ya tienes la versión más reciente." }).waitFor();

  // 2) Sin internet.
  await page.route(isRoot, onlyUpdateFetch((route) => route.abort("internetdisconnected")));
  await button(page).click();
  await status(page).filter({ hasText: "Sin internet" }).waitFor();
  await page.unroute(isRoot);

  // 3) Una respuesta que no es el panel (portal de wifi): no recarga a ciegas.
  await page.route(isRoot, onlyUpdateFetch((route) => route.fulfill({ status: 200, contentType: "text/html", body: "<html><body>wifi</body></html>" })));
  await button(page).click();
  await status(page).filter({ hasText: "No se pudo comparar" }).waitFor();
  await page.unroute(isRoot);

  // 4) Hay una carga nueva: avisa, recarga y, como el servidor de prueba sigue
  //    sirviendo lo mismo, después dice que el navegador quedó con la anterior.
  const real = await (await page.request.get(root)).text();
  const nueva = real.replace(/assets\/index-([^".]+)\.js/, "assets/index-NUEVA$1.js");
  assert.notEqual(nueva, real, `${label}: el HTML publicado tiene su archivo con huella`);
  await page.route(isRoot, onlyUpdateFetch((route) => route.fulfill({ status: 200, contentType: "text/html", body: nueva })));
  const reloaded = page.waitForEvent("load");
  await button(page).click();
  // «Hay una versión nueva. Actualizando…» dura un instante antes de recargar.
  await reloaded;
  await page.unroute(isRoot);
  await page.getByRole("heading", { name: "Actualizaciones", exact: true }).waitFor();
  assert.ok(page.url().endsWith("#/ajustes") || page.url().endsWith("#/herramientas/ajustes"), `${label}: la recarga se queda en Ajustes (${page.url()})`);
  await status(page).filter({ hasText: "sigue con la versión anterior" }).waitFor();

  // 5) Recarga que sí trajo la versión esperada.
  await page.evaluate((k) => {
    const own = [...document.querySelectorAll("script[src], link[href]")]
      .map((el) => (el.getAttribute("src") || el.getAttribute("href") || "").match(/assets\/[^"'\s>?#]+\.(?:js|css)/)?.[0])
      .filter(Boolean);
    sessionStorage.setItem(k, [...new Set(own)].sort().join("|"));
  }, "panel-financiero-update-expected");
  await page.reload();
  await status(page).filter({ hasText: "Listo: ya estás en la versión nueva." }).waitFor();

  // Los datos siguen ahí.
  const kept = await page.evaluate((k) => Boolean(localStorage.getItem(k)), key);
  assert.ok(kept, `${label}: la recarga no toca los datos guardados`);
}

try {
  // Escritorio, panel completo.
  const desktop = await open({ viewport: { width: 1440, height: 900 } });
  await desktop.page.goto(`${base}/ajustes`);
  await desktop.page.getByRole("heading", { name: "Actualizaciones", exact: true }).waitFor();
  const built = await desktop.page.locator(".ajustes-update .hint").textContent();
  assert.match(built, /Esta versión es del /, "dice de cuándo es la versión");
  await desktop.page.locator(".ajustes-update").screenshot({ path: "qa-screenshots/60-update-desktop.png" });
  await checkFlow(desktop.page, "escritorio");
  await noOverflow(desktop.page, "escritorio");
  await desktop.page.locator(".ajustes-update").screenshot({ path: "qa-screenshots/61-update-desktop-listo.png" });
  assert.deepEqual(desktop.errors, []);
  await desktop.context.close();

  // Tamaño iPhone, modo simple (Herramientas → Ajustes).
  const phone = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phone.page.goto(`${base}/herramientas/ajustes`);
  await phone.page.getByRole("heading", { name: "Actualizaciones", exact: true }).waitFor();
  await noOverflow(phone.page, "iPhone");
  const box = await button(phone.page).boundingBox();
  assert.ok(box && box.height >= 40, `iPhone: el botón se puede tocar (${JSON.stringify(box)})`);
  assert.ok(box.x >= 0 && box.x + box.width <= 390 + 1, `iPhone: el botón cabe en la pantalla (${JSON.stringify(box)})`);
  await phone.page.locator(".ajustes-update").screenshot({ path: "qa-screenshots/62-update-iphone.png" });
  await checkFlow(phone.page, "iPhone");
  await noOverflow(phone.page, "iPhone después");
  await phone.page.locator(".ajustes-update").screenshot({ path: "qa-screenshots/63-update-iphone-listo.png" });
  assert.deepEqual(phone.errors, []);
  await phone.context.close();

  // Tamaño iPhone, panel completo.
  const phoneFull = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phoneFull.page.goto(`${base}/ajustes`);
  await phoneFull.page.getByRole("heading", { name: "Actualizaciones", exact: true }).waitFor();
  await noOverflow(phoneFull.page, "iPhone panel completo");
  await button(phoneFull.page).click();
  await status(phoneFull.page).filter({ hasText: "Ya tienes la versión más reciente." }).waitFor();
  await phoneFull.page.screenshot({ path: "qa-screenshots/64-update-iphone-completo.png" });
  assert.deepEqual(phoneFull.errors, []);
  await phoneFull.context.close();

  console.log("PASS update browser");
} finally {
  await browser.close();
}
