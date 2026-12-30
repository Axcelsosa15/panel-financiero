/**
 * Tocar el saldo de una cuenta o el presupuesto del mes abre «¿De dónde sale?»
 * (CifraTraza.jsx) en las dos carcasas: suma lo que dice, cada enlace llega a su
 * registro, cabe, la cifra no parece un botón y el foco vuelve a ella.
 * Hogar inventado. CAPTURAS=carpeta guarda imágenes.
 */
import "./browserFailureAnnotation.mjs";
import { waitForHouseholdOpen } from "./browserWait.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const KEY = "panel-financiero-model-v1";
const BASE = (process.env.TRACE_PREVIEW_ORIGIN || "http://127.0.0.1:4173") + "/panel-financiero/#";
const ORIGIN = new URL(BASE).origin;

function hogar({ muchos = 0 } = {}) {
  const model = seedToModel(initialData(new Date(2026, 11, 16)));
  model.months = [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic 2026", sortOrder: 1 }];
  model.settings.monthChoice = "Dic 2026";
  model.settings.paycheck = { net: 900, hourlyNet: 0, essentials: 120, weekly: 200, floor: 100 };
  model.accounts = [
    { id: 1, kind: "banco", name: "Banco Demo", openingBalance: 1400, sortOrder: 1 },
    { id: 2, kind: "efectivo", name: "Efectivo", openingBalance: 60, sortOrder: 2 },
    { id: 3, kind: "tarjeta", name: "Tarjeta Demo", openingBalance: 400, sortOrder: 3 },
  ];
  model.debts = [{ id: 7, name: "Carro con un nombre bastante largo", currentBalance: 3000, minPayment: 87.5, dueDay: 17, apr: 0, sortOrder: 1 }];
  model.budgetLines = [
    { id: 1, group: "fijo", name: "Renta", monthlyAmount: 950, dueDay: 20, week: null, sortOrder: 1 },
    { id: 2, group: "fijo", name: "Luz", monthlyAmount: 90, dueDay: 17, week: null, sortOrder: 2 },
    { id: 3, group: "variable", name: "Comida", monthlyAmount: 600, dueDay: null, week: null, sortOrder: 3 },
  ];
  const txn = (id, date, section, name, amount, accountId) => ({ id, monthId: 1, week: 3, date, section, name, amount, accountId, time: null, mood: null, transferGroupId: null, transferLeg: null, sortOrder: id });
  model.txns = [txn(1, "2026-12-16", "variable", "Comida", 24.5, 1), txn(2, "2026-12-15", "fijo", "Luz", 40, 1), txn(3, "2026-12-16", "variable", "Comida", 30, 3),
    ...Array.from({ length: muchos }, (_, i) => txn(100 + i, "2026-12-10", "variable", "Comida", 0.37, 1))];
  model.plans = [];
  return model;
}

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
async function abrir(ruta, { full = "actual", daily = "actual", width = 390, height = 844, letra = null, touch = false, model = hogar() } = {}) {
  const cx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, serviceWorkers: "block", reducedMotion: touch ? "no-preference" : "reduce", timezoneId: "America/New_York" });
  await cx.route("**/*", (r) => (r.request().url().startsWith(ORIGIN + "/") ? r.continue() : r.abort()));
  const p = await cx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e)));
  p.setDefaultTimeout(10000);
  await p.clock.install({ time: new Date("2026-12-16T12:00:00-05:00") });
  await p.addInitScript(({ KEY, model, full, daily, letra }) => {
    if (letra) addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = letra; });
    if (localStorage.getItem(KEY)) return;
    localStorage.setItem(KEY, JSON.stringify(model));
    localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ full, daily }));
  }, { KEY, model, full, daily, letra });
  await p.goto(BASE + ruta);
  await waitForHouseholdOpen(p, KEY);
  return { cx, p, errores, hoja: p.locator("dialog.disp-traza"), modelo: () => p.evaluate((k) => localStorage.getItem(k), KEY) };
}
const desplegar = async (hoja) => { for (const summary of await hoja.locator("summary").all()) await summary.click(); };
/** Lo que se lee: renglones contra el total y partes contra su renglón, en centavos. */
const sumas = (hoja) => hoja.evaluate((el) => {
  const leer = (n) => Math.round(Number(n.textContent.replace(/[\u2060$,]/g, "").replace("−", "-")) * 100);
  const suma = (nodos) => [...nodos].reduce((s, n) => s + leer(n), 0);
  const malas = [], filas = [...el.querySelectorAll(".disp-traza-filas > li")];
  const montos = filas.map((li) => li.querySelector(".disp-traza-renglon .disp-traza-monto"));
  if (suma(montos) !== leer(el.querySelector("[data-traza-total]"))) malas.push("total");
  filas.forEach((li, i) => { const partes = li.querySelectorAll(".disp-traza-partes .disp-traza-monto"); if (partes.length && suma(partes) !== leer(montos[i])) malas.push(li.textContent); });
  return malas;
});
const rotos = (hoja) => hoja.evaluate((el) => {
  const r = el.getBoundingClientRect(), malas = [];
  if (r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) malas.push("la hoja se sale");
  if (el.scrollWidth > el.clientWidth + 1) malas.push("desliza de lado");
  for (const n of el.querySelectorAll("a, summary, button")) if (n.getBoundingClientRect().height < 43.5) malas.push(`bajo: ${n.textContent}`);
  if (getComputedStyle(el).backgroundColor === "rgba(0, 0, 0, 0)") malas.push("hoja sin fondo");
  return malas;
});
const foto = async (p, nombre) => { if (process.env.CAPTURAS) await p.screenshot({ path: `${process.env.CAPTURAS}/${nombre}.png` }); };


