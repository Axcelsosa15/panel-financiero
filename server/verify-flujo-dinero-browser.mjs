/**
 * Patrimonio › Flujo en el teléfono y en la computadora, en los dos diseños:
 * los totales cuadran con lo anotado, el diagrama nombra cada grupo, nada se
 * sale a lo ancho, la tabla de meses se lee y los botones de mes cambian el mes.
 */
import "./browserFailureAnnotation.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

mkdirSync("qa-screenshots", { recursive: true });
const today = new Date("2026-12-15T12:00:00");
const raw = initialData(today);
raw.settings.householdName = "QA flujo";
const model = seedToModel(raw);
const mes = (year, month) => {
  const existe = model.months.find((row) => row.year === year && row.month === month);
  if (existe) return existe.id;
  const id = Math.max(...model.months.map((row) => row.id)) + 1;
  model.months.push({ id, label: `Hist ${month}-${year}`, year, month, kind: "history", sortOrder: 100000 + year * 100 + month });
  return id;
};
const filas = [
  [12, "ingreso", "Sueldo", 1650, 4], [12, "ingreso", "Sueldo", 1650, 18], [12, "ingreso", "Trading", 420, 10],
  [12, "fijo", "Seguro del auto con nombre largo", 210, 3], [12, "variable", "Comida", 310, 6], [12, "variable", "Gasolina", 140, 9],
  [12, "ahorro", "Fondo de emergencia", 500, 5], [12, "deuda", "Tarjeta", 250, 12],
  [12, "transferencia", "A ahorros", 900, 7],
  [11, "ingreso", "Sueldo", 1000, 4], [11, "fijo", "Renta", 1200, 3],
];
model.txns = filas.map(([month, section, name, amount, day], i) => ({
  id: i + 1, monthId: mes(2026, month), week: Math.min(4, Math.ceil(day / 7)), section, name, notes: null, amount,
  date: `2026-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`, paid: 1, sortOrder: i + 1,
  accountId: null, transferGroupId: null, transferLeg: null, time: null, mood: null, method: null,
}));
const key = "panel-financiero-model-v1";
const root = process.env.PANEL_TEST_URL || "http://127.0.0.1:4173/panel-financiero/";
const base = root + "#";
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
try {
  for (const daily of ["actual", "v3"]) {
    for (const width of [320, 390, 430, 1280]) {
      const tag = `${daily} ${width}`;
      const cx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block" });
      await cx.route("**/*", (r) => (r.request().url().startsWith(root) ? r.continue() : r.abort()));
      const p = await cx.newPage();
      p.setDefaultTimeout(10000);
      await p.clock.setFixedTime(today);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.addInitScript(({ model, key, daily }) => {
        if (localStorage.getItem(key)) return;
        localStorage.setItem(key, JSON.stringify(model));
        localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily, full: "actual" }));
      }, { model, key, daily });
      await p.goto(`${base}/patrimonio/flujo`);

      const card = p.locator(".s-flujo-mes");
      await card.waitFor();
      assert.equal(await p.getByRole("link", { name: "Flujo", exact: true }).first().getAttribute("aria-current"), "page", `${tag}: la pestaña Flujo está marcada`);
      assert.deepEqual(await card.locator(".s-flujo-totales dd").allInnerTexts(), ["$2,310", "$3,720", "$1,410"], `${tag}: la transferencia no cuenta`);
      const etiqueta = await p.locator("svg.s-flujo-svg").getAttribute("aria-label");
      for (const parte of ["Entró $3,720", "Sueldo $3,300", "Fijos $210", "Variables $450", "Ahorro $500", "Pasivos $250", "Sobrante $2,310"]) {
        assert.ok(etiqueta.includes(parte), `${tag}: el diagrama dice «${parte}»`);
      }
      // Las etiquetas del diagrama no se montan unas sobre otras.
      const choques = await p.locator("svg.s-flujo-svg").evaluate((svg) => {
        const cajas = [...svg.querySelectorAll("text")].map((t) => { const r = t.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, texto: t.textContent }; });
        const n = [];
        for (let i = 0; i < cajas.length; i++) for (let j = i + 1; j < cajas.length; j++) {
          const a = cajas[i]; const b = cajas[j];
          if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) n.push(`${a.texto} / ${b.texto}`);
        }
        return n;
      });
      assert.deepEqual(choques, [], `${tag}: etiquetas del diagrama sin montarse`);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${tag}: nada se sale a lo ancho`);

      const tabla = p.locator(".s-flujo-tabla");
      const primera = await tabla.locator("tbody tr").first().locator("th, td").allInnerTexts();
      assert.deepEqual(primera.map((t) => t.replace(/\s+/g, " ").trim()), ["Dic 2026", "$3,720", "$910", "$500 13.4%", "$2,310"], `${tag}: diciembre en la tabla`);
      const noviembre = await tabla.locator("tbody tr").nth(1).locator("td").last().innerText();
      assert.equal(noviembre, "−$200", `${tag}: noviembre quedó en negativo`);
      // Desde 390 px la tabla cabe entera; en 320, con letras más anchas, puede
      // deslizarse dentro de su tarjeta, pero la página no se sale a lo ancho.
      if (width >= 390) assert.ok(await tabla.evaluate((t) => t.getBoundingClientRect().width <= t.parentElement.getBoundingClientRect().width + 1), `${tag}: la tabla cabe sin deslizar`);

      const antes=await p.evaluate(key=>localStorage.getItem(key),key);
      const entrada=card.getByRole("button",{name:"Entró"});
      const salida=card.getByRole("button",{name:"Salió"});
      assert.ok(await entrada.evaluate(el=>el.getBoundingClientRect().height>=44),`${tag}: entrada es un control táctil`);
      await entrada.focus();
      assert.ok(await card.locator(".s-flujo-banda.is-ingreso.is-highlighted").count(),`${tag}: foco destaca los ingresos`);
      await salida.click();
      assert.equal(await salida.getAttribute("aria-pressed"),"true");
      assert.ok(await card.locator(".s-flujo-banda.is-fijo.is-highlighted").count());
      assert.ok(await card.locator(".s-flujo-banda.is-variable.is-highlighted").count());
      const comida=p.getByRole("button",{name:/Comida/});
      await comida.click();
      assert.equal(await comida.getAttribute("aria-expanded"),"true");
      assert.match(await p.locator(".s-flujo-cat-detalle:not([hidden])").innerText(),/06\/12\/2026[\s\S]*\$310/);
      await p.getByRole("button",{name:"Volver al grupo"}).click();
      assert.equal(await comida.getAttribute("aria-expanded"),"false");
      await comida.click();
      await p.getByRole("button",{name:"Ver total mensual"}).click();
      assert.equal(await comida.getAttribute("aria-expanded"),"false");
      assert.ok(await card.locator(".s-flujo-resultado").evaluate(el=>document.activeElement===el),`${tag}: regreso explícito al total`);
      assert.equal(await p.evaluate(key=>localStorage.getItem(key),key),antes,`${tag}: el desglose es solo de lectura`);

      await p.getByRole("button", { name: "Mes anterior" }).click();
      await p.locator(".s-flujo-etiqueta", { hasText: "Noviembre 2026" }).waitFor();
      assert.deepEqual(await card.locator(".s-flujo-totales dt").allInnerTexts(), ["Faltante", "Entró", "Salió"], `${tag}: noviembre dice Faltante`);
      assert.equal(await card.locator(".s-flujo-totales dd").first().innerText(), "−$200", `${tag}: el faltante lleva su signo`);
      await p.getByRole("button", { name: "Mes siguiente" }).click();
      await p.locator(".s-flujo-etiqueta", { hasText: "Diciembre 2026" }).waitFor();

      if (daily === "actual") await p.screenshot({ path: `qa-screenshots/flujo-dinero-${width}.png`, fullPage: true });
      assert.deepEqual(errors, [], `${tag}: sin errores`);
      await cx.close();
    }
  }
  console.log("PASS flujo del dinero en el navegador: totales, diagrama, tabla y meses");
} finally {
  await browser.close();
}
