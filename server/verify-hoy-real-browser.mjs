/**
 * El panel con la fecha de hoy de verdad, sin reloj falso.
 *
 * verify-dia-a-dia-browser.mjs recorre tres días fijos de diciembre. Esta mira
 * lo que esa no puede: que el panel abra y cuadre en la fecha en que corre
 * (fin de mes, cambio de año, un domingo) y, con PANEL_URL, en la página que
 * está publicada. La corre la prueba diaria (.github/workflows/uso-diario.yml)
 * y también `verify`.
 *
 * La publicada pide cuenta: ahí solo se mira que abra, que pida entrar y que
 * no haya errores. Nunca se entra con la cuenta de Axcel.
 *
 * Recorrido en un teléfono de 390 px (build de main): Hoy › «Para gastar» con cifra, un gasto
 * de $12.34 con el + que baja las tres cifras exactamente $12.34, Patrimonio ›
 * Cuentas y Pasivos, sin errores de JavaScript ni de consola.
 *
 * Hogar inventado. Nada sale a otro sitio: lo que no es la propia página se
 * corta, así que nunca toca un Supabase.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { waitForPageState } from "./browserWait.mjs";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const KEY = "panel-financiero-model-v1";
const BASE = process.env.PANEL_URL || "http://127.0.0.1:4173/panel-financiero/";
const ORIGEN = new URL(BASE).origin;
const ZONA = "America/New_York";
const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

// La fecha de hoy en la zona de Axcel, no en la del runner.
const HOY = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const [ANIO, MES] = HOY.split("-").map(Number);
const ETIQUETA = `${MESES[MES - 1]} ${ANIO}`;

function hogar() {
  const model = seedToModel(initialData(new Date(ANIO, MES - 1, Number(HOY.slice(8)))));
  model.months = [{ id: 1, year: ANIO, month: MES, kind: "plan", label: ETIQUETA, sortOrder: 1 }];
  model.settings.monthChoice = ETIQUETA;
  model.settings.paycheck = { net: 900, hourlyNet: 0, essentials: 120, weekly: 200, floor: 100 };
  model.accounts = [
    { id: 1, kind: "banco", name: "Banco Demo", openingBalance: 2400, sortOrder: 1 },
    { id: 2, kind: "efectivo", name: "Efectivo Demo", openingBalance: 60, sortOrder: 2 },
  ];
  model.budgetLines = [{ id: 1, group: "variable", name: "Comida", monthlyAmount: 600, dueDay: null, week: null, sortOrder: 1 }];
  model.categories = [{ id: 1, name: "Comida", group: "variable", sortOrder: 1 }];
  model.txns = [{ id: 1, monthId: 1, week: 1, date: HOY, section: "variable", name: "Comida", amount: 8.5, accountId: 1, time: null, mood: null, transferGroupId: null, transferLeg: null, sortOrder: 1 }];
  model.plans = [];
  model.debts = [{
    id: 1, name: "Tarjeta Demo", debtType: null, originalBalance: null, currentBalance: 1200, apr: 0.24, minPayment: 40,
    dueDay: 25, status: null, notes: null, inCollection: null, collector: null, collectionDate: null, settlementOffer: null,
    settlementDeadline: null, decision: null, overdueOverride: null, overdueMonths: null, plan: null, sourceRow: null, sortOrder: 1,
  }];
  return model;
}

const centavos = (texto) => {
  const limpio = texto.replace(/[\u2060\s,$]/g, "").replace("−", "-");
  assert.match(limpio, /^-?\d+\.\d{2}$/, `importe legible: ${texto}`);
  return Math.round(Number(limpio) * 100);
};

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
await mkdir("qa-screenshots", { recursive: true });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce",
  timezoneId: ZONA, serviceWorkers: "block",
});
const cortadas = [];
await context.route("**/*", (route) => {
  const url = route.request().url();
  if (url.startsWith(ORIGEN + "/") || url.startsWith("data:") || url.startsWith("blob:")) return route.continue();
  cortadas.push(url);
  return route.abort();
});
await context.addInitScript(({ KEY, model }) => {
  if (localStorage.getItem(KEY)) return;
  localStorage.setItem(KEY, JSON.stringify(model));
  localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ full: "actual", daily: "actual" }));
}, { KEY, model: hogar() });

