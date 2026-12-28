/**
 * Revisión en teléfono (390×844, tamaño de iPhone): abre cada página del panel
 * clásico y del modo simple, guarda una captura completa y anota problemas que
 * se ven en el teléfono aunque la página no se salga de la pantalla:
 *  - cosas que quedan fuera del borde (sin estar en una tabla que se desliza),
 *  - texto cortado o que se sale de su caja,
 *  - botones y enlaces difíciles de tocar (menos de 32px de alto o 24px de ancho),
 *  - letra muy chica (menos de 11px),
 *  - campos con letra menor a 16px (el iPhone hace zoom al tocarlos),
 *  - el último botón de la página tapado por una barra fija.
 * Solo datos sintéticos. Imprime la lista; con MOBILE_STRICT=1 falla si hay algo.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = "http://127.0.0.1:4173/panel-financiero/#";
const key = "panel-financiero-model-v1";
const raw = initialData();
const first = raw.months[0];
const date = `${first.year}-${String(first.month).padStart(2, "0")}-03`;
const today = `${first.year}-${String(first.month).padStart(2, "0")}-15`;
raw.debts.push({ name: "Deuda QA con nombre largo", currentBalance: 1500, originalBalance: 2000, apr: 0.16, minPayment: 80, dueDay: 16, sortOrder: 1 });
raw.transactions.push({ monthLabel: first.label, week: 1, section: "ingreso", name: "Salario QA", date, amount: 540, sortOrder: 1 });
raw.transactions.push({ monthLabel: first.label, week: 1, section: "variable", name: "Comida en el supermercado QA", date, amount: 25, sortOrder: 2 });
raw.budget.push({ group: "ingreso", name: "Salario QA", monthlyAmount: 2000, sortOrder: 1 });
raw.budget.push({ group: "fijo", name: "Renta QA", monthlyAmount: 600, dueDay: 5, sortOrder: 2 });
const model = seedToModel(raw);
model.accounts.push({ id: 101, name: "Banco QA", kind: "banco", openingBalance: 900, sortOrder: 1 });
const monthId = model.months[0].id;

const ROUTES = [
  "/panorama", "/detalle", "/mes", `/mes/${monthId}`, `/mes/${monthId}/reporte`, `/mes/${monthId}/semana/1`, `/mes/${monthId}/dia/${date}`,
  "/presupuesto", "/presupuesto/2", "/proximos", "/mapa-financiero", "/mapa-bancario", "/anual", "/cheque", "/cuentas", "/deudas",
  "/balance", "/equity", "/prop-firms", "/etapas", "/simulador", "/categorias", "/ajustes", "/avisos", "/ayuda",
  "/hoy", "/hoy/anotar", "/hoy/cierre", "/rutina", "/plan", "/plan/pendientes", "/plan/presupuesto",
  "/plan/presupuesto/completo", "/plan/mes", "/plan/movimientos", "/plan/pasivos", "/plan/cheque",
  "/metas", "/metas/apartar", "/metas/ideas", "/metas/anual", "/metas/proximos", "/patrimonio",
  "/patrimonio/balance", "/patrimonio/capital", "/patrimonio/fondeo", "/herramientas", "/herramientas/simulador",
  "/herramientas/etapas", "/herramientas/categorias", "/herramientas/ajustes", "/herramientas/avisos", "/herramientas/guia", "/mas",
  "/hoy/patrones", "/hoy/retos", "/plan/pagos-fijos", "/plan/simulador", "/metas/resumen",
];

const findings = [];
const note = (kind, route, detail) => findings.push(`${kind.padEnd(9)} ${route}  ${detail}`);

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
await mkdir("qa-screenshots/movil", { recursive: true });

function audit() {
  const v = innerWidth;
  const out = { overflow: document.documentElement.scrollWidth - v, offscreen: [], clipped: [], spill: [], small: [], tiny: [], zoom: [] };
  const visible = (r, s) => r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0;
  const inScroller = (n) => {
    for (let p = n.parentElement; p; p = p.parentElement) {
      if (p === document.body || p === document.documentElement) return false;
      const s = getComputedStyle(p);
      if (/(auto|scroll|hidden|clip)/.test(s.overflowX)) return true;
    }
    return false;
  };
  const text = (n) => (n.getAttribute("aria-label") || n.innerText || n.value || n.placeholder || "").trim().replace(/\s+/g, " ").slice(0, 45);
  const desc = (n) => `${n.tagName.toLowerCase()}${n.classList.length ? "." + [...n.classList].slice(0, 2).join(".") : ""} «${text(n)}»`;
  const off = new Set();
  for (const n of document.querySelectorAll("body *")) {
    const r = n.getBoundingClientRect();
    const s = getComputedStyle(n);
    if (!visible(r, s)) continue;
    const leaf = [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
    if ((r.right > v + 2 || r.left < -2) && s.position !== "fixed" && !inScroller(n)) {
      off.add(n);
      if (!off.has(n.parentElement)) out.offscreen.push(`${desc(n)} ${Math.round(r.left)}→${Math.round(r.right)}px`);
    }
    if (leaf && n.scrollWidth > n.clientWidth + 1 && n.clientWidth > 2 && s.display !== "inline") {
      if (/(hidden|clip)/.test(s.overflowX)) out.clipped.push(`${desc(n)} ${n.clientWidth}/${n.scrollWidth}px`);
      else if (!/(auto|scroll)/.test(s.overflowX)) out.spill.push(`${desc(n)} ${n.clientWidth}/${n.scrollWidth}px`);
    }
    if (leaf && parseFloat(s.fontSize) < 11) out.tiny.push(`${desc(n)} ${s.fontSize}`);
    const tag = n.tagName;
    const interactive = /^(BUTTON|SELECT|TEXTAREA|SUMMARY)$/.test(tag) || (tag === "A" && n.hasAttribute("href")) || (tag === "INPUT" && n.type !== "hidden") || n.getAttribute("role") === "button";
    if (interactive) {
      const inlineLink = tag === "A" && s.display === "inline" && /^(P|LI|SPAN|SMALL|DD|TD)$/.test(n.parentElement?.tagName || "");
      const box = tag === "INPUT" && /^(checkbox|radio)$/.test(n.type);
      if (!inlineLink && !box && (Math.round(r.height) < 32 || Math.round(r.width) < 24)) out.small.push(`${desc(n)} ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    if ((tag === "INPUT" && !/^(checkbox|radio|range|hidden|color|file)$/.test(n.type)) || tag === "SELECT" || tag === "TEXTAREA") {
      if (parseFloat(s.fontSize) < 16) out.zoom.push(`${desc(n)} ${s.fontSize}`);
    }
  }
  return out;
}

function coveredAtBottom() {
  scrollTo(0, document.documentElement.scrollHeight);
  const fixed = [...document.querySelectorAll("body *")].filter((n) => {
    const s = getComputedStyle(n);
    const r = n.getBoundingClientRect();
    return (s.position === "fixed" || s.position === "sticky") && r.height > 0 && r.bottom >= innerHeight - 4 && r.top > innerHeight / 2;
  });
  if (!fixed.length) return "";
  const items = [...document.querySelectorAll(":is(main, .s-main) :is(button, a[href], input, select)")].filter((n) => {
    const r = n.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && !fixed.some((f) => f.contains(n));
  });
  const last = items.at(-1);
  if (!last) return "";
  const r = last.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, Math.min(r.top + r.height / 2, innerHeight - 1));
  if (hit && !last.contains(hit) && !hit.contains(last) && fixed.some((f) => f.contains(hit))) {
    return `«${(last.innerText || last.getAttribute("aria-label") || "").trim().slice(0, 40)}» queda debajo de la barra fija`;
  }
  return "";
}

try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: "reduce",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error).slice(0, 200)));
  await page.addInitScript(({ key, model }) => {
    if (!/^https?:$/.test(location.protocol)) return;
    localStorage.setItem(key, JSON.stringify(model));
  }, { key, model });

  for (const route of ROUTES) {
    errors.length = 0;
    try {
      await page.goto("about:blank");
      await page.goto(base + route);
      await page.locator("main, .s-main").first().waitFor();
      await page.waitForTimeout(250);
    } catch (error) {
      note("NO ABRE", route, String(error.message).split("\n")[0].slice(0, 140));
      continue;
    }
    for (const e of errors.splice(0)) note("ERROR", route, e);
    const name = route.replace(/^\//, "").replace(/\//g, "_").replace(/[^a-z0-9_-]/gi, "") || "raiz";
    await page.screenshot({ path: `qa-screenshots/movil/${name}.png`, fullPage: true });
    const a = await page.evaluate(audit);
    if (a.overflow > 2) note("DESBORDE", route, `la página mide ${a.overflow}px más que la pantalla`);
    for (const x of a.offscreen.slice(0, 6)) note("FUERA", route, x);
    for (const x of a.spill.slice(0, 6)) note("SE SALE", route, x);
    for (const x of a.clipped.slice(0, 6)) note("CORTADO", route, x);
    for (const x of a.tiny.slice(0, 4)) note("LETRA", route, x);
    for (const x of a.zoom.slice(0, 4)) note("ZOOM", route, x);
    if (a.small.length) note("TOQUE", route, `${a.small.length} chicos: ${a.small.slice(0, 5).join(" | ")}`);
    const covered = await page.evaluate(coveredAtBottom);
    if (covered) note("TAPADO", route, covered);
    console.log(`ok  ${route}`);
  }
  await context.close();
} finally {
  await browser.close();
}

console.log(`\n--- ${findings.length} hallazgos móvil ---`);
for (const line of findings) console.log(line);
if (process.env.MOBILE_STRICT === "1") assert.equal(findings.length, 0, `la revisión en teléfono encontró problemas: ${findings.slice(0, 6).join(" | ")}`);
console.log("\nMobile audit done.");
