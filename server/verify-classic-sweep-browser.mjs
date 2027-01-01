/**
 * Barrido del panel clásico: abre cada página, pulsa cada botón y revisa cada
 * enlace. Busca fallas que una prueba dirigida no ve:
 *  - errores de JavaScript al abrir o al pulsar algo,
 *  - avisos de error («No se pudo…») que salen solos al pulsar un botón,
 *  - enlaces internos que llevan a una página que no existe,
 *  - páginas que se salen de la pantalla en el teléfono.
 * Solo datos sintéticos. Los diálogos de confirmar se cancelan, así que nada se borra.
 */
import "./browserFailureAnnotation.mjs";
import { observeBootNetwork } from "./browserBootTrace.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { simpleRoute } from "../src/simple/routes.js";

const base = process.env.BASE_URL ? process.env.BASE_URL.replace(/#?$/, "#") : "http://127.0.0.1:4173/panel-financiero/#";
const raw = initialData();
const first = raw.months[0];
const date = `${first.year}-${String(first.month).padStart(2, "0")}-03`;
raw.debts.push({ name: "Deuda QA", currentBalance: 1500, originalBalance: 2000, apr: 0.16, minPayment: 80, dueDay: 16, sortOrder: 1 });
raw.transactions.push({ monthLabel: first.label, week: 1, section: "ingreso", name: "Salario QA", date, amount: 540, sortOrder: 1 });
raw.transactions.push({ monthLabel: first.label, week: 1, section: "variable", name: "Comida QA", date, amount: 25, sortOrder: 2 });
raw.budget.push({ group: "ingreso", name: "Salario QA", monthlyAmount: 2000, sortOrder: 1 });
raw.budget.push({ group: "fijo", name: "Renta QA", monthlyAmount: 600, dueDay: 5, sortOrder: 2 });
const model = seedToModel(raw);
model.accounts.push({ id: 101, name: "Banco QA", kind: "banco", openingBalance: 900, sortOrder: 1 });
const monthId = model.months[0].id;

const TODAS = [
  "/panorama", "/detalle", "/mes", `/mes/${monthId}`, `/mes/${monthId}/semana/1`, `/mes/${monthId}/dia/${date}`,
  "/presupuesto", "/presupuesto/2", "/proximos", "/mapa-financiero", "/mapa-bancario", "/anual", "/cheque", "/cuentas", "/deudas",
  "/balance", "/equity", "/prop-firms", "/etapas", "/simulador", "/categorias", "/ajustes", "/avisos", "/ayuda",
];
// CI lo corre en dos mitades que tardan lo mismo (SWEEP_PART=1 y =2): cada página
// arranca de cero, así que no dependen entre sí. Sin SWEEP_PART van todas.
const corte = TODAS.indexOf("/mapa-bancario");
assert.ok(corte > 0, "la página donde se parte el barrido ya no existe");
const MITADES = { "": TODAS, 1: TODAS.slice(0, corte), 2: TODAS.slice(corte) };
const ROUTES = MITADES[process.env.SWEEP_PART || ""];
assert.ok(ROUTES, `SWEEP_PART inválido: ${process.env.SWEEP_PART}`);
const CLASSIC = /^\/(panorama|etapas|balance|detalle|mes|cuentas|equity|inversiones|prop-firms|deudas|cheque|presupuesto|categorias|proximos|mapa-financiero|mapa-bancario|simulador|anual|ajustes|avisos|ayuda)(\/|$)/;
const known = (path) => Boolean(simpleRoute(path)) || CLASSIC.test(path);
/** Botones que sacan de la página o cierran la sesión: se revisan aparte. */
const SKIP = /cerrar sesión|salir|descargar|exportar|importar|imprimir/i;

const findings = [];
const note = (kind, route, detail) => findings.push(`${kind.padEnd(10)} ${route}  ${detail}`);

const fixtureResetPages = new WeakSet();
const bootTraces = new WeakMap();
let acceptedFixtureUnloads = 0;
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });

