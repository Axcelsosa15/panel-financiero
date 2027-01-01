/**
 * Pasivos nativo, en el navegador (rondas de pulido del 25 dic).
 *  Ronda 1: el detalle abierto va a lo ancho y alineado a la izquierda (antes
 *  heredaba la alineación de las cifras de la fila); el filtro de estado se
 *  lee entero en un iPhone; buscar no depende de tildes.
 *  Ronda 2: lo atrasado va primero. «Qué pagar primero» pide ponerse al día
 *  antes de la estrategia y lleva a las atrasadas; la fila dice cuánto debe y
 *  su fecha va en rojo.
 *  Ronda 3: la lista abre con lo más urgente arriba (atrasadas, luego por
 *  fecha, saldadas y sin saldo al final) y una fila incompleta dice qué le falta.
 *  Ronda 4: el APR ponderado no cuenta una deuda sin APR como 0% y lo dice; una
 *  saldada no muestra fecha de pago; el turno se lee «Lugar en Avalancha».
 */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = "http://127.0.0.1:4173/panel-financiero/#";
const key = "panel-financiero-model-v1";
const raw = initialData();
const month = raw.months[0];
const today = `${month.year}-${String(month.month).padStart(2, "0")}-20`;
const model = seedToModel(raw);
model.debts = [
  { id: 1, name: "Tarjeta cara", currentBalance: 900, minPayment: 40, apr: 0.29, dueDay: 10, originalBalance: 1500, sortOrder: 1 },
  { id: 2, name: "Préstamo estudiantil", currentBalance: 3000, minPayment: 120, apr: 0.08, dueDay: 25, sortOrder: 2 },
  { id: 3, name: "Crédito tienda", currentBalance: 250, minPayment: 25, apr: 0.3, dueDay: 28, sortOrder: 3 },
  { id: 4, name: "Multa", currentBalance: null, minPayment: null, apr: null, dueDay: null, sortOrder: 4 },
  { id: 5, name: "Saldada", currentBalance: 0, minPayment: 30, apr: 0.2, dueDay: 21, sortOrder: 5 },
  { id: 6, name: "Seguro", currentBalance: 520, minPayment: null, apr: 0, dueDay: null, sortOrder: 6 },
  { id: 7, name: "Sin tasa", currentBalance: 400, minPayment: 20, apr: null, dueDay: 27, sortOrder: 7 },
];

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
await mkdir("qa-screenshots", { recursive: true });

async function open(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.addInitScript(({ key, model }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
  }, { key, model });
  await page.goto(`${base}/plan/pasivos`);
  await page.getByRole("heading", { name: /^Acreedores/ }).waitFor();
  return { context, page, errors };
}

async function noOverflow(page, label) {
  const w = await page.evaluate(() => ({ v: innerWidth, w: document.documentElement.scrollWidth }));
  assert.ok(w.w <= w.v + 2, `${label}: sin desborde ${JSON.stringify(w)}`);
}

async function filterLabelsFit(page, tag) {
  // Native selects can clip the selected label without creating DOM
  // scrollWidth. Check every option, including the default sorting label.
  const sizes = await page.locator(".s-pas-filtros select").evaluateAll(controls => controls.map(s => {
      const c = document.createElement("canvas").getContext("2d");
      const st = getComputedStyle(s);
      c.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
      const labels = Array.from(s.options, option => option.text);
      return { name:s.getAttribute("aria-label"), width:s.clientWidth, needed:Math.ceil(Math.max(...labels.map(label => c.measureText(label).width))+40) };
    }));
  assert.ok(sizes.every(x => x.width >= x.needed), `${tag}: todas las opciones deben caber sin corte ${JSON.stringify(sizes)}`);
}

