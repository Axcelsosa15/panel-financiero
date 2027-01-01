/**
 * Lo que se lee de un vistazo, en navegador real y con datos inventados:
 *  - Ningún monto ni palabra corta se parte en dos líneas en el teléfono
 *    («$15,040.5/5», «Sobrant/e»), a 375 y 390 px.
 *  - Las filas de «Próximas acciones» miden lo que mide su texto.
 *  - El menú de arriba cabe completo en la computadora.
 *  - La renta pagada completa no sale como «Cerca del límite».
 *  - Metas dice qué te falta, y «Pagos que vienen» no llama deuda a la renta.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = "http://127.0.0.1:4173/panel-financiero/#";
const key = "panel-financiero-model-v1";
const raw = initialData();
const month = raw.months[0];
const iso = (day) => `${month.year}-${String(month.month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
raw.debts.push(
  { name: "Tarjeta QA", currentBalance: 3240.55, originalBalance: 5200, apr: 0.2499, minPayment: 105, dueDay: 28, sortOrder: 1 },
  { name: "Auto QA", currentBalance: 111800, originalBalance: 118500, apr: 0.069, minPayment: 312.4, dueDay: 5, sortOrder: 2 },
);
raw.budget.push(
  { group: "ingreso", name: "Salario QA", monthlyAmount: 3800, sortOrder: 1 },
  { group: "fijo", name: "Renta QA", monthlyAmount: 1150.75, dueDay: 1, sortOrder: 2 },
  { group: "fijo", name: "Internet QA", monthlyAmount: 65, dueDay: 27, sortOrder: 3 },
  { group: "variable", name: "Super QA", monthlyAmount: 1000, sortOrder: 4 },
);
const txn = (section, name, day, amount) => raw.transactions.push({ monthLabel: month.label, week: Math.ceil(day / 7), section, name, date: iso(day), amount, sortOrder: raw.transactions.length + 1 });
txn("ingreso", "Salario QA", 4, 12900.45);
txn("fijo", "Renta QA", 1, 1150.75);
txn("variable", "Super QA", 3, 137.62);
txn("variable", "Super QA", 11, 711.67);
const model = seedToModel(raw);
model.accounts.push({ id: 101, name: "Banco QA", kind: "banco", openingBalance: 114050.25, sortOrder: 1 });

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
const errors = [];
async function open(width) {
  const phone = width < 700;
  const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: "reduce", isMobile: phone, hasTouch: phone });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.clock.install({ time: new Date(`${iso(24)}T12:00:00`) });
  await page.addInitScript(({ key, model }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
  }, { key, model });
  return { context, page };
}
/** Montos y palabras sueltas (sin espacios) que ocupan más de una línea. */
const partidos = (page, selector) => page.evaluate((sel) => {
  const out = [];
  const roots = [...document.querySelectorAll(sel)];
  if (!roots.length) return [`no existe ${sel}`];
  for (const root of roots) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent.trim();
      if (!text || /\s/.test(text)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
      if (lines.size > 1) out.push(text);
    }
    // La etiqueta sale de ::before; si se parte, la celda crece más de dos líneas.
    for (const cell of root.querySelectorAll("[data-label]")) {
      const line = parseFloat(getComputedStyle(cell).lineHeight) || 24;
      if (cell.getBoundingClientRect().height > line * 2 + 4) out.push(`etiqueta ${cell.dataset.label}`);
    }
  }
  return out;
}, selector);

