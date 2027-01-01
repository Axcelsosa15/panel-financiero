/** Modo simple en navegador real (escritorio y móvil); modelo sintético. */
import "./browserFailureAnnotation.mjs";
import { textoRespaldo } from "./leerRespaldoBrowser.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { waitForPageState } from "./browserWait.mjs";
import { verifyHerramientasSearch, verifyHerramientasPins, verifyHerramientasEvidence } from "./herramientasBrowserCases.mjs";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { verifyLedgerViewsBrowser } from "./ledgerViewsBrowserCases.mjs";
import { FLOWS, FULL_VIEWS } from "../src/simple/routes.js";

const base = "http://127.0.0.1:4173/panel-financiero/#";
const key = "panel-financiero-model-v1";
const raw = initialData();
const month = raw.months[0];
// Reloj fijo dentro del primer mes del modelo, para que el gasto rápido tenga mes.
const today = `${month.year}-${String(month.month).padStart(2, "0")}-15`;
const model = seedToModel(raw);
const existingRoutes = [
  ["/hoy", "Hoy"],
  ["/hoy/anotar", "Hoy"],
  ["/hoy/cierre", "Hoy"],
  ["/rutina", "Hoy"],
  ["/plan", "Presupuesto"],
  ["/plan/pendientes", "Presupuesto"],
  ["/plan/presupuesto", "Presupuesto"],
  ["/plan/presupuesto/completo", "Presupuesto"],
  ["/plan/mes", "Presupuesto"],
  ["/plan/movimientos", "Presupuesto"],
  ["/plan/pasivos", "Deudas"],
  ["/plan/simulador", "Deudas"],
  ["/plan/cheque", "Presupuesto"],
  ["/metas", "Metas"],
  ["/metas/resumen", "Metas"],
  ["/metas/apartar", "Metas"],
  ["/metas/ideas", "Metas"],
  ["/metas/anual", "Metas"],
  ["/metas/proximos", "Metas"],
  ["/patrimonio", "Patrimonio"],
  ["/patrimonio/balance", "Patrimonio"],
  ["/patrimonio/capital", "Patrimonio"],
  ["/patrimonio/fondeo", "Patrimonio"],
  ["/herramientas", "Patrimonio"],
  ["/herramientas/simulador", "Deudas"],
  ["/herramientas/etapas", "Metas"],
  ["/herramientas/categorias", "Herramientas"],
  ["/herramientas/ajustes", "Herramientas"],
  ["/herramientas/guia", "Herramientas"],
  ["/mas", "Más"],
];
// La migración de diseño debe abrir las 29 pestañas actuales y las vistas
// completas, además de las rutas históricas de la prueba.
const routes = [...new Map([
  ...existingRoutes,
  ...FLOWS.flatMap(flow => flow.tabs.map(tab => [tab.path, flow.label])),
  ...FULL_VIEWS.map(view => [view.path, FLOWS.find(flow => flow.id === view.flow).label]),
]).entries()];

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
await mkdir("qa-screenshots", { recursive: true });

async function open(width, height, fixtureModel = model, layoutVersion = null) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.addInitScript(({ key, model, layoutVersion }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
    if (layoutVersion && !localStorage.getItem("panel-financiero-layout-version")) localStorage.setItem("panel-financiero-layout-version", layoutVersion);
  }, { key, model: fixtureModel, layoutVersion });
  return { context, page, errors };
}

async function noOverflow(page, label = "") {
  const actual = await page.evaluate(() => {
    const v = innerWidth;
    const wide = [...document.querySelectorAll(".simple *")]
      .filter((node) => node.getBoundingClientRect().right > v + 2)
      .slice(0, 6)
      .map((node) => `${node.tagName.toLowerCase()}.${[...node.classList].join(".")} ${Math.round(node.getBoundingClientRect().width)}px`);
    return { v, w: document.documentElement.scrollWidth, wide };
  });
  assert.ok(actual.w <= actual.v + 2, `${label} ${JSON.stringify(actual)}`);
}