try {
  for (const [width, height, tag] of [[390, 844, "movil"], [1366, 900, "escritorio"]]) {
    const { context, page, errors } = await open(width, height);
    const lista = page.locator(".s-pas-lista");

    // Ronda 1 · el detalle abierto va a lo ancho, alineado a la izquierda.
    await page.getByRole("button", { name: "Detalle de Tarjeta cara" }).click();
    const detalle = page.getByRole("group", { name: "Detalle de Tarjeta cara" });
    await detalle.waitFor();
    const geo = await page.evaluate(() => {
      const d = document.querySelector(".s-pas-detalle");
      const li = d.closest("li");
      const r = d.getBoundingClientRect();
      const l = li.getBoundingClientRect();
      const label = d.querySelector(".s-pas-campos .s-field > span");
      return { left: r.left - l.left, width: r.width / l.width, align: getComputedStyle(d).textAlign, labelLeft: label.getBoundingClientRect().left - r.left };
    });
    assert.ok(geo.left < 2, `${tag}: el detalle empieza en el borde de la fila ${JSON.stringify(geo)}`);
    assert.ok(geo.width > 0.98, `${tag}: el detalle ocupa toda la fila ${JSON.stringify(geo)}`);
    assert.notEqual(geo.align, "right", `${tag}: el detalle no va alineado a la derecha`);
    assert.ok(geo.labelLeft < 16, `${tag}: la etiqueta «Nombre» va sobre su campo, a la izquierda ${JSON.stringify(geo)}`);
    await detalle.screenshot({ path: `qa-screenshots/60-pasivos-detalle-${tag}.png` });

    // Ronda 1 · el filtro de estado se lee entero.
    const filtro = page.getByLabel("Filtrar acreedores");
    assert.equal(await filtro.evaluate((s) => s.options[s.selectedIndex].text), "Todos");
    const cabe = await filtro.evaluate((s) => {
      const c = document.createElement("canvas").getContext("2d");
      const st = getComputedStyle(s);
      c.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
      return c.measureText(s.options[s.selectedIndex].text).width + 40 <= s.clientWidth;
    });
    assert.ok(cabe, `${tag}: «Todos» cabe en el filtro sin cortarse`);
    await filterLabelsFit(page, tag);

    // Ronda 1 · buscar sin tildes.
    await page.getByLabel("Buscar acreedor").fill("prestamo");
    assert.deepEqual(await lista.locator(".s-list-main strong").allInnerTexts(), ["Préstamo estudiantil"]);
    await page.getByLabel("Buscar acreedor").fill("CREDITO");
    assert.deepEqual(await lista.locator(".s-list-main strong").allInnerTexts(), ["Crédito tienda"]);
    await page.getByLabel("Buscar acreedor").fill("");

    // Ronda 2 · lo atrasado primero.
    const tarjeta = page.getByRole("button", { name: "Detalle de Tarjeta cara" });
    assert.match(await tarjeta.locator(".s-pill").innerText(), /^Atrasado \$40$/, `${tag}: la fila dice cuánto está atrasado`);
    const chip = await tarjeta.locator(".s-date-chip").evaluate((n) => getComputedStyle(n).color);
    const pill = await tarjeta.locator(".s-pill").evaluate((n) => getComputedStyle(n).color);
    assert.equal(chip, pill, `${tag}: la fecha atrasada va en el mismo rojo que su píldora`);
    const aldia = page.locator(".s-pas-aldia");
    assert.match(await aldia.innerText(), /Primero ponte al día: \$40 atrasado en 1 deuda\. Más antigua: Tarjeta cara · 10/, `${tag}: pide ponerse al día antes de la estrategia`);
    assert.match(await page.locator("#s-pas-orden").locator("xpath=ancestor::section").locator("p.s-muted").first().innerText(), /^Después, paga el mínimo/);
    const ranking = await page.getByRole("region", { name: "Qué pagar primero" }).locator(".s-hint").innerText();
    assert.equal(ranking, "Mayor APR y menor saldo: Crédito tienda · 30.0% · $250", `${tag}: una identidad, dos criterios y ambas cifras`);
    await aldia.getByRole("button", { name: "Ver atrasadas" }).click();
    assert.equal(await page.getByLabel("Filtrar acreedores").inputValue(), "overdue");
    assert.deepEqual(await lista.locator(".s-list-main strong").allInnerTexts(), ["Tarjeta cara"]);
    await page.getByLabel("Filtrar acreedores").selectOption("all");

    // Ronda 3 · más urgente primero, y qué le falta a cada incompleta.
    assert.equal(await page.getByLabel("Orden de acreedores").inputValue(), "urgencia");
    assert.deepEqual(await lista.locator(".s-list-main strong").allInnerTexts(),
      ["Tarjeta cara", "Préstamo estudiantil", "Sin tasa", "Crédito tienda", "Seguro", "Multa", "Saldada"],
      `${tag}: atrasada, luego por fecha, sin día, sin saldo y saldada al final`);
    const fila = (name) => page.getByRole("button", { name: `Detalle de ${name}` }).locator(".s-list-main small");
    assert.equal(await fila("Multa").innerText(), "Falta saldo, APR, mínimo y día de pago");
    assert.equal(await fila("Seguro").innerText(), "Falta mínimo y día de pago");
    assert.match(await fila("Préstamo estudiantil").innerText(), /^APR 8\.0% · mín\. \$120$/);
    await page.getByLabel("Orden de acreedores").selectOption("original");
    assert.deepEqual((await lista.locator(".s-list-main strong").allInnerTexts()).slice(0, 2), ["Tarjeta cara", "Préstamo estudiantil"]);
    await page.getByLabel("Orden de acreedores").selectOption("urgencia");

    // Ronda 4 · APR ponderado honesto, saldada sin fecha, turno en palabras.
    const totales = page.getByLabel("Total de acreedores");
    const aprFila = totales.locator("div", { has: page.locator("dt", { hasText: "APR ponderado" }) });
    assert.equal(await aprFila.locator("dt").innerText(), "APR ponderado · sin contar 1 deuda sin APR");
    const esperado = (900 * 0.29 + 3000 * 0.08 + 250 * 0.3 + 520 * 0) / (900 + 3000 + 250 + 520);
    assert.equal(await aprFila.locator("dd").innerText(), `${(Math.round(esperado * 1000) / 10).toFixed(1)}%`);
    assert.equal(await page.getByRole("button", { name: "Detalle de Saldada" }).locator(".s-date-chip").innerText(), "—");
    assert.equal(await page.getByRole("button", { name: "Detalle de Multa" }).locator(".s-date-chip").innerText(), "Sin día");
    // El detalle de Tarjeta cara sigue abierto desde la ronda 1.
    await page.getByRole("group", { name: "Detalle de Tarjeta cara" }).getByText("Lugar en Avalancha · Bola de nieve").waitFor();

    await noOverflow(page, tag);
    await page.screenshot({ path: `qa-screenshots/60-pasivos-${tag}.png`, fullPage: true });
    assert.deepEqual(errors, [], `${tag}: sin errores de página`);
    await context.close();
  }
  // Editing errors must not disappear when a mobile user changes creditors.
  for (const width of [320, 390, 430]) {
    const { context, page, errors } = await open(width, 844);
    const tarjeta = page.getByRole("button", { name: "Detalle de Tarjeta cara" });
    const otro = page.getByRole("button", { name: "Detalle de Préstamo estudiantil" });
    const dia = page.getByLabel("Día de Tarjeta cara", { exact: true });
    const stored = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)).debts.find(d => d.id === 1).dueDay, key);
    await tarjeta.click();
    await dia.fill("32");
    await dia.press("Enter");
    await page.locator('input[aria-label="Día de Tarjeta cara"][data-inline-draft="dirty"]').waitFor();
    assert.equal(await stored(), 10);
    let prompts = 0;
    const reject = async dialog => { prompts++; assert.match(dialog.message(), /descartar/i); await dialog.dismiss(); };
    page.on("dialog", reject);
    await otro.click();
    assert.equal(prompts, 1, `${width}: another creditor asks before discarding the failed edit`);
    assert.equal(await dia.inputValue(), "32");
    assert.equal(await tarjeta.getAttribute("aria-expanded"), "true");
    assert.equal(await otro.getAttribute("aria-expanded"), "false");
    assert.equal(await otro.evaluate(button => document.activeElement === button), true, `${width}: focus stays on intentional tap`);
    await page.getByLabel("Buscar acreedor").fill("prestamo");
    assert.equal(prompts, 2, `${width}: search that hides the creditor asks first`);
    assert.equal(await page.getByLabel("Buscar acreedor").inputValue(), "");
    assert.equal(await dia.inputValue(), "32");
    await page.getByLabel("Filtrar acreedores").selectOption("liquidated");
    assert.equal(prompts, 3, `${width}: filter that hides the creditor asks first`);
    assert.equal(await page.getByLabel("Filtrar acreedores").inputValue(), "all");
    assert.equal(await dia.inputValue(), "32");
    await page.evaluate(() => { location.hash = "#/plan/hoy"; });
    await page.waitForURL(url => url.hash === "#/plan/pasivos");
    assert.equal(prompts, 4, `${width}: route navigation still protects the draft`);
    assert.equal(await dia.inputValue(), "32");
    await dia.fill("18");
    await dia.press("Enter");
    for (let i = 0; i < 50 && await stored() !== 18; i++) await new Promise(resolve => setTimeout(resolve, 50));
    await page.locator('input[aria-label="Día de Tarjeta cara"]:not([data-inline-draft])').waitFor();
    await otro.click();
    assert.equal(prompts, 4, `${width}: saved edit allows immediate creditor switch`);
    assert.equal(await otro.getAttribute("aria-expanded"), "true");
    assert.equal(await stored(), 18);
    await tarjeta.click();
    await dia.fill("32");
    await dia.press("Enter");
    await page.locator('input[aria-label="Día de Tarjeta cara"][data-inline-draft="dirty"]').waitFor();
    page.off("dialog", reject);
    page.once("dialog", d => d.accept());
    await tarjeta.click();
    assert.equal(await tarjeta.getAttribute("aria-expanded"), "false");
    await tarjeta.click();
    assert.equal(await dia.inputValue(), "18");
    assert.equal(await stored(), 18);
    const cobranza = page.getByRole("button", { name: "Datos y cobranza" });
    await cobranza.click();
    const oferta = page.getByLabel("Oferta de Tarjeta cara", { exact: true });
    await oferta.fill("12.345");
    await oferta.press("Enter");
    await page.locator('input[aria-label="Oferta de Tarjeta cara"][data-inline-draft="dirty"]').waitFor();
    page.once("dialog", d => d.dismiss());
    await cobranza.click();
    assert.equal(await cobranza.getAttribute("aria-expanded"), "true");
    assert.equal(await oferta.inputValue(), "12.345");
    await oferta.press("Escape");
    await cobranza.click();
    assert.equal(await cobranza.getAttribute("aria-expanded"), "false");
    await noOverflow(page, `draft ${width}`);
    assert.deepEqual(errors, []);
    await context.close();
    console.log("PASS creditor edit scope and recovery", width);
  }
  for (const width of [320, 430, 550]) {
    const { context, page, errors } = await open(width, 844);
    await filterLabelsFit(page, String(width));
    await noOverflow(page, `filtros ${width}`);
    await page.locator(".s-pas-filtros").screenshot({ path: `qa-screenshots/pasivos-filtros-${width}.png` });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    await filterLabelsFit(page, `${width} texto 200%`);
    await noOverflow(page, `filtros ${width} texto 200%`);
    await page.locator(".s-pas-filtros").screenshot({ path: `qa-screenshots/pasivos-filtros-${width}-200.png` });
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log("PASS Pasivos en el navegador: detalle a lo ancho, filtro legible, búsqueda sin tildes; lo atrasado primero; más urgente arriba y qué falta; APR ponderado honesto");
} finally {
  await browser.close();
}
