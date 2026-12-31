/**
 * Gasto rápido: pagar un fijo ya apartado no sale como «Hoy no cabe sin pasarte».
 *
 * Antes, al anotar $120 de Vivienda (categoría fija, con $300 de plan) desde
 * la hoja de Gasto rápido, el veredicto en vivo lo contaba contra el ritmo de
 * gasto variable: «Hoy no cabe sin pasarte · faltan $120 hoy», «Mes 140 %».
 * Hoy dice que ese ritmo cuenta solo el gasto variable porque renta, deuda y
 * ahorro ya están apartados, y el movimiento se guarda como fijo. El veredicto
 * debe seguir saliendo para un gasto variable (Alimentos) y no para el fijo.
 * Datos inventados, build de Pages, 320 y 390 px.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium as chromiumEngine, webkit as webkitEngine } from "playwright";
// Solo en la rama de revisión de iPhone: PF_BROWSER=webkit corre la misma prueba con el motor de Safari.
const chromium = process.env.PF_BROWSER === "webkit" ? webkitEngine : chromiumEngine;
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const KEY = "panel-financiero-model-v1";
const ORIGIN = process.env.TRACE_PREVIEW_ORIGIN || "http://127.0.0.1:4173";
const BASE = ORIGIN + "/panel-financiero/#";
const HOY = "2026-12-16T12:00:00-05:00";

function hogar() {
  const model = seedToModel(initialData(new Date(2026, 11, 16)));
  model.months = [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic 2026", sortOrder: 1 }];
  model.settings.monthChoice = "Dic 2026";
  model.settings.paycheck = { net: 800, hourlyNet: 0, essentials: 0, weekly: 0, floor: 0 };
  model.accounts = [{ id: 1, kind: "banco", name: "Banco Demo", openingBalance: 0, sortOrder: 1 }];
  model.budgetLines = [
    { id: 1, group: "fijo", name: "Vivienda", monthlyAmount: 300, dueDay: 17, week: null, sortOrder: 1 },
    { id: 2, group: "variable", name: "Alimentos", monthlyAmount: 400, dueDay: null, week: null, sortOrder: 2 },
  ];
  model.debts = []; model.debtPayments = []; model.plans = [];
  model.txns = [{ id: 1, monthId: 1, week: 3, date: "2026-12-15", section: "ingreso", name: "Paycheck", amount: 800, accountId: 1, time: null, mood: null, transferGroupId: null, transferLeg: null, sortOrder: 1 }];
  return model;
}

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
const checks = [];
try {
  for (const width of [320, 390]) {
    const cx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce", timezoneId: "America/New_York", hasTouch: true, isMobile: true });
    await cx.route("**/*", (r) => (r.request().url().startsWith(ORIGIN + "/") ? r.continue() : r.abort()));
    const p = await cx.newPage();
    const errores = [];
    p.on("pageerror", (e) => errores.push(String(e)));
    p.setDefaultTimeout(10000);
    await p.clock.install({ time: new Date(HOY) });
    await p.addInitScript(({ KEY, model }) => { if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(model)); }, { KEY, model: hogar() });
    await p.goto(BASE + "/hoy");
    await p.locator(".disp").waitFor();
    await p.locator(".s-bottom-add").click();
    const hoja = p.getByRole("dialog", { name: "Gasto rápido" });
    await hoja.waitFor();
    for (const tecla of ["1", "2", "0"]) await hoja.locator(".s-keypad").getByRole("button", { name: tecla, exact: true }).click();
    const categorias = hoja.getByRole("group", { name: "Categoría" });
    const veredicto = hoja.locator(".s-veredicto");

    // Variable: el veredicto sale (y dice que hoy no cabe: 25 por día).
    await categorias.getByRole("button", { name: "Alimentos", exact: true }).click();
    await veredicto.waitFor();
    assert.match(await veredicto.innerText(), /no cabe/, `${width}: Alimentos sí se mide contra el ritmo`);

    // Fijo ya apartado: sin veredicto de ritmo.
    await categorias.getByRole("button", { name: "Vivienda", exact: true }).click();
    await veredicto.waitFor({ state: "detached" });
    assert.doesNotMatch(await hoja.innerText(), /no cabe|faltan \$120 hoy|140\s?%/, `${width}: pagar Vivienda no se cuenta como gasto variable`);

    // Se guarda como fijo, igual que antes.
    await hoja.getByRole("combobox", { name: "Cuenta", exact: true }).selectOption({ label: "Banco Demo · Banco" });
    await hoja.locator("form > .s-primary").click();
    await hoja.waitFor({ state: "detached" });
    const fijos = (JSON.parse(await p.evaluate((k) => localStorage.getItem(k), KEY)).txns).filter((t) => t.section === "fijo");
    assert.deepEqual(fijos.map((t) => [t.name, t.amount, t.accountId]), [["Vivienda", 120, 1]], `${width}: se guarda un fijo de $120`);
    assert.deepEqual(errores, [], `${width}: sin errores de página`);
    await cx.close();
    checks.push(`PASS gasto rápido de un fijo sin veredicto de ritmo ${width}px`);
  }
} finally {
  await browser.close();
}
for (const line of checks) console.log(line);
