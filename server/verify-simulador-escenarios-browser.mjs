/**
 * Escenarios lado a lado del Simulador, en el panel completo (1280) y en el
 * modo diario V3 (320): se ven, se guardan en el aparato, «Probar en el plan»
 * solo llena el escenario de arriba y nada cambia el plan real ni los datos.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { simulate } from "./finance.js";
import { cuenta } from "../src/format.js";

const root = "http://127.0.0.1:4173/panel-financiero/";
const key = "panel-financiero-model-v1";
const now = new Date("2026-12-22T12:00:00-05:00");
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
try {
  for (const [full, daily, width, height, route] of [["actual", "actual", 1280, 900, "/simulador"], ["patrimonial", "v3", 320, 640, "/plan/simulador"]]) {
    const m = seedToModel(initialData(now));
    m.settings.strategy = "Avalancha";
    m.settings.extraPayment = 25;
    m.settings.paycheck = { net: 700, hourlyNet: 0, essentials: 120, weekly: 250, floor: 100 };
    m.accounts = [{ id: 1, kind: "banco", name: "Banco QA", openingBalance: 2500, sortOrder: 1 }];
    m.debts = [
      { id: 1, name: "Tarjeta QA", currentBalance: 1600, originalBalance: 2000, apr: 0.24, minPayment: 50, dueDay: 15, sortOrder: 1 },
      { id: 2, name: "Préstamo QA", currentBalance: 700, originalBalance: 1000, apr: 0.08, minPayment: 35, dueDay: 18, sortOrder: 2 },
    ];
    const cx = await browser.newContext({ viewport: { width, height }, isMobile: width < 700, hasTouch: width < 700, serviceWorkers: "block", reducedMotion: "reduce", timezoneId: "America/New_York" });
    await cx.route("**/*", (r) => (r.request().url().startsWith(root) ? r.continue() : r.abort()));
    const p = await cx.newPage();
    await p.clock.setFixedTime(now);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.addInitScript(({ key, m, full, daily }) => {
      if (!localStorage.getItem(key)) {
        localStorage.setItem(key, JSON.stringify(m));
        localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ full, daily }));
      }
      window.qaWrites = 0;
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { if (k === key) window.qaWrites++; return set.call(this, k, v); };
    }, { key, m, full, daily });
    await p.goto(root + "#" + route);
    const sim = p.locator(".simulador-tower");
    await sim.waitFor();
    const esc = sim.locator(".sim-esc");
    await esc.waitFor();
    const tarjetas = esc.locator(".sim-esc-card");
    const saved = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)).settings, key);
    const writes = () => p.evaluate(() => window.qaWrites);
    const baseline = await writes();
    const nombre = `${route} ${width}`;

    // Empieza con tu plan de hoy y el mismo con $100 más, con la deuda del mismo motor.
    assert.equal(await tarjetas.count(), 2, nombre);
    const start = new Date(2027, 0, 1);
    for (const [i, extra] of [[0, 25], [1, 125]]) {
      const run = simulate({ debts: m.debts, strategy: "Avalancha", extra, start });
      const texto = await tarjetas.nth(i).innerText();
      assert.ok(texto.includes(cuenta(run.months, "mes", "meses")), `${nombre} tarjeta ${i + 1}: meses del motor`);
      assert.match(await tarjetas.nth(i).locator("[data-esc-efectivo]").getAttribute("data-esc-efectivo"), /^(aguanta|falta)$/, `${nombre}: efectivo calculado`);
    }
    assert.match(await tarjetas.nth(1).innerText(), /antes que tu plan, ahorras/, nombre);

    // Un extra imposible deja la cuenta corta: lo dice con fecha.
    await tarjetas.nth(1).getByLabel("Extra al mes del escenario 2").fill("3000");
    await p.waitForFunction(() => document.querySelectorAll('[data-esc-efectivo="falta"]').length > 0);
    assert.match(await tarjetas.nth(1).innerText(), /Bajaría de lo protegido el \d+ [a-z]{3}/, nombre);

    // Agregar hasta 3; luego ya no se puede.
    await esc.getByRole("button", { name: "Agregar escenario" }).click();
    assert.equal(await tarjetas.count(), 3);
    assert.equal(await esc.getByRole("button", { name: "Agregar escenario" }).count(), 0);
    assert.match(await esc.innerText(), /Hasta 3 escenarios a la vez/);

    // Un extra mal escrito avisa en su tarjeta y no rompe las demás.
    await tarjetas.nth(2).getByLabel("Extra al mes del escenario 3").fill("abc");
    assert.equal(await tarjetas.nth(2).getByRole("alert").count(), 1);
    assert.ok(await tarjetas.nth(2).getByRole("button", { name: "Probar en el plan" }).isDisabled());
    await tarjetas.nth(2).getByLabel("Extra al mes del escenario 3").fill("400");

    assert.equal(await writes(), baseline, `${nombre}: editar escenarios no escribe tus datos`);
    // Se guardan en el aparato: al recargar siguen ahí.
    await p.reload();
    await esc.waitFor();
    assert.equal(await tarjetas.count(), 3, `${nombre}: siguen al recargar`);
    assert.equal(await tarjetas.nth(1).getByLabel("Extra al mes del escenario 2").inputValue(), "3000");

    // Probar en el plan solo llena el escenario de arriba; el plan real no cambia.
    // El contador de escrituras empieza otra vez al recargar.
    const trasRecargar = await writes();
    await tarjetas.nth(0).getByLabel("Estrategia del escenario 1").selectOption("Bola de nieve");
    await tarjetas.nth(0).getByRole("button", { name: "Probar en el plan" }).click();
    assert.equal(await sim.getByLabel("Pago extra mensual").inputValue(), "25");
    assert.equal(await sim.getByLabel("Estrategia", { exact: true }).inputValue(), "Bola de nieve");
    await sim.getByRole("region", { name: "Escenario sin guardar", exact: true }).waitFor();
    const s = await saved();
    assert.equal(s.extraPayment, 25);
    assert.equal(s.strategy, "Avalancha");
    assert.equal(await writes(), trasRecargar, `${nombre}: los escenarios no escriben tus datos`);

    // Quitar uno.
    await tarjetas.nth(2).getByRole("button", { name: "Quitar" }).click();
    assert.equal(await tarjetas.count(), 2);

    // Medidas: sin desbordar la pantalla, toques de 44 px.
    const medidas = await esc.evaluate((el) => ({
      desborda: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      bajos: [...el.querySelectorAll("button, input, select, a")].filter((n) => n.getBoundingClientRect().height < 44).map((n) => n.getAttribute("aria-label") || n.textContent),
      fuera: [...el.querySelectorAll(".sim-esc-card *")].filter((n) => { const c = n.closest(".sim-esc-card").getBoundingClientRect(); const b = n.getBoundingClientRect(); return b.width && (b.right > c.right + 1 || b.left < c.left - 1); }).map((n) => n.className || n.tagName),
    }));
    assert.ok(medidas.desborda <= 2, `${nombre}: no desborda (${medidas.desborda})`);
    assert.deepEqual(medidas.bajos, [], `${nombre}: toques de 44 px`);
    assert.deepEqual(medidas.fuera, [], `${nombre}: nada se sale de su tarjeta`);
    if (process.env.CAPTURAS) await esc.screenshot({ path: `${process.env.CAPTURAS}/simulador-escenarios-${width}.png` });
    assert.deepEqual(errors, []);
    await cx.close();
    console.log(`ok  escenarios lado a lado ${nombre}`);
  }
  console.log("PASS escenarios del simulador en el navegador");
} finally {
  await browser.close();
}
