// La barra de abajo responde a un toque corto: cambia al apoyar el dedo (como la
// barra de pestañas del iPhone) y cuenta en toda su altura, no solo sobre el
// icono. Falla con la barra de antes: cambiaba al soltar y ~28 % era vacío.
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = process.env.BARRA_TEST_URL || "http://127.0.0.1:4173/panel-financiero/";
const model = seedToModel(initialData(new Date("2026-12-24T12:00:00-05:00")));
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });

async function abrir(width) {
  const cx = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3, serviceWorkers: "block", timezoneId: "America/New_York" });
  await cx.route("**/*", (r) => (r.request().url().startsWith(base) ? r.continue() : r.abort()));
  const p = await cx.newPage();
  await p.addInitScript((m) => localStorage.setItem("panel-financiero-model-v1", JSON.stringify(m)), model);
  await p.goto(`${base}#/hoy`);
  await p.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor();
  await p.waitForTimeout(400);
  return { cx, p, cdp: await cx.newCDPSession(p) };
}
const centro = (p, sel) => p.$eval(sel, (e) => { const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, top: b.top, bottom: b.bottom }; });
// Pestaña de la barra por su nombre: su centro y adónde lleva.
const pestana = (p, nombre) => p.$$eval(".s-flows-bottom a", (as, n) => {
  const a = as.find((x) => x.textContent.trim() === n); const b = a.getBoundingClientRect();
  return { x: b.left + b.width / 2, y: b.top + b.height / 2, href: a.getAttribute("href") };
}, nombre);
const llega = (p, href, msg) => p.waitForFunction((h) => location.hash === h, href, { timeout: 2000 }).catch(() => { throw new Error(msg || `no llegó a ${href}`); });
const tocar = (cdp, type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }] });

try {
  // 1. Toda la altura de la barra cuenta.
  for (const width of [390, 360]) {
    const { cx, p } = await abrir(width);
    const vacio = await p.evaluate(() => {
      const nb = document.querySelector(".s-flows-bottom").getBoundingClientRect();
      let fuera = 0, total = 0;
      for (let y = nb.top + 1; y < nb.bottom - 1; y += 3) for (let x = nb.left + 1; x < nb.right - 1; x += 3) {
        total++;
        if (!document.elementFromPoint(x, y)?.closest("a[href],button")) fuera++;
      }
      return 100 * fuera / total;
    });
    assert.ok(vacio < 8, `${width}px: ${vacio.toFixed(1)} % de la barra no responde al toque (máx. 8 %)`);
    // Un toque en el borde de abajo de la barra (donde cae el pulgar) abre Deudas.
    const nav = await centro(p, ".s-flows-bottom");
    const deudas = await pestana(p, "Deudas");
    await p.touchscreen.tap(deudas.x, nav.bottom - 3);
    await llega(p, deudas.href, `${width}px: un toque en el borde de abajo de la barra no abrió Deudas`);
    await cx.close();
  }

  // 2. Cambia al apoyar el dedo, y al soltar no navega otra vez.
  {
    const { cx, p, cdp } = await abrir(390);
    const largo0 = await p.evaluate(() => history.length);
    const metas = await pestana(p, "Metas");
    await tocar(cdp, "touchStart", metas.x, metas.y);
    await llega(p, metas.href, "La barra esperó a que se soltara el dedo para cambiar de pestaña");
    await p.waitForTimeout(150);
    await tocar(cdp, "touchEnd");
    await p.waitForTimeout(400);
    assert.equal(await p.evaluate(() => location.hash), metas.href);
    assert.equal(await p.evaluate(() => history.length), largo0 + 1, "un toque = una entrada en el historial");
    assert.equal(await p.$eval(".s-flows-bottom a[aria-current='page']", (a) => a.textContent.trim()), "Metas");
    // La marca no se queda a mitad de camino.
    await p.waitForFunction(() => !document.querySelector(".s-flows-bottom").dataset.gota, null, { timeout: 2500 });

    // Un toque que se arrastra fuera de la barra igual cambió al apoyar; no deja nada colgado.
    const hoy = await pestana(p, "Hoy");
    await tocar(cdp, "touchStart", hoy.x, hoy.y);
    await tocar(cdp, "touchMove", hoy.x, hoy.y - 200);
    await tocar(cdp, "touchEnd");
    await llega(p, hoy.href);
    await cx.close();
  }

  // 3. Con ratón sigue siendo un clic normal.
  {
    const cx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", timezoneId: "America/New_York" });
    await cx.route("**/*", (r) => (r.request().url().startsWith(base) ? r.continue() : r.abort()));
    const p = await cx.newPage();
    await p.addInitScript((m) => localStorage.setItem("panel-financiero-model-v1", JSON.stringify(m)), model);
    await p.goto(`${base}#/hoy`);
    await p.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor();
    const deudas = await pestana(p, "Deudas");
    await p.mouse.move(deudas.x, deudas.y);
    await p.mouse.down();
    await p.waitForTimeout(150);
    assert.ok((await p.evaluate(() => location.hash)).startsWith("#/hoy"), "con ratón no cambia antes del clic");
    await p.mouse.up();
    await llega(p, deudas.href);
    await cx.close();
  }
  console.log("barra de abajo: toque corto, toda la altura, una sola navegación ✓");
} finally {
  await browser.close();
}