// 1,395.50 en cuentas sin tarjeta − 3,000 del carro.
const NETO = ["Patrimonio neto", "−\u2060$1,604.50"];
const DEUDAS = ["Deudas", "$3,000.00"];
const BANCO = ["Banco Demo", "$1,335.50"], TARJETA = ["Tarjeta Demo · lo que debes", "$430.00"], LIQUIDO = ["Saldo sin tarjetas", "$1,395.50"], PRESUPUESTO = ["Presupuesto que te queda · Dic 2026", "$1,545.50"];
const CIFRAS = [
  ["/patrimonio", { daily: "actual" }, "#cuenta-1", BANCO], ["/patrimonio", { daily: "v3" }, "#cuenta-3", TARJETA],
  ["/patrimonio", { daily: "actual" }, ".s-patrimonio-head .s-stat.is-neto", NETO], ["/patrimonio", { daily: "v3" }, ".s-patrimonio-head .s-stat.is-neto", NETO],
  ["/patrimonio", { daily: "actual" }, ".s-patrimonio-head .s-stat.is-efectivo", LIQUIDO],
  ["/patrimonio", { daily: "actual" }, ".s-patrimonio-head .s-stat.is-deudas", DEUDAS], ["/patrimonio", { daily: "v3" }, ".s-patrimonio-head .s-stat.is-deudas", DEUDAS],
  ["/cuentas", { full: "actual" }, "#cuenta-1", BANCO], ["/cuentas", { full: "patrimonial" }, ".table-total", LIQUIDO],
  ["/plan/presupuesto/completo", { daily: "actual" }, ".s-hero", PRESUPUESTO], ["/plan/presupuesto/completo", { daily: "v3" }, ".s-hero", PRESUPUESTO],
  ["/hoy", { daily: "actual" }, ".s-hoy-hero", PRESUPUESTO], ["/hoy", { daily: "v3" }, ".s-hoy-hero", PRESUPUESTO],
  ["/presupuesto", { full: "actual" }, ".ops-strip", PRESUPUESTO], ["/presupuesto", { full: "patrimonial" }, ".ops-strip", PRESUPUESTO],
];

