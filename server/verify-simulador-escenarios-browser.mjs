/**
 * Escenarios del Simulador en los cuatro diseños: se prueba una idea, la
 * respuesta sale del mismo cálculo, la salida propuesta aguanta, el día que
 * falta abre «¿De dónde sale?», nada se sale de la pantalla y tus datos no
 * cambian. Hogar inventado. CAPTURAS=carpeta guarda imágenes.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { compute } from "./finance.js";
import { seedToModel } from "../src/clientStore.js";
import { paycheckDefaults } from "../src/paycheck.js";
import { evaluar, salidasPosibles } from "../src/simuladorEscenarios.js";
import { fecha, fechaCorta, money } from "../src/format.js";
import { weeklySpendDeviation, volatilityScenarios } from "../src/simulatorVolatility.js";

const root = process.env.PANEL_TEST_URL || "http://127.0.0.1:4173/panel-financiero/", key = "panel-financiero-model-v1";
const now = new Date("2026-12-22T12:00:00-05:00");
const foto = async (nodo, nombre) => { if (process.env.CAPTURAS) await nodo.screenshot({ path: `${process.env.CAPTURAS}/sim-${nombre}.png` }); };
function hogar(extra = {}) {
  const m = seedToModel(initialData(now));
  m.settings.strategy = "Avalancha";
  m.settings.extraPayment = 25;
  m.settings.paycheck = { net: 700, hourlyNet: 0, essentials: 120, weekly: 350, floor: 100 };
  m.accounts = [{ id: 1, kind: "banco", name: "Banco QA", openingBalance: 1600, sortOrder: 1 }];
  m.budgetLines = [{ id: 1, group: "fijo", name: "Renta", monthlyAmount: 900, dueDay: 28, week: null, sortOrder: 1 }];
  m.debts = [
    { id: 1, name: "Tarjeta QA", currentBalance: 1600, originalBalance: 2000, apr: 0.24, minPayment: 50, dueDay: 15, sortOrder: 1 },
    { id: 2, name: "Préstamo QA", currentBalance: 700, originalBalance: 1000, apr: 0.08, minPayment: 35, dueDay: 18, sortOrder: 2 },
  ];
  m.txns = []; m.plans = [];
  return Object.assign(m, extra);
}
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
async function abrir({ full = "actual", daily = "actual", width, route, letra = null, m = hogar() }) {
  const cx = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 700, serviceWorkers: "block", reducedMotion: "reduce", timezoneId: "America/New_York" });
  await cx.route("**/*", (r) => (r.request().url().startsWith(root) ? r.continue() : r.abort()));
  const p = await cx.newPage(), errores = [];
  p.setDefaultTimeout(10000);
  await p.clock.setFixedTime(now);
  p.on("pageerror", (e) => errores.push(e.message));
  await p.addInitScript(({ key, m, full, daily, letra }) => {
    if (letra) addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = letra; });
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, JSON.stringify(m));
    localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ full, daily }));
  }, { key, m, full, daily, letra });
  await p.goto(`${root}#${route}`);
  const esc = p.locator(".sim-esc");
  await esc.waitFor();
  return { cx, p, esc, errores, modelo: () => p.evaluate((k) => localStorage.getItem(k), key) };
}
const medir = (esc) => esc.evaluate((el) => {
  const visibles = [...el.querySelectorAll("button, input, select, a")];
  const cortados = [...el.querySelectorAll("button, dd, dt, h3, header p, label span")].filter((n) => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== "inline");
  return {
    desborda: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
    bajos: visibles.filter((n) => { const b = n.getBoundingClientRect(); return b.height < 43.5 || b.width < 43.5; }).map((n) => n.outerHTML.slice(0, 90)),
    fuera: [...el.querySelectorAll(":scope > *, .sim-esc-cambio *")].filter((n) => { const b = n.getBoundingClientRect(); return b.width && (b.left < -1 || b.right > innerWidth + 1); }).map((n) => n.outerHTML.slice(0, 90)),
    cortados: cortados.map((n) => n.textContent),
  };
});
const LIMPIO = { desborda: 0, bajos: [], fuera: [], cortados: [] };

