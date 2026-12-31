/**
 * Revisión de iPhone con WebKit (el motor de Safari), no con Chromium.
 *
 * Abre cada pantalla del modo simple y del panel clásico en los anchos de iPhone
 * de 320 a 440 px (oscuro también a 390), y anota lo
 * que en un iPhone se ve roto aunque Chrome no lo muestre:
 *  - página más ancha que la pantalla, cosas fuera del borde, texto cortado,
 *  - toques de menos de 44px (la medida de Apple),
 *  - campos con letra menor a 16px (Safari hace zoom al tocarlos),
 *  - errores de la página o de la consola,
 *  - la barra de abajo que se mueve o la página que salta al cambiar de pestaña.
 * Guarda capturas JPEG en qa-screenshots/iphone-webkit/ y el informe en
 * qa-screenshots/iphone-webkit/informe.json. Solo datos sintéticos.
 *
 * No es un iPhone de verdad: WebKit en Linux no tiene teclado en pantalla, ni
 * muesca, ni la barra de Safari que se encoge. Eso sigue en la prueba del iPhone.
 *
 * Uso: con la preview de Pages corriendo en :4173
 *   node server/iphone-webkit-audit.mjs            (todo)
 *   IPHONE_ROUTES=/hoy,/plan node server/iphone-webkit-audit.mjs
 *   IPHONE_STRICT=1 …  falla si hay hallazgos.
 *   IPHONE_STRICT=graves …  falla solo con lo grave (es lo que corre en cada PR).
 */
import { mkdir, writeFile } from "node:fs/promises";
import { webkit } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = "http://127.0.0.1:4173/panel-financiero/#";
const key = "panel-financiero-model-v1";
const out = "qa-screenshots/iphone-webkit";
const raw = initialData();
const first = raw.months[0];
const date = `${first.year}-${String(first.month).padStart(2, "0")}-03`;
const today = `${first.year}-${String(first.month).padStart(2, "0")}-15`;
raw.debts.push({ name: "Deuda QA con nombre largo para ver si cabe", currentBalance: 1500, originalBalance: 2000, apr: 0.16, minPayment: 80, dueDay: 16, sortOrder: 1 });
raw.transactions.push({ monthLabel: first.label, week: 1, section: "ingreso", name: "Salario QA", date, amount: 540, sortOrder: 1 });
raw.transactions.push({ monthLabel: first.label, week: 1, section: "variable", name: "Comida en el supermercado del barrio QA", date, amount: 25, sortOrder: 2 });
raw.budget.push({ group: "ingreso", name: "Salario QA", monthlyAmount: 2000, sortOrder: 1 });
raw.budget.push({ group: "fijo", name: "Renta QA", monthlyAmount: 600, dueDay: 5, sortOrder: 2 });
const model = seedToModel(raw);
model.accounts.push({ id: 101, name: "Banco QA", kind: "banco", openingBalance: 900, sortOrder: 1 });
const monthId = model.months[0].id;