async function open(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  bootTraces.set(page,observeBootNetwork(page,new URL(base).origin));
  page.on("pageerror", (error) => errors.push(String(error).slice(0, 200)));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    // Un recurso externo que no carga (la fuente de Google Fonts) no es una
    // falla de la app: el navegador lo avisa por consola y el barrido lo
    // contaba como error en cada página, así que una red caída tumbaba el
    // check entero. Los errores de JavaScript (pageerror), los de consola de
    // la propia app y los HTTP >= 400 se siguen contando igual.
    const where = msg.location()?.url || "";
    if (/^https?:\/\//.test(where) && !where.startsWith("http://127.0.0.1")) return;
    errors.push(`console: ${msg.text().slice(0, 200)}`);
  });
  page.on("dialog", (dialog) => {
    // All in-app confirmations remain cancelled. Only the explicit synthetic
    // fixture reset may discard an unsaved draft when leaving the document.
    if (dialog.type() === "beforeunload" && fixtureResetPages.has(page)) {
      acceptedFixtureUnloads++;
      return dialog.accept().catch(() => {});
    }
    return dialog.dismiss().catch(() => {});
  });
  page.on("response", (res) => { if (res.status() >= 400) errors.push(`HTTP ${res.status()} ${res.url().slice(0, 160)}`); });
  await page.addInitScript(({ key, model }) => {
    if (!/^https?:$/.test(location.protocol)) return;
    if (!sessionStorage.getItem("qa-seeded")) {
      localStorage.clear();
      sessionStorage.setItem("qa-seeded", "1");
      localStorage.setItem(key, JSON.stringify(model));
    } else if (sessionStorage.getItem("qa-reset") === "1") {
      // Seed the new document, not the old one: its pending work may still save during unload.
      localStorage.setItem(key, JSON.stringify(model));
    }
    sessionStorage.removeItem("qa-reset");
  }, { key: "panel-financiero-model-v1", model });
  return { context, page, errors };
}

async function reset(page, route, errors) {
  const destination = base + route;
  try {
    if (!page.url().startsWith("http")) await page.goto(base + "/panorama");
    await page.evaluate(() => sessionStorage.setItem("qa-reset", "1"));
    fixtureResetPages.add(page);
    try {
      await page.goto("about:blank");
      assert.equal(page.url(), "about:blank", "the synthetic unload must finish before the next fixture");
    } finally { fixtureResetPages.delete(page); }
    bootTraces.get(page)?.clear();
    await page.goto(destination);
    assert.equal(page.url(), destination, "the intended route must actually load");
    await page.locator("main").first().waitFor();
    if (route === "/avisos") await page.getByRole("heading", { name: "Centro de avisos", exact: true }).waitFor();
    await page.waitForTimeout(150);
  } catch (error) {
    const body = await page.evaluate(() => document.body?.innerText.slice(0, 600) || "").catch(() => "");
    // El 25 dic 2026 /simulador salió vacía una vez en CI, sin errores, y no se
    // pudo repetir. Esto deja dicho si faltó un archivo, el service worker o React.
    const boot = await page.evaluate(() => ({
      readyState: document.readyState,
      serviceWorker: Boolean(navigator.serviceWorker?.controller),
      workerState: navigator.serviceWorker?.controller?.state||null,
      scripts: [...document.scripts].filter(s=>s.src).map(s=>({path:new URL(s.src).pathname,type:s.type||"classic"})),
      root: document.getElementById("root")?.innerHTML.slice(0, 300) ?? "sin #root",
      assets: performance.getEntriesByType("resource").map((r) => `${r.name.split("/").pop()} ${r.responseStatus} ${r.decodedBodySize}b ${Math.round(r.duration)}ms`),
    })).catch((reason) => String(reason));
    console.error("Arranque:", JSON.stringify(boot));
    console.error("Recursos del arranque:",JSON.stringify(bootTraces.get(page)?.snapshot()||[]));
    throw new Error(`fixture reset failed for ${route}; actual URL=${page.url()}; page errors=${JSON.stringify(errors)}; body=${body}`, { cause: error });
  }
}