try {
  const m = hogar();
  const state = { ...compute(m, new Date(2026, 11, 22)), settings: m.settings };
  const cheque = { ...paycheckDefaults(state), ...Object.fromEntries(Object.entries(m.settings.paycheck).map(([k, v]) => [k, String(v)])) };
  const compra = { tipo: "compra", monto: "1500", fecha: "2026-12-29" };
  const cara = evaluar(state, cheque, [compra]);
  assert.equal(evaluar(state, cheque).falta, null, "el plan de prueba aguanta");
  assert.ok(cara.falta, "la compra de prueba deja corto");
  const [salida] = salidasPosibles(state, cheque, [compra]);

  const VISTAS = [{ full: "actual", route: "/simulador" }, { full: "patrimonial", route: "/simulador" }, { daily: "actual", route: "/plan/simulador" }, { daily: "v3", route: "/plan/simulador" }];
  await Promise.all(VISTAS.map(async (vista, v) => { for (const [width, letra] of [[1280, null], [390, null], [320, null], [320, "200%"]]) {
    const donde = `${JSON.stringify(vista)} ${width} ${letra || ""}`;
    const { cx, p, esc, errores, modelo } = await abrir({ ...vista, width, letra });
    const antes = await modelo();
    const col = (letra) => esc.locator(`[data-col="${letra}"]`);
    await col("plan").waitFor();
    assert.equal(await esc.locator(".sim-esc-col").count(), 1, `${donde}: empieza con tu plan`);
    assert.match(await col("plan").locator('[data-dato="falta"]').innerText(), /Nunca|Sin faltante total proyectado/, donde);

    await esc.getByRole("button", { name: "Comprar algo", exact: true }).click();
    const a = esc.locator('[data-cambio="compra"]');
    await a.getByLabel("Cuánto cuesta ($)").fill("1500");
    await a.getByLabel("Qué día").fill(compra.fecha);
    await esc.locator('[data-respuesta="falta"]').getByText(`Te deja corto el ${fechaCorta(cara.falta)}`).waitFor();
    assert.equal(await col("A").locator('[data-dato="falta"]').innerText(), fechaCorta(cara.falta), donde);
    assert.ok((await col("A").locator('[data-dato="bajo"]').innerText()).startsWith(money(cara.bajo)), donde);
    assert.deepEqual(await medir(esc), LIMPIO, `${donde}: con un escenario`);
    if (!letra && width !== 320) await foto(esc, `${v}-${width}-uno`);

    // El día que falta abre de qué sale, y cuadra.
    await col("A").locator(".cifra-traza").click();
    const hoja = p.locator("dialog.disp-traza");
    await hoja.waitFor();
    assert.match(await hoja.innerText(), /Lo que pruebas[\s\S]*Cuadra al centavo/, donde);
    if (!letra && width === 390) await foto(p, `${v}-hoja`);
    await p.keyboard.press("Escape");
    await hoja.waitFor({ state: "detached" });

    // B empieza como A; la salida propuesta se aplica con un toque y aguanta.
    await esc.getByRole("button", { name: "Comparar con otro" }).click();
    await col("B").waitFor();
    const marca = await esc.locator(".sim-esc-cual button[aria-pressed]").evaluateAll((els) => els.map((el) => getComputedStyle(el).outlineStyle));
    assert.deepEqual(marca, ["none", "solid"], `${donde}: se ve cuál escenario editas`);
    await esc.locator('[data-respuesta="falta"]').nth(1).getByRole("button", { name: `Comprar desde el ${fechaCorta(salida.cambio.fecha)}` }).click();
    await esc.locator('[data-respuesta="aguanta"]').waitFor();
    assert.equal(await a.getByLabel("Qué día").inputValue(), salida.cambio.fecha, donde);
    assert.match(await col("B").locator('[data-dato="falta"]').innerText(), /Nunca|Sin faltante total proyectado/, donde);
    assert.equal(await col("A").locator('[data-dato="falta"]').innerText(), fechaCorta(cara.falta), `${donde}: A sigue igual`);

    // Además, pagar más: con el deslizador, desde el teclado.
    await esc.getByRole("button", { name: "Pagar más", exact: true }).click();
    await esc.getByRole("slider", { name: "Mover extra al mes" }).focus();
    await p.keyboard.press("ArrowRight");
    assert.equal(await esc.getByLabel("Extra al mes ($)").inputValue(), "140", `${donde}: 125 se acerca a 130 y sube 10`);
    await col("B").getByText(/antes/).waitFor();
    assert.deepEqual(await medir(esc), LIMPIO, `${donde}: con tres columnas`);
    if (letra) assert.equal(await esc.locator(".sim-esc-col").evaluateAll((els) => new Set(els.map((el) => Math.round(el.getBoundingClientRect().left))).size), 1, `${donde}: con letra grande van una debajo de otra`);
    if (width < 640 && !letra) {
      const asoma = await esc.locator(".sim-esc-tabla").evaluate((el) => { el.scrollLeft = 0; return el.getBoundingClientRect().right - el.querySelector('[data-col="B"]').getBoundingClientRect().left; });
      assert.ok(asoma > 12, `${donde}: B asoma (${asoma}px)`);
      const fijo = await esc.locator(".sim-esc-tabla").evaluate(async (el) => { el.scrollLeft = 9999; await new Promise(requestAnimationFrame); const t = el.getBoundingClientRect(), r = (s) => el.querySelector(s).getBoundingClientRect(); return { movio: el.scrollLeft > 0, plan: Math.abs(r('[data-col="plan"]').left - t.left) < 3, b: r('[data-col="B"]').right <= t.right + 2 && r('[data-col="B"]').left >= r('[data-col="plan"]').right - 2 }; });
      assert.deepEqual(fijo, { movio: true, plan: true, b: true }, `${donde}: tu plan se queda y B cabe entero al lado`);
    }
    if (!(width === 320 && !letra)) await foto(esc, `${v}-${width}${letra ? "-letra200" : ""}-tres`);

    // Llevar al plan solo llena el escenario de arriba.
    await col("B").getByRole("button", { name: "Llevar el pago extra al plan" }).click();
    assert.equal(await p.getByLabel("Pago extra mensual", { exact: true }).inputValue(), "140");
    assert.equal(await modelo(), antes, `${donde}: tus datos no cambian`);
    assert.deepEqual(errores, [], donde);
    await cx.close();
  } }));
  console.log("ok  probar, comparar y salir del apuro, en 4 diseños × 1280/390/320 y letra al 200 %");

  // Se guarda en el aparato; lo mal escrito avisa sin romper lo demás.
  {
    const { cx, p, esc, errores } = await abrir({ route: "/simulador", width: 390 });
    await esc.getByRole("button", { name: "Entra dinero", exact: true }).click();
    for (const invalid of ["abc", "1.005", "0x20", "1e2"]) {
      await esc.getByLabel("Cuánto entra ($)").fill(invalid);
      await esc.getByRole("alert").waitFor();
      await esc.getByText(/Corrige el dato marcado/).waitFor();
      assert.equal(await esc.locator('[data-col="A"] [data-dato="bajo"]').innerText(), "—", invalid);
    }
    assert.match(await esc.locator('[data-col="plan"]').innerText(), /Nunca|Sin faltante total proyectado/, "tu plan sigue calculado");
    await esc.getByLabel("Cuánto entra ($)").fill("$1,200");
    await esc.locator('[data-respuesta="aguanta"]').waitFor();
    await p.reload();
    await esc.waitFor();
    assert.equal(await esc.getByLabel("Cuánto entra ($)").inputValue(), "$1,200", "sigue al recargar");
    for (const boton of ["Dejar de cobrar", "Cambia un gasto", "Cambia un gasto", "Cambia un gasto", "Cambia un gasto"]) await esc.getByRole("button", { name: boton, exact: true }).click();
    assert.ok(await esc.getByRole("button", { name: "Comprar algo", exact: true }).isDisabled(), "hasta 6 cambios");
    assert.deepEqual(await medir(esc), LIMPIO, "6 cambios");
    for (let i = 0; i < 6; i += 1) await esc.getByRole("button", { name: /^Quitar:/ }).first().click();
    await esc.getByRole("heading", { name: "¿Qué quieres probar?" }).waitFor();
    assert.deepEqual(errores, []);
    await cx.close();
  }
  // Sin datos de Cheque dice qué falta; sin deudas se puede probar igual.
  {
    const sin = hogar({ debts: [] });
    sin.settings.paycheck = { net: null, hourlyNet: 0, essentials: 120, weekly: 350, floor: 100 };
    const { cx, esc, errores } = await abrir({ route: "/simulador", width: 390, m: sin });
    assert.match(await esc.innerText(), /falta tu cheque neto\. Completar en Cheque/);
    assert.equal(await esc.getByRole("button", { name: "Pagar más", exact: true }).count(), 0);
    await esc.getByRole("button", { name: "Comprar algo", exact: true }).click();
    assert.equal(await esc.locator('[data-col="A"] [data-dato="falta"]').innerText(), "—");
    assert.deepEqual(errores, []);
    await cx.close();
  }
  console.log("ok  se guarda, avisa lo mal escrito y no inventa sin datos");

  // Interacción rápida: un resultado diferido pertenece al borrador que lo
  // produjo. No aplica consejos viejos a un importe nuevo ni excede límites.
  for (const width of [320, 390, 430]) {
    const { cx, p, esc, modelo, errores } = await abrir({ route: "/plan/simulador", daily: "v3", width });
    const antes = await modelo();
    await esc.getByRole("button", {name:"Comprar algo", exact:true}).click();
    const amount = esc.getByLabel("Cuánto cuesta ($)");
    await amount.fill("1500"); await esc.getByLabel("Qué día").fill("2026-12-29");
    await esc.getByRole("button", {name:/Gastar hasta/}).waitFor();
    await p.evaluate(() => {
      const input = document.querySelector('[data-cambio="compra"] input[inputmode="decimal"]');
      const old = [...document.querySelectorAll(".sim-esc-salidas button")].find(b => b.textContent.includes("Gastar hasta"));
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "10");
      input.dispatchEvent(new Event("input", {bubbles:true}));
      old.click(); // before the deferred result finishes
    });
    await esc.locator('[data-respuesta="aguanta"]').waitFor();
    assert.equal(await amount.inputValue(), "10", `${width}: consejo viejo no pisa el importe nuevo`);
    await esc.getByRole("button", {name:"Comparar con otro"}).evaluate(b => { b.click(); b.click(); });
    await esc.locator('[data-col="B"]').waitFor();
    assert.equal(await esc.locator('.sim-esc-cual button[aria-pressed]').count(), 2, `${width}: máximo dos escenarios`);
    await esc.getByRole("button", {name:"Pagar más",exact:true}).evaluate(b => { b.click(); b.click(); });
    assert.equal(await esc.locator('[data-cambio="deuda"]').count(), 1, `${width}: un cambio de deuda`);
    await esc.getByRole("button", {name:"Cambia un gasto",exact:true}).evaluate(b => { for(let i=0;i<8;i++) b.click(); });
    assert.equal(await esc.locator('.sim-esc-cambio').count(), 6, `${width}: máximo seis cambios`);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth-document.documentElement.clientWidth),0);
    assert.equal(await modelo(),antes);
    assert.deepEqual(errores,[]);
    await cx.close();
  }
  console.log("ok  consejos vigentes y límites con toques rápidos, 320/390/430");

  // El simulador usa la misma advertencia de cobertura por cuenta que Cheque.
  for (const width of [320, 390, 430]) {
    const m = hogar({ debts: [], budgetLines: [], accounts: [
      { id: 1, kind: "banco", name: "Débito QA", openingBalance: 25, sortOrder: 1 },
      { id: 2, kind: "banco", name: "Reserva QA", openingBalance: 225, sortOrder: 2 },
    ] });
    m.settings.paycheck = { net: 0, hourlyNet: 0, essentials: 0, weekly: 0, floor: 0 };
    m.txns = [{ id: 1, monthId: m.months.find(month => month.year === 2026 && month.month === 12).id, week: 4, date: "2026-12-23", section: "variable", name: "Pago próximo", amount: 80, accountId: 1, sortOrder: 1 }];
    const { cx, p, esc, modelo, errores } = await abrir({ route: "/plan/simulador", daily: "v3", width, m });
    const antes = await modelo();
    const avisos = esc.locator(".sim-esc-avisos");
    await avisos.locator("summary").waitFor();
    assert.match(await avisos.locator("summary").innerText(), /saldo total no garantiza el de cada cuenta/);
    assert.equal(await esc.locator('[data-col="plan"] [data-dato="falta"]').innerText(), "Sin faltante total proyectado");
    assert.ok((await avisos.locator("summary").boundingBox()).height >= 44);
    await avisos.locator("summary").focus(); await p.keyboard.press("Enter");
    await avisos.getByText(/Débito QA: faltan \$55\.00/).waitFor();
    await esc.getByRole("button", {name: "Comprar algo", exact: true}).click();
    await esc.getByLabel("Cuánto cuesta ($)").fill("10");
    await esc.locator('[data-respuesta="aguanta"]').getByText(/quedan avisos por revisar/).waitFor();
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
    assert.equal(await modelo(), antes);
    assert.deepEqual(errores, []);
    await cx.close();
  }
  console.log("ok  cuenta específica: $250 total/$25 débito/$80 pago advierte $55 exactos, 320/390/430");

  // Volatilidad usa semanas civiles cerradas; no confunde $0 con ausencia.
  function hogarVol(grande = false, sinCheque = false) {
    const m = hogar();
    const nov = Math.max(...m.months.map((month) => month.id)) + 1;
    m.months.push({ id: nov, label: "Nov-2026", year: 2026, month: 11, kind: "history", sortOrder: 0 });
    const dic = m.months.find((month) => month.month === 12 && month.year === 2026).id;
    const values = grande ? [12345678.90,23456789.12,1,34567890.12] : [10.25,30,1,60];
    m.txns = ["2026-11-23", "2026-11-30", "2026-12-07", "2026-12-14"].map((date,i) => ({
      id:i+1, monthId:i<2?nov:dic, week:i<2?4:i, date, section:i===2?"ingreso":"variable", name:"Prueba sigma " + i,
      amount:values[i], accountId:1, time:null, mood:null, transferGroupId:null, transferLeg:null, sortOrder:i
    }));
    if (sinCheque) m.settings.paycheck.net = null;
    return m;
  }

  for (const [width, letra, grande] of [[320, null, false], [390, null, false], [430, null, true], [320, "200%", true]]) {
    const m=hogarVol(grande);
    const {cx,p,esc,modelo,errores}=await abrir({route:"/simulador",width,letra,m});
    const vol=esc.locator(".sim-vol"), sample=weeklySpendDeviation(compute(m, new Date(2026,11,22)));
    const stateVol={...compute(m,new Date(2026,11,22)),settings:m.settings};
    const chequeVol={...paycheckDefaults(stateVol),...Object.fromEntries(Object.entries(m.settings.paycheck).map(([k,v])=>[k,String(v)]))};
    const expected=volatilityScenarios(stateVol,chequeVol,sample);
    const antes=await modelo(), escenariosAntes=await p.evaluate(()=>localStorage.getItem("panel-financiero-simulador-escenarios-v2"));
    assert.equal(sample.n,4);
    assert.equal(expected.status,"ready");
    assert.equal(await vol.locator('[data-vol="sample"]').innerText(),"4/12");
    assert.equal(await vol.locator('[data-vol="mean"]').innerText(),money(sample.meanCents/100,{digits:2}));
    assert.equal(await vol.locator('[data-vol="sigma"]').innerText(),money(sample.sigmaCents/100,{digits:2}));
    assert.equal(await vol.locator('[data-quality="provisional"]').count(),1);
    for(const scenario of expected.scenarios){
      const col=vol.locator(`[data-sigma="${scenario.sigmaMultiple}"]`);
      assert.equal(await col.locator('[data-vol-value="weekly"]').innerText(),money(scenario.weeklyCents/100,{digits:2}));
      assert.match(await col.locator('[data-vol-value="low"]').innerText(),new RegExp(fecha(scenario.lowDate)));
      assert.ok((await col.locator('[data-vol-value="low"]').innerText()).startsWith(money(scenario.low,{digits:2})));
      assert.ok((await col.locator('[data-vol-value="shortfall"]').innerText()).startsWith(scenario.shortfallDate?money(scenario.shortfall,{digits:2}):"Sin faltante"));
    }
    const summary=vol.locator("summary");
    assert.equal((await summary.innerText()).trim(),"Semana a semana");
    await summary.focus(); await p.keyboard.press("Enter");
    assert.equal(await vol.locator("details[open]").count(),1);
    assert.equal(await vol.locator("[data-week-status]").count(),12);
    assert.equal(await vol.locator('[data-week-status="observed"] strong').filter({hasText:"$0.00"}).count(),1);
    assert.equal(await vol.locator('[data-week-status="unobserved"]').count(),8);
    assert.ok((await summary.boundingBox()).height>=44);
    const overflow=await vol.evaluate(el=>[el,...el.querySelectorAll("h3,h4,dd,dt,li,summary,p,strong,time")].filter(n=>n.clientWidth>0 && n.scrollWidth>n.clientWidth+1 && getComputedStyle(n).display!=="inline").map(n=>n.textContent));
    assert.deepEqual(overflow,[],`volatilidad ${width} ${letra||""}`);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),0);
    assert.equal(await modelo(),antes);
    assert.equal(await p.evaluate(()=>localStorage.getItem("panel-financiero-simulador-escenarios-v2")),escenariosAntes);
    assert.deepEqual(errores,[]);
    if (!grande && width===390) await foto(vol,"volatilidad-390");
    await cx.close();
  }
  {
    const {cx,esc}=await abrir({route:"/simulador",width:390});
    const vol=esc.locator(".sim-vol");
    assert.equal(await vol.locator('[data-vol="sample"]').innerText(),"0/12");
    assert.equal(await vol.locator('[data-vol="sigma"]').innerText(),"—");
    assert.equal(await vol.locator("[data-sigma]").count(),0);
    await cx.close();
  }
  {
    const {cx,esc}=await abrir({route:"/simulador",width:390,m:hogarVol(false,true)});
    const vol=esc.locator(".sim-vol");
    assert.equal(await vol.locator('[data-vol="sample"]').innerText(),"4/12");
    assert.match(await vol.innerText(),/Completa los datos de Cheque/);
    assert.equal(await vol.locator("[data-sigma]").count(),0);
    await cx.close();
  }
  console.log("ok volatilidad: 320/390/430, letra 200%, detalle, centavos, sin datos, no modifica el plan ni escenarios");


  // Every comparison column is self-sufficient, even when the workspace
  // hides/reorders its separate metrics panel.
  for(const [width,daily,route] of [[320,"actual","/plan/simulador"],[390,"v3","/plan/simulador"],[430,"actual","/simulador"]]) {
    for(const known of [false,true]) {
      const m=hogar({debts:[
        {id:1,name:"Sin APR QA",currentBalance:100,minPayment:10,apr:known?0:null,dueDay:28,sortOrder:1},
        {id:2,name:"APR cero QA",currentBalance:100,minPayment:10,apr:0,dueDay:28,sortOrder:2},
        {id:3,name:"APR positivo QA",currentBalance:1,minPayment:2,apr:.06,dueDay:28,sortOrder:3},
        {id:4,name:"Saldada sin APR QA",currentBalance:0,minPayment:10,apr:null,dueDay:28,sortOrder:4}
      ]});
      const {cx,p,esc,modelo,errores}=await abrir({width,daily,route,m});const before=await modelo();
      const planCol=esc.locator('[data-col="plan"]');await planCol.waitFor();
      await esc.getByRole("button",{name:"Pagar más",exact:true}).click();
      const scenario=esc.locator('[data-col="A"]');await scenario.locator('[data-dato="deuda"]').waitFor();
      for(const col of [planCol,scenario]){
        if(!known){
          assert.match(await col.innerText(),/Proyección de deuda provisional/);
          assert.match(await col.innerText(),/Sin APR QA.*supuesto 0%/);
          assert.match(await col.innerText(),/Interés total provisional/);
          assert.match(await col.innerText(),/Puede cambiar.*pago extra/);
          assert.equal(await col.locator('[data-dato="falta"]').innerText(),"Sin faltante total proyectado");
          assert.doesNotMatch(await col.innerText(),/APR sin anotar:.*Saldada sin APR QA/);
        }else{
          assert.doesNotMatch(await col.innerText(),/Proyección de deuda provisional|Interés total provisional/);
          assert.equal(await col.locator('[data-dato="interes"]').innerText(),"$0.01");
          assert.equal(await col.locator('[data-dato="falta"]').innerText(),"Nunca, en 12 meses");
        }
      }
      const respuesta=esc.locator('[data-respuesta="aguanta"]');await respuesta.waitFor();
      assert.equal(await respuesta.evaluate(e=>e.classList.contains("is-provisional")),!known);
      assert.equal(await esc.locator(".sim-esc-avisos").count(),0,"no hay advertencias de Cheque que oculten esta regresión");
      assert.equal(await modelo(),before);assert.deepEqual(errores,[]);
      const dimensions=await medir(esc);assert.deepEqual(dimensions,LIMPIO);
      // The same state remains now distinguishable in Cheque's comparison
      // and Pasivos' effective interest, not only in the hypothetical run.
      for(const path of ["/plan/cheque","/cheque"]){
        await p.goto(root+"#"+path);
        const comparison=p.locator(".pay-box").filter({has:p.getByRole("heading",{name:"Impacto del pago extra",exact:true})});
        await comparison.waitFor();
        if(!known){
          assert.match(await comparison.innerText(),/Completa saldo, APR y mínimo.*Sin APR QA/);
          assert.equal(await comparison.locator(".debt-options").count(),0);
        }else assert.equal(await comparison.locator(".debt-options article").count(),3);
      }
      await p.goto(root+"#/plan/pasivos");
      await p.getByRole("button",{name:"Detalle de Sin APR QA"}).click();
      const detail=p.getByRole("group",{name:"Detalle de Sin APR QA"});
      const interest=detail.locator(".s-pas-datos>div").filter({hasText:"Interés al mes"}).locator("dd");
      assert.equal(await interest.innerText(),known?"$0.00":"Por confirmar");
      assert.equal(await modelo(),before);assert.deepEqual(errores,[]);
      await cx.close();console.log("PASS APR quality per scenario column",width,daily,known);
    }
  }

  // Mover el deslizador responde: 30 pasos con 360 movimientos.
  {
    const lleno = hogar();
    lleno.txns = Array.from({ length: 360 }, (_, i) => ({ id: i + 1, monthId: lleno.months[0].id, week: 1, date: `2026-12-${String(1 + (i % 20)).padStart(2, "0")}`, section: "variable", name: `C${i % 9}`, amount: 0.01, accountId: 1, time: null, mood: null, transferGroupId: null, transferLeg: null, sortOrder: i }));
    const { cx, p, esc } = await abrir({ route: "/plan/simulador", daily: "v3", width: 390, m: lleno });
    await esc.getByRole("button", { name: "Comprar algo", exact: true }).click();
    await esc.getByRole("slider").focus();
    const ms = await p.evaluate(async () => {
      let peor = 0, total = 0;
      const el = document.activeElement, set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      for (let i = 0; i < 30; i += 1) { const t = performance.now(); set.call(el, String(600 + i * 100)); el.dispatchEvent(new Event("input", { bubbles: true })); await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); const d = performance.now() - t; peor = Math.max(peor, d); total += d; }
      return { media: Math.round(total / 30), peor: Math.round(peor) };
    });
    console.log(`    deslizador: ${ms.media} ms de media, ${ms.peor} ms el peor paso`);
    assert.ok(ms.media < 100, `el deslizador responde (${ms.media} ms)`);
    await cx.close();
  }
  console.log("PASS escenarios del simulador en el navegador");
} finally {
  await browser.close();
}
