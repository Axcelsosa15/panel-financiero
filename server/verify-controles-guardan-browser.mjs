/**
 * Lo que se elige en una casilla, un selector o una fecha es lo que se guarda.
 * La cola de guardado corre la acción después del gesto; si el valor se lee
 * ahí, React ya devolvió el control al anterior y el cambio se pierde.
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
const month = raw.months[0];
const day = `${month.year}-${String(month.month).padStart(2, "0")}-15`;
raw.transactions.push({ monthLabel: month.label, week: 3, section: "fijo", name: "Luz QA", date: day, amount: 60, sortOrder: 1 });
raw.debts.push({ name: "Deuda QA", currentBalance: 1500, originalBalance: 2000, apr: 0.16, minPayment: 80, dueDay: 16, sortOrder: 1 });
const model = seedToModel(raw);
model.accounts.push({ id: 101, name: "Banco QA", kind: "banco", openingBalance: 900, sortOrder: 1 });
const monthId = model.months[0].id;

await mkdir("qa-screenshots", { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.clock.install({ time: new Date(`${day}T12:00:00`) });
  await page.addInitScript(({ key, model }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
    localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily: "actual", full: "actual" }));
  }, { key, model });
  const saved = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  /** Espera a que lo guardado sea lo elegido (a mano: el CSP bloquea waitForFunction). */
  const queda = async (leer, valor, label) => {
    for (let i = 0; i < 60 && leer(await saved()) !== valor; i += 1) await page.waitForTimeout(50);
    assert.equal(leer(await saved()), valor, label);
  };
  const luz = (m) => m.txns.find((row) => row.name === "Luz QA");

  for (const [ruta, selector] of [
    ["/plan/mes", '.s-mes .s-mrow[data-section="fijo"] .s-mrow-paid input'],
    [`/mes/${monthId}/semana/3`, '.semana-tower .check:has-text("Pagado") input'],
    [`/mes/${monthId}/dia/${day}`, '.dia-tower .check:has-text("Pagado") input'],
  ]) {
    await page.goto(base + ruta);
    // A hash change can keep the previous lazy page alive until the new
    // chunk commits. Both Semana and Día have a Pagado checkbox; waiting on
    // an unscoped selector can click Semana while the URL already says Día.
    const casilla = page.locator(selector).first();
    await casilla.waitFor({ state: "visible" });
    for (const pagado of [1, null]) {
      await casilla.click();
      await queda((m) => luz(m).paid, pagado, `${ruta}: «Pagado» queda ${pagado ? "marcado" : "sin marcar"}`);
      await page.waitForTimeout(80);
      assert.equal(await casilla.isChecked(), pagado === 1, `${ruta}: la casilla enseña lo guardado`);
    }
  }
  console.log("ok  «Pagado» se marca y se quita en Mes, Semana y Día");

  await page.goto(`${base}/cuentas`);
  await page.getByLabel("Tipo de Banco QA").selectOption("efectivo");
  await queda((m) => m.accounts[0].kind, "efectivo", "tipo de cuenta");
  await page.goto(`${base}/deudas`);
  await page.locator("button.credit-toggle").first().click();
  const limite = page.getByLabel("Fecha límite de oferta de Deuda QA");
  await limite.waitFor({ state: "attached" });
  await limite.evaluate((el, v) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, day);
  await queda((m) => m.debts.find((d) => d.name === "Deuda QA").settlementDeadline, day, "fecha límite de la oferta");
  await page.goto(`${base}/simulador`);
  const estrategia = page.getByLabel("Estrategia", { exact: true }).first();
  await estrategia.waitFor();
  const antes = (await saved()).settings.strategy;
  const otra = await estrategia.evaluate((el, a) => [...el.options].map((o) => o.value).find((v) => v !== a), antes);
  await estrategia.selectOption(otra);
  assert.equal((await saved()).settings.strategy, antes, "seleccionar en Simulador solo cambia el escenario");
  await page.getByRole("button", { name: "Aplicar cambios al plan" }).click();
  await queda((m) => m.settings.strategy, otra, "estrategia de deudas");
  console.log("ok  tipo de cuenta, fecha límite y estrategia guardan lo elegido");
  await context.close();

  // La emoción después de guardar (L2-16): se marca y se quita con un toque en
  // Editar movimiento, solo en gastos variables.
  for (const daily of ["actual", "v3"]) for (const width of [320, 390]) {
    const label = `emoción ${daily} ${width}`;
    const conGasto = structuredClone(model);
    const base0 = conGasto.txns.find((row) => row.name === "Luz QA");
    conGasto.txns.push({ ...base0, id: 9001, section: "variable", name: null, notes: "Cena QA", amount: 25, mood: null, paid: null });
    const cx = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
    const p = await cx.newPage();
    const errores = [];
    p.on("pageerror", (error) => errores.push(String(error)));
    await p.clock.setFixedTime(new Date(`${day}T12:00:00`));
    await p.addInitScript(({ key, model, daily }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
      localStorage.setItem("panel-financiero-layout-version", daily);
      localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily, full: "actual" }));
    }, { key, model: conGasto, daily });
    const animo = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)).txns.find((row) => row.id === 9001).mood, key);
    await p.goto(`${base}/hoy`);
    const fila = p.locator("#mov-9001");
    await fila.locator(".s-txn-row").click();
    const grupo = fila.getByRole("group", { name: /¿Cómo te sentías\?/ });
    const aburrido = grupo.getByRole("button", { name: "Aburrido", exact: true });
    assert.ok(await grupo.getByRole("button").evaluateAll((all) => all.length === 5 && all.every((n) => n.getBoundingClientRect().height >= 44)), `${label}: 5 emociones táctiles`);
    await aburrido.click();
    await fila.locator(".s-txn-row small").getByText(/Aburrido/).waitFor();
    assert.equal(await animo(), "aburrido", `${label}: se guarda al tocar`);
    assert.equal(await aburrido.getAttribute("aria-pressed"), "true");
    await grupo.getByRole("button", { name: "Estresado", exact: true }).click();
    await fila.locator(".s-txn-row small").getByText(/Estresado/).waitFor();
    assert.equal(await animo(), "estresado", `${label}: se cambia`);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: no se sale`);
    await fila.screenshot({ path: `qa-screenshots/71-emocion-editar-${daily}-${width}.png` });
    await p.goto(`${base}/hoy/patrones`);
    // Con pocos días Patrones solo cuenta el día: antes de marcarla eran 0.
    await p.getByRole("img", { name: /^1 de \d+ días registrados$/ }).waitFor();
    await p.goto(`${base}/hoy#mov-9001`);
    await grupo.getByRole("button", { name: "Estresado", exact: true }).click();
    await fila.locator(".s-txn-row small").getByText(/Estresado/).waitFor({ state: "detached" });
    assert.equal(await animo(), null, `${label}: otro toque la quita`);
    // Un gasto fijo no la pregunta.
    const luzId = base0.id;
    await p.locator(`#mov-${luzId} .s-txn-row`).click();
    await p.locator(`#mov-${luzId} .s-txn-form`).waitFor();
    assert.equal(await p.locator(`#mov-${luzId} .s-mood`).count(), 0, `${label}: un gasto fijo no la pregunta`);
    assert.deepEqual(errores, []);
    await cx.close();
    console.log(`ok  ${label}`);
  }
} finally {
  await browser.close();
}