async function errorBanner(page) {
  const banner = page.locator(".error[role=alert] .error-text, .load-failure");
  if (!(await banner.count())) return "";
  return (await banner.first().innerText()).trim();
}

try {
  // --- Escritorio: errores, enlaces y cada botón --------------------------
  const desk = await open(1440, 900);
  const p = desk.page;
  for (const route of ROUTES) {
    desk.errors.length = 0;
    await reset(p, route, desk.errors);
    for (const e of desk.errors.splice(0)) note("ERROR", route, `al abrir: ${e}`);
    const opening = await errorBanner(p);
    if (opening) note("AVISO", route, `al abrir: ${opening}`);

    const hrefs = await p.locator("main a[href^='#/']").evaluateAll((nodes) => [...new Set(nodes.map((n) => n.getAttribute("href")))]);
    for (const href of hrefs) {
      const path = href.slice(1).split("#")[0].split("?")[0];
      if (!known(path)) note("ENLACE", route, `lleva a una página que no existe: ${href}`);
    }

    const labels = await p.locator("main button:visible").evaluateAll((nodes) =>
      nodes.map((n) => (n.getAttribute("aria-label") || n.textContent || "").trim().replace(/\s+/g, " ")).filter(Boolean));
    const unique = [...new Set(labels)].filter((label) => !SKIP.test(label)).slice(0, 45);
    for (const label of unique) {
      const button = p.locator("main button:visible").filter({ hasText: label }).first();
      const byLabel = p.locator(`main button[aria-label="${label.replace(/"/g, '\\"')}"]:visible`).first();
      const target = (await byLabel.count()) ? byLabel : button;
      if (!(await target.count())) continue;
      if (await target.isDisabled().catch(() => true)) continue;
      try {
        await target.click({ timeout: 2500 });
        await p.waitForTimeout(250);
      } catch (error) {
        note("CLIC", route, `«${label}» no se deja pulsar: ${String(error.message).split("\n")[0].slice(0, 120)}`);
      }
      for (const e of desk.errors.splice(0)) note("ERROR", route, `al pulsar «${label}»: ${e}`);
      const banner = await errorBanner(p);
      if (banner) note("AVISO", route, `al pulsar «${label}»: ${banner}`);
      const now = await p.evaluate(() => location.hash.slice(1));
      if (!known(now.split("#")[0].split("?")[0] || "/")) note("NAVEGA", route, `«${label}» lleva a ${now}`);
      await reset(p, route, desk.errors);
      desk.errors.length = 0;
    }
    console.log(`ok  ${route}: ${hrefs.length} enlaces, ${unique.length} botones`);
  }
  await desk.context.close();

  // --- Teléfono: errores y desborde ---------------------------------------
  const phone = await open(390, 844);
  for (const route of ROUTES) {
    phone.errors.length = 0;
    await reset(phone.page, route, phone.errors);
    for (const e of phone.errors.splice(0)) note("ERROR", route, `móvil: ${e}`);
    const size = await phone.page.evaluate(() => ({ v: innerWidth, w: document.documentElement.scrollWidth }));
    if (size.w > size.v + 2) note("DESBORDE", route, `móvil: ${size.w}px de ancho en ${size.v}px`);
  }
  await phone.context.close();
} finally {
  await browser.close();
}

console.log(`\n--- ${findings.length} hallazgos ---`);
for (const line of findings) console.log(line);
console.log(`${acceptedFixtureUnloads} synthetic beforeunload confirmations accepted only during reset.`);
if (process.env.SWEEP_STRICT === "1") assert.equal(findings.length, 0, `el barrido encontró fallas: ${findings.slice(0, 6).join(" | ")}`);
console.log("\nClassic sweep done.");
