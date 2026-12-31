// Cambio de pantalla justo al abrir (31 dic 2026). En Safari (WebKit), si la
// URL cambia de #/plan/pagos-fijos a #/hoy entre el primer dibujo de la app y
// el momento en que empieza a escuchar «hashchange», ese aviso se pierde: la
// barra dice Hoy y la pantalla sigue en Pagos fijos. Aquí se fuerza ese hueco
// sin depender de la suerte: al empezar el efecto del router, la URL pasa a
// #/hoy con replaceState (que no avisa). La app debe enseñar Hoy.
// También con ancla, con alias viejo y en el panel completo, y sin tocar la
// pantalla cuando la URL no cambió.
import "./browserFailureAnnotation.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const model = seedToModel(initialData(new Date(2026, 11, 16)));
const key = "panel-financiero-model-v1";
const origin = process.env.ROUTE_BROWSER_ORIGIN || "http://127.0.0.1:4173/";
const base = origin + "panel-financiero/";

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
let fallos = 0;
async function check(nombre, fn) {
  try { await fn(); console.log("PASS", nombre); }
  catch (error) { fallos += 1; console.error("FAIL", nombre, error?.message || error); }
}

async function abrir({ desde, hacia, daily = "v3", width = 390 }) {
  const movil = width < 700;
  const cx = await browser.newContext({ viewport: { width, height: 844 }, isMobile: movil, hasTouch: movil, serviceWorkers: "block" });
  await cx.route("**/*", (r) => r.request().url().startsWith(origin) ? r.continue() : r.abort());
  const p = await cx.newPage();
  p.setDefaultTimeout(10000);
  await p.clock.setFixedTime(new Date("2026-12-16T12:00:00"));
  const errores = [];
  p.on("pageerror", (e) => errores.push(e.message));
  await p.addInitScript(({ model, key, daily, desde, hacia }) => {
    localStorage.setItem(key, JSON.stringify(model));
    localStorage.setItem("panel-financiero-layout-version", daily);
    localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily, full: "actual" }));
    if (!hacia || location.hash !== `#${desde}`) return;
    // El router empieza su efecto marcando la entrada del historial con
    // replaceState (panelFinancieroScrollEntry). Justo antes, la URL pasa a
    // «hacia» sin avisar: es el hashchange que llegó antes de escuchar.
    const original = history.replaceState.bind(history);
    let hecho = false;
    history.replaceState = function (state, title, url) {
      if (!hecho && state && Object.prototype.hasOwnProperty.call(state, "panelFinancieroScrollEntry")) {
        hecho = true;
        window.__rutaCambiadaEnElHueco = true;
        const destino = `${location.pathname}${location.search}#${hacia}`;
        original(history.state, "", destino);
        const marca = { ...state.panelFinancieroScrollEntry, hash: `#${hacia}` };
        return original({ ...state, panelFinancieroScrollEntry: marca }, title, destino);
      }
      return original(state, title, url);
    };
  }, { model, key, daily, desde, hacia });
  await p.goto(`${base}#${desde}`);
  return { cx, p, errores };
}

try {
  for (const width of [390, 1280]) {
    await check(`v3 ${width}: Pagos fijos → Hoy en el hueco enseña Hoy`, async () => {
      const { cx, p, errores } = await abrir({ desde: "/plan/pagos-fijos", hacia: "/hoy", width });
      try {
        await p.locator(".disp").waitFor();
        assert.equal(await p.evaluate(() => window.__rutaCambiadaEnElHueco), true, "la prueba sí cambió la URL en el hueco");
        assert.equal(await p.locator(".s-pagos-fijos").count(), 0, "ya no enseña Pagos fijos");
        assert.equal(new URL(p.url()).hash, "#/hoy");
        // Un cambio normal después sigue funcionando.
        await p.evaluate(() => { location.hash = "#/plan/pagos-fijos"; });
        await p.locator(".s-pagos-fijos").first().waitFor();
        await p.goBack();
        await p.locator(".disp").waitFor();
        assert.deepEqual(errores, [], "sin errores de página");
      } finally { await cx.close(); }
    });
  }

  await check("v3 390: Hoy → Pagos fijos en el hueco enseña Pagos fijos", async () => {
    const { cx, p, errores } = await abrir({ desde: "/hoy", hacia: "/plan/pagos-fijos" });
    try {
      await p.locator(".s-pagos-fijos").first().waitFor();
      assert.equal(await p.evaluate(() => window.__rutaCambiadaEnElHueco), true);
      assert.equal(await p.locator(".disp").count(), 0, "ya no enseña Hoy");
      assert.deepEqual(errores, []);
    } finally { await cx.close(); }
  });

  await check("panel completo 1280: Deudas → Movimientos en el hueco enseña Movimientos", async () => {
    const { cx, p, errores } = await abrir({ desde: "/deudas", hacia: "/movimientos", daily: "actual", width: 1280 });
    try {
      assert.equal(await p.evaluate(() => window.__rutaCambiadaEnElHueco), true);
      await p.locator("main h1, main h2").filter({ hasText: /Movimientos/ }).first().waitFor();
      assert.equal(await p.locator("#deuda-1").count(), 0, "ya no enseña Deudas");
      assert.equal(new URL(p.url()).hash, "#/movimientos");
      assert.deepEqual(errores, []);
    } finally { await cx.close(); }
  });

  await check("v3 390: sin cambio en el hueco, Pagos fijos se queda", async () => {
    const { cx, p, errores } = await abrir({ desde: "/plan/pagos-fijos" });
    try {
      await p.locator(".s-pagos-fijos").first().waitFor();
      assert.equal(await p.locator(".disp").count(), 0);
      assert.deepEqual(errores, []);
    } finally { await cx.close(); }
  });
} finally {
  await browser.close();
}
if (fallos) { console.error(`${fallos} prueba(s) de ruta tras recargar fallaron`); process.exit(1); }
console.log("PASS ruta tras recargar");
