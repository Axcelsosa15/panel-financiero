/**
 * Caso de $800 de punta a punta, en la build de Pages y con datos inventados.
 *
 * Pregunta del producto: «¿Cuánto puedo gastar esta semana después de cubrir mis
 * obligaciones y de dónde sale esa cifra?». Este recorrido fija la respuesta
 * mientras se paga una obligación en dos partes, desde el teléfono:
 *
 *   Saldo inicial $0 · cheque depositado $800 · Vivienda (fijo) $300 vence esta semana.
 *   1. Sin más movimientos: libre esta semana $500.
 *   2. Pago de $120 desde el Banco (Gasto rápido): saldo $680,
 *      faltan $180, libre $500. Recargar no cambia nada.
 *   3. «Marcar pagado» los $180 en Pagos fijos (doble toque): saldo $500,
 *      faltan $0, libre $500. Recargar no cambia nada.
 *
 * En 320, 390, 430, 768 y 1440 px, y con una segunda pestaña abierta en Pagos
 * fijos durante el primer pago.
 * Cada paso compara con la cuenta hecha aquí en centavos y cuenta los
 * movimientos guardados: un doble toque o una recarga no deben duplicar nada.
 * CAPTURAS=carpeta guarda imágenes de cada paso.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium as chromiumEngine, webkit as webkitEngine } from "playwright";
// Solo en la rama de revisión de iPhone: PF_BROWSER=webkit corre la misma prueba con el motor de Safari.
const chromium = process.env.PF_BROWSER === "webkit" ? webkitEngine : chromiumEngine;
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const KEY = "panel-financiero-model-v1";
const ORIGIN = process.env.TRACE_PREVIEW_ORIGIN || "http://127.0.0.1:4173";
const BASE = ORIGIN + "/panel-financiero/#";
const HOY = "2026-12-16T12:00:00-05:00"; // miércoles; cobro sugerido el viernes 18
const CAPTURAS = process.env.CAPTURAS || "";
if (CAPTURAS) mkdirSync(CAPTURAS, { recursive: true });

const centavos = (texto) => {
  const m = String(texto).replace(/[\u2060\s]/g, "").match(/([−-])?\$([\d,]+)(?:\.(\d{2}))?/);
  assert.ok(m, `sin importe en «${texto}»`);
  return (m[1] ? -1 : 1) * (Number(m[2].replace(/,/g, "")) * 100 + Number(m[3] || 0));
};

function hogar() {
  const model = seedToModel(initialData(new Date(2026, 11, 16)));
  model.months = [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic 2026", sortOrder: 1 }];
  model.settings.monthChoice = "Dic 2026";
  // Sin gastos hasta cobrar, sin gasto semanal ni saldo protegido: solo la obligación.
  model.settings.paycheck = { net: 800, hourlyNet: 0, essentials: 0, weekly: 0, floor: 0 };
  model.accounts = [{ id: 1, kind: "banco", name: "Banco Demo", openingBalance: 0, sortOrder: 1 }];
  model.budgetLines = [{ id: 1, group: "fijo", name: "Vivienda", monthlyAmount: 300, dueDay: 17, week: null, sortOrder: 1 }];
  model.debts = []; model.debtPayments = []; model.plans = [];
  model.txns = [{ id: 1, monthId: 1, week: 3, date: "2026-12-15", section: "ingreso", name: "Paycheck", amount: 800, accountId: 1, time: null, mood: null, transferGroupId: null, transferLeg: null, sortOrder: 1 }];
  return model;
}

/** Libre = saldo − lo que falta de la obligación (sin gastos, protegido ni pagos después del cobro). */
function esperado(pagos) {
  const saldo = 800_00 - pagos.reduce((s, x) => s + x, 0);
  const falta = Math.max(0, 300_00 - pagos.reduce((s, x) => s + x, 0));
  return { saldo, falta, libre: saldo - falta };
}

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
const checks = [];
async function check(nombre, fn) {
  try { await fn(); checks.push(`PASS ${nombre}`); } catch (error) { checks.push(`FAIL ${nombre}: ${error.stack}`); process.exitCode = 1; }
}

async function abrir(width) {
  const cx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce", timezoneId: "America/New_York", hasTouch: width < 600 });
  await cx.route("**/*", (r) => (r.request().url().startsWith(ORIGIN + "/") ? r.continue() : r.abort()));
  const p = await cx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e)));
  p.setDefaultTimeout(10000);
  await p.clock.install({ time: new Date(HOY) });
  await p.addInitScript(({ KEY, model }) => { if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(model)); }, { KEY, model: hogar() });
  return { cx, p, errores };
}
const modelo = async (p) => JSON.parse(await p.evaluate((k) => localStorage.getItem(k), KEY));
const pagosGuardados = async (p) => (await modelo(p)).txns.filter((t) => t.section === "fijo").map((t) => ({ amount: t.amount, accountId: t.accountId, name: t.name }));

