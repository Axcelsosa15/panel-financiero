/**
 * «Para gastar» en los cuatro diseños, en 320/390/430 y escritorio: la misma
 * cifra en todas partes, sin desbordes, con lo que falta dicho en palabras y
 * sin tocar los datos. Hogares inventados. CAPTURAS=carpeta guarda imágenes.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const KEY = "panel-financiero-model-v1";
const ORIGIN=process.env.TRACE_PREVIEW_ORIGIN || "http://127.0.0.1:4173";
const BASE = ORIGIN + "/panel-financiero/#";
const HOY = "2026-12-16T12:00:00-05:00"; // miércoles; cobro sugerido el viernes 18

function hogar({ paycheck = { net: 900, hourlyNet: 0, essentials: 120, weekly: 200, floor: 100 }, rentaDia = 20, renta = 950, saldo = 1400, cuentas = true, previsto = true, planes = null } = {}) {
  const model = seedToModel(initialData(new Date(2026, 11, 16)));
  model.months = [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic 2026", sortOrder: 1 }];
  model.settings.monthChoice = "Dic 2026";
  if (paycheck) model.settings.paycheck = paycheck;
  model.accounts = cuentas ? [
    { id: 1, kind: "banco", name: "Banco Demo", openingBalance: saldo, sortOrder: 1 },
    { id: 2, kind: "efectivo", name: "Efectivo", openingBalance: 60, sortOrder: 2 },
    { id: 3, kind: "tarjeta", name: "Tarjeta Demo", openingBalance: 400, sortOrder: 3 },
    { id: 4, kind: "ahorro", name: "Ahorro Demo", openingBalance: 3000, sortOrder: 4 },
  ] : [{ id: 4, kind: "ahorro", name: "Ahorro Demo", openingBalance: 3000, sortOrder: 4 }];
  model.budgetLines = [
    { id: 1, group: "fijo", name: "Renta", monthlyAmount: renta, dueDay: rentaDia, week: null, sortOrder: 1 },
    { id: 2, group: "fijo", name: "Luz", monthlyAmount: 90, dueDay: 17, week: null, sortOrder: 2 },
    { id: 3, group: "variable", name: "Comida", monthlyAmount: 600, dueDay: null, week: null, sortOrder: 3 },
  ];
  const txn = (id, date, section, name, amount, accountId) => ({ id, monthId: 1, week: 3, date, section, name, amount, accountId, time: null, mood: null, transferGroupId: null, transferLeg: null, sortOrder: id });
  model.txns = cuentas ? [
    txn(1, "2026-12-16", "variable", "Comida", 24.5, 1), // hoy
    txn(2, "2026-12-15", "fijo", "Luz", 40, 1), // pago parcial
    txn(3, "2026-12-16", "variable", "Comida", 30, 3), // tarjeta: no baja el efectivo
  ] : [];
  model.plans = planes || (previsto ? [{ id: 1, name: "Regalo", section: "variable", dueDate: "2026-12-18", amount: 80, saved: 0, paidTxnId: null, paidDate: null, note: null, sortOrder: 1 }] : []);
  return model;
}

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
async function abrir(ruta, model, { full = "actual", daily = "actual", width = 390, height = 900, scale = 1, letra = null, widgets = null, movimiento = "reduce", relojReal = false } = {}) {
  const cx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, serviceWorkers: "block", reducedMotion: movimiento, timezoneId: "America/New_York" });
  await cx.route("**/*", (r) => (r.request().url().startsWith(ORIGIN + "/") ? r.continue() : r.abort()));
  const p = await cx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e)));
  p.setDefaultTimeout(10000);
  if (relojReal) await p.clock.setFixedTime(new Date(HOY));
  else await p.clock.install({ time: new Date(HOY) });
  await p.addInitScript(({ KEY, model, full, daily, letra, widgets }) => {
    if (letra) addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = letra; });
    if (localStorage.getItem(KEY)) return;
    localStorage.setItem(KEY, JSON.stringify(model));
    localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ full, daily }));
    if (widgets) localStorage.setItem("panel-financiero-hoy-widgets-v1", JSON.stringify(widgets));
  }, { KEY, model, full, daily, letra, widgets });
  await p.goto(BASE + ruta);
  const card = p.locator(".disp");
  await card.waitFor();
  return { cx, p, card, errores, modelo: () => p.evaluate((k) => localStorage.getItem(k), KEY) };
}
const cifras = (card) => card.locator("[data-disp]").allInnerTexts();

/** Importes partidos entre renglones (o de su signo), fuera de la tarjeta o encima de la raya entre columnas. */
const importesRotos = (card) => card.evaluate((el) => {
  const r = el.getBoundingClientRect();
  const importe = /[−+]?\u2060?\$[\d,.]*\d/g;
  const malas = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) for (const m of node.data.matchAll(importe)) {
    const range = document.createRange(); range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length);
    const cajas = [...range.getClientRects()].filter((b) => b.width > 0);
    if (new Set(cajas.map((b) => Math.round(b.top))).size > 1 || cajas.some((b) => b.right > r.right + 1 || b.left < r.left - 1)) malas.push(m[0]);
  }
  // Dentro de su columna, no encima de la de al lado.
  for (const n of el.querySelectorAll(".disp-cifra")) if (n.scrollWidth > n.parentElement.clientWidth + 1) malas.push(`fuera de su columna: ${n.textContent}`);
  for (const n of el.querySelectorAll(".disp-cifra-boton > *")) if (Math.abs(n.getBoundingClientRect().left - n.parentElement.getBoundingClientRect().left) > 1.5) malas.push(`no empieza donde su título: ${n.textContent}`);
  // El texto de una columna no toca la raya de la siguiente.
  const [a, b] = el.querySelectorAll(".disp-periodo");
  if (Math.abs(a.getBoundingClientRect().top - b.getBoundingClientRect().top) < 2) for (const n of a.children) {
    const range = document.createRange(); range.selectNodeContents(n);
    if (Math.max(...[...range.getClientRects()].map((r) => r.right)) > b.getBoundingClientRect().left - 6) malas.push(`toca la raya: ${n.textContent}`);
  }
  return malas;
});

const SUPERFICIES = [
  ["/hoy", { daily: "actual" }, "hoy-actual"],
  ["/hoy", { daily: "v3" }, "hoy-v3"],
  ["/panorama", { full: "actual" }, "panorama-actual"],
  ["/patrimonio/panorama", { daily: "actual" }, "panorama-en-el-marco"],
  ["/panorama", { full: "patrimonial" }, "panorama-patrimonial"],
];

/** Cada diseño en su propio contexto, a la vez. */
const enParalelo = (fn) => Promise.all(SUPERFICIES.map(fn));