try {
  await Promise.all(CIFRAS.map(async ([ruta, prefs, sel, [titulo, total]], i) => {
    for (const width of [320, 390, 1280]) {
      const donde = `${ruta} ${JSON.stringify(prefs)} ${width}`;
      const { cx, p, hoja, errores, modelo } = await abrir(ruta, { ...prefs, width });
      const boton = p.locator(sel).first().locator(".cifra-traza");
      await boton.waitFor();
      const antes = await modelo();
      const piel = await boton.evaluate((b) => { const s = getComputedStyle(b), r = b.getBoundingClientRect(); return [s.backgroundColor, s.borderTopWidth, s.backgroundImage, r.height >= 43.5, r.right <= innerWidth && r.left >= 0]; });
      assert.deepEqual(piel, ["rgba(0, 0, 0, 0)", "0px", "none", true, true], `${donde}: sigue siendo una cifra, no un botón pintado`);
      if (width === 390) await foto(p, `cifra-${i}`);
      await boton.click();
      await hoja.waitFor();
      assert.equal(await hoja.getByRole("heading").innerText(), titulo, donde);
      assert.equal(await hoja.locator("[data-traza-total]").innerText(), total, donde);
      if (titulo === NETO[0]) {
        // The fixture deliberately has an unlinked $430 card. The recorded
        // subtotal reconciles exactly, but must not certify net worth.
        assert.equal(await hoja.locator("[data-traza-cuadra]").getAttribute("data-traza-cuadra"), "no", donde);
        assert.equal(await hoja.locator("[data-traza-cuadra]").getAttribute("data-traza-registro"), "provisional", donde);
        assert.match(await hoja.innerText(), /La suma del registro coincide, pero faltan datos por confirmar/, donde);
        assert.match(await hoja.locator("[data-traza-provisional]").innerText(), /Tarjeta Demo/i, donde);
      } else assert.match(await hoja.innerText(), /Cuadra al centavo/, donde);
      await desplegar(hoja);
      assert.deepEqual(await sumas(hoja), [], donde);
      assert.deepEqual(await rotos(hoja), [], donde);
      if (width === 390) await foto(p, `hoja-${i}`);
      await p.keyboard.press("Escape");
      await hoja.waitFor({ state: "detached" });
      assert.ok(await boton.evaluate((b) => b === document.activeElement), `${donde}: el foco vuelve a la cifra`);
      assert.equal(await modelo(), antes, `${donde}: mirar no cambia datos`);
      assert.deepEqual(errores, [], donde);
      await cx.close();
    }
  }));
  console.log("ok  saldos y presupuesto: suma, cabe y vuelve, en 4 diseños × 320/390/1280");

  // The same sheet explains an unavailable headline instead of making
  // "Sin datos" an inert dead end. Partial figures retain a registered subtotal.
  for (const [width,daily,letra] of [[320,"actual",null],[390,"v3","200%"],[430,"actual",null],[1280,"v3",null]]) {
    const model=hogar();
    model.accounts=[{id:1,kind:"banco",name:"Banco pendiente",openingBalance:null,sortOrder:1}];
    model.txns=[];
    model.investments=[{id:1,name:"Cripto pendiente",currentValue:null,sortOrder:1}];
    model.savings=[{id:2,name:"Fondo pendiente",balance:null,sortOrder:1}];
    model.debts=[{...model.debts[0],name:"Préstamo pendiente",currentBalance:null}];
    const {cx,p,hoja,errores,modelo}=await abrir("/patrimonio",{width,daily,letra,model});
    const antes=await modelo();
    for(const [id,reason] of [["neto","Banco pendiente"],["efectivo","saldo inicial"],["capital","Cripto pendiente"],["deudas","Préstamo pendiente"]]){
      const card=p.locator(".s-patrimonio-head .s-stat.is-"+id);
      const button=card.locator(".cifra-traza");
      await button.waitFor();assert.equal(await button.innerText(),"Sin datos");
      await button.click();await hoja.waitFor();
      assert.equal(await hoja.locator("[data-traza-total]").innerText(),"Sin datos");
      assert.match(await hoja.locator("[data-traza-provisional]").innerText(),new RegExp(reason,"i"));
      assert.match(await hoja.locator("[data-traza-cuadra]").innerText(),/Faltan datos para confirmar/);
      assert.doesNotMatch(await hoja.innerText(),/No cuadra:|Dato ilegible|\$0\.00/);
      assert.deepEqual(await rotos(hoja),[]);
      await p.keyboard.press("Escape");await hoja.waitFor({state:"detached"});
      assert.ok(await button.evaluate(b=>b===document.activeElement));
    }
    assert.equal(await modelo(),antes);assert.deepEqual(errores,[]);
    await cx.close();
  }
  const parcialModel=hogar();
  parcialModel.investments=[{id:1,name:"Índice",currentValue:100,sortOrder:1},{id:2,name:"Cripto pendiente",currentValue:null,sortOrder:2}];
  parcialModel.savings=[];
  parcialModel.debts=[{...parcialModel.debts[0],currentBalance:10},{...parcialModel.debts[0],id:8,name:"Préstamo pendiente",currentBalance:null}];
  const parcial=await abrir("/patrimonio",{width:320,daily:"v3",model:parcialModel});
  const stateAntes=await parcial.modelo();
  for(const [id,total,reason] of [["capital","$100.00","Cripto pendiente"],["deudas","$10.00","Préstamo pendiente"]]){
    const card=parcial.p.locator(".s-patrimonio-head .s-stat.is-"+id);
    assert.match(await card.innerText(),/Provisional/);
    await card.locator(".cifra-traza").click();await parcial.hoja.waitFor();
    assert.equal(await parcial.hoja.locator("[data-traza-total]").innerText(),total);
    assert.match(await parcial.hoja.locator("[data-traza-provisional]").innerText(),new RegExp(reason));
    assert.match(await parcial.hoja.locator("[data-traza-registro=provisional]").innerText(),/La suma del registro coincide/);
    await desplegar(parcial.hoja);assert.deepEqual(await sumas(parcial.hoja),[]);
    await parcial.p.keyboard.press("Escape");await parcial.hoja.waitFor({state:"detached"});
  }
  assert.equal(await parcial.modelo(),stateAntes);assert.deepEqual(parcial.errores,[]);
  await parcial.cx.close();
  console.log("ok  Patrimonio sin datos o parcial: mismos motivos en tarjetas y hojas en móvil y escritorio");

  // Cada parte llega a su registro, dentro del marco en el que estabas.
  await Promise.all([
    ["/plan/presupuesto/completo", {}, ".s-hero", "Límites", "Luz", "/plan/presupuesto/completo#budget-line-2"],
    ["/hoy", { daily: "v3" }, ".s-hoy-hero", "Límites", "Luz", "/plan/presupuesto/completo#budget-line-2"],
    ["/presupuesto", { full: "patrimonial" }, ".ops-strip", "Límites", "Luz", "/presupuesto#budget-line-2"],
    ["/cuentas", { full: "patrimonial" }, ".table-total", "Banco", "Banco Demo", "/cuentas#cuenta-1"],
    ["/patrimonio", {}, "#cuenta-1", "Dic 2026", "Luz", null],
  ].map(async ([ruta, prefs, sel, grupo, texto, destino]) => {
    const { cx, p, hoja } = await abrir(ruta, prefs);
    await p.locator(sel).first().locator(".cifra-traza").click();
    await hoja.locator("summary", { hasText: grupo }).click();
    await hoja.getByRole("link", { name: texto }).click();
    if (destino) await p.waitForURL((url) => url.hash === `#${destino}`);
    else {
      await p.waitForURL((url) => url.hash.endsWith("#mov-2"));
      assert.ok(await p.locator(".simple").count(), "el movimiento abre sin salir del diseño nuevo");
    }
    await hoja.waitFor({ state: "detached" });
    const id = destino ? destino.split("#")[1] : "mov-2";
    // Se espera dentro de la página: waitForFunction evalúa texto y el CSP del sitio lo bloquea.
    await p.evaluate((id) => new Promise((listo, falla) => {
      const hasta = performance.now() + 6000;
      const mirar = () => {
        const r = document.getElementById(id)?.getBoundingClientRect();
        if (r && r.height && r.top < innerHeight && r.bottom > 0) listo();
        else if (performance.now() > hasta) falla(new Error(`«${id}» no quedó a la vista`));
        else requestAnimationFrame(mirar);
      };
      mirar();
    }), id);
    await cx.close();
  }));
  console.log("ok  cada parte abre su cuenta, límite o movimiento");

  // Por semana la cifra es otra: el desglose usa solo sus propios
  // límites/asignaciones, no el presupuesto mensual completo.
  for(const [width,route,daily,full] of [[320,"/plan/presupuesto/completo/1","v3","actual"],[390,"/plan/presupuesto/completo/1","actual","actual"],[430,"/presupuesto/1","v3","actual"],[1280,"/presupuesto/1","v3","patrimonial"]]){
    const model=hogar();model.budgetLines=[{id:1,group:"variable",name:"Comida QA",monthlyAmount:100,week:1,sortOrder:1},{id:2,group:"fijo",name:"Renta QA",monthlyAmount:200,week:null,sortOrder:2}];
    model.txns=[
      {id:1,monthId:1,week:1,section:"variable",name:"Comida QA",amount:20.01,date:"2026-12-02",accountId:1,sortOrder:1},
      {id:2,monthId:1,week:1,section:"fijo",name:"Renta QA",amount:8.06,date:"2026-12-03",accountId:1,sortOrder:2},
    ];
    const semana=await abrir(route,{model,width,daily,full});
    try{
      const scope=semana.p.locator(route.startsWith("/plan")?".s-hero":".ops-strip");
      await scope.waitFor();const before=await semana.modelo();
      const button=scope.locator(".cifra-traza");await button.click();
      await semana.hoja.waitFor();assert.match(await semana.hoja.innerText(),/Margen del plan · Semana 1/);
      assert.equal(await semana.hoja.locator("[data-traza-total]").innerText(),"$79.99");
      await desplegar(semana.hoja);assert.deepEqual(await sumas(semana.hoja),[]);
      const simple=route.startsWith("/plan");
      const moveHref=simple?"#/plan/mes/1#mov-1":"#/mes/1#mov-1";
      assert.deepEqual(await semana.hoja.locator("a.disp-traza-parte").evaluateAll(a=>a.map(e=>e.getAttribute("href")).sort()),simple?[moveHref,"#/plan/presupuesto/completo/1#budget-line-1"]:[moveHref,"#/presupuesto/1#budget-line-1"]);
      assert.equal(await semana.hoja.getByText("Renta QA",{exact:true}).count(),0);
      assert.deepEqual(await rotos(semana.hoja),[]);assert.equal(await semana.modelo(),before);assert.deepEqual(semana.errores,[]);
      await semana.p.keyboard.press("Escape");await semana.hoja.waitFor({state:"detached"});
      await button.click();await semana.hoja.waitFor();await desplegar(semana.hoja);
      await semana.hoja.locator(`a[href="${moveHref}"]`).click();
      await semana.p.waitForURL(u=>u.hash===(route.startsWith("/plan")?"#/plan/mes/1#mov-1":"#/mes/1#mov-1"));
      assert.equal(await semana.modelo(),before);
      console.log("PASS traza semanal exacta y enlaces",width,route);
    }finally{await semana.cx.close();}
  }
  const lote = await abrir("/patrimonio", { model: hogar({ muchos: 90 }) });
  await lote.p.locator("#cuenta-1 .cifra-traza").click();
  await desplegar(lote.hoja);
  assert.equal(await lote.hoja.locator(".disp-traza-parte").count(), 92);
  assert.deepEqual(await sumas(lote.hoja), []);
  await lote.p.mouse.click(195, 10);
  await lote.hoja.waitFor({ state: "detached" });
  await lote.cx.close();
  console.log("ok  semana con desglose propio; 92 movimientos; tocar fuera cierra");
  // Hogares con miles de micropagos: cada parte sigue siendo accesible,
  // sin materializar miles de enlaces en el modal de móvil.
  for(const width of [320,390]){
    const t=await abrir("/patrimonio",{width,daily:width===390?"actual":"v3",model:hogar({muchos:4000})});
    try{
      const before=await t.modelo();await t.p.locator("#cuenta-1 .cifra-traza").click();await t.hoja.waitFor();
      const grupo=t.hoja.locator(".disp-traza-filas > li").filter({hasText:/Anotado en Movimientos/}).first();
      await grupo.locator("summary").click();
      const nav=grupo.getByRole("group",{name:"Paginación de partes"});
      await nav.waitFor();
      const selector=nav.getByRole("combobox",{name:"Página de partes"});
      const len=await selector.locator("option").count();assert.ok(len>1);
      const rowCents=await grupo.locator(".disp-traza-renglon .disp-traza-monto").first().evaluate(el=>Math.round(Number(el.textContent.replace(/[\u2060$,]/g,"").replace("−","-"))*100));
      let total=0;const seen=new Set();
      for(let i=0;i<len;i++){
        await selector.selectOption(String(i));
        const parts=await grupo.locator("a.disp-traza-parte").evaluateAll(els=>els.map(el=>({href:el.getAttribute("href"),cents:Math.round(Number(el.querySelector(".disp-traza-monto").textContent.replace(/[\u2060$,]/g,"").replace("−","-"))*100)})));
        assert.ok(parts.length<=100,"DOM acotado por página");
        for(const part of parts){assert.ok(!seen.has(part.href),"no duplica links entre páginas");seen.add(part.href);total+=part.cents;}
      }
      assert.equal(seen.size,4002);assert.equal(total,rowCents,"las páginas explican el total, no solo la primera");
      await selector.selectOption("0");assert.ok(await nav.getByRole("button",{name:"Página anterior"}).isDisabled());
      await nav.getByRole("button",{name:"Página siguiente"}).click();assert.equal(await selector.inputValue(),"1");
      assert.deepEqual(await rotos(t.hoja),[]);assert.equal(await t.modelo(),before);assert.deepEqual(t.errores,[]);
      if(width===320){
        await t.p.evaluate(()=>{document.documentElement.style.fontSize="200%";});
        assert.ok(await nav.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"paginación a 200% no desborda");
        assert.ok((await selector.boundingBox()).height>=44);
        await t.p.evaluate(()=>{document.documentElement.style.fontSize="";});
      }
      if(process.env.CAPTURAS){await nav.scrollIntoViewIfNeeded();await t.p.screenshot({path:`${process.env.CAPTURAS}/trace-pagination-${width}.png`});}
      await t.p.keyboard.press("Escape");await t.hoja.waitFor({state:"detached"});
      console.log("PASS 4002 partes en páginas de 100, enlaces únicos y centavos exactos",width);
    }finally{await t.cx.close();}
  }
  // Dos saldos registrados que cuadran aritméticamente pero no tienen
  // evidencia suficiente: un saldo inicial ausente y un importe legado subcentavo.
  for (const [ruta, prefs, width] of [
    ["/patrimonio", { daily: "actual" }, 320],
    ["/patrimonio", { daily: "v3" }, 390],
    ["/cuentas", { full: "patrimonial" }, 390],
  ]) {
    const model = hogar();
    model.accounts[0].openingBalance = null;
    model.accounts[1].openingBalance = 100;
    model.txns = [{ ...model.txns[0], accountId: 2, amount: 1.005 }];
    const { cx, p, hoja, errores, modelo } = await abrir(ruta, { ...prefs, width, letra: "200%", model });
    const antes = await modelo();
    for (const [selector, total, reason] of [
      ["#cuenta-1", "$0.00", /saldo inicial/i],
      ["#cuenta-2", "$99.00", /precisión no válida/i],
      [".table-total", "$99.00", /precisión no válida/i],
    ]) {
      const row = p.locator(selector).first();
      await row.locator(".cifra-traza").waitFor();
      assert.match(await row.innerText(), /saldo registrado provisional/i);
      const boton = row.locator(".cifra-traza");
      await boton.click();
      await hoja.waitFor();
      assert.equal(await hoja.locator("[data-traza-total]").innerText(), total);
      assert.match(await hoja.locator("[data-traza-registro=provisional]").innerText(), /La suma del registro coincide, pero faltan datos por confirmar/i);
      assert.equal(await hoja.locator("[data-traza-cuadra]").getAttribute("data-traza-cuadra"), "no");
      assert.match(await hoja.locator("[data-traza-provisional]").innerText(), reason);
      assert.doesNotMatch(await hoja.innerText(), /No cuadra:|✓ Cuadra al centavo/);
      await desplegar(hoja);
      assert.deepEqual(await sumas(hoja), []);
      assert.deepEqual(await rotos(hoja), []);
      await p.keyboard.press("Escape");
      await hoja.waitFor({state:"detached"});
      assert.ok(await boton.evaluate(b => document.activeElement===b));
    }
    assert.equal(await modelo(), antes);
    assert.deepEqual(errores, []);
    await cx.close();
  }
  console.log("ok  saldos provisionales: suma registrada, motivos, no escritura, 200% en móvil");
  // A cuenta with malformed or absent dates and a missing amount may have a
  // reproducible recorded total, but neither the row nor its trace certifies
  // availability; an unaffected zero account remains known.
  for(const [ruta,prefs,width,letra] of [
    ["/patrimonio",{daily:"actual"},320,null],
    ["/patrimonio",{daily:"v3"},390,"200%"],
    ["/cuentas",{full:"patrimonial"},430,null],
  ]){
    const model=hogar();
    model.accounts[0].openingBalance=100;
    model.accounts[1].openingBalance=0;
    model.txns=[
      {...model.txns[0],date:"2026-12-32",amount:12.34},
      {...model.txns[0],id:2,date:"2026-02-31",amount:4.5},
      {...model.txns[0],id:3,date:null,amount:2},
      {...model.txns[0],id:4,date:"2026-12-04",amount:null},
    ];
    const {cx,p,hoja,errores,modelo}=await abrir(ruta,{...prefs,width,letra,model});
    const antes=await modelo();
    const row=p.locator("#cuenta-1");
    await row.locator(".cifra-traza").waitFor();
    const warning=await row.locator("[data-saldo-provisional]").innerText();
    assert.match(warning,/sin fecha/); assert.match(warning,/fecha inválida/); assert.match(warning,/sin importe/);
    await row.locator(".cifra-traza").click();
    await hoja.waitFor();
    assert.equal(await hoja.locator("[data-traza-total]").innerText(),"$93.50");
    assert.match(await hoja.locator("[data-traza-registro=provisional]").innerText(),/faltan datos por confirmar/);
    await desplegar(hoja);
    assert.deepEqual(await sumas(hoja),[]);
    assert.deepEqual(await rotos(hoja),[]);
    assert.match(await hoja.innerText(),/fecha inválida fuera del saldo/);
    assert.doesNotMatch(await hoja.innerText(),/fecha futura|✓ Cuadra al centavo/);
    await p.keyboard.press("Escape"); await hoja.waitFor({state:"detached"});
    assert.equal(await p.locator("#cuenta-2 [data-saldo-provisional]").count(),0);
    await p.locator("#cuenta-2 .cifra-traza").click();
    await hoja.waitFor();
    assert.equal(await hoja.locator("[data-traza-total]").innerText(),"$0.00");
    assert.equal(await hoja.locator("[data-traza-cuadra]").getAttribute("data-traza-cuadra"),"si");
    await p.keyboard.press("Escape"); await hoja.waitFor({state:"detached"});
    assert.equal(await modelo(),antes);
    assert.deepEqual(errores,[]);
    await cx.close();
  }
  console.log("ok  fechas y montos incompletos: registro exacto pero no certificado, cero independiente y móvil");
  // Historical unmatched transfers keep the exact recorded cents, but
  // neither the account row nor the detail certifies a balance on one leg.
  for(const [ruta,prefs,width] of [
    ["/patrimonio",{daily:"actual"},320],
    ["/patrimonio",{daily:"v3"},390],
    ["/cuentas",{full:"patrimonial"},430],
  ]){
    const model=hogar();
    model.accounts[0].openingBalance=17.50;
    model.accounts[1].openingBalance=200;
    model.txns=[{...model.txns[0],date:"2026-12-10",name:"Abono sin par",section:"transferencia",amount:75.03,transferLeg:"in",transferGroupId:1}];
    const {cx,p,hoja,errores,modelo}=await abrir(ruta,{...prefs,width,model});
    const antes=await modelo(),row=p.locator("#cuenta-1");
    await row.locator(".cifra-traza").waitFor();
    assert.match(await row.locator("[data-saldo-provisional]").innerText(),/transferencia sin conciliar/);
    await row.locator(".cifra-traza").click();await hoja.waitFor();
    assert.equal(await hoja.locator("[data-traza-total]").innerText(),"$92.53");
    assert.match(await hoja.locator("[data-traza-provisional]").innerText(),/transferencia sin conciliar/);
    assert.equal(await hoja.locator("[data-traza-cuadra]").getAttribute("data-traza-cuadra"),"no");
    await desplegar(hoja);
    assert.deepEqual(await sumas(hoja),[]);
    assert.deepEqual(await rotos(hoja),[]);
    await p.keyboard.press("Escape");await hoja.waitFor({state:"detached"});
    assert.equal(await p.locator("#cuenta-2 [data-saldo-provisional]").count(),0);
    await p.locator("#cuenta-2 .cifra-traza").click();await hoja.waitFor();
    assert.equal(await hoja.locator("[data-traza-total]").innerText(),"$200.00");
    assert.equal(await hoja.locator("[data-traza-cuadra]").getAttribute("data-traza-cuadra"),"si");
    await p.keyboard.press("Escape");await hoja.waitFor({state:"detached"});
    assert.equal(await modelo(),antes);assert.deepEqual(errores,[]);
    await cx.close();
  }
  console.log("ok transferencia histórica sin conciliar: saldo registrado provisional en tres anchos móviles");
  // Monthly plan and spend evidence: text never becomes financial cents,
  // subcent legacy uses engine rounding, and the sheet says provisional.
  for(const [ruta,prefs,width,sel] of [
    ["/plan/presupuesto/completo",{daily:"actual"},320,".s-hero"],
    ["/hoy",{daily:"v3"},390,".s-hoy-hero"],
    ["/presupuesto",{full:"patrimonial"},430,".ops-strip"],
  ]){
    const model=hogar();
    model.budgetLines=[
      {...model.budgetLines[2],monthlyAmount:100.01},
      {...model.budgetLines[2],id:4,name:"Plan texto QA",monthlyAmount:"80.01"},
      {...model.budgetLines[2],id:5,name:"Plan subcentavo QA",monthlyAmount:.005}
    ];
    model.txns=[
      {...model.txns[0],amount:5.03},
      {...model.txns[0],id:2,amount:.005},
      {...model.txns[0],id:3,name:"Gasto texto QA",amount:"60.03"},
      {...model.txns[0],id:4,amount:99,transfer_group_id:7}
    ];
    const {cx,p,hoja,errores,modelo}=await abrir(ruta,{...prefs,width,model});
    try{
      const boton=p.locator(sel).first().locator(".cifra-traza");await boton.waitFor();const antes=await modelo();
      await boton.click();await hoja.waitFor();
      assert.equal(await hoja.locator("[data-traza-total]").innerText(),"$94.98");
      assert.match(await hoja.locator("[data-traza-provisional]").innerText(),/límites.*precisión/i);
      assert.equal(await hoja.locator("[data-traza-cuadra]").getAttribute("data-traza-cuadra"),"no");
      await desplegar(hoja);
      assert.deepEqual(await sumas(hoja),[]);assert.deepEqual(await rotos(hoja),[]);
      assert.match(await hoja.innerText(),/Importe no numérico · no suma/);
      assert.doesNotMatch(await hoja.innerText(),/Diferencia sin explicar/);
      await p.keyboard.press("Escape");await hoja.waitFor({state:"detached"});
      assert.equal(await modelo(),antes);assert.deepEqual(errores,[]);
      console.log("PASS traza presupuesto mensual legacy",width,ruta);
    }finally{await cx.close();}
  }
  // Duplicate identities make a registered balance provisional even when
  // the cent equation is exact; never expose an ambiguous edit destination.
  for(const [ruta,prefs,width] of [
    ["/patrimonio",{daily:"actual"},320],["/patrimonio",{daily:"v3"},390],["/cuentas",{full:"patrimonial"},430],
  ]){
    const model=hogar();model.txns=[
      {...model.txns[0],name:"Identidad A QA",amount:7.25},
      {...model.txns[0],name:"Identidad B QA",amount:2.05},
      {...model.txns[0],id:3,name:"Clasificación QA",section:"sin-clasificar",amount:80}
    ];
    const {cx,p,hoja,errores,modelo}=await abrir(ruta,{...prefs,width,model});
    try{
      const row=p.locator("#cuenta-1"),boton=row.locator(".cifra-traza");await boton.waitFor();const antes=await modelo();
      assert.match(await row.locator("[data-saldo-provisional]").innerText(),/identidad[\s\S]*clasific/i);
      await boton.click();await hoja.waitFor();
      assert.equal(await hoja.locator("[data-traza-total]").innerText(),"$1,390.70");
      assert.equal(await hoja.locator("[data-traza-cuadra]").getAttribute("data-traza-cuadra"),"no");
      assert.match(await hoja.locator("[data-traza-provisional]").innerText(),/identidad[\s\S]*clasific/i);
      await desplegar(hoja);
      assert.deepEqual(await sumas(hoja),[]);assert.deepEqual(await rotos(hoja),[]);
      assert.equal(await hoja.locator("a[href$='#mov-1']").count(),0);
      await p.keyboard.press("Escape");await hoja.waitFor({state:"detached"});
      assert.equal(await p.locator("#cuenta-2 [data-saldo-provisional]").count(),0);
      assert.equal(await modelo(),antes);assert.deepEqual(errores,[]);
      console.log("PASS traza saldo identidad y clasificación provisional",width);
    }finally{await cx.close();}
  }
  // A canonical account must not look confirmed when a numerical alias or
  // malformed imported debit exists. Its displayed arithmetic stays intact.
  for(const [ruta,prefs,width] of [["/patrimonio",{daily:"actual"},320],["/patrimonio",{daily:"v3"},390],["/cuentas",{full:"patrimonial"},430]]){
    const model=hogar();model.accounts.push({...model.accounts[0],id:"01",name:"Alias cuenta QA",openingBalance:10,sortOrder:4});
    model.txns=[{...model.txns[0],id:11,name:"Compra QA",amount:24.50},
      {...model.txns[0],id:12,name:"Cargo alias QA",amount:.01,accountId:"01"},
      {...model.txns[0],id:13,name:"Importe legado QA",amount:-.01}];
    const {cx,p,hoja,errores,modelo}=await abrir(ruta,{...prefs,width,model});
    try{
      const row=p.locator("#cuenta-1"),boton=row.locator(".cifra-traza");await boton.waitFor();const before=await modelo();
      const reason=row.locator("[data-saldo-provisional]");await reason.waitFor();
      assert.match(await reason.innerText(),/identidad[\s\S]*referencia de cuenta[\s\S]*precisión/i);
      await boton.click();await hoja.waitFor();
      assert.equal(await hoja.locator("[data-traza-total]").innerText(),"$1,375.51");
      assert.equal(await hoja.locator("[data-traza-cuadra]").getAttribute("data-traza-cuadra"),"no");
      assert.match(await hoja.locator("[data-traza-provisional]").innerText(),/referencia de cuenta/i);
      await desplegar(hoja);assert.deepEqual(await sumas(hoja),[]);
      assert.doesNotMatch(await hoja.innerText(),/Cargo alias QA/,"do not move the alias penny into the canonical account");
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await p.keyboard.press("Escape");await hoja.waitFor({state:"detached"});
      assert.equal(await p.locator("#cuenta-2 [data-saldo-provisional]").count(),0);
      assert.equal(await modelo(),before);assert.deepEqual(errores,[]);
      console.log("PASS canonical account alias trace remains provisional",width,ruta);
    }finally{await cx.close();}
  }
  // A typed numerical alias can make both edit targets ambiguous even
  // though the registered read-only traces remain useful.
  for(const width of [320,390,430]){
    const model=hogar();
    model.accounts.push({...model.accounts[0],id:"01",name:"Cuenta alias QA",openingBalance:10,sortOrder:4});
    const {cx,p,errores,modelo}=await abrir("/cuentas",{full:width===390?"patrimonial":"actual",width,model});
    try{
      const before=await modelo(),canonical=p.locator("#cuenta-1"),alias=p.locator("#cuenta-01"),valid=p.locator("#cuenta-2");
      await canonical.waitFor();
      for(const row of [canonical,alias]){
        assert.match(await row.innerText(),/Identidad de cuenta por confirmar/i);
        assert.equal(await row.locator("input,select").count(),0,"ambiguous account cannot be edited");
        assert.equal(await row.getByRole("button",{name:/Quitar/}).isEnabled(),false);
      }
      assert.ok(await canonical.locator(".cifra-traza").isVisible(),"read-only registered trace remains available");
      assert.ok(await valid.locator("input,select").count()>0);
      assert.equal(await valid.getByRole("button",{name:/Quitar/}).isEnabled(),true);
      assert.equal(await modelo(),before);assert.deepEqual(errores,[]);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      console.log("PASS canonical account alias cannot target inline edits",width);
    }finally{await cx.close();}
  }
  console.log("PASS saldos y presupuesto dicen de dónde salen");
} finally {
  await browser.close();
}