async function leerHoy(p, etiqueta) {
  await p.goto(BASE + "/hoy");
  const card = p.locator(".disp");
  // Diagnóstico temporal (rama de revisión de iPhone): qué hay en pantalla si falta la tarjeta.
  await card.waitFor().catch(async (error) => {
    console.log("DIAG800", p.url(), (await p.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 500));
    throw error;
  });
  const semana = centavos(await card.locator('[data-disp="semana"]').innerText());
  await card.locator('.disp-cifra-boton:has([data-disp="semana"])').click();
  const detalle = await card.innerText();
  if (CAPTURAS) await p.screenshot({ path: `${CAPTURAS}/${etiqueta}.png`, fullPage: false });
  return { semana, detalle };
}

async function leerPagosFijos(p) {
  await p.goto(BASE + "/plan/pagos-fijos");
  const fila = p.locator(".s-pagos-fijos").getByText("Vivienda", { exact: true }).first();
  await fila.waitFor();
  return p.locator(".s-pagos-fijos").innerText();
}

/** Detalle de «Esta semana»: saldo y compromisos tal como los enseña la tarjeta. */
function cuadraDetalle(detalle, { saldo, falta }) {
  const importes = [...detalle.matchAll(/[−-]?\u2060?\$[\d,]+\.\d{2}/g)].map((m) => Math.abs(centavos(m[0])));
  assert.ok(importes.includes(saldo), `el detalle enseña el saldo ${saldo / 100}: ${detalle}`);
  if (falta) assert.ok(importes.includes(falta), `el detalle enseña lo que falta ${falta / 100}: ${detalle}`);
}

for (const width of [390, 320, 430, 768, 1440]) {
  await check(`caso $800 de punta a punta en ${width}px`, async () => {
    const { cx, p, errores } = await abrir(width);
    try {
      // 1 · Sin movimientos extra.
      let e = esperado([]);
      let hoy = await leerHoy(p, `${width}-1-inicio`);
      assert.equal(hoy.semana, e.libre, "libre al empezar: $500");
      assert.equal(e.libre, 500_00);
      cuadraDetalle(hoy.detalle, e);

      // 2 · Pago de $120 con Gasto rápido, con doble toque en Guardar.
      await p.reload();
      await p.locator(".disp").waitFor();
      await p.locator(width < 600 ? ".s-bottom-add" : ".s-quick-btn").click();
      const hoja = p.getByRole("dialog", { name: "Gasto rápido" });
      await hoja.waitFor();
      const teclado = hoja.locator(".s-keypad");
      if (await teclado.isVisible()) for (const tecla of ["1", "2", "0"]) await teclado.getByRole("button", { name: tecla, exact: true }).click();
      else await hoja.locator("#s-quick-amount").fill("120");
      await hoja.getByRole("group", { name: "Categoría" }).getByRole("button", { name: "Vivienda", exact: true }).click();
      const cuenta = hoja.getByRole("combobox", { name: "Cuenta", exact: true });
      if (await cuenta.count()) await cuenta.selectOption({ label: "Banco Demo · Banco" });
      else await hoja.getByRole("button", { name: /Banco Demo/ }).click();
      const guardar = hoja.locator("form > .s-primary");
      await guardar.click();
      await hoja.waitFor({ state: "detached", timeout: 4000 }).catch(async (error) => {
        console.log("Hoja sin cerrar:", await hoja.innerText().catch(() => ""));
        throw error;
      });
      assert.deepEqual(await pagosGuardados(p), [{ amount: 120, accountId: 1, name: "Vivienda" }], "un solo pago de $120");

      e = esperado([120_00]);
      hoy = await leerHoy(p, `${width}-2-pago-120`);
      assert.equal(hoy.semana, e.libre, "tras $120: libre $500");
      cuadraDetalle(hoy.detalle, e);
      let pf = await leerPagosFijos(p);
      assert.match(pf, /faltan \$180/, "Pagos fijos: faltan $180");

      // Recargar: mismas cifras y mismo número de movimientos.
      await p.reload();
      hoy = await leerHoy(p, `${width}-3-recarga`);
      assert.equal(hoy.semana, e.libre, "tras recargar: libre $500");
      cuadraDetalle(hoy.detalle, e);
      assert.equal((await pagosGuardados(p)).length, 1, "recargar no duplica");

      // 3 · «Marcar pagado» lo que falta, con doble toque en Confirmar.
      pf = await leerPagosFijos(p);
      await p.locator(".s-pagos-fijos .s-pf-pay").first().click();
      const confirmar = p.getByRole("form", { name: "Pago de Vivienda" });
      await confirmar.waitFor();
      assert.equal(await confirmar.getByRole("combobox").inputValue(), "1", "sale de la cuenta del último pago");
      await confirmar.getByRole("button", { name: /^Confirmar \$180/ }).dblclick();
      await confirmar.waitFor({ state: "detached" });
      const pagos = await pagosGuardados(p);
      assert.deepEqual(pagos.map((x) => x.amount).sort((a, b) => a - b), [120, 180], "un solo pago de $180 aunque se toque dos veces");
      assert.ok(pagos.every((x) => x.accountId === 1), "los dos pagos salen del banco");

      e = esperado([120_00, 180_00]);
      assert.deepEqual(e, { saldo: 500_00, falta: 0, libre: 500_00 });
      pf = await leerPagosFijos(p);
      assert.doesNotMatch(pf, /faltan \$/, "Pagos fijos: no falta nada");
      assert.match(pf, /Pagado|pagado/, "Pagos fijos: Vivienda pagada");
      await p.reload();
      hoy = await leerHoy(p, `${width}-4-pagado`);
      assert.equal(hoy.semana, e.libre, "pagado todo: libre $500");
      cuadraDetalle(hoy.detalle, e);
      assert.equal((await pagosGuardados(p)).length, 2, "recargar no duplica");
      assert.deepEqual(errores, [], "sin errores de página");
    } finally {
      await cx.close();
    }
  });
}