// Las del modo simple llevan captura completa: son las que Axcel usa en el iPhone.
const SIMPLE = [
  "/hoy", "/hoy/anotar", "/hoy/cierre", "/hoy/patrones", "/hoy/retos", "/rutina",
  "/plan", "/plan/pendientes", "/plan/presupuesto", "/plan/presupuesto/completo", "/plan/mes", "/plan/movimientos",
  "/plan/pasivos", "/plan/cheque", "/plan/pagos-fijos", "/plan/simulador",
  "/metas", "/metas/apartar", "/metas/ideas", "/metas/anual", "/metas/proximos", "/metas/resumen",
  "/patrimonio", "/patrimonio/balance", "/patrimonio/capital", "/patrimonio/fondeo",
  "/herramientas", "/herramientas/simulador", "/herramientas/etapas", "/herramientas/categorias",
  "/herramientas/ajustes", "/herramientas/avisos", "/herramientas/guia", "/mas",
];
const CLASSIC = [
  "/panorama", "/detalle", "/mes", `/mes/${monthId}`, `/mes/${monthId}/reporte`, `/mes/${monthId}/semana/1`, `/mes/${monthId}/dia/${date}`,
  "/presupuesto", "/proximos", "/mapa-financiero", "/mapa-bancario", "/anual", "/cheque", "/cuentas", "/deudas",
  "/balance", "/equity", "/prop-firms", "/etapas", "/simulador", "/categorias", "/ajustes", "/avisos", "/ayuda",
];
const only = (process.env.IPHONE_ROUTES || "").split(",").map((s) => s.trim()).filter(Boolean);
const ROUTES = only.length ? only : [...SIMPLE, ...CLASSIC];
// Anchos de iPhone de hoy: SE y mini (375), 12–14 (390), 15–16 (393),
// 16 Pro (402), Plus y Pro Max (430, 440); 320 queda como el caso más
// estrecho. El panel no tiene modo oscuro: el oscuro se revisa solo a 390,
// por los controles de formulario de Safari.
const SIZES = [
  { name: "390", width: 390, height: 844, schemes: ["light", "dark"] },
  { name: "320", width: 320, height: 568, schemes: ["light"] },
  { name: "375", width: 375, height: 667, schemes: ["light"] },
  { name: "393", width: 393, height: 852, schemes: ["light"] },
  { name: "402", width: 402, height: 874, schemes: ["light"] },
  { name: "430", width: 430, height: 932, schemes: ["light"] },
  { name: "440", width: 440, height: 956, schemes: ["light"] },
];
const ONLY_SCHEMES = process.env.IPHONE_SCHEMES ? process.env.IPHONE_SCHEMES.split(",") : null;
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";