const page = await context.newPage();
page.setDefaultTimeout(15000);
const errores = [];
page.on("pageerror", (error) => errores.push(`JavaScript: ${error}`));
page.on("console", (msg) => {
  if (msg.type() !== "error") return;
  // Un recurso de otro sitio que cortamos aquí no es un fallo del panel.
  if (cortadas.includes(msg.location()?.url)) return;
  errores.push(`consola: ${msg.text()}`);
});
const paso = async (nombre, fn) => {
  try { await fn(); } catch (error) {
    await page.screenshot({ path: `qa-screenshots/hoy-real-${nombre}.png`, fullPage: true }).catch(() => {});
    // Lo que se veía, en el log: las capturas del artefacto piden sesión en GitHub.
    const visto = await page.evaluate(() => `${location.href} · ${document.title} · ${document.body?.innerText.replace(/\s+/g, " ").slice(0, 700)}`).catch((e) => String(e));
    console.log(`  en pantalla: ${visto}`);
    if (errores.length) console.log(`  errores: ${errores.join(" | ").slice(0, 900)}`);
    if (cortadas.length) console.log(`  cortadas: ${[...new Set(cortadas)].slice(0, 8).join(" | ")}`);
    throw new Error(`${HOY} · ${nombre}: ${error.message}`, { cause: error });
  }
  console.log(`ok ${nombre}`);
};
const cifras = async () => (await page.locator(".disp [data-disp]").allInnerTexts()).map(centavos);

try {
  if (process.env.PANEL_URL) {
    // La página publicada pide cuenta, y esta prueba nunca entra con la de Axcel:
    // revisa que abra, que pida entrar y que no tenga errores. El recorrido
    // completo corre contra la build de main, que guarda en este navegador.
    await paso("publicada-abre", async () => {
      await page.goto(`${BASE}#/hoy`);
      await page.getByText("Entra a tu cuenta", { exact: true }).or(page.locator(".disp")).first().waitFor();
    });
    assert.deepEqual(errores, [], `${HOY}: la página publicada abre sin errores de JavaScript ni de consola`);
    console.log(`PASS hoy-real publicada ${HOY} en ${BASE}`);
    process.exit(0);
  }
  let antes;
  await paso("hoy-abre", async () => {
    await page.goto(`${BASE}#/hoy`);
    const card = page.locator(".disp");
    await card.waitFor();
    assert.notEqual((await card.locator(".disp-tag").innerText()).trim(), "Faltan datos", "«Para gastar» tiene cifra");
    antes = await cifras();
    assert.equal(antes.length, 3, "hoy, semana y mes");
    assert.ok(antes[0] <= antes[1] && antes[1] <= antes[2], `hoy ≤ semana ≤ mes: ${antes.join(" · ")}`);
  });

  await paso("gasto-rapido", async () => {
    await page.locator(".s-bottom-add").click();
    const hoja = page.getByRole("dialog", { name: "Gasto rápido" });
    await hoja.waitFor();
    for (const tecla of "12.34") await hoja.locator(".s-keypad").getByRole("button", { name: tecla === "." ? "Punto decimal" : tecla, exact: true }).click();
    await hoja.getByRole("group", { name: "Categoría" }).getByRole("button", { name: "Comida", exact: true }).click();
    await hoja.getByRole("combobox", { name: "Cuenta", exact: true }).selectOption("1");
    await hoja.getByRole("button", { name: /^Guardar gasto/ }).click();
    await hoja.waitFor({ state: "detached" });
    await waitForPageState(page, (key) => JSON.parse(localStorage.getItem(key)).txns.length === 2, KEY, 10000);
    const ultimo = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).txns.at(-1), KEY);
    assert.deepEqual([Math.round(ultimo.amount * 100), ultimo.date, ultimo.accountId], [1234, HOY, 1], "se guardó $12.34 hoy en Banco Demo");
  });

  await paso("para-gastar-cuadra", async () => {
    await page.reload();
    await page.locator(".disp").waitFor();
    const despues = await cifras();
    assert.deepEqual(antes.map((c, i) => c - despues[i]), [1234, 1234, 1234], `cada cifra baja $12.34: antes ${antes.join(" · ")}, después ${despues.join(" · ")}`);
  });

  await paso("cuentas", async () => {
    await page.goto(`${BASE}#/patrimonio`);
    await page.getByRole("textbox", { name: "Nombre de Banco Demo" }).waitFor();
    // 2,400 + 60 − 8.50 − 12.34: el gasto de arriba también baja el saldo aquí.
    await page.getByText("$2,439.16", { exact: true }).first().waitFor();
    await page.screenshot({ path: "qa-screenshots/hoy-real-cuentas.png" });
  });

  await paso("pasivos", async () => {
    await page.goto(`${BASE}#/plan/pasivos`);
    await page.getByText("Tarjeta Demo", { exact: true }).or(page.getByRole("textbox", { name: "Nombre de Tarjeta Demo" })).first().waitFor();
    await page.screenshot({ path: "qa-screenshots/hoy-real-pasivos.png" });
  });

  assert.deepEqual(errores, [], `${HOY}: sin errores de JavaScript ni de consola`);
  if (cortadas.length) console.log(`cortadas (no son fallos): ${[...new Set(cortadas.map((u) => new URL(u).host))].join(", ")}`);
  console.log(`PASS hoy-real ${HOY} en ${BASE}`);
} finally {
  await browser.close();
}
