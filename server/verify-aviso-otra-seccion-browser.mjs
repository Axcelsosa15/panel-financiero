// AUD-032 (#797): un gasto «variable» o «ahorro» con el nombre de una deuda no
// cuenta como pago, y se avisa. El aviso salía solo en Pasivos (modo diario);
// aquí se comprueba también en Deudas del panel completo, en teléfono y
// computadora, y que sin ese gasto no sale.
import "./browserFailureAnnotation.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const AVISO = "Gastos variables o de ahorro con el nombre de una deuda";
const today = new Date(2026, 11, 16);
function modelo(conGasolina) {
  const m = structuredClone(seedToModel(initialData(today)));
  const month = m.months[0];
  m.accounts = [{ id: 1, kind: "banco", name: "Banco QA", openingBalance: 5000, sortOrder: 1 }];
  m.debts = [{ id: 1, name: "Carro", currentBalance: 5000, originalBalance: 5000, minPayment: 350, apr: 0.07, dueDay: 15, sortOrder: 1 }];
  const txn = (id, section, amount, date) => ({ id, monthId: month.id, week: 1, section, name: "Carro", amount, date, accountId: 1, sortOrder: id });
  m.txns = [txn(1, "fijo", 350, "2026-12-05")];
  if (conGasolina) m.txns.push(txn(2, "variable", 40, "2026-12-06"));
  return m;
}
const origin = process.env.AVISO_BROWSER_ORIGIN || "http://127.0.0.1:4173/";
const base = origin + "panel-financiero/#";
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
let fallos = 0;
async function check(nombre, fn) {
  try { await fn(); console.log("PASS", nombre); } catch (error) { fallos += 1; console.error("FAIL", nombre, error?.message || error); }
}
try {
  for (const [daily, ruta] of [["v3", "/plan/pasivos"], ["actual", "/deudas"]]) for (const width of [390, 1280]) for (const conGasolina of [true, false]) {
    await check(`${daily} ${ruta} ${width} ${conGasolina ? "con" : "sin"} gasolina «Carro» en variable`, async () => {
      const movil = width < 700;
      const cx = await browser.newContext({ viewport: { width, height: 900 }, isMobile: movil, hasTouch: movil, serviceWorkers: "block" });
      await cx.route("**/*", (r) => r.request().url().startsWith(origin) ? r.continue() : r.abort());
      const p = await cx.newPage(); p.setDefaultTimeout(10000);
      await p.clock.setFixedTime(new Date("2026-12-16T12:00:00"));
      const errores = []; p.on("pageerror", (e) => errores.push(e.message));
      await p.addInitScript(({ m, daily }) => {
        localStorage.setItem("panel-financiero-model-v1", JSON.stringify(m));
        localStorage.setItem("panel-financiero-layout-version", daily);
        localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily, full: "actual" }));
      }, { m: modelo(conGasolina), daily });
      try {
        await p.goto(base + ruta);
        await p.getByText("Carro", { exact: false }).first().waitFor();
        const aviso = p.getByText(AVISO, { exact: false });
        if (conGasolina) {
          await aviso.first().waitFor();
          const texto = await aviso.first().innerText();
          assert.match(texto, /Carro/, "el aviso nombra la deuda");
          assert.match(texto, /No cuentan como pago/);
          assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "no se sale de lado");
        } else {
          await p.waitForTimeout(500);
          assert.equal(await aviso.count(), 0, "sin gasto variable con ese nombre no hay aviso");
        }
        assert.deepEqual(errores, [], "sin errores de página");
      } finally { await cx.close(); }
    });
  }
} finally { await browser.close(); }
if (fallos) { console.error(`${fallos} prueba(s) del aviso fallaron`); process.exit(1); }
console.log("PASS aviso de otra sección en Pasivos y Deudas");