try {
  const desktop = await open(1440, 900);
  const p = desktop.page;

  // La raíz abre Hoy, no el panel completo.
  await p.goto(`${base}/`);
  await p.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor();
  assert.equal(await p.locator(".side-nav").count(), 0, "el modo simple no lleva el menú lateral");
  // Un solo color de título en el diseño nuevo: la regla global `h2` de styles.css
  // (azul marino #172436) no se cuela en las tarjetas nativas. Las páginas del panel
  // completo envueltas (.s-legacy) conservan sus estilos y no se miden.
  for (const path of ["/hoy", "/plan/cheque", "/metas/resumen", "/herramientas/todas", "/mas"]) {
    await p.goto(`${base}${path}`);
    await p.locator(".simple h1").first().waitFor();
    const azules = await p.evaluate(() => [...document.querySelectorAll(".simple h2, .simple h3")]
      .filter((h) => !h.closest(".s-legacy") && getComputedStyle(h).color === "rgb(23, 36, 54)")
      .map((h) => h.textContent.trim().slice(0, 40)));
    assert.deepEqual(azules, [], `${path}: títulos en el azul del panel completo`);
  }
  await p.goto(`${base}/`);
  await p.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor();
  await p.locator(".s-widget-movimientos h2").waitFor();
  // Acabado (30 dic): el título de cada widget de Hoy va en tinta y en
  // minúscula, sin color propio y con la misma letra en todos.
  const etiquetas = await p.evaluate(() => [...document.querySelectorAll(".s-hoy-resumen > .s-card > .s-card-head:first-child > h2, .s-hoy-resumen > .s-card > header:first-child > h2")]
    .map((h) => { const s = getComputedStyle(h); return `${s.textTransform}|${s.color}|${s.fontSize}|${s.fontWeight}`; }));
  assert.ok(etiquetas.length >= 3, `etiquetas medidas: ${etiquetas.length}`);
  assert.deepEqual([...new Set(etiquetas)], ["none|rgb(23, 33, 29)|18px|600"], "Hoy: todas las etiquetas iguales");
  // La letra del panel es suya, no la del sistema, y ningún rótulo grita.
  const letra = await p.evaluate(async () => {
    await document.fonts.ready;
    return {
      familia: getComputedStyle(document.querySelector(".simple h1")).fontFamily.split(",")[0],
      cargada: document.fonts.check('600 18px "Instrument Sans"'),
      mayusculas: [...document.querySelectorAll(".simple *")].filter((n) => n.children.length === 0 && n.textContent.trim() && getComputedStyle(n).textTransform === "uppercase").map((n) => n.textContent.trim().slice(0, 40)),
    };
  });
  assert.deepEqual(letra, { familia: '"Instrument Sans"', cargada: true, mayusculas: [] }, "Hoy: letra propia y sin mayúsculas");
  // Un solo «← Volver»: si arriba ya está el de la pantalla de la que llegaste,
  // la vista completa no pone el suyo debajo. Y si llegaste desde su pestaña,
  // queda el de la vista completa.
  const volveres = () => p.locator(".simple a").filter({ hasText: /^\s*←\s*Volver a/ });
  await p.goto(`${base}/herramientas/todas`);
  await p.getByRole("heading", { name: "Herramientas", exact: true, level: 1 }).waitFor();
  await p.goto(`${base}/plan/presupuesto/completo`);
  await p.locator(".s-budget-full").waitFor();
  assert.deepEqual(
    (await volveres().allTextContents()).map((t) => t.replace(/\s+/g, " ").trim()),
    ["← Volver a Herramientas · Todas"],
    "Límites por semana desde otro flujo: un solo Volver",
  );
  // Por Hoy primero: volver a una ruta que está dos pasos atrás en el rastro
  // cuenta como «volver» y no anota un paso nuevo.
  await p.goto(`${base}/hoy`);
  await p.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor();
  await p.goto(`${base}/plan/presupuesto`);
  await p.locator(".simple h1").first().waitFor();
  await p.goto(`${base}/plan/presupuesto/completo`);
  await p.locator(".s-budget-full").waitFor();
  assert.deepEqual(
    (await volveres().allTextContents()).map((t) => t.replace(/\s+/g, " ").trim()),
    ["← Volver a Presupuesto"],
    "Límites por semana desde Límites: queda el Volver de la vista completa",
  );
  await p.goto(`${base}/`);
  await p.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor();
  // El cambio no invade la interfaz de usuarios existentes. Sin preferencia
  // se conserva el marco actual; el selector y recarga nunca alteran el hogar.
  assert.equal(await p.locator(".simple.s-v3-layout").count(), 0, "Actual es el diseño por defecto");
  assert.equal(await p.locator(".s-v3-paycheck").count(), 0);
  const beforeLayout = await p.evaluate(k => localStorage.getItem(k), key);
  await p.goto(base + "/herramientas/ajustes");
  // El índice de Ajustes llega directamente a la sección.
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await p.evaluate(() => {
    const original = Element.prototype.scrollIntoView;
    window.__ajustesScrollCalls = [];
    window.__restoreAjustesScroll = () => { Element.prototype.scrollIntoView = original; };
    Element.prototype.scrollIntoView = function (options) { if (this.id === "ajustes-apariencia") window.__ajustesScrollCalls.push(options); return original.call(this, options); };
  });
  await p.getByRole("navigation", { name: "Secciones de Ajustes" }).getByRole("button", { name: "Apariencia", exact: true }).click();
  const scroll = await p.evaluate(() => {
    const [options] = window.__ajustesScrollCalls;
    window.__restoreAjustesScroll();
    delete window.__ajustesScrollCalls;
    delete window.__restoreAjustesScroll;
    const target = document.getElementById("ajustes-apariencia").getBoundingClientRect();
    return { behavior: options?.behavior, top: target.top };
  });
  assert.equal(scroll.behavior, "instant", "Ajustes evita un desplazamiento largo");
  assert.ok(scroll.top >= 0 && scroll.top < 900, "Ajustes llega a la sección visible");
  await p.emulateMedia({ reducedMotion: "reduce" });
  
  const picker = p.getByRole("group", { name:"Diseño del modo diario" });
  await picker.getByRole("button", { name:"V3 compacta", exact:true }).click();
  await p.locator(".simple.s-v3-compact").waitFor();
  await p.reload();
  await p.locator(".simple.s-v3-compact").waitFor();
  assert.equal(await p.evaluate(k => localStorage.getItem(k), key), beforeLayout, "elegir diseño no escribe el hogar");
  await picker.getByRole("button", { name:"Actual", exact:true }).click();
  await p.reload();
  await p.locator(".simple:not(.s-v3-layout)").waitFor();
  assert.equal(await p.evaluate(k => localStorage.getItem(k), key), beforeLayout, "volver a Actual conserva el hogar");
  await picker.getByRole("button", { name:"V3 compacta", exact:true }).click();
  await p.goto(base + "/hoy");
  await p.locator(".simple.s-v3-compact").waitFor();
  for (const [route, title] of routes) {
    await p.goto(`${base}${route}`);
    await p.getByRole("heading", { name: title, exact: true, level: 1 }).waitFor();
    await noOverflow(p, route);
  }
  await p.goto(`${base}/hoy`);
  await p.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor();
  const rail = p.getByRole("navigation", { name: "Flujos", exact: true });
  assert.ok(await rail.isVisible(), "la navegación V3 es visible en escritorio");
  assert.equal(await rail.locator("a:not([data-salir-del-marco])").count(), FLOWS.length, "Herramientas vive en Más sin duplicar las otras entradas");
  assert.equal(await rail.getByRole("link", {name:"Herramientas",exact:true}).count(), 0);
  assert.ok(await rail.getByRole("link",{name:"P. Finance: abrir Panel completo",exact:true}).isVisible(),"el logo cambia de marco");
  const railBox = await rail.boundingBox();
  const mainBox = await p.locator(".s-main").boundingBox();
  assert.ok(railBox.x <= 1 && railBox.width >= 200 && mainBox.x >= railBox.width - 1, "el rail no tapa el contenido");
  await p.locator(".s-v3-paycheck a").waitFor();
  assert.equal(await p.locator(".s-v3-paycheck .s-hero-number").count(), 0, "sin escenario no inventa dinero");
  const beforeDensity = await p.evaluate(k => localStorage.getItem(k), key);
  assert.ok(await p.locator(".simple.s-v3-compact").count(), "la versión V3 elegida abre compacta");
  await p.getByRole("button", { name: "Densidad: vista original" }).click();
  assert.ok(await p.locator(".simple.s-v3-original").count(), "se puede comparar con la densidad original");
  await p.getByRole("button", { name: "Densidad: vista compacta" }).click();
  assert.equal(await p.evaluate(k => localStorage.getItem(k), key), beforeDensity, "densidad solo modifica la preferencia local");
  await p.getByRole("button", { name: "Registrar ingreso", exact: true }).click();
  const incomeSheet = p.getByRole("dialog", { name: "Gasto rápido" });
  await incomeSheet.getByRole("button", { name: "Guardar ingreso", exact: true }).waitFor();
  assert.equal(await incomeSheet.getByRole("button", { name: "Entrada", exact: true }).getAttribute("aria-pressed"), "true", "el acceso de ingreso abre el formulario real en Entrada");
  await p.keyboard.press("Escape");
  await incomeSheet.waitFor({ state: "detached" });
  const periodGroup = p.getByRole("group", { name: "Período de movimientos" });
  await periodGroup.getByRole("button", { name: "Semana", exact: true }).click();
  await p.getByRole("heading", { name: "Movimientos de los últimos 7 días" }).waitFor();
  await periodGroup.getByRole("button", { name: "Mes", exact: true }).click();
  await p.getByRole("heading", { name: "Movimientos del mes" }).waitFor();
  await periodGroup.getByRole("button", { name: "Hoy", exact: true }).click();
  await p.getByRole("heading", { name: "Movimientos de hoy" }).waitFor();
  await p.screenshot({ path: "qa-screenshots/40-simple-hoy.png", fullPage: true });

  // Buscador (arquitectura de información, cambio B): Ctrl+K abre y Enter lleva
  // a la primera pantalla que coincide, sin salir del diseño nuevo.
  await p.keyboard.press("Control+k");
  const buscador = p.getByRole("dialog", { name: "Buscar en el panel" });
  await buscador.getByLabel("Buscar una pantalla").fill("cierre");
  await buscador.getByLabel("Buscar una pantalla").press("Enter");
  await buscador.waitFor({ state: "detached" });
  await p.waitForURL(url => url.hash === "#/hoy/cierre", {timeout:30000});
  assert.equal(await p.locator(".side-nav").count(), 0, "el buscador no saca del diseño nuevo");
  await p.goto(`${base}/hoy`);
  await p.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor();

  // Gasto rápido: solo el monto. Sin categoría queda en Pendientes.
  await p.getByRole("button", { name: "+ Gasto rápido", exact: true }).click();
  const sheet = p.getByRole("dialog", { name: "Gasto rápido" });
  await sheet.getByLabel(/Monto/).fill("12.5");
  // Un toque fuera con el monto escrito no cierra la hoja ni borra el monto.
  await p.mouse.click(5, 5);
  assert.equal(await sheet.getByLabel(/Monto/).inputValue(), "12.5", "un toque fuera no borra lo escrito");
  await sheet.getByRole("button", { name: "Guardar gasto" }).click();
  await sheet.waitFor({ state: "detached" });
  // El «Guardado» se ve fuera de la hoja.
  await p.getByRole("status").filter({ hasText: "Guardado: $12.50" }).waitFor();
  await p.goto(`${base}/plan/pendientes`);
  await p.getByRole("heading", { name: /Pendientes · [1-9]/ }).waitFor();
  await p.getByText("$12.50", { exact: true }).waitFor();

  // Búsqueda global: el monto abre el movimiento exacto, ya listo para editar.
  await p.keyboard.press("Control+k");
  const buscadorDato = p.getByRole("dialog", { name: "Buscar en el panel" });
  await buscadorDato.getByLabel("Buscar una pantalla").fill("12.50");
  await buscadorDato.getByText("Movimientos", { exact: true }).waitFor();
  await buscadorDato.getByRole("link", { name: /12\.50/ }).click();
  await p.waitForURL(url => /^#\/plan\/mes\/\d+#mov-\d+$/.test(url.hash), {timeout:30000});
  await p.locator(".s-mrow.is-open").waitFor();
  await p.goto(`${base}/hoy`);
  await p.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor();

  await p.keyboard.press("Control+k");
  const buscadorCat = p.getByRole("dialog", { name: "Buscar en el panel" });
  await buscadorCat.getByLabel("Buscar una pantalla").fill("alimentos");
  await buscadorCat.getByText("Categorías", { exact: true }).waitFor();
  await buscadorCat.getByRole("link", { name: /^Alimentos/ }).click();
  await p.waitForURL(url => url.hash === "#/herramientas/categorias#cat-item-3", {timeout:30000});
  await p.locator("#cat-item-3").waitFor();
  await p.goto(`${base}/hoy`);
  await p.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor();

  // Acción en el buscador (lista 1, punto 21): «anotar 7 alimentos» abre el +
  // ya lleno; nada se guarda hasta tocar Guardar.
  await p.keyboard.press("Control+k");
  const buscadorAccion = p.getByRole("dialog", { name: "Buscar en el panel" });
  await buscadorAccion.getByLabel("Buscar una pantalla").fill("anotar 7 alimentos");
  await buscadorAccion.getByText("Acción", { exact: true }).waitFor();
  await buscadorAccion.getByLabel("Buscar una pantalla").press("Enter");
  await buscadorAccion.waitFor({ state: "detached" });
  const hojaAccion = p.getByRole("dialog", { name: "Gasto rápido" });
  await hojaAccion.waitFor();
  assert.equal(await hojaAccion.getByLabel(/Monto/).inputValue(), "7", "el monto llega escrito");
  assert.equal(await hojaAccion.getByRole("group", { name: "Categoría" }).getByRole("button", { name: "Alimentos", exact: true }).getAttribute("aria-pressed"), "true", "la categoría llega elegida");
  await hojaAccion.getByLabel(/Monto/).fill("");
  await p.keyboard.press("Escape");
  await hojaAccion.waitFor({ state: "detached" });

  // Enlace del atajo del iPhone (lista 1, punto 22): abre el + lleno sobre Hoy.
  await p.goto(`${base}/anotar?monto=9&categoria=alimentos`);
  const hojaEnlace = p.getByRole("dialog", { name: "Gasto rápido" });
  await hojaEnlace.waitFor();
  await p.waitForURL(url => url.hash === "#/hoy", {timeout:30000});
  assert.equal(await hojaEnlace.getByLabel(/Monto/).inputValue(), "9", "el enlace pone el monto");
  assert.equal(await hojaEnlace.getByRole("group", { name: "Categoría" }).getByRole("button", { name: "Alimentos", exact: true }).getAttribute("aria-pressed"), "true", "el enlace elige la categoría");
  await hojaEnlace.getByLabel(/Monto/).fill("");
  await p.keyboard.press("Escape");
  await hojaEnlace.waitFor({ state: "detached" });

  // Fondeo desde el + (lista 1, punto 26): la compra de una cuenta se anota
  // en Fondeo (evaluaciones), no como movimiento.
  await p.getByRole("button", { name: "+ Gasto rápido", exact: true }).click();
  const hojaFondeo = p.getByRole("dialog", { name: "Gasto rápido" });
  await hojaFondeo.getByRole("button", { name: /Añadir detalles/ }).click();
  await hojaFondeo.getByRole("button", { name: /¿Es de fondeo\?/ }).click();
  await hojaFondeo.getByRole("group", { name: "Tipo de fondeo" }).getByRole("button", { name: "Compra de cuenta", exact: true }).click();
  await hojaFondeo.getByLabel("Costo de la cuenta").fill("150");
  await hojaFondeo.getByLabel("Prop firm").fill("QA Fondeo");
  await hojaFondeo.getByRole("button", { name: "Guardar compra", exact: true }).click();
  await hojaFondeo.waitFor({ state: "detached" });
  await p.getByRole("status").filter({ hasText: "Guardado: compra de QA Fondeo · $150." }).waitFor();
  assert.ok(await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).propEvals.some((row) => row.firmName === "QA Fondeo" && Number(row.cost) === 150 && row.status === "activa"), key), "la compra queda como evaluación activa");

  // Hoy: el movimiento se edita ahí mismo.
  await p.goto(`${base}/hoy`);
  const hoyList = p.getByRole("list", { name: "Movimientos de hoy" });
  await hoyList.getByRole("button", { name: /Editar .*\$12\.50/ }).click();
  await hoyList.getByLabel("Concepto").fill("Café QA");
  await hoyList.getByLabel("Monto").fill("14");
  await hoyList.getByLabel("Monto").press("Enter");
  await hoyList.getByRole("button", { name: /Café QA, \$14/ }).waitFor();
  await noOverflow(p, "/hoy con un movimiento abierto");
  await hoyList.getByRole("button", { name: "Listo" }).click();

  // Un previsto nace desde la captura y no altera el libro.
  await p.goto(`${base}/hoy`);
  await p.getByRole("button", { name: "+ Gasto rápido", exact: true }).click();
  const later = p.getByRole("dialog", { name: "Gasto rápido" });
  await later.getByRole("button", { name: "Previsto", exact: true }).click();
  await later.getByRole("button", { name: "Entrada", exact: true }).click();
  await later.getByLabel(/Monto/).fill("9");
  await later.getByLabel("Concepto / nota").fill("Ingreso previsto QA");
  await later.getByLabel("Fecha prevista").fill("2030-03-04");
  await later.getByLabel(/Hora prevista/).fill("13:15:00");
  await later.getByLabel("Cuenta", { exact: true }).selectOption("new");
  await later.getByLabel("Nombre de la cuenta").fill("Cuenta QA");
  await later.getByRole("button", { name: "Guardar previsto" }).click();
  await later.waitFor({ state: "detached" });
  const created = await p.evaluate(() => {
    const model = JSON.parse(localStorage.getItem("panel-financiero-model-v1"));
    const plan = model.plans.find((row) => row.name === "Ingreso previsto QA");
    return plan?.section === "ingreso" && plan.dueTime === "13:15:00"
      && model.accounts.some((a) => a.id === plan.accountId && a.name === "Cuenta QA")
      && !model.txns.some((t) => t.amount === 9);
  });
  assert.ok(created, "un ingreso previsto se vincula a su cuenta sin mover el saldo");

  // Cierre del día.
  await p.goto(`${base}/hoy/cierre`);
  await p.getByRole("button", { name: /Impulsivos/ }).click();
  await p.getByRole("button", { name: "Guardar cierre" }).click();
  await p.getByRole("button", { name: "Cambiar" }).waitFor();

  // Metas: un plan con fecha y apartar algo.
  await p.goto(`${base}/metas`);
  await p.getByRole("button", { name: "+ Planear gasto" }).click();
  await p.getByLabel("¿Qué vas a pagar?").fill("Seguro QA");
  await p.getByLabel("Monto").fill("300");
  await p.getByLabel("Fecha (opcional)").fill(`${today.slice(0, 8)}28`);
  await p.getByRole("button", { name: "Guardar plan" }).click();
  await p.getByText("Seguro QA").first().waitFor();
  await p.getByRole("listitem").filter({ hasText: "Seguro QA" }).getByRole("button", { name: "Editar", exact: true }).click();
  await p.getByLabel("Nombre", { exact: true }).fill("Seguro QA editado");
  await p.getByLabel("Nombre", { exact: true }).press("Enter");
  await p.getByText("Seguro QA editado").first().waitFor();
  await p.getByRole("button", { name: "Listo" }).click();
  await p.goto(`${base}/metas/apartar`);
  await p.getByRole("button", { name: "+$50" }).first().click();
  await p.getByText(/Faltan \$250/).waitFor();
  await p.screenshot({ path: "qa-screenshots/41-simple-apartar.png", fullPage: true });

  // Los nombres viejos llevan a los nuevos.
  await p.goto(`${base}/organizar/pendientes`);
  await p.waitForURL(/#\/plan\/pendientes$/);
  await p.goto(`${base}/futuro`);
  await p.waitForURL(/#\/metas$/);
  await p.getByRole("heading", { name: "Metas", exact: true, level: 1 }).waitFor();

  // Las rutas viejas siguen abriendo el panel completo, con su menú.
  await p.goto(`${base}/mes`);
  await p.locator(".side-nav").waitFor();

  // Las etiquetas redundantes de Conexiones ya no están al pie. El flujo
  // principal sigue siendo una ruta real hacia Cheque y Pendientes.
  await p.goto(`${base}/plan/pasivos`);
  await p.getByRole("heading",{name:"Deudas",exact:true,level:1}).waitFor();
  assert.equal(await p.locator(".s-conexiones").count(),0);
  await p.getByRole("navigation",{name:"Flujos",exact:true}).getByRole("link",{name:"Presupuesto",exact:true}).click();
  await p.getByRole("navigation",{name:"Pestañas de Presupuesto",exact:true}).getByRole("link",{name:"Cheque",exact:true}).click();
  await p.waitForURL(url => url.hash === "#/plan/cheque", {timeout:30000});
  await p.getByRole("heading",{name:"Presupuesto",exact:true,level:1}).waitFor();
  await p.goto(`${base}/hoy`);
  await p.getByRole("heading",{name:"Hoy",exact:true,level:1}).waitFor();
  assert.equal(await p.locator(".s-conexiones").count(),0);
  await p.getByRole("navigation",{name:"Flujos",exact:true}).getByRole("link",{name:"Presupuesto",exact:true}).click();
  await p.getByRole("navigation",{name:"Pestañas de Presupuesto",exact:true}).getByRole("link",{name:"Pendientes",exact:true}).click();
  await p.waitForURL(url => url.hash === "#/plan/pendientes", {timeout:30000});
  // Mes es nativo: sin el marco viejo, con su barra de meses y su registro.
  await p.goto(`${base}/plan/mes`);
  await p.locator(".s-mes, .s-mes-create").first().waitFor();
  assert.equal(await p.locator(".s-legacy .tower").count(), 0, "Mes ya no envuelve la página vieja");
  if (await p.getByRole("region", { name: "Elegir mes" }).count()) {
    await p.getByRole("region", { name: "Totales del mes" }).waitFor();
    await p.getByRole("region", { name: "Registro de movimientos" }).waitFor();
    await p.getByRole("link", { name: /Vista clásica/ }).waitFor();
    // Semana y Día también son nativos, dentro de Mes.
    await p.locator(".s-mes-week-head a[href*='/semana/']").first().click();
    await p.getByRole("region", { name: "Totales de la semana" }).waitFor();
    assert.equal(await p.locator(".s-legacy .tower").count(), 0, "Semana ya no envuelve la página vieja");
    const addWeek = p.getByRole("region", { name: "Agregar a la semana" });
    await addWeek.getByLabel("Categoría").fill("Semana QA");
    await addWeek.getByLabel("Monto").fill("7");
    await addWeek.getByRole("button", { name: "Agregar" }).click();
    await p.getByRole("region", { name: "Movimientos de la semana" }).locator("input[value='Semana QA']").waitFor();
    await noOverflow(p, "semana nativa");
    await p.goto(`${base}/plan/mes`);
    await p.getByRole("region", { name: "Elegir mes" }).getByRole("link", { name: "Hoy", exact: true }).click();
    await p.getByRole("region", { name: "Totales del día" }).waitFor();
    await p.getByRole("region", { name: "Movimientos del día" }).waitFor();
    assert.equal(await p.locator(".s-legacy .tower").count(), 0, "Día ya no envuelve la página vieja");
    await noOverflow(p, "día nativo");
  }
  // Un enlace viejo dentro de una página envuelta abre su pestaña nueva.
  await p.goto(`${base}/plan/movimientos`);
  await p.locator(".s-legacy").waitFor();
  await p.evaluate(() => {
    const link = document.createElement("a");
    link.href = "#/deudas";
    link.textContent = "Ir a pasivos (prueba)";
    document.querySelector(".s-legacy").appendChild(link);
  });
  await p.getByRole("link", { name: "Ir a pasivos (prueba)" }).click();
  await p.waitForURL(url => url.hash === "#/plan/pasivos", {timeout:30000});
  assert.equal(await p.locator(".side-nav").count(), 0, "sigue en el modo simple");

  // Herramientas dentro del marco: sin menú lateral y sin salir del diseño nuevo.
  for (const path of ["/herramientas/categorias", "/herramientas/ajustes", "/herramientas/guia"]) {
    await p.goto(`${base}${path}`);
    await p.getByRole("heading", { name: "Herramientas", exact: true, level: 1 }).waitFor();
    await p.locator(".s-legacy").waitFor();
    assert.equal(await p.locator(".side-nav").count(), 0, `${path} no trae el menú del panel completo`);
  }
  // La migaja de la torre no se cuela en el marco: diría «Herramientas · torre»
  // debajo de un título que ya dice «Herramientas».
  // Se comprueba que la migaja ESTÁ y no se ve: si solo se contaran las
  // visibles, la prueba seguiría en verde el día que la página deje de pintarla
  // (como pasó con Mes, ya nativo) y dejaría de vigilar nada.
  for (const [path, label] of [["/herramientas/ajustes", "Herramientas"], ["/plan/movimientos", "una pestaña que ya existía"]]) {
    await p.goto(`${base}${path}`);
    await p.locator(".s-legacy").waitFor();
    const eyebrow = p.locator(".s-legacy .tower-eyebrow");
    assert.ok(await eyebrow.count() > 0, `${label}: la página sigue pintando su migaja`);
    assert.equal(await p.locator(".s-legacy .tower-eyebrow:visible").count(), 0, `${label}: la migaja de la torre no se ve dentro del marco`);
  }
  // Fuera del marco sigue estando: es la migaja del panel completo.
  await p.goto(`${base}/ajustes`);
  await p.locator(".side-nav").waitFor();
  assert.ok(await p.locator(".tower-eyebrow").first().isVisible(), "el panel completo conserva su migaja");

  // Ajustes dentro del marco no ofrece lo que ahí no pasa: vistas guardadas,
  // distribución del workspace y paleta mueven el menú lateral y la rejilla del
  // panel completo, y `.simple` lleva sus propios colores en simple.css.
  await p.goto(`${base}/herramientas/ajustes`);
  await p.locator(".s-legacy").waitFor();
  // Por selector, no por texto: el aviso que los sustituye nombra los tres
  // bloques para decir dónde viven, así que buscarlos por texto se engancharía
  // en esa misma frase y la prueba mediría el aviso en vez de los bloques.
  const BLOQUES_DEL_PANEL = [
    [".workspace-settings", "Distribución del espacio"],
    [".apariencia-block", "Apariencia / Colores"],
    ["details.pay-box > summary:has-text('Vistas guardadas')", "Vistas guardadas"],
  ];
  for (const [selector, label] of BLOQUES_DEL_PANEL) {
    assert.equal(await p.locator(selector).count(), 0, `«${label}» no se ofrece dentro del marco`);
  }
  // Lo que sí sirve ahí sigue estando.
  await p.getByRole("heading", { name: "Conexiones", exact: true }).waitFor();
  // Y dice dónde viven los que se fueron, con un enlace que SALE del marco:
  // traducirlo lo devolvería a esta misma pestaña.
  await p.getByRole("link", { name: /Abrir Ajustes en el panel completo/ }).click();
  await p.waitForURL(url => url.hash === "#/ajustes", {timeout:30000});
  await p.locator(".side-nav").waitFor();
  // Fuera del marco los tres bloques siguen intactos.
  for (const [selector, label] of BLOQUES_DEL_PANEL) {
    assert.ok(await p.locator(selector).count() > 0, `«${label}» sigue en el panel completo`);
  }
  assert.equal(await p.locator(".ajustes-fuera-del-marco").count(), 0, "el aviso del marco no sale en el panel completo");

  // Etapas se abre desde Metas sin salir del marco.
  await p.goto(`${base}/metas`);
  await p
    .getByRole("navigation", { name: "Pestañas de Metas", exact: true })
    .getByRole("link", { name: "Etapas", exact: true })
    .click();
  await p.waitForURL(url => url.hash === "#/metas/etapas", {timeout:30000});
  assert.equal(await p.locator(".side-nav").count(), 0, "la pestaña Etapas no expulsa");
  // Etapas conserva sus enlaces funcionales, sin etiquetas de navegación repetidas al pie.
  assert.equal(await p.locator(".s-conexiones").count(),0);
  // «Más» lleva a Panorama dentro de Patrimonio, no al panel completo.
  await p.goto(`${base}/mas`);
  await p.getByRole("link", { name: /^Panorama/ }).click();
  await p.waitForURL(url => url.hash === "#/patrimonio/panorama", {timeout:30000});
  await p.getByRole("heading", { name: "Patrimonio", exact: true, level: 1 }).waitFor();
  await p.screenshot({ path: "qa-screenshots/44-simple-herramientas.png", fullPage: true });
  // Atajos de «Más» (cambio F): Liquidez diaria abre el Mapa financiero dentro del marco.
  await p.goto(`${base}/mas`);
  await p.getByRole("link", { name: /^Liquidez diaria/ }).click();
  await p.waitForURL(url => url.hash === "#/patrimonio/mapa-financiero", {timeout:30000});
  assert.equal(await p.locator(".side-nav").count(), 0, "el atajo no saca del diseño nuevo");

  // Las pestañas viejas: cada panel es una tarjeta y sus funciones siguen ahí.
  const viejas = [
    ["/plan/movimientos", "movimientos"],
    ["/metas/anual", "anual"], ["/patrimonio", "cuentas"], ["/patrimonio/balance", "balance"],
    ["/patrimonio/capital", "capital"], ["/patrimonio/fondeo", "fondeo"],
  ];
  for (const [route, name] of viejas) {
    await p.goto(`${base}${route}`);
    await p.locator(".s-legacy .pw-panel").first().waitFor();
    const look = await p.evaluate(() => {
      const frame = getComputedStyle(document.querySelector(".s-legacy"));
      const panel = getComputedStyle(document.querySelector(".s-legacy .pw-panel"));
      return { frame: frame.backgroundColor, panel: panel.backgroundColor, radius: panel.borderTopLeftRadius };
    });
    assert.equal(look.frame, "rgba(0, 0, 0, 0)", `${route}: sin marco blanco alrededor`);
    assert.equal(look.panel, "rgb(255, 255, 255)", `${route}: panel en tarjeta`);
    assert.equal(look.radius, "18px", `${route}: tarjeta redondeada V3 compacta`);
    assert.ok(await p.getByRole("button", { name: "Personalizar layout" }).first().isVisible(), `${route}: los paneles se siguen moviendo`);
    await noOverflow(p, route);
    await p.screenshot({ path: `qa-screenshots/50-vieja-${name}.png`, fullPage: true });
  }

  // Pasivos es nativo (25 dic): héroe, orden de pago, acreedores y la vista clásica a un toque.
  await p.goto(`${base}/plan/pasivos`);
  await p.getByRole("region", { name: "Resumen de deudas" }).waitFor();
  assert.equal(await p.locator(".s-legacy .pw-panel").count(), 0, "Pasivos ya no usa el marco viejo");
  await p.getByRole("heading", { name: /^Acreedores/ }).waitFor();
  await p.getByRole("link", { name: /Vista clásica con paneles movibles/ }).waitFor();
  await noOverflow(p, "/plan/pasivos");
  await p.screenshot({ path: "qa-screenshots/50-pasivos-nativo.png", fullPage: true });

  // Cheque es nativo: primero lo que puedes gastar y recuerda tu cheque en este navegador.
  await p.goto(`${base}/plan/cheque`);
  const chequeHero = p.getByRole("region", { name: "Para gastar hasta el cobro" });
  await chequeHero.waitFor();
  assert.equal(await p.locator(".s-legacy .pw-panel").count(), 0, "Cheque ya no usa el marco viejo");
  const plan = p.getByRole("region", { name: "Plan semanal" });
  await plan.getByLabel("Banco y efectivo hoy").fill("800");
  await plan.getByLabel("Cheque neto habitual").fill("500");
  await plan.getByLabel("Gastos por registrar").fill("100");
  await plan.getByLabel("Gastos por semana después").fill("200");
  await p.getByRole("region", { name: "Proyección de liquidez" }).waitFor();
  await p.getByRole("region", { name: "Comparador de deudas" }).waitFor();
  await p.getByRole("region", { name: "Fondo de emergencia" }).waitFor();
  await p.getByRole("region", { name: "Auditoría de datos" }).waitFor();
  assert.match(await chequeHero.locator(".s-hero-number").innerText(), /\$/, "el disponible sale en dólares");
  await noOverflow(p, "/plan/cheque");
  await p.screenshot({ path: "qa-screenshots/52-cheque.png", fullPage: true });
  // Se guarda con el hogar (no en el navegador) poco después de escribir.
  await p.waitForTimeout(1500);
  assert.equal(await p.evaluate(() => localStorage.getItem("cheque-escenario")), null, "el escenario ya no vive solo en este navegador");
  assert.equal(await p.locator(".s-foot a", { hasText: "Panel completo" }).getAttribute("href"), "#/cheque", "el pie abre Cheque en el panel completo");
  await p.reload();
  assert.equal(await p.getByRole("region", { name: "Plan semanal" }).getByLabel("Cheque neto habitual").inputValue(), "500", "el cheque se recuerda");
  // El panel clásico ve el mismo escenario.
  await p.goto(`${base}/cheque`);
  await p.getByRole("button", { name: "Actualizar saldo y fecha" }).waitFor();
  assert.equal(await p.getByLabel("Cheque neto habitual").inputValue(), "500", "el panel clásico comparte el cheque");
  assert.equal(await p.getByLabel("Gastos por semana después").inputValue(), "200", "el panel clásico comparte los gastos por semana");
  await p.goto(`${base}/plan/cheque`);
  await p.getByRole("region", { name: "Plan semanal" }).waitFor();
  // En las dos vistas: actualizar no toca lo guardado; borrar pregunta y lista los montos.
  const guardado = () => p.evaluate(() => JSON.parse(localStorage.getItem("panel-financiero-model-v1")).settings.paycheck);
  const antesDeBorrar = await guardado();
  for (const ruta of ["/cheque", "/plan/cheque"]) {
    await p.goto(`${base}${ruta}`);
    const saldo = p.getByLabel("Banco y efectivo hoy");
    const neto = p.getByLabel("Cheque neto habitual");
    await saldo.waitFor();
    const sugerido = await saldo.inputValue();
    await saldo.fill("801");
    await p.getByRole("button", { name: "Actualizar saldo y fecha" }).click();
    assert.equal(await saldo.inputValue(), sugerido, `${ruta}: el saldo vuelve al de tus cuentas`);
    assert.equal(await neto.inputValue(), "500", `${ruta}: actualizar no borra el cheque`);
    const borrar = p.getByRole("button", { name: "Borrar lo guardado" });
    assert.ok((await borrar.boundingBox()).height >= 44, `${ruta}: se toca bien`);
    let pregunta = "";
    p.once("dialog", (dialog) => { pregunta = dialog.message(); return dialog.dismiss(); });
    await borrar.click();
    assert.match(pregunta, /Cheque neto habitual: \$500\.00[^]*Gastos por registrar: \$100\.00[^]*Gastos por semana después: \$200\.00/, `${ruta}: dice qué se borra`);
    assert.doesNotMatch(pregunta, /hora extra|Saldo mínimo/, `${ruta}: no lista lo que está en cero`);
    await p.waitForTimeout(1200);
    assert.equal(await neto.inputValue(), "500", `${ruta}: cancelar deja todo`);
    assert.deepEqual(await guardado(), antesDeBorrar, `${ruta}: cancelar no escribe nada`);
  }
  p.once("dialog", (dialog) => dialog.accept());
  await p.getByRole("button", { name: "Borrar lo guardado" }).click();
  assert.equal(await p.getByLabel("Cheque neto habitual").inputValue(), "", "borrar deja el cheque vacío");
  await waitForPageState(p, () => !JSON.parse(localStorage.getItem("panel-financiero-model-v1")).settings.paycheck?.net);
  assert.equal(await p.getByRole("button", { name: "Borrar lo guardado" }).count(), 0, "sin nada guardado no se ofrece borrar");

  // Presupuesto completo es nativo: Queda primero y los cinco grupos con todas sus funciones.
  await p.goto(`${base}/plan/presupuesto/completo`);
  await p.getByRole("region", { name: "Indicadores de presupuesto" }).waitFor();
  assert.equal(await p.locator(".s-legacy .pw-panel").count(), 0, "Presupuesto completo ya no usa el marco viejo");
  for (const title of ["Ingresos", "Gastos fijos", "Gastos variables", "Ahorro", "Pago de deuda"]) {
    await p.getByRole("region", { name: title, exact: true }).waitFor();
  }
  const ingresos = p.getByRole("region", { name: "Ingresos", exact: true });
  await ingresos.getByLabel("Nueva línea de ingreso").fill("Bono QA");
  await ingresos.getByRole("button", { name: "Agregar" }).click();
  const quitarQa = ingresos.getByRole("button", { name: "Quitar Bono QA" });
  await quitarQa.waitFor();
  await noOverflow(p, "/plan/presupuesto/completo");
  await p.screenshot({ path: "qa-screenshots/54-presupuesto-completo.png", fullPage: true });
  p.once("dialog", (dialog) => dialog.accept());
  await quitarQa.click();
  await quitarQa.waitFor({ state: "detached" });
  await p.getByRole("navigation", { name: "Semanas del presupuesto" }).getByRole("link", { name: /^Semana 2/ }).click();
  await p.waitForURL(url => url.hash === "#/plan/presupuesto/completo/2", {timeout:30000});
  await p.locator(".s-budget-weeks [aria-current='page']").filter({ hasText: /^Semana 2/ }).waitFor();
  assert.equal(await p.locator(".s-budget-weeks [aria-current='page']").innerText().then((text) => text.startsWith("Semana 2")), true, "la semana elegida se marca");
  assert.match(await p.getByRole("region", { name: "Indicadores de presupuesto" }).innerText(), /Semana 2/, "los indicadores siguen la semana");
  assert.equal(await p.getByLabel("Nueva línea de ingreso").getAttribute("placeholder"), "Agregar a semana 2");

  // El panel completo sigue en #/panorama.
  await p.goto(`${base}/panorama`);
  await p.getByRole("heading", { name: "Panorama", exact: true }).waitFor();
  // Desde el panel completo, la pestaña Hoy del menú vuelve al modo simple.
  await p.locator(".side-nav a[href='#/hoy']").click();
  await p.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor();
  assert.equal(await p.locator(".side-nav").count(), 0, "Hoy abre el modo simple");
  await p.goto(`${base}/herramientas/ajustes`);
  const danger = p.getByRole("region", { name: "Zona de riesgo" });
  await danger.getByRole("button", { name: "Borrar todos mis datos…" }).click();
  assert.ok(await danger.getByRole("button", { name: "Confirmar borrado" }).isDisabled());
  await danger.getByLabel(/Escribe BORRAR TODO/).fill("BORRAR");
  assert.ok(await danger.getByRole("button", { name: "Confirmar borrado" }).isDisabled());
  const beforeReset = await p.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  assert.ok(beforeReset.txns.length > 0, "el hogar sintético contiene movimientos");
  await danger.getByRole("button", { name: "Cancelar" }).click();
  assert.deepEqual(await p.evaluate(key => JSON.parse(localStorage.getItem(key)), key), beforeReset);
  await danger.getByRole("button", { name: "Borrar todos mis datos…" }).click();
  await danger.getByLabel(/Escribe BORRAR TODO/).fill("BORRAR TODO");
  await danger.getByRole("button", { name: "Confirmar borrado" }).click();
  await danger.getByRole("status").filter({ hasText: "Hogar reiniciado" }).waitFor();
  const empty = await p.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  for (const list of ["txns", "debts", "accounts", "plans", "budgetLines", "journal"]) assert.equal(empty[list].length, 0, list);
  assert.deepEqual(JSON.parse(await textoRespaldo(p)), beforeReset, "la copia conserva el hogar anterior");
  await p.reload();
  assert.equal(await p.evaluate(key => JSON.parse(localStorage.getItem(key)).txns.length, key), 0);
  assert.deepEqual(desktop.errors, []);
  await desktop.context.close();

  const mobile = await open(390, 844, model, "v3");
  const m = mobile.page;
  for (const [route, title] of routes) {
    await m.goto(`${base}${route}`);
    await m.getByRole("heading", { name: title, exact: true, level: 1 }).waitFor();
    await noOverflow(m, route);
  }
  for (const route of ["/plan/movimientos", "/patrimonio/balance"]) {
    await m.goto(`${base}${route}`);
    if (route === "/plan/movimientos") {
      // Hogar vacío: en vez de paneles en $0, tarjeta vacía con la acción.
      await m.getByRole("heading", { name: "Todavía no hay movimientos" }).waitFor();
      await m.getByRole("link", { name: /Anotar el primer movimiento/ }).waitFor();
    } else {
      await m.locator(".s-legacy .pw-panel").first().waitFor();
    }
    await m.screenshot({ path: `qa-screenshots/51-vieja-movil${route.replaceAll("/", "-")}.png`, fullPage: true });
  }
  await m.goto(`${base}/plan/cheque`);
  const mPlan = m.getByRole("region", { name: "Plan semanal" });
  // El modelo de prueba no trae cuentas de banco: sin saldo no hay plan.
  await mPlan.getByLabel("Banco y efectivo hoy").fill("800");
  await mPlan.getByLabel("Cheque neto habitual").fill("500");
  await mPlan.getByLabel("Gastos por registrar").fill("100");
  await mPlan.getByLabel("Gastos por semana después").fill("200");
  await m.getByRole("region", { name: "Proyección de liquidez" }).waitFor();
  await noOverflow(m, "/plan/cheque con datos");
  await m.screenshot({ path: "qa-screenshots/53-cheque-movil.png", fullPage: true });
  await m.goto(`${base}/plan/presupuesto/completo`);
  await m.getByRole("region", { name: "Gastos fijos", exact: true }).waitFor();
  await noOverflow(m, "/plan/presupuesto/completo móvil");
  await m.screenshot({ path: "qa-screenshots/55-presupuesto-movil.png", fullPage: true });
  await m.goto(`${base}/hoy`);
  await m.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor();
  assert.ok(await m.getByRole("navigation", { name: "Flujos (abajo)" }).isVisible(), "barra inferior en móvil");
  {
    // Mapa de pestañas (18 dic): Hoy · Presupuesto · [+] · Deudas · Metas · Más,
    // en ese orden en la pantalla, todo dentro del ancho y sin cortar nada.
    const bar = m.getByRole("navigation", { name: "Flujos (abajo)" });
    const items = await bar.locator("a, .s-bottom-add").evaluateAll((nodes) => nodes.map((node) => {
      const box = node.getBoundingClientRect();
      return { text: node.innerText.trim(), x: box.left + box.width / 2, left: box.left, right: box.right };
    }));
    const ordered = [...items].sort((a, b) => a.x - b.x).map((item) => item.text);
    assert.deepEqual(ordered, ["Hoy", "Presupuesto", "+", "Deudas", "Metas", "Más"], "orden de la barra de abajo");
    const width = await m.evaluate(() => document.documentElement.clientWidth);
    for (const item of items) assert.ok(item.left >= 0 && item.right <= width + 0.5, `«${item.text}» se sale de la barra de abajo`);
    // Ninguna palabra de la barra se corta, ni en 390 px ni en un teléfono de 360 px.
    for (const size of [390, 360]) {
      await m.setViewportSize({ width: size, height: 800 });
      const cut = await bar.locator(".s-flow-label").evaluateAll((nodes) => nodes
        .filter((node) => node.scrollWidth > node.clientWidth + 1)
        .map((node) => `${node.innerText} ${node.clientWidth}/${node.scrollWidth}px`));
      assert.deepEqual(cut, [], `barra de abajo a ${size} px: palabras cortadas`);
    }
    await m.setViewportSize({ width: 390, height: 844 });
  }
  await m.screenshot({ path: "qa-screenshots/42-simple-hoy-mobile.png", fullPage: true });
  await m.goto(`${base}/herramientas/ajustes`);
  await m.getByRole("heading", { name: "Herramientas", exact: true, level: 1 }).waitFor();
  assert.equal(
    await m.getByRole("navigation", { name: "Flujos (abajo)" }).locator('a[aria-current="page"]').innerText(),
    "Más",
    "en el teléfono, Herramientas se marca dentro de «Más»",
  );
  await m.screenshot({ path: "qa-screenshots/45-simple-herramientas-mobile.png", fullPage: true });
  await verifyHerramientasSearch(m, base);
  await verifyHerramientasPins(m, base);
  const diagModel = structuredClone(model);
  diagModel.household = { ...diagModel.household, name: "Hogar ficticio de diagnóstico" };
  const diag = await open(320, 844, diagModel);
  try {
    await verifyHerramientasEvidence(diag.page, base);
    await noOverflow(diag.page, "diagnóstico Por dentro 320");
    assert.deepEqual(diag.errors, []);
  } finally {
    await diag.context.close();
  }
  await m.goto(`${base}/hoy`);
  await m.getByRole("button", { name: "Gasto rápido", exact: true }).click();
  await m.getByRole("dialog", { name: "Gasto rápido" }).waitFor();
  await m.screenshot({ path: "qa-screenshots/43-simple-gasto-mobile.png" });
  // Buscador en el teléfono: la lupa se ve arriba y lleva a Liquidez diaria
  // (vive en el Mapa financiero) sin pasar por Más › Cuentas.
  // Primero se cierra la hoja de Gasto rápido del paso anterior: cambiar solo
  // el hash no recarga la página, así que la hoja seguiría abierta encima.
  await m.keyboard.press("Escape");
  await m.getByRole("dialog", { name: "Gasto rápido" }).waitFor({ state: "detached" });
  await m.goto(`${base}/hoy`);
  await m.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor();
  const lupa = m.getByRole("button", { name: "Buscar en el panel", exact: true });
  assert.ok(await lupa.isVisible(), "la lupa se ve en el teléfono");
  await lupa.click();
  const buscadorMovil = m.getByRole("dialog", { name: "Buscar en el panel" });
  await buscadorMovil.getByLabel("Buscar una pantalla").fill("liquidez");
  await noOverflow(m, "buscador móvil");
  await m.screenshot({ path: "qa-screenshots/56-buscador-movil.png" });
  await buscadorMovil.getByRole("link", { name: /Mapa financiero/ }).click();
  await m.waitForURL(url => url.hash === "#/patrimonio/mapa-financiero", {timeout:30000});
  assert.deepEqual(mobile.errors, []);
  await mobile.context.close();

  // Prueba de la lectura de Cheque desde Hoy: solo usa los datos sintéticos
  // de este contexto. No guarda ni reemplaza el escenario original.
  const withScenario = structuredClone(model);
  withScenario.accounts.push({ id: 101, name: "Banco QA", kind: "banco", openingBalance: 700, sortOrder: 1 });
  withScenario.settings.paycheck = { net: 500, essentials: 100, weekly: 150, floor: 50, hourlyNet: 0 };
  const peek = await open(1440, 900, withScenario, "v3");
  await peek.page.goto(base + "/hoy");
  const summary = peek.page.locator(".s-v3-paycheck");
  await summary.locator(".s-hero-number").waitFor();
  assert.match(await summary.locator(".s-hero-number").innerText(), /550\.00/, "700 - 100 - 50 = 550 en la muestra sin vencimientos");
  await peek.page.getByRole("region", { name: "Tu cheque, distribuido" }).waitFor();
  await peek.page.getByRole("region", { name: "Antes del próximo cheque" }).waitFor();
  await peek.page.getByRole("button", { name: "Ocultar saldo del cheque" }).click();
  assert.equal(await summary.locator(".s-hero-number").innerText(), "••••");
  await peek.page.getByRole("button", { name: "Mostrar saldo del cheque" }).click();
  assert.match(await summary.locator(".s-hero-number").innerText(), /550\.00/);
  const storedBefore = await peek.page.evaluate(k => localStorage.getItem(k), key);
  await summary.getByRole("link", { name: "Ver el plan del cheque →" }).click();
  const realPlan = peek.page.getByRole("region", { name: "Para gastar hasta el cobro" });
  await realPlan.waitFor();
  assert.match(await realPlan.locator(".s-hero-number").innerText(), /550\.00/, "mismo motor en Cheque");
  await peek.page.goto(base + "/hoy");
  await summary.locator(".s-hero-number").waitFor();
  assert.equal(await peek.page.evaluate(k => localStorage.getItem(k), key), storedBefore, "la lectura y navegación no alteran datos ni escenario");
  await noOverflow(peek.page, "Hoy V3 con Cheque configurado");
  await peek.page.screenshot({ path: "qa-screenshots/57-v3-cheque-hoy.png", fullPage: true });
  assert.deepEqual(peek.errors, []);
  await peek.context.close();
  // Different fields edited in another tab during the Cheque debounce must
  // survive together; a pending edit to the same field retains local priority.
  for (const [route,width] of [["/plan/cheque",320],["/cheque",390],["/plan/cheque",430]]) {
    const data=seedToModel(initialData(new Date(2026,11,16)));
    data.settings.paycheck={net:500,hourlyNet:0,essentials:50,weekly:100,floor:100};
    data.accounts=[{id:1,kind:"banco",name:"Banco QA",openingBalance:1000,sortOrder:1}];
    data.txns=[];data.budgetLines=[];data.debts=[];
    const cx=await browser.newContext({viewport:{width,height:844},serviceWorkers:"block",reducedMotion:"reduce"});
    const origin=base.split("/panel-financiero/")[0];
    await cx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
    const p=await cx.newPage();await p.clock.install({time:new Date("2026-12-16T12:00:00")});
    await p.addInitScript(({data,key})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(data));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));}},{data,key});
    await p.goto(base+route);const net=p.getByLabel("Cheque neto habitual"),weekly=p.getByLabel("Gastos por semana después"),cash=p.getByLabel("Banco y efectivo hoy");
    await net.waitFor();await p.clock.pauseAt(new Date("2026-12-16T12:01:00"));
    const peer=await cx.newPage();
    const peerUrl=origin+"/panel-financiero/qa-storage-peer";
    await peer.route(peerUrl,r=>r.fulfill({contentType:"text/html",body:"<!doctype html><title>QA storage peer</title>"}));
    await peer.goto(peerUrl); // same-origin storage writer, without mounting a second app
    const waitCash=async value=>{
      const deadline=Date.now()+5000;
      while(await cash.inputValue()!==value&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,30));
      assert.equal(await cash.inputValue(),value,"la vista recibió la actualización remota");
    };
    await net.fill("543.21");
    await peer.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.settings.paycheck.weekly=222.22;m.accounts[0].openingBalance=1100;localStorage.setItem(k,JSON.stringify(m));},key);
    await waitCash("1100");
    await p.clock.runFor(1200);
    const stored=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).settings.paycheck,key);
    assert.equal((await stored()).net,543.21);assert.equal((await stored()).weekly,222.22,"no sobrescribir el campo remoto intacto");
    assert.equal(await weekly.inputValue(),"222.22");
    await net.fill("600.01");
    await peer.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.settings.paycheck.net=650.02;m.accounts[0].openingBalance=1200;localStorage.setItem(k,JSON.stringify(m));},key);
    await waitCash("1200");
    await p.clock.runFor(1200);
    assert.equal((await stored()).net,600.01,"la edición local pendiente con el mismo campo conserva la prioridad anterior");
    assert.equal((await stored()).weekly,222.22);
    // An invalid draft cannot be queued or saved, but must remain editable.
    // The peer updates another saved field and then the dirty field itself.
    await net.fill("-1");
    const draftError=p.getByText(/Completa los importes en dólares/).first();
    await draftError.waitFor();
    await peer.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.settings.paycheck.weekly=333.33;m.accounts[0].openingBalance=1300;localStorage.setItem(k,JSON.stringify(m));},key);
    await waitCash("1300");await p.clock.runFor(1200);
    assert.equal(await net.inputValue(),"-1","la edición inválida no se pierde al recibir otro campo");
    assert.equal(await weekly.inputValue(),"333.33");await draftError.waitFor();
    assert.equal((await stored()).net,600.01,"no guardar el borrador inválido");
    assert.equal((await stored()).weekly,333.33);
    await peer.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.settings.paycheck.net=660.03;m.accounts[0].openingBalance=1400;localStorage.setItem(k,JSON.stringify(m));},key);
    await waitCash("1400");await p.clock.runFor(1200);
    assert.equal(await net.inputValue(),"-1","la edición inválida local sigue visible si cambia ese mismo campo");
    assert.equal((await stored()).net,660.03,"sin guardar el borrador inválido se conserva el valor remoto");
    await net.fill("601.01");await p.clock.runFor(1200);
    assert.equal((await stored()).net,601.01,"corregir el importe guarda la edición local");
    assert.equal((await stored()).weekly,333.33,"conservar el campo remoto adoptado");
    await draftError.waitFor({state:"hidden"});
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await cx.close();console.log("PASS Cheque preserva edición concurrente válida e inválida",route,width);
  }
  await verifyLedgerViewsBrowser(browser,base);
  console.log("Simple browser checks passed.");
} finally {
  await browser.close();
}
