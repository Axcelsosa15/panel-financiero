/**
 * Reloj de arriba y paso al día nuevo a las 12:00 AM, en navegador real.
 * Solo en CI (necesita `vite preview` y Chromium). Modelo sintético.
 *
 * Lo que fija:
 *  1) iPhone, diseño nuevo, panel abierto a las 11:59:40 PM: el reloj cuenta
 *     hacia las 12:00 AM, a la medianoche el panel entero pasa solo al día
 *     nuevo (fecha de arriba, formulario de Gasto rápido) y sale el aviso.
 *  2) Escritorio, panel completo, con el teléfono «dormido»: la hora salta de
 *     10 PM a 7 AM sin que corran los temporizadores; al volver a la app el
 *     panel se pone al día solo y avisa.
 *  3) Nada se sale de la pantalla del iPhone y el reloj cabe en la barra.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = "http://127.0.0.1:4173/panel-financiero/#";
const key = "panel-financiero-model-v1";
const model = seedToModel(initialData());
const ny = (text) => new Date(`${text}-05:00`);

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
await mkdir("qa-screenshots", { recursive: true });

async function open(options, time) {
  const context = await browser.newContext({
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
    timezoneId: "America/New_York",
    locale: "es-US",
    ...options,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.addInitScript(({ key, model }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
  }, { key, model });
  await page.clock.install({ time });
  return { context, page, errors };
}

async function noOverflow(page, label) {
  const actual = await page.evaluate(() => ({ v: innerWidth, w: document.documentElement.scrollWidth }));
  assert.ok(actual.w <= actual.v + 2, `${label}: algo se sale de la pantalla ${JSON.stringify(actual)}`);
}

const text = async (locator) => (await locator.textContent()).replace(/\s+/g, " ").trim();

try {
  // 1) iPhone, diseño nuevo, en vivo a la medianoche.
  const phone = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, ny("2026-12-18T23:59:40"));
  const p = phone.page;
  await p.goto(`${base}/hoy`);
  const clock = p.locator(".s-top .day-clock");
  await clock.waitFor();
  const eyebrow = p.locator(".s-page-head .s-eyebrow");
  assert.match(await text(eyebrow), /viernes 18 de diciembre/, "antes de medianoche el panel dice viernes 18");
  assert.match(await text(clock), /11:59:\d\d PM/, "el reloj muestra la hora");
  assert.match(await text(clock), /Día nuevo en \d\ds/, "cuenta regresiva a las 12:00 AM");
  assert.match(await clock.getAttribute("aria-label"), /cambio de fecha a medianoche/);


  // El reloj cabe en la barra del iPhone, junto a la «P.», sin dar otra fila.
  const box = await clock.boundingBox();
  const top = await p.locator(".s-top").boundingBox();
  assert.ok(box && box.x >= 0 && box.x + box.width <= 390 + 1, `iPhone: el reloj cabe (${JSON.stringify(box)})`);
  assert.ok(top.height <= 64, `iPhone: la barra de arriba mide ${top.height}px (máximo 64)`);
  await noOverflow(p, "iPhone antes");
  await p.locator(".s-top").screenshot({ path: "qa-screenshots/70-reloj-iphone.png" });

  // Un formulario abierto con la fecha de hoy y un monto a medio escribir.
  await p.getByRole("button", { name: "Gasto rápido" }).last().click();
  const sheetDate = p.locator(".s-sheet input[type=date]");
  await sheetDate.waitFor();
  assert.equal(await sheetDate.inputValue(), "2026-12-18");
  await p.locator("#s-quick-amount").fill("7");

  // Pasa la medianoche: lo escrito no se pierde.
  await p.clock.runFor(30_000);
  const notice = p.locator(".day-notice");
  await notice.filter({ hasText: "sábado 19 de diciembre" }).waitFor();
  assert.match(await text(notice), /Lo que estás escribiendo sigue ahí/, "el aviso dice que el formulario espera");
  assert.equal(await p.locator("#s-quick-amount").inputValue(), "7", "a medianoche no se borra lo que escribías");
  assert.match(await text(clock), /12:00:\d\d AM/);
  assert.match(await text(clock), /Día nuevo en 23h 59m \d\ds/, "la cuenta empieza el día nuevo");

  // Al dejar el formulario, las pestañas pasan al día nuevo.
  await p.keyboard.press("Escape");
  assert.equal(await p.locator(".s-sheet").count(), 0, "el formulario se cerró al dejarlo");
  await notice.filter({ hasText: "ya muestra el sábado 19 de diciembre" }).waitFor();
  assert.match(await text(eyebrow), /sábado 19 de diciembre/, "después de medianoche la fecha de arriba cambió sola");
  await p.getByRole("button", { name: "Gasto rápido" }).last().click();
  await sheetDate.waitFor();
  assert.equal(await sheetDate.inputValue(), "2026-12-19", "el formulario nuevo trae la fecha nueva");
  await p.keyboard.press("Escape");
  await noOverflow(p, "iPhone después");
  await p.screenshot({ path: "qa-screenshots/71-dia-nuevo-iphone.png" });

  // El aviso se cierra.
  await p.getByRole("button", { name: "Cerrar aviso de día nuevo" }).click();
  await notice.waitFor({ state: "detached" });
  assert.deepEqual(phone.errors, []);
  await phone.context.close();

  // 2) Escritorio, panel completo, con los temporizadores dormidos.
  const desk = await open({ viewport: { width: 1440, height: 900 } }, ny("2026-12-18T22:00:00"));
  const d = desk.page;
  await d.goto(`${base}/panorama`);
  const deskClock = d.locator(".shell-top .day-clock");
  await deskClock.waitFor();
  const today = d.locator(".shell-today");
  assert.match(await text(today), /Hoy 18\/12\/2026/);
  assert.match(await text(deskClock), /10:00:\d\d PM/);
  assert.match(await text(deskClock), /Día nuevo en 1h 59m \d\ds|Día nuevo en 2h 00m 00s/);
  await d.locator(".shell-context").screenshot({ path: "qa-screenshots/72-reloj-escritorio.png" });

  // La hora salta (pantalla apagada toda la noche) y la app vuelve a primer plano.
  await d.clock.setSystemTime(ny("2026-12-19T07:00:00"));
  await d.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await d.locator(".day-notice").filter({ hasText: "sábado 19 de diciembre" }).waitFor();
  assert.match(await text(today), /Hoy 19\/12\/2026/, "el panel completo también pasó al día nuevo");
  await d.clock.runFor(2_000);
  assert.match(await text(deskClock), /7:00:\d\d AM/);
  assert.match(await text(deskClock), /Día nuevo en 1[67]h \d\dm \d\ds/);
  await noOverflow(d, "escritorio");
  assert.deepEqual(desk.errors, []);
  await desk.context.close();

  // 3) iPhone, panel completo: la línea de «Hoy» va en una fila y la cuenta
  // se lee como duración («2h 00m»), nunca como una hora sin AM/PM.
  const classic = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, ny("2026-12-18T22:00:00"));
  const c = classic.page;
  await c.goto(`${base}/mapa-financiero`);
  const line = c.locator(".shell-top .shell-today");
  await line.waitFor();
  const visible = (await line.innerText()).replace(/\s+/g, " ").trim();
  assert.match(visible, /^Hoy 18\/12 · (2h 00m|1h 59m)$/, `línea de Hoy en el teléfono: «${visible}»`);
  assert.ok(!/\d:\d\d(?!\s?[AP]M)/.test(visible), `una hora sin AM/PM en «${visible}»`);
  const rows = await c.evaluate(() => {
    const ctx = document.querySelector(".shell-top .shell-context");
    const lineHeight = parseFloat(getComputedStyle(ctx).lineHeight) || 18;
    return Math.round(ctx.getBoundingClientRect().height / lineHeight);
  });
  assert.equal(rows, 1, "la línea de contexto del panel completo cabe en una fila");
  await c.locator(".shell-top").screenshot({ path: "qa-screenshots/73-reloj-iphone-completo.png" });
  assert.deepEqual(classic.errors, []);
  await classic.context.close();

  for (const width of [320, 430]) {
    const compact = await open({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true }, ny("2026-12-18T13:00:00"));
    await compact.page.goto(`${base}/herramientas/todas`);
    const timer = compact.page.locator(".s-top .day-clock");
    await timer.waitFor();
    assert.match(await text(timer), /Día nuevo en 11h 00m/);
    assert.match(await timer.getAttribute("aria-label"), /medianoche/);
    await noOverflow(compact.page, `reloj ${width}`);
    assert.deepEqual(compact.errors, []);
    await compact.context.close();
  }
  console.log("verify-dayclock-browser: ok");
} finally {
  await browser.close();
}