// Dos pestañas: la de Pagos fijos estaba abierta antes del pago de $120 hecho
// en la otra. Al volver, debe ofrecer solo los $180 que faltan, no $300.
await check("caso $800 con dos pestañas abiertas (390px)", async () => {
  const cx = await browser.newContext({ viewport: { width: 390, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce", timezoneId: "America/New_York", hasTouch: true });
  await cx.route("**/*", (r) => (r.request().url().startsWith(ORIGIN + "/") ? r.continue() : r.abort()));
  await cx.addInitScript(({ KEY, model }) => { if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(model)); }, { KEY, model: hogar() });
  try {
    const a = await cx.newPage(), b = await cx.newPage();
    const errores = [];
    for (const p of [a, b]) { p.setDefaultTimeout(10000); p.on("pageerror", (e) => errores.push(String(e))); await p.clock.install({ time: new Date(HOY) }); }
    await leerPagosFijos(b);
    await a.goto(BASE + "/hoy");
    await a.locator(".disp").waitFor();
    await a.locator(".s-bottom-add").click();
    const hoja = a.getByRole("dialog", { name: "Gasto rápido" });
    await hoja.waitFor();
    for (const tecla of ["1", "2", "0"]) await hoja.locator(".s-keypad").getByRole("button", { name: tecla, exact: true }).click();
    await hoja.getByRole("group", { name: "Categoría" }).getByRole("button", { name: "Vivienda", exact: true }).click();
    await hoja.getByRole("combobox", { name: "Cuenta", exact: true }).selectOption({ label: "Banco Demo · Banco" });
    await hoja.locator("form > .s-primary").click();
    await hoja.waitFor({ state: "detached" });
    // La otra pestaña se entera sola, sin recargar.
    const boton = b.locator(".s-pagos-fijos .s-pf-pay").first();
    await b.waitForFunction((el) => /\$180/.test(el.getAttribute("aria-label") || ""), await boton.elementHandle(), { timeout: 10000 });
    await boton.click();
    const confirmar = b.getByRole("form", { name: "Pago de Vivienda" });
    await confirmar.getByRole("button", { name: /^Confirmar \$180/ }).click();
    await confirmar.waitFor({ state: "detached" });
    assert.deepEqual((await pagosGuardados(b)).map((x) => x.amount).sort((x, y) => x - y), [120, 180], "dos pagos, $120 y $180: ni $300 ni repetidos");
    const hoy = await leerHoy(a, "dos-pestanas");
    assert.equal(hoy.semana, 500_00, "libre $500 con todo pagado");
    cuadraDetalle(hoy.detalle, esperado([120_00, 180_00]));
    assert.deepEqual(errores, [], "sin errores de página");
  } finally {
    await cx.close();
  }
});

await browser.close();
for (const line of checks) console.log(line);
if (process.exitCode) console.error("FAIL caso $800");