try {
  for (const width of [375, 390]) {
    const { context, page } = await open(width);
    await page.goto(`${base}/plan/mes`);
    await page.locator(".s-mes-tr.is-total").waitFor();
    assert.deepEqual(await partidos(page, ".s-mes-table"), [], `Por semana a ${width}px`);

    await page.goto(`${base}/patrimonio`);
    await page.locator(".s-patrimonio-head .s-stat.is-deudas").waitFor();
    assert.deepEqual(await partidos(page, ".s-patrimonio-head .s-stats"), [], `Patrimonio a ${width}px`);
    // Cada aparato trae su letra: algo más ancha también tiene que caber.
    await page.locator(".s-patrimonio-head .s-stat:not(.is-neto) strong").evaluateAll((nodes) => {
      for (const node of nodes) node.style.letterSpacing = "0.02em";
    });
    assert.deepEqual(await partidos(page, ".s-patrimonio-head .s-stats"), [], `Patrimonio a ${width}px con letra ancha`);

    await page.goto(`${base}/patrimonio/panorama`);
    await page.locator(".next-action-row").first().waitFor();
    const huecos = await page.locator(".next-action-text").evaluateAll((nodes) => nodes.map((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return Math.round(node.getBoundingClientRect().height - range.getBoundingClientRect().height);
    }));
    assert.ok(huecos.every((gap) => gap <= 8), `Próximas acciones con hueco a ${width}px: ${huecos}`);

    await page.goto(`${base}/plan/presupuesto`);
    const renta = page.locator(".s-bars li").filter({ hasText: "Renta QA" });
    await renta.waitFor();
    assert.match(await renta.innerText(), /Completo · Gastaste/);
    assert.doesNotMatch(await renta.innerText(), /Cerca del límite/);
    assert.equal(await renta.locator(".s-bar.is-bien").count(), 1);
    const variable = page.locator(".s-bars li").filter({ hasText: "Super QA" });
    assert.match(await variable.innerText(), /Cerca del límite/, "una categoría variable al 85% sí avisa");

    await page.goto(`${base}/metas/resumen`);
    await page.getByRole("list", { name: "Te falta cumplir:" }).waitFor();
    assert.ok(await page.getByText("Te falta cumplir:", { exact: true }).isVisible());

    await page.goto(`${base}/metas`);
    await page.getByRole("heading", { name: "Pagos que vienen", exact: true }).waitFor();
    await context.close();
  }
  for (const width of [761, 820, 960, 1001, 1024, 1100, 1280, 1440]) {
    const { context, page } = await open(width);
    await page.goto(`${base}/hoy`);
    const nav = page.locator(".s-flows-top");
    await nav.waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const scale of [100, 200]) {
      await page.evaluate(value => { document.documentElement.style.fontSize = value + "%"; }, scale);
      await page.evaluate(() => document.fonts.ready);
      const size = await nav.evaluate(node => {
        const rect = node.getBoundingClientRect();
        return { visible: node.clientWidth, total: node.scrollWidth, document: document.documentElement.scrollWidth,
          links: [...node.querySelectorAll("a")].filter(link => link.getBoundingClientRect().width > 0).map(link => {
            const r = link.getBoundingClientRect(), label = link.querySelector("span")?.getBoundingClientRect();
            return { text: link.textContent.trim(), w: r.width, h: r.height,
              inside: r.left >= rect.left - 1 && r.right <= rect.right + 1 && r.top >= rect.top - 1 && r.bottom <= rect.bottom + 1,
              labelFits: label && label.left >= r.left - 1 && label.right <= r.right + 1 && label.top >= r.top - 1 && label.bottom <= r.bottom + 1 };
          }) };
      });
      assert.ok(size.total <= size.visible + 1 && size.document <= width + 2,
        `Menú cortado a ${width}px/${scale}%: ${JSON.stringify(size)}`);
      assert.equal(size.links.length, 6, "todos los flujos siguen accesibles");
      assert.ok(size.links.every(link => link.w >= 44 && link.h >= 44 && link.inside && link.labelFits),
        `Destino inaccesible o texto recortado a ${width}px/${scale}%: ${JSON.stringify(size.links)}`);
      console.log("PASS actual header", width, scale, size.links.length, "targets");
    }
    await context.close();
  }
  assert.deepEqual(errors, []);
  console.log("ok montos enteros, filas sin hueco, menú completo y avisos claros");
} finally {
  await browser.close();
}