const findings = [];
const note = (pass, kind, route, detail) => findings.push({ pass, kind, route, detail });
const slug = (route) => route.replace(/^\//, "").replace(/\//g, "_").replace(/[^a-z0-9_-]/gi, "") || "raiz";

function audit() {
  const v = innerWidth;
  const res = { overflow: document.documentElement.scrollWidth - v, offscreen: [], clipped: [], spill: [], small: [], zoom: [] };
  const visible = (r, s) => r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0;
  const inScroller = (n) => {
    for (let p = n.parentElement; p; p = p.parentElement) {
      if (p === document.body || p === document.documentElement) return false;
      if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowX)) return true;
    }
    return false;
  };
  const text = (n) => (n.getAttribute("aria-label") || n.innerText || n.value || n.placeholder || "").trim().replace(/\s+/g, " ").slice(0, 40);
  const desc = (n) => `${n.tagName.toLowerCase()}${n.classList.length ? "." + [...n.classList].slice(0, 2).join(".") : ""} «${text(n)}»`;
  const off = new Set();
  for (const n of document.querySelectorAll("body *")) {
    const r = n.getBoundingClientRect();
    const s = getComputedStyle(n);
    if (!visible(r, s)) continue;
    const leaf = [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
    if ((r.right > v + 2 || r.left < -2) && s.position !== "fixed" && !inScroller(n)) {
      off.add(n);
      if (!off.has(n.parentElement)) res.offscreen.push(`${desc(n)} ${Math.round(r.left)}→${Math.round(r.right)}px`);
    }
    if (leaf && n.scrollWidth > n.clientWidth + 1 && n.clientWidth > 2 && s.display !== "inline" && s.textOverflow !== "ellipsis") {
      if (/(hidden|clip)/.test(s.overflowX)) res.clipped.push(`${desc(n)} ${n.clientWidth}/${n.scrollWidth}px`);
      else if (!/(auto|scroll)/.test(s.overflowX)) res.spill.push(`${desc(n)} ${n.clientWidth}/${n.scrollWidth}px`);
    }
    const tag = n.tagName;
    const interactive = /^(BUTTON|SELECT|TEXTAREA|SUMMARY)$/.test(tag) || (tag === "A" && n.hasAttribute("href")) || (tag === "INPUT" && n.type !== "hidden") || n.getAttribute("role") === "button";
    if (interactive && !n.disabled) {
      const inlineLink = tag === "A" && s.display === "inline";
      const box = tag === "INPUT" && /^(checkbox|radio)$/.test(n.type);
      if (!inlineLink && !box && (Math.round(r.height) < 44 || Math.round(r.width) < 44)) res.small.push(`${desc(n)} ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    if ((tag === "INPUT" && !/^(checkbox|radio|range|hidden|color|file)$/.test(n.type)) || tag === "SELECT" || tag === "TEXTAREA") {
      if (parseFloat(s.fontSize) < 16) res.zoom.push(`${desc(n)} ${s.fontSize}`);
    }
  }
  return res;
}

const bar = () => {
  const n = document.querySelector(".s-flows-bottom");
  if (!n) return null;
  const r = n.getBoundingClientRect();
  return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), vh: innerHeight };
};

await mkdir(out, { recursive: true });
const browser = await webkit.launch({ headless: true });
const engineVersion = browser.version();
const counts = {};
try {
  for (const size of SIZES) {
    for (const scheme of size.schemes.filter((x) => !ONLY_SCHEMES || ONLY_SCHEMES.includes(x))) {
      const pass = `${size.name}-${scheme}`;
      const shoot = size.name === "390" && scheme === "light";
      const firstScreen = ["320", "375", "440"].includes(size.name) && scheme === "light";
      const context = await browser.newContext({
        viewport: { width: size.width, height: size.height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
        userAgent: UA, colorScheme: scheme, reducedMotion: "no-preference", locale: "es-US", timezoneId: "America/New_York",
      });
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
      const errors = [];
      page.on("pageerror", (e) => errors.push(`pageerror: ${String(e).slice(0, 180)}`));
      page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text().slice(0, 180)}`); });
      await page.addInitScript(({ key, model }) => {
        if (!/^https?:$/.test(location.protocol)) return;
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
      }, { key, model });

      for (const route of ROUTES) {
        errors.length = 0;
        try {
          await page.goto("about:blank");
          await page.goto(base + route);
          await page.locator("main, .s-main").first().waitFor();
          await page.waitForTimeout(400);
        } catch (e) {
          note(pass, "NO ABRE", route, String(e.message).split("\n")[0].slice(0, 140));
          continue;
        }
        const a = await page.evaluate(audit);
        if (a.overflow > 2) note(pass, "DESBORDE", route, `la página mide ${a.overflow}px más que la pantalla`);
        for (const x of a.offscreen.slice(0, 5)) note(pass, "FUERA", route, x);
        for (const x of a.spill.slice(0, 5)) note(pass, "SE SALE", route, x);
        for (const x of a.clipped.slice(0, 5)) note(pass, "CORTADO", route, x);
        for (const x of a.zoom.slice(0, 4)) note(pass, "ZOOM", route, x);
        if (a.small.length) note(pass, "TOQUE<44", route, `${a.small.length}: ${a.small.slice(0, 6).join(" | ")}`);
        for (const e of errors.splice(0)) note(pass, "ERROR", route, e);
        if (shoot && SIMPLE.includes(route)) await page.screenshot({ path: `${out}/${size.name}-${slug(route)}.jpg`, type: "jpeg", quality: 55, fullPage: true, scale: "css" });
        else if (firstScreen && SIMPLE.includes(route)) await page.screenshot({ path: `${out}/${size.name}-${slug(route)}.jpg`, type: "jpeg", quality: 55, scale: "css" });
        counts[pass] = (counts[pass] || 0) + 1;
      }

      // Cambiar de pestaña con la barra de abajo: la barra no se mueve y la página no salta.
      try {
        await page.goto("about:blank");
        await page.goto(base + "/hoy");
        await page.locator(".s-flows-bottom").waitFor();
        await page.waitForTimeout(400);
        const links = await page.locator(".s-flows-bottom a").count();
        const start = await page.evaluate(bar);
        for (let i = 0; i < links; i++) {
          const link = page.locator(".s-flows-bottom a").nth(i);
          const label = (await link.innerText()).trim();
          errors.length = 0;
          await link.tap();
          const samples = [];
          for (let t = 0; t < 8; t++) { samples.push(await page.evaluate(bar)); await page.waitForTimeout(60); }
          const moved = samples.filter(Boolean).map((b) => Math.abs(b.top - start.top));
          if (Math.max(0, ...moved) > 1) note(pass, "BARRA", "/hoy→" + label, `la barra de abajo se movió ${Math.max(...moved)}px al cambiar de pestaña`);
          if (start.bottom !== start.vh) note(pass, "BARRA", "/hoy", `la barra termina en ${start.bottom}px y la pantalla en ${start.vh}px`);
          for (const e of errors.splice(0)) note(pass, "ERROR", "/hoy→" + label, e);
        }
      } catch (e) {
        note(pass, "BARRA", "/hoy", `no se pudo probar el cambio de pestaña: ${String(e.message).split("\n")[0].slice(0, 120)}`);
      }

      // Gasto rápido (+): la hoja abre, entra en la pantalla y sus botones se ven.
      try {
        await page.goto("about:blank");
        await page.goto(base + "/hoy");
        await page.locator(".s-bottom-add").tap();
        await page.waitForTimeout(700);
        const sheet = await page.evaluate(() => {
          const d = document.querySelector("[role=dialog]");
          if (!d) return null;
          const r = d.getBoundingClientRect();
          const btns = [...d.querySelectorAll("button")].filter((b) => b.getBoundingClientRect().height > 0);
          const hidden = btns.filter((b) => { const q = b.getBoundingClientRect(); return q.bottom > innerHeight + 1 || q.top < -1; }).map((b) => (b.innerText || b.getAttribute("aria-label") || "").trim().slice(0, 30));
          return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight, overflow: document.documentElement.scrollWidth - innerWidth, hidden };
        });
        if (!sheet) note(pass, "HOJA", "+", "la hoja de Gasto rápido no abrió");
        else {
          if (sheet.overflow > 2) note(pass, "HOJA", "+", `con la hoja abierta la página mide ${sheet.overflow}px de más`);
          if (sheet.hidden.length) note(pass, "HOJA", "+", `botones fuera de la pantalla: ${sheet.hidden.join(" | ")}`);
        }
        if (shoot || firstScreen) await page.screenshot({ path: `${out}/${size.name}-gasto-rapido.jpg`, type: "jpeg", quality: 55, scale: "css" });
      } catch (e) {
        note(pass, "HOJA", "+", `no se pudo abrir: ${String(e.message).split("\n")[0].slice(0, 120)}`);
      }
      await context.close();
      console.log(`ok  ${pass}: ${counts[pass] || 0} pantallas`);
    }
  }
} finally {
  await browser.close();
}