try {
  // 1435.50 − 40 = 1395.50 de saldo; compromisos 50 de luz; 120 de gastos y 100 protegidos
  // dejan 1125.50 hasta el cobro. La renta de 950 vence el 20, tras un cheque de 900 − 200.
  // Hoy: (875.50 + 24.50 ya gastado) ÷ 2 días − 24.50.
  const ESPERADO = ["$425.50", "$875.50", "$1,575.50"];
  await enParalelo(async ([ruta, prefs, nombre]) => { for (const width of [320, 390, 430, 1280]) {
    const { cx, p, card, errores, modelo } = await abrir(ruta, hogar(), { ...prefs, width });
    const antes = await modelo();
    assert.deepEqual(await cifras(card), ESPERADO, `${nombre} ${width}`);
    assert.equal(await card.locator("[data-revisar]").count(), 0, `${nombre} ${width}: todo cuadra, nada que revisar`);
    if (ruta === "/hoy" && width < 500) {
      // Con tres alertas, la cifra de hoy se ve sin deslizar y antes que ellas.
      assert.ok(await p.evaluate(() => {
        const cifra = document.querySelector('[data-disp="hoy"]').getBoundingClientRect();
        const encima = document.elementFromPoint(cifra.left + 8, cifra.bottom - 4);
        return scrollY === 0 && Boolean(encima?.closest(".disp"));
      }), `${nombre} ${width}: «Hoy» visible al abrir`);
      assert.ok(await p.getByRole("heading", { name: "Necesita atención" }).evaluate((h) => Boolean(document.querySelector(".disp").compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING)), `${nombre} ${width}: va antes de las alertas`);
    }
    await card.locator("summary").click();
    const texto = await card.innerText();
    for (const parte of [/Saldo real hoy/, /Compromisos por vencer/, /Reservado: pagos de después/, /Ya reservados \$250\.00 para pagos de después/, /No es tu presupuesto/, /Con previstos: \$795\.50/, /Con previstos: \$1,495\.50/, /Por cobrar \(proyección\)/, /Provisional/, /No están restados/, /\$795\.50/]) assert.match(texto, parte, `${nombre} ${width}`);
    const caja = await card.evaluate((el) => {
      const r = el.getBoundingClientRect();
      // .disp-periodo lleva su raya fuera del borde a propósito (se recorta); lo de dentro, no.
      const fuera = [...el.querySelectorAll("*:not(.disp-periodo)")].filter((n) => { const b = n.getBoundingClientRect(); return b.width && (b.right > r.right + 1 || b.left < r.left - 1); }).map((n) => n.className || n.tagName);
      const partidas = [...el.querySelectorAll(".disp-cifra, dd")].filter((n) => { const range = document.createRange(); range.selectNodeContents(n); return range.getClientRects().length > 1; }).map((n) => n.textContent);
      const bajos = [...el.querySelectorAll("a, summary, button")].filter((n) => n.getBoundingClientRect().height < 44).map((n) => n.textContent);
      return { fuera, partidas, bajos, desborda: document.documentElement.scrollWidth - innerWidth };
    });
    // La cifra es un botón, pero sin fondo: dentro del marco salía pintado de verde y tapaba el monto.
    assert.deepEqual(await card.locator(".disp-cifra-boton, .disp-ojo").evaluateAll((ns) => ns.filter((n) => getComputedStyle(n).backgroundColor !== "rgba(0, 0, 0, 0)").map((n) => n.textContent)), [], `${nombre} ${width}: ninguna cifra tapada`);
    assert.deepEqual(await importesRotos(card), [], `${nombre} ${width}`);
    assert.deepEqual(caja, { fuera: [], partidas: [], bajos: [], desborda: Math.min(0, caja.desborda) }, `${nombre} ${width}`);
    // «¿De dónde sale?»: cada cifra abre su hoja, con el mismo total, cuadrada
    // al centavo, sin desbordes, con toques de 44 px y el foco de vuelta al cerrar.
    for (const [periodo, cifra, partes] of [
      ["hoy", ESPERADO[0], [/Para gastar esta semana/, /Repartido entre 2 días/, /Comida/, /Mañana, si hoy no gastas más y nada cambia: \$875\.50 para el día\./]],
      ["semana", ESPERADO[1], [/Banco Demo/, /Efectivo/, /Luz/, /Escrito por ti en Cheque/, /Reservado: pagos de después/]],
      ["mes", ESPERADO[2], [/Banco Demo/, /Renta/, /Cobro/, /Por cobrar/]],
    ]) {
      const boton = card.locator(`.disp-cifra-boton:has([data-disp="${periodo}"])`);
      await boton.click();
      const hoja = p.locator(`dialog.disp-traza[data-traza="${periodo}"]`);
      await hoja.waitFor();
      assert.equal(await hoja.locator("[data-traza-total]").innerText(), cifra, `${nombre} ${width} ${periodo}: mismo total`);
      assert.equal(await hoja.locator("[data-traza-cuadra]").getAttribute("data-traza-cuadra"), "si", `${nombre} ${width} ${periodo}: cuadra`);
      for (const summary of await hoja.locator("summary").all()) await summary.click();
      const textoHoja = await hoja.innerText();
      for (const parte of partes) assert.match(textoHoja, parte, `${nombre} ${width} ${periodo}`);
      const medidas = await hoja.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const fuera = [...el.querySelectorAll("*")].filter((n) => { const b = n.getBoundingClientRect(); return b.width && (b.right > r.right + 1 || b.left < r.left - 1); }).map((n) => n.className || n.tagName);
        const bajos = [...el.querySelectorAll("a, summary, button")].filter((n) => n.getBoundingClientRect().height < 44).map((n) => n.textContent);
        const partidas = [...el.querySelectorAll(".disp-traza-monto, [data-traza-total]")].filter((n) => { const range = document.createRange(); range.selectNodeContents(n); return range.getClientRects().length > 1; }).map((n) => n.textContent);
        return { fuera, bajos, partidas, enPantalla: r.left >= -1 && r.right <= innerWidth + 1, ancho: el.scrollWidth - el.clientWidth };
      });
      assert.deepEqual(medidas, { fuera: [], bajos: [], partidas: [], enPantalla: true, ancho: Math.min(0, medidas.ancho) }, `${nombre} ${width} ${periodo}: hoja`);
      if (process.env.CAPTURAS && width === 390) await p.screenshot({ path: `${process.env.CAPTURAS}/${nombre}-390-traza-${periodo}.png` });
      await p.keyboard.press("Escape");
      await hoja.waitFor({ state: "detached" });
      assert.equal(await boton.evaluate((el) => el === document.activeElement), true, `${nombre} ${width} ${periodo}: el foco vuelve a la cifra`);
    }
    assert.equal(await modelo(), antes, "mirar no cambia datos");
    assert.deepEqual(errores, []);
    await cx.close();
    if (process.env.CAPTURAS && [320, 390, 1280].includes(width)) {
      const c = await abrir(ruta, hogar(), { ...prefs, width, scale: 2 });
      await c.p.screenshot({ path: `${process.env.CAPTURAS}/${nombre}-${width}.png` });
      await c.card.locator("summary").click();
      await c.card.screenshot({ path: `${process.env.CAPTURAS}/${nombre}-${width}-detalle.png` });
      await c.cx.close();
    }
  } });
  console.log("ok  misma cifra y sin desbordes: 4 diseños × 320/390/430/1280");

  // Cheque, adonde lleva la tarjeta, no la contradice: avisa de los 30 días solo si falta de verdad.
  for (const ruta of ["/plan/cheque", "/cheque"]) for (const [renta, aviso] of [[950, null], [2600, "$774.50"]]) {
    const { cx, p } = await abrir("/hoy", hogar({ renta }));
    await p.goto(BASE + ruta);
    await p.getByText("No descuenta pagos posteriores al cobro.").first().waitFor();
    const avisos = p.getByText(/En 30 días podrías quedar/);
    if (!aviso) assert.equal(await avisos.count(), 0, ruta);
    else assert.equal((await avisos.first().innerText()).trim(), `En 30 días podrías quedar ${aviso} por debajo del saldo protegido. Primer cruce el 20/12/2026.`, ruta);
    await cx.close();
  }
  console.log("ok  Cheque avisa de los 30 días solo cuando falta");

  // Lo que falta se dice; ninguna cifra, ni siquiera $0.
  await enParalelo(async ([ruta, prefs, nombre]) => {
    const cheque = ruta !== "/panorama" ? "#/plan/cheque" : "#/cheque";
    const cuentas = ruta !== "/panorama" ? "#/patrimonio" : "#/cuentas";
    let t = await abrir(ruta, hogar({ paycheck: null }), { ...prefs, width: 320 });
    assert.equal((await cifras(t.card)).length, 0, nombre);
    assert.doesNotMatch(await t.card.innerText(), /\$/, nombre);
    assert.match(await t.card.innerText(), /Faltan datos[\s\S]*tus gastos por registrar, tu cheque neto y tus gastos por semana/);
    const copia = await t.card.innerText();
    assert.ok(copia.trim().split(/\s+/).length <= 38, `${nombre}: resumen de datos faltantes sin texto redundante`);
    assert.match(copia, /No es tu presupuesto ni confirma el saldo disponible del banco/);
    assert.equal(await t.card.locator("a").getAttribute("href"), cheque);
    await t.cx.close();
    t = await abrir(ruta, hogar({ cuentas: false }), { ...prefs, width: 320 });
    assert.doesNotMatch(await t.card.innerText(), /\$/, nombre);
    assert.equal(await t.card.locator("a").getAttribute("href"), cuentas);
    await t.card.locator("a").click();
    await t.p.waitForURL((url) => url.hash === cuentas);
    await t.cx.close();
    // Sin cheque neto: la semana sale marcada, el mes no promete nada.
    t = await abrir(ruta, hogar({ paycheck: { essentials: 120, floor: 100, net: null, weekly: null, hourlyNet: 0 } }), { ...prefs, width: 320 });
    const [, semana, mes] = await cifras(t.card);
    assert.equal(semana, "$1,125.50");
    assert.match(mes, /Falta tu cheque neto y tus gastos por semana/);
    assert.match(await t.card.innerText(), /Provisional/);
    assert.equal(await t.card.locator("details").evaluate((d) => d.open), false);
    assert.match(await t.card.locator('.disp-periodo:has([data-disp="semana"])').innerText(), /Solo hasta cobrar: no revisa pagos posteriores\./, nombre);
    await t.cx.close();
    // Faltante: con signo, fecha y palabras.
    t = await abrir(ruta, hogar({ renta: 2600 }), { ...prefs, width: 320 });
    assert.deepEqual((await cifras(t.card)).slice(0, 2), ["$0.00", "−$774.50"]);
    assert.match(await t.card.innerText(), /Falta para el 20 dic/);
    if (process.env.CAPTURAS) await t.card.screenshot({ path: `${process.env.CAPTURAS}/${nombre}-320-falta.png` });
    await t.cx.close();
  });
  console.log("ok  datos que faltan y faltantes, en palabras");

  // Seis cifras no rompen la tarjeta a 320.
  await enParalelo(async ([ruta, prefs, nombre]) => {
    const t = await abrir(ruta, hogar({ saldo: 987654.32 }), { ...prefs, width: 320 });
    const partidas = await t.card.evaluate((el) => [...el.querySelectorAll(".disp-cifra")].filter((n) => { const range = document.createRange(); range.selectNodeContents(n); return range.getClientRects().length > 1; }).map((n) => n.textContent));
    assert.deepEqual(partidas, [], nombre);
    await t.cx.close();
  });
  console.log("ok  importes de seis cifras a 320");

  // Letra al 200 %: ninguna cifra se parte, se corta ni se sale; las columnas se apilan.
  await enParalelo(async ([ruta, prefs, nombre]) => { for (const width of [320, 390, 1280]) for (const saldo of [1400, 987654.32]) {
    const t = await abrir(ruta, hogar({ saldo }), { ...prefs, width, letra: "200%" });
    await t.card.locator("summary").click();
    const malas = await importesRotos(t.card);
    assert.deepEqual(malas, [], `${nombre} ${width} al 200 %, saldo ${saldo}`);
    // Con dígitos anchos (sin Inter, como en CI) también caben.
    await t.p.evaluate(() => { const hoja = new CSSStyleSheet(); hoja.replaceSync('.disp, .disp * { font-family: "DejaVu Sans", Verdana, sans-serif !important; }'); document.adoptedStyleSheets = [hoja]; });
    assert.deepEqual(await importesRotos(t.card), [], `${nombre} ${width} al 200 %, saldo ${saldo}, letra ancha`);
    await t.p.evaluate(() => { document.adoptedStyleSheets = []; });
    const [a, b] = await Promise.all(["semana", "mes"].map((id) => t.card.locator(`[data-disp="${id}"]`).boundingBox()));
    if (width < 500) assert.ok(b.y > a.y + a.height, `${nombre} ${width}: apiladas`);
    if (process.env.CAPTURAS && saldo === 1400) await t.card.screenshot({ path: `${process.env.CAPTURAS}/${nombre}-${width}-letra200.png` });
    await t.cx.close();
  } });
  console.log("ok  letra al 200 %: cifras enteras y columnas apiladas");

  // La hoja de «¿de dónde sale?»: todo crece con la letra, ninguna palabra ni
  // importe se parte, las partes no tocan su raya y la X sigue a la vista al bajar.
  await enParalelo(async ([ruta, prefs, nombre]) => {
    const tamanos = [];
    for (const [letra, width, saldo] of [[null, 390, 1400], ["200%", 390, 1400], ["200%", 320, 123456.78], [null, 320, 123456.78]]) {
      const t = await abrir(ruta, hogar({ saldo }), { ...prefs, width, height: 700, letra });
      for (const periodo of ["hoy", "semana", "mes"]) {
        const donde = `${nombre} ${width} ${letra || "100%"} ${periodo}`;
        await t.card.locator(`.disp-cifra-boton:has([data-disp="${periodo}"])`).click();
        const hoja = t.p.locator("dialog.disp-traza");
        for (const summary of await hoja.locator("summary").all()) await summary.click();
        const visto = await hoja.evaluate((el) => {
          const caja = el.getBoundingClientRect();
          const lineas = (node, desde, hasta) => { const r = document.createRange(); r.setStart(node, desde); r.setEnd(node, hasta); return new Set([...r.getClientRects()].filter((b) => b.width > 0).map((b) => Math.round(b.top))).size; };
          const partidas = [];
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) for (const m of n.data.matchAll(/\S+/g)) if (lineas(n, m.index, m.index + m[0].length) > 1) partidas.push(m[0]);
          const px = (q) => [...new Set([...el.querySelectorAll(q)].map((n) => parseFloat(getComputedStyle(n).fontSize)))];
          const pegadas = [...el.querySelectorAll(".disp-traza-partes .disp-traza-nombre")].filter((n) => n.getBoundingClientRect().left - n.closest("ul").getBoundingClientRect().left < 10).map((n) => n.textContent);
          // Cada flecha, a la derecha de su importe y en su mismo renglón; el importe, a la derecha de la fila.
          const sueltas = [...el.querySelectorAll(".disp-traza-flecha")].filter((n) => { const f = n.getBoundingClientRect(); const m = n.parentElement.querySelector(".disp-traza-monto").getBoundingClientRect(); return f.left < m.right || f.top > m.bottom || f.bottom < m.top; }).length;
          el.scrollTop = el.scrollHeight;
          const x = el.querySelector(".disp-traza-cerrar").getBoundingClientRect();
          const tapa = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2);
          return {
            partidas, pegadas, sueltas, ancho: el.scrollWidth - el.clientWidth > 0,
            cerrarALaVista: x.top >= caja.top && x.bottom <= caja.bottom && Boolean(tapa?.closest(".disp-traza-cerrar")),
            cabeza: el.querySelector(".disp-traza-head").getBoundingClientRect().height / caja.height,
            tamanos: { monto: px(".disp-traza-monto"), flecha: px(".disp-traza-flecha"), cuadra: px(".disp-traza-cuadra") },
          };
        });
        if (process.env.CAPTURAS) await t.p.screenshot({ path: `${process.env.CAPTURAS}/${nombre}-${width}-hoja-${letra ? "200" : "100"}-${periodo}.png` });
        const { tamanos: tam, cabeza, ...resto } = visto;
        assert.deepEqual(resto, { partidas: [], pegadas: [], sueltas: 0, ancho: false, cerrarALaVista: true }, donde);
        assert.ok(cabeza < 0.45 || periodo === "hoy", `${donde}: la cabecera fija deja sitio (${cabeza.toFixed(2)})`);
        if (periodo === "semana" && width === 390) tamanos.push(tam);
        await hoja.getByRole("button", { name: "Cerrar de dónde sale" }).click();
        await hoja.waitFor({ state: "detached" });
      }
      assert.deepEqual(t.errores, []);
      await t.cx.close();
    }
    for (const que of ["monto", "flecha", "cuadra"]) assert.deepEqual(tamanos[1][que], tamanos[0][que].map((n) => n * 2), `${nombre}: ${que} crece al 200 % como el resto`);
  });
  console.log("ok  hoja al 200 %: importes que crecen, palabras enteras y la X a la vista");

  // Avisos por plazo: el de la semana no tapa el del mes, y lo que no se sabe se dice.
  await enParalelo(async ([ruta, prefs, nombre]) => {
    const plan = (id, dueDate, amount) => ({ id, name: `Plan ${id}`, section: "variable", dueDate, amount, saved: 0, paidTxnId: null, paidDate: null, note: null, sortOrder: id });
    const t = await abrir(ruta, hogar({ planes: [plan(1, "2026-12-17", 30), plan(2, "2026-12-28", 3000), plan(3, null, 2000), plan(4, "2026-12-29", null)] }), { ...prefs, width: 320 });
    assert.deepEqual(await cifras(t.card), ["$425.50", "$875.50", "$1,575.50"], "no se restan");
    // Junto a la cifra, sin abrir el detalle: qué se contó y cuántos faltan.
    assert.equal(await t.card.locator("details").evaluate((d) => d.open), false);
    for (const id of ["semana", "mes"]) assert.match(await t.card.locator(`[data-disp-aparte="${id}"]`).innerText(), /^Con previstos conocidos: [−\u2060]*\$[\d,.]+\. Falta contar 1 sin fecha y 1 sin monto\.$/, `${nombre} ${id}`);
    await t.card.locator("summary").click();
    const texto = (await t.card.innerText()).replace(/\s+/g, " ");
    for (const parte of [/Provisional/, /Hasta el cobro \(1\) \$30\.00/, /Después, hasta el 31 dic \(2\) \$3,000\.00 \+ 1 sin monto/, /Sin fecha \(1\) \$2,000\.00/, /no incluye los que no tienen fecha ni los que no tienen monto/]) assert.match(texto, parte, nombre);
    assert.deepEqual(await importesRotos(t.card), [], nombre);
    if (process.env.CAPTURAS) await t.card.screenshot({ path: `${process.env.CAPTURAS}/${nombre}-320-plazos.png` });
    await t.cx.close();
  });
  // Solo previstos que no se pueden contar: se dice cuántos, sin inventar un importe.
  await enParalelo(async ([ruta, prefs, nombre]) => {
    const t = await abrir(ruta, hogar({ planes: [{ id: 1, name: "Plan", section: "variable", dueDate: null, amount: 2000, saved: 0, paidTxnId: null, paidDate: null, note: null, sortOrder: 1 }] }), { ...prefs, width: 320 });
    assert.equal(await t.card.locator('[data-disp-aparte="semana"]').innerText(), "Sin contar previstos: 1 sin fecha.", nombre);
    await t.cx.close();
  });
  console.log("ok  previstos por plazo, sin fecha y sin monto");

  // El ojo propio: en los cuatro diseños, con teclado, aunque Cheque no esté, y se queda al recargar.
  await enParalelo(async ([ruta, prefs, nombre]) => {
    const t = await abrir(ruta, hogar({ renta: 2600 }), { ...prefs, width: 320, widgets: { hidden: ["cheque"] } });
    assert.equal(await t.p.getByRole("button", { name: "Ocultar saldo del cheque" }).count(), 0, nombre);
    const ojo = t.card.getByRole("button", { name: "Ocultar importes de Para gastar" });
    assert.equal(await ojo.getAttribute("aria-pressed"), "false");
    const antes = await t.modelo();
    await ojo.focus();
    await t.p.keyboard.press("Enter");
    const tapada = async () => {
      assert.equal(await ojo.getAttribute("aria-pressed"), "true");
      if (!(await t.card.locator("details").evaluate((d) => d.open))) await t.card.locator("summary").click();
      assert.deepEqual(await cifras(t.card), ["••••", "••••", "••••"], nombre);
      assert.doesNotMatch(await t.card.innerText(), /\$\d|−\u2060?\$|No hay margen|Falta para|Falta antes/, nombre);
      assert.equal(await t.card.locator(".is-falta").count(), 0, "ni el color dice que falta");
    };
    await tapada();
    // Tapada, la hoja de «¿de dónde sale?» tampoco enseña importes.
    for (const periodo of ["hoy", "semana", "mes"]) {
      await t.card.locator(`.disp-cifra-boton:has([data-disp="${periodo}"])`).click();
      const hoja = t.p.locator(`dialog.disp-traza[data-traza="${periodo}"]`);
      await hoja.waitFor();
      for (const summary of await hoja.locator("summary").all()) await summary.click();
      assert.doesNotMatch(await hoja.innerText(), /\$\d/, `${nombre}: hoja ${periodo} tapada`);
      await hoja.getByRole("button", { name: "Cerrar de dónde sale" }).click();
      await hoja.waitFor({ state: "detached" });
    }
    if (process.env.CAPTURAS) await t.card.screenshot({ path: `${process.env.CAPTURAS}/${nombre}-320-oculto.png` });
    await t.p.reload();
    await t.card.waitFor();
    await tapada();
    await ojo.click();
    assert.match((await cifras(t.card))[1], /−\$774\.50/);
    assert.equal(await t.modelo(), antes);
    await t.cx.close();
  });
  console.log("ok  ojo propio en los cuatro diseños");

  // A warning generated by the per-account risk engine embeds a raw formatted
  // dollar amount. The eye must mask it in both the card and the detail sheet.
  const riskModel=hogar({paycheck:{net:0,hourlyNet:0,essentials:0,weekly:0,floor:0},previsto:false});
  riskModel.accounts=[{id:1,kind:"banco",name:"Débito QA",openingBalance:25,sortOrder:1},{id:2,kind:"banco",name:"Reserva QA",openingBalance:225,sortOrder:2}];
  riskModel.budgetLines=[];riskModel.debts=[];
  riskModel.txns=[{...riskModel.txns[0],name:"Pago próximo $80.00",date:"2026-12-17",amount:80,accountId:1}];
  for(const [ruta,prefs,width,letra] of [["/hoy",{daily:"v3"},320,null],["/panorama",{full:"patrimonial"},390,"200%"]]){
    const t=await abrir(ruta,riskModel,{...prefs,width,letra});
    const antes=await t.modelo();
    await t.card.locator("summary").click();
    assert.match(await t.card.locator(".disp-motivos").innerText(),/Débito QA: faltan \$55\.00/);
    const eye=t.card.getByRole("button",{name:"Ocultar importes de Para gastar"});
    await eye.click();
    assert.doesNotMatch(await t.card.innerText(),/\$\d/,"el aviso por cuenta respeta la privacidad");
    assert.match(await t.card.locator(".disp-motivos").innerText(),/Débito QA: faltan ••••/);
    await t.card.locator('.disp-cifra-boton:has([data-disp="semana"])').click();
    const hoja=t.p.locator('dialog.disp-traza[data-traza="semana"]');
    await hoja.waitFor();
    for(const summary of await hoja.locator("summary").all())await summary.click();
    assert.doesNotMatch(await hoja.innerText(),/\$\d/,"la hoja oculta importes en avisos y nombres");
    assert.match(await hoja.locator("[data-traza-provisional]").innerText(),/Débito QA: faltan ••••/);
    await t.p.keyboard.press("Escape");await hoja.waitFor({state:"detached"});
    await eye.click();
    assert.match(await t.card.locator(".disp-motivos").innerText(),/Débito QA: faltan \$55\.00/);
    assert.equal(await t.modelo(),antes);assert.deepEqual(t.errores,[]);
    await t.cx.close();
  }
  console.log("ok  privacidad también en avisos de riesgo por cuenta y etiquetas de la hoja");

  // A genuine storage update in another tab temporarily removes the available
  // estimate. Returning balances must not reopen the dialog without a tap.
  for(const width of [320,390,430]){
    const t=await abrir("/hoy",riskModel,{daily:"v3",width});
    const button=t.card.locator('.disp-cifra-boton:has([data-disp="semana"])');
    await button.click();
    const hoja=t.p.locator('dialog.disp-traza[data-traza="semana"]');
    await hoja.waitFor();
    const writer=await t.cx.newPage();await writer.goto(ORIGIN+"/panel-financiero/");
    await writer.evaluate(k=>{const model=JSON.parse(localStorage.getItem(k));model.accounts.forEach(a=>a.openingBalance=null);localStorage.setItem(k,JSON.stringify(model));},KEY);
    for(let i=0;i<30&&await hoja.count();i++){await t.p.clock.runFor(100);await new Promise(r=>setTimeout(r,25));}
    await hoja.waitFor({state:"detached"});
    await t.card.getByText("Faltan datos",{exact:true}).waitFor();
    await writer.evaluate(k=>{const model=JSON.parse(localStorage.getItem(k));model.accounts[0].openingBalance=25;model.accounts[1].openingBalance=225;localStorage.setItem(k,JSON.stringify(model));},KEY);
    await button.waitFor();
    await t.p.clock.runFor(500);
    assert.equal(await hoja.count(),0,"recuperar una cifra no reabre una hoja cerrada por falta de datos");
    await button.click();await hoja.waitFor();
    assert.equal(await hoja.locator("[data-traza-total]").innerText(),"$170.00");
    await t.p.keyboard.press("Escape");await hoja.waitFor({state:"detached"});
    assert.deepEqual(await JSON.parse(await t.modelo()).accounts,riskModel.accounts);
    assert.deepEqual(t.errores,[]);
    await t.cx.close();
  }
  console.log("ok  la traza sólo vuelve al tocar tras recuperar el saldo en otro aparato");

  // V3: el ojo de Cheque oculta también esta tarjeta; el propio no toca la de Cheque.
  const v3 = await abrir("/hoy", hogar(), { daily: "v3" });
  await v3.p.getByRole("button", { name: "Ocultar saldo del cheque" }).click();
  await v3.card.locator("summary").click();
  assert.doesNotMatch(await v3.card.innerText(), /\$\d/);
  assert.deepEqual(await cifras(v3.card), ["••••", "••••", "••••"]);
  await v3.p.getByRole("button", { name: "Mostrar saldo del cheque" }).click();
  assert.deepEqual(await cifras(v3.card), ESPERADO);
  await v3.card.getByRole("button", { name: "Ocultar importes de Para gastar" }).click();
  assert.equal(await v3.p.getByRole("button", { name: "Ocultar saldo del cheque" }).count(), 1);
  // Al revés: con esta tarjeta tapada por su ojo, ocultar y mostrar Cheque no la destapa.
  const TAPADAS = ["••••", "••••", "••••"];
  await v3.p.getByRole("button", { name: "Ocultar saldo del cheque" }).click();
  assert.deepEqual(await cifras(v3.card), TAPADAS);
  await v3.p.getByRole("button", { name: "Mostrar saldo del cheque" }).click();
  assert.deepEqual(await cifras(v3.card), TAPADAS, "mostrar Cheque no revoca lo ocultado aquí");
  await v3.p.reload();
  await v3.card.waitFor();
  assert.deepEqual(await cifras(v3.card), TAPADAS, "sigue tapada al recargar");
  // Con Cheque oculto, el ojo propio sí destapa esta; volver a ocultar Cheque la tapa otra vez.
  const propio = v3.card.getByRole("button", { name: "Ocultar importes de Para gastar" });
  await v3.p.getByRole("button", { name: "Ocultar saldo del cheque" }).click();
  await propio.click();
  assert.deepEqual(await cifras(v3.card), ESPERADO);
  assert.equal(await v3.p.getByRole("button", { name: "Mostrar saldo del cheque" }).count(), 1, "Cheque sigue oculto");
  await v3.p.getByRole("button", { name: "Mostrar saldo del cheque" }).click();
  await v3.p.getByRole("button", { name: "Ocultar saldo del cheque" }).click();
  assert.deepEqual(await cifras(v3.card), TAPADAS);
  await v3.p.getByRole("button", { name: "Mostrar saldo del cheque" }).click();
  assert.deepEqual(await cifras(v3.card), ESPERADO);
  // Dos cifras distintas en la misma pantalla: la de Cheque dice qué no descuenta.
  assert.match(await v3.p.locator(".s-v3-paycheck").innerText(), /No descuenta pagos posteriores al cobro\./);
  await v3.cx.close();
  const act = await abrir("/hoy", hogar());
  await act.p.evaluate(() => localStorage.setItem("panel-financiero-hoy-widgets-v1", JSON.stringify({ hidden: ["disponible"] })));
  await act.p.reload();
  await act.p.locator(".s-hoy-hero, .s-hero").first().waitFor();
  assert.equal(await act.card.count(), 0, "se puede quitar");
  await act.cx.close();
  console.log("ok  ocultar importes y quitar la tarjeta");
  // En el teléfono la hoja de «¿de dónde sale?» se baja con el dedo desde su cabecera;
  // un tirón corto la deja en su sitio.
  await enParalelo(async ([ruta, prefs, nombre]) => {
    const t = await abrir(ruta, hogar(), { ...prefs, width: 390 });
    const abrirHoja = async () => {
      await t.card.locator('.disp-cifra-boton:has([data-disp="semana"])').click();
      const hoja = t.p.locator('dialog.disp-traza[data-traza="semana"]');
      await hoja.waitFor();
      return hoja;
    };
    const tirar = async (hoja, dy) => {
      const head = await hoja.locator(".disp-traza-head h2").boundingBox();
      await t.p.mouse.move(head.x + 20, head.y + 4);
      await t.p.mouse.down();
      // Hoy arranges widgets on a 550ms hold. Holding the native modal's
      // handle must not activate the card below it, even with a short drag.
      if (dy === 8 && ruta === "/hoy") await t.p.waitForTimeout(700);
      for (let i = 1; i <= 6; i += 1) await t.p.mouse.move(head.x + 20, head.y + 4 + (dy * i) / 6);
      await t.p.mouse.up();
    };
    let hoja = await abrirHoja();
    await tirar(hoja, 8);
    assert.equal(await hoja.count(), 1, `${nombre}: un tirón corto no la cierra`);
    if (ruta === "/hoy") assert.equal(await t.p.locator("[data-layout-editing=true]").count(), 0, `${nombre}: el gesto de la hoja no activa ordenar widgets`);
    await tirar(hoja, 420);
    await hoja.waitFor({ state: "detached" });
    hoja = await abrirHoja();
    assert.equal(await hoja.locator("[data-traza-cuadra]").getAttribute("data-traza-cuadra"), "si", `${nombre}: vuelve a abrir bien`);
    await t.p.keyboard.press("Escape");
    await hoja.waitFor({ state: "detached" });
    await t.cx.close();
  });
  console.log("ok  la hoja se baja con el dedo en el teléfono");

  // Un gasto de hoy con un importe que no se lee: Hoy sigue con su cifra (no cuenta,
  // como en el saldo) y la tarjeta avisa sin abrirla; la hoja dice cuál es.
  await enParalelo(async ([ruta, prefs, nombre]) => {
    const model = hogar();
    model.txns.push({ ...model.txns[0], id: 9, name: "Raro", amount: "abc", sortOrder: 9 });
    const t = await abrir(ruta, model, { ...prefs, width: 390 });
    const sano = await abrir(ruta, hogar(), { ...prefs, width: 390 });
    assert.equal((await cifras(t.card))[0], (await cifras(sano.card))[0], `${nombre}: Hoy tiene cifra, la misma que sin el gasto raro`);
    await sano.cx.close();
    const boton = t.card.locator('.disp-cifra-boton:has([data-disp="hoy"])');
    assert.equal(await boton.getAttribute("data-revisar"), "", `${nombre}: la cifra de hoy pide revisar`);
    assert.match(await boton.innerText(), /No cuadra · revisar/, `${nombre}: lo dice en la tarjeta`);
    assert.equal(await t.card.locator("[data-revisar]").count(), 1, `${nombre}: solo Hoy, semana y mes cuadran`);
    await boton.click();
    const hoja = t.p.locator('dialog.disp-traza[data-traza="hoy"]');
    await hoja.waitFor();
    assert.equal(await hoja.locator("[data-traza-cuadra]").getAttribute("data-traza-cuadra"), "no", `${nombre}: la hoja no dice que cuadra`);
    assert.match(await hoja.innerText(), /Un gasto de hoy no cuenta/, `${nombre}: dice cuál no cuenta`);
    assert.match(await hoja.innerText(), /hay un dato que no se puede leer/, `${nombre}: y por qué`);
    await hoja.locator("summary", { hasText: "Un gasto de hoy no cuenta" }).click();
    assert.equal(await hoja.locator('a.disp-traza-parte[href*="mov-9"]').count(), 1, `${nombre}: con su flecha al movimiento`);
    assert.deepEqual(t.errores, [], nombre);
    await t.cx.close();
  });
  console.log("ok  un gasto ilegible no deja Hoy sin cifra y la tarjeta pide revisar");

  // Un gasto fijo sin monto: la tarjeta es provisional y lo dice con lo que le falta;
  // la hoja cuadra, pero no deja leer ese «✓» como «seguro».
  await enParalelo(async ([ruta, prefs, nombre]) => {
    const model = hogar();
    model.budgetLines.push({ id: 9, group: "fijo", name: "Gimnasio", monthlyAmount: null, dueDay: 17, week: null, sortOrder: 9 });
    const t = await abrir(ruta, model, { ...prefs, width: 390 });
    assert.match(await t.card.locator(".disp-tag").innerText(), /Provisional/, `${nombre}: provisional`);
    await t.card.locator("summary").click();
    assert.match(await t.card.innerText(), /Gimnasio: falta su monto o su fecha; no se reserva/, `${nombre}: la tarjeta dice qué falta`);
    await t.card.locator('.disp-cifra-boton:has([data-disp="semana"])').click();
    const hoja = t.p.locator('dialog.disp-traza[data-traza="semana"]');
    await hoja.waitFor();
    assert.equal(await hoja.locator("[data-traza-cuadra]").getAttribute("data-traza-cuadra"), "si", `${nombre}: cuadra con lo que hay`);
    const aviso = hoja.locator("[data-traza-provisional]");
    assert.equal(await aviso.count(), 1, `${nombre}: la hoja avisa que es provisional`);
    assert.match(await aviso.innerText(), /Cuadra con lo que hay, pero la cifra es provisional:[\s\S]*Gimnasio: falta su monto o su fecha; no se reserva/, `${nombre}: con el mismo motivo`);
    const caja = await hoja.evaluate((el) => ({ desborda: el.scrollWidth - el.clientWidth }));
    assert.ok(caja.desborda <= 1, `${nombre}: el aviso cabe`);
    assert.deepEqual(t.errores, [], nombre);
    await t.cx.close();
  });
  console.log("ok  la hoja dice cuándo la cifra es provisional aunque cuadre");

  // A planned card purchase is visible as debt, not deducted from the bank
  // cash scenario. On each phone width the independent bank plan counts
  // exactly once, and no local writes occur.
  for (const width of [320,390,430]) {
    const plan = (id, accountId, amount) => ({id,name:`Compra QA ${id}`,section:"variable",dueDate:"2026-12-17",amount,accountId,saved:0,paidTxnId:null,paidDate:null,sortOrder:id});
    const model=hogar({paycheck:{net:0,hourlyNet:0,essentials:0,weekly:0,floor:0},previsto:false});
    model.accounts=[{id:1,kind:"banco",name:"Banco QA",openingBalance:100,sortOrder:1},{id:3,kind:"tarjeta",name:"Tarjeta QA",openingBalance:20,sortOrder:2}];
    model.budgetLines=[];model.txns=[];model.debts=[];
    model.plans=[plan(1,3,29.99),plan(2,1,30.01)];
    const t=await abrir("/hoy",model,{daily:width===390?"v3":"actual",width});
    try {
      const before=await t.modelo();
      assert.equal(await t.card.locator('[data-disp="semana"]').innerText(),"$100.00");
      assert.match(await t.card.locator('[data-disp-aparte="semana"]').innerText(),/Con previstos: \$69\.99/);
      assert.match(await t.card.locator('[data-disp-card-plans]').innerText(),/1 compra prevista en tarjeta.*No saldrán de banco o efectivo/);
      assert.match(await t.card.innerText(),/ni confirma el saldo disponible del banco/);
      await t.card.locator('.disp-detalle > summary').click();
      const details=await t.card.locator('.disp-previstos').innerText();
      assert.match(details,/Compras en tarjeta \(1\)[\s\S]*\$29\.99/);
      assert.match(details,/Hasta el cobro \(1\)[\s\S]*\$30\.01/);
      assert.deepEqual(await importesRotos(t.card),[]);
      assert.ok(await t.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
      assert.equal(await t.modelo(),before);assert.deepEqual(t.errores,[]);
      if(process.env.CAPTURAS && width===390)await t.card.screenshot({path:`${process.env.CAPTURAS}/card-cash-availability-390.png`});
    }finally{await t.cx.close();}
  }
  console.log("ok  compras previstas en tarjeta no son salidas de banco en 320/390/430");

  // Con movimiento, la hoja sale (baja en el teléfono, se encoge en escritorio)
  // antes de desmontarse, por la X, Esc o el dedo; mientras sale no se toca.
  await enParalelo(async ([ruta, prefs, nombre]) => {
    // Measure actual CSS lifecycle against native timers, with only Date fixed.
    // A mocked timer may advance ahead of a contended render frame.
    for (const width of [390, 1280]) {
      const t = await abrir(ruta, hogar(), { ...prefs, width, movimiento: "no-preference", relojReal: true });
      const abrirHoja = async () => {
        await t.card.locator('.disp-cifra-boton:has([data-disp="semana"])').click();
        const hoja = t.p.locator('dialog.disp-traza[data-traza="semana"]');
        await hoja.waitFor();
        await t.p.waitForTimeout(260);
        return hoja;
      };
      for (const cerrar of ["x", "esc"]) {
        const hoja = await abrirHoja();
        const animacion = width <= 760 ? "disp-traza-baja" : "disp-traza-encoge";
        // Capture real animation evidence in the document before closing: querying
        // active animations in a later automation turn can miss a short transition.
        await hoja.evaluate((el, expected) => {
          window.__qaTrazaSalida = [];
          const registrar = (event) => {
            if (event.target !== el || !event.isTrusted || event.pseudoElement || event.animationName !== expected) return;
            window.__qaTrazaSalida.push({
              tipo: event.type, nombre: event.animationName,
              clase: el.classList.contains("is-saliendo"), inerte: el.inert,
              conectada: el.isConnected,
            });
            if (event.type === "animationstart") {
              // An opening animation's delayed end must never interrupt the exit.
              el.dispatchEvent(new AnimationEvent("animationend", {
                animationName: "disp-traza-sube", bubbles: true,
              }));
            }
          };
          el.addEventListener("animationstart", registrar);
          el.addEventListener("animationend", registrar);
        }, animacion);
        if (cerrar === "x") await hoja.locator(".disp-traza-cerrar").click();
        else await t.p.keyboard.press("Escape");
        await hoja.waitFor({ state: "detached", timeout: 2000 });
        const salida = await t.p.evaluate(() => window.__qaTrazaSalida);
        assert.deepEqual(salida, ["animationstart", "animationend"].map(tipo => ({
          tipo, nombre: animacion, clase: true, inerte: true, conectada: true,
        })), `${nombre} ${width}: salida completa con ${cerrar}, sin interrupción por fin de entrada`);
        assert.equal(await t.p.evaluate(() => document.activeElement?.closest?.(".disp-cifra-boton") != null), true, `${nombre} ${width}: el foco vuelve a la cifra tras salir`);
      }
      await t.cx.close();
    }
  });
  console.log("ok  la hoja sale con movimiento y luego se va");
  // An exit can wait for rendering before its own first frame. The old
  // wall-clock-only fallback removed a dialog mid-animation after 400ms.
  // A delayed CSS animation models that timing deterministically without
  // altering the original 170ms animation duration or the real-event check.
  const t = await abrir("/hoy", hogar(), { daily: "actual", width: 390, movimiento: "no-preference", relojReal: true });
  const closeDelayed = async (property, value, expected) => {
    await t.card.locator('.disp-cifra-boton:has([data-disp="semana"])').click();
    const hoja = t.p.locator('dialog.disp-traza[data-traza="semana"]');
    await hoja.waitFor();
    await t.p.waitForTimeout(260);
    await hoja.evaluate((el, [property, value]) => {
      el.style.setProperty(property, value, "important");
      window.__qaDelayedExit = [];
      for (const tipo of ["animationstart", "animationend"]) el.addEventListener(tipo, event => {
        if (event.isTrusted && event.target === el && !event.pseudoElement && event.animationName === "disp-traza-baja")
          window.__qaDelayedExit.push({ tipo, inert: el.inert, connected: el.isConnected });
      });
    }, [property, value]);
    await t.p.keyboard.press("Escape");
    await hoja.waitFor({ state: "detached", timeout: 2000 });
    assert.deepEqual(await t.p.evaluate(() => window.__qaDelayedExit),
      expected.map(tipo => ({ tipo, inert: true, connected: true })));
    assert.equal(await t.p.evaluate(() => document.activeElement?.closest?.(".disp-cifra-boton") != null), true);
  };
  try {
    await closeDelayed("animation-delay", "300ms", ["animationstart", "animationend"]);
    // A truly absent exit animation still closes via the original fallback.
    await closeDelayed("animation", "none", []);
    assert.deepEqual(t.errores, []);
  } finally { await t.cx.close(); }
  console.log("ok  salida con primer cuadro tardío y fallback sin animación");
  // A manually recorded emergency fund and the applied protected floor are
  // different inputs. Nothing is deducted merely because the fund was entered.
  for (const [ruta,prefs,width,letra] of [
    ["/hoy",{daily:"v3"},320,"200%"],["/hoy",{daily:"actual"},390,null],
    ["/panorama",{full:"actual"},1280,null],
  ]) {
    const fixture=hogar();fixture.settings.emergencyFund=300.01;
    const {cx,p,card,modelo,errores}=await abrir(ruta,fixture,{...prefs,width,letra});
    try {
      const antes=await modelo();
      assert.deepEqual(await cifras(card),ESPERADO,"manual fund does not deduct cash");
      assert.match(await card.locator("[data-reserve-review]").innerText(),/confirma si está incluido en el efectivo/);
      await card.locator("summary").click();
      const evidence=card.locator("[data-reserve-evidence]");
      assert.match(await evidence.innerText(),/Fondo registrado: \$300\.01.*Saldo protegido aplicado: \$100\.00.*No se resta el fondo automáticamente/);
      const eye=card.getByRole("button",{name:"Ocultar importes de Para gastar"});
      await eye.click();
      assert.equal(await card.locator("[data-reserve-review],[data-reserve-evidence]").count(),0,"hidden amounts cannot leak the fund discrepancy");
      await eye.click();
      assert.equal(await modelo(),antes,"opening detail and changing privacy do not write the financial model");
      const enlace=card.getByRole("link",{name:"Revisar saldo protegido →",exact:true});
      assert.match(await enlace.getAttribute("href"),/#saldo-protegido$/);
      await enlace.click();
      const target=p.locator("#saldo-protegido");
      await target.waitFor();
      assert.equal(Number(await target.locator("input").inputValue()),100);
      assert.match(await p.locator("[data-reserve-floor-hint]").innerText(),/\$300\.01.*sin duplicarlo/);
      for(let i=0;i<20&&!(await target.evaluate(el=>document.activeElement===el||el.contains(document.activeElement)));i++)await p.waitForTimeout(100);
      assert.ok(await target.evaluate(el=>document.activeElement===el||el.contains(document.activeElement)),"anchor retains focus at the protected floor");
      const geometry=await target.evaluate(el=>{
        const sticky=Math.max(0,...Array.from(document.querySelectorAll(".s-top,.shell-top"),node=>node.getBoundingClientRect().bottom));
        return {top:el.getBoundingClientRect().top,sticky,viewport:innerHeight};
      });
      assert.ok(geometry.top>=geometry.sticky-2 && geometry.top<geometry.viewport,JSON.stringify(geometry));
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
      const actual=JSON.parse(await modelo()), original=JSON.parse(antes);
      assert.equal(actual.settings.emergencyFund,original.settings.emergencyFund);
      assert.deepEqual(actual.accounts,original.accounts);assert.deepEqual(actual.txns,original.txns);
      await p.goBack();await card.waitFor();
      assert.deepEqual(await cifras(card),ESPERADO);
      assert.deepEqual(errores,[]);
      console.log("PASS fund review: contextual anchor, unchanged margin and books, privacy",ruta,width);
    }finally {await cx.close();}
  }
  {
    const fixture=hogar();fixture.settings.emergencyFund=100;
    const {cx,card}=await abrir("/hoy",fixture);
    try {assert.equal(await card.locator("[data-reserve-review]").count(),0,"matching protected floor does not add a redundant alert");}
    finally {await cx.close();}
  }
  console.log("PASS Para gastar: hoy, semana y mes en los cuatro diseños");
} finally {
  await browser.close();
}
