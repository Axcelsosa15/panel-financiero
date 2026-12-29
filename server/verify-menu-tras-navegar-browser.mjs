/**
 * Un menú «⋯» abierto justo al llegar a una página no se cierra solo.
 *
 * Al cambiar de ruta, App.jsx lleva el foco al título en el siguiente cuadro.
 * En un equipo lento ese cuadro llega después del toque: el foco salía del menú
 * y NoticeControls lo tomaba como un toque afuera. Aquí ese cuadro se retrasa a
 * propósito para que el orden sea siempre el malo (sin el arreglo fallaba más o menos 1 de cada 12 veces).
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const root = process.env.BASE_URL || "http://127.0.0.1:4173/panel-financiero/";
const key = "panel-financiero-model-v1";
const today = new Date("2026-12-16T12:00:00-05:00");
const model = seedToModel(initialData(today));
model.settings.paycheck = { net: 500, hourlyNet: 0, essentials: 100, weekly: 100, floor: 50 };
model.accounts = [{ id: 1, name: "Banco QA", kind: "banco", openingBalance: 500, sortOrder: 1 }];
model.plans = [{ id: 1, name: "Reparación QA", section: "variable", amount: 300, saved: 0, dueDate: "2026-12-17", accountId: 1, sortOrder: 1 }];

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
try {
  for (const [tocarMenu,height] of [[true,844],[true,550],[false,844]]) {
    const context = await browser.newContext({ viewport: { width: 390, height }, isMobile: true, hasTouch: true, reducedMotion: "reduce", serviceWorkers: "block", timezoneId: "America/New_York" });
    await context.addInitScript(({ key, model }) => {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, JSON.stringify(model));
      localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ full: "patrimonial", daily: "v3" }));
    }, { key, model });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    await page.clock.setFixedTime(today);
    await page.goto(`${root}#/hoy`);
    const link = page.locator(".s-v3-paycheck").getByRole("link", { name: "Ver el plan del cheque →" });
    await link.waitFor();

    // Desde aquí los cuadros se guardan y solo corren cuando la prueba lo dice.
    await page.evaluate(() => {
      const original = window.requestAnimationFrame;
      const queue = new Map();
      let next = -1;
      const cancel = window.cancelAnimationFrame;
      window.requestAnimationFrame = (fn) => { const id = next--; queue.set(id, fn); return id; };
      window.cancelAnimationFrame = (id) => { if (!queue.delete(id)) cancel.call(window, id); };
      window.qaSoltarCuadros = () => {
        window.requestAnimationFrame = original;
        const count = queue.size;
        for (const fn of [...queue.values()]) fn(performance.now());
        queue.clear();
        return count;
      };
    });
    await link.evaluate((node) => node.click());
    const trigger = page.locator('[aria-label="Previstos pendientes hasta el cobro"] .pf-notice-trigger');
    await page.locator(".s-cheque-hero").waitFor();
    await trigger.waitFor();
    // Clic por DOM: Playwright espera cuadros para pulsar y aquí están detenidos.
    if (tocarMenu) {
      // A real person must bring the control into view before tapping it.
      // DOM click alone can target a control below the viewport, and the
      // menu correctly dismisses an offscreen anchor. Model that scroll
      // without releasing the deliberately held navigation-focus frames.
      await trigger.evaluate(node => node.scrollIntoView({block:"center",behavior:"instant"}));
      assert.ok(await trigger.evaluate(node => {
        const r=node.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
        return r.top>=0 && r.bottom<=innerHeight+1 && Boolean(hit&&node.contains(hit));
      }),"the notice trigger is visible and not behind fixed controls");
      await trigger.evaluate((node) => node.click());
    }
    const menu = page.getByRole("menu");
    if (tocarMenu) await menu.waitFor();
    assert.ok(await page.evaluate(() => window.qaSoltarCuadros()) > 0, "había un cuadro de foco pendiente");
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

    if (tocarMenu) {
      assert.equal(await menu.count(), 1, "el menú sigue abierto después de que llega el foco de la página");
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("role")), "menuitem", "el foco sigue dentro del menú");
    } else {
      // Sin menú, la página nueva sigue recibiendo el foco (teclado y VoiceOver).
      assert.match(await page.evaluate(() => document.activeElement?.tagName || ""), /^(H1|H2|MAIN)$/, "sin menú, el foco va al título");
    }
    assert.deepEqual(errors, []);
    await context.close();
    console.log(`PASS ${tocarMenu ? "menú abierto al llegar: no se cierra" : "sin menú: el foco va al título"} ${height}px`);
  }
} finally {
  await browser.close();
}