await writeFile(`${out}/informe.json`, JSON.stringify({ engine: "webkit", version: engineVersion, findings }, null, 1));
const byKind = {};
for (const f of findings) byKind[f.kind] = (byKind[f.kind] || 0) + 1;
console.log(`\n--- ${findings.length} hallazgos WebKit iPhone ---`, byKind);
for (const f of findings) console.log(`${f.pass.padEnd(10)} ${f.kind.padEnd(9)} ${f.route}  ${f.detail}`);
if (process.env.IPHONE_STRICT === "1" && findings.length) process.exit(1);

// IPHONE_STRICT=graves (la usa cada PR): falla solo con lo que en un iPhone se
// ve roto. No cuentan el aviso «ResizeObserver loop» (registroErrores.js ya lo
// trata como ruido), los botones de la hoja que se ven al desplazarla ni, a
// 320 px, la barra de abajo (sus columnas llegan a 34 px pero no dejan hueco).
const GRAVES = new Set(["NO ABRE", "DESBORDE", "FUERA", "SE SALE", "CORTADO", "ZOOM", "BARRA"]);
const grave = (f) => GRAVES.has(f.kind)
  || (f.kind === "ERROR" && !/ResizeObserver loop/.test(f.detail))
  || (f.kind === "HOJA" && !/^botones fuera de la pantalla/.test(f.detail))
  || (f.kind === "TOQUE<44" && !f.pass.startsWith("320") && SIMPLE.includes(f.route));
if (process.env.IPHONE_STRICT === "graves") {
  const graves = findings.filter(grave);
  console.log(`\n--- ${graves.length} graves (fallan el PR) ---`);
  for (const f of graves) console.log(`${f.pass.padEnd(10)} ${f.kind.padEnd(9)} ${f.route}  ${f.detail}`);
  if (graves.length) process.exit(1);
}
