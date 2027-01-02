/**
 * Un borrador nunca se pierde por una actualización o por el cambio de día:
 *  1. Ajustes → «Buscar actualizaciones» pregunta antes de descartar, revisa
 *     otra vez después de activar el service worker, y cancelar no traba el botón.
 *  2. Gasto rápido cerrado con algo escrito (el borrador retenido) frena la
 *     recarga automática, sobrevive a medianoche y a cambiar de panel, y no
 *     estorba al navegar ni al pasar de día.
 * Cada petición la responde la preview local; no sale nada a la red.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const REAL = process.env.DRAFT_UPDATE_REAL || "http://127.0.0.1:4173", FAKE = "http://pfinance-test.invalid:4173", PATH = "/panel-financiero/";
const KEY = "panel-financiero-model-v1";
const model = seedToModel(initialData(new Date(2026, 11, 16)));
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });

/** `espera`: el service worker en espera tarda hasta que la prueba lo suelta. */
async function abrir(hash, { hora = "2026-12-16T12:00:00-05:00", espera = false, nueva = true } = {}) {
  const cx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", reducedMotion: "reduce", timezoneId: "America/New_York" });
  const p = await cx.newPage();
  p.setDefaultTimeout(8000);
  const html = await (await p.request.get(REAL + PATH)).text();
  const publicado = nueva ? html.replace(/assets\/index-([^".]+)\.js/, "assets/index-NUEVA$1.js") : html;
  const t = { cx, p, cargas: 0, dialogos: [], responder: "dismiss", errores: [] };
  p.on("pageerror", (e) => t.errores.push(String(e)));
  p.on("dialog", (d) => { t.dialogos.push({ tipo: d.type(), texto: d.message() }); return t.responder === "accept" ? d.accept() : d.dismiss(); });
  await cx.route("**/*", async (r) => {
    const url = new URL(r.request().url());
    if (url.origin !== FAKE) return r.abort();
    if (url.pathname === PATH && r.request().resourceType() === "fetch") return r.fulfill({ status: 200, contentType: "text/html", body: publicado });
    if (url.pathname === PATH && r.request().isNavigationRequest()) t.cargas += 1;
    return r.fulfill({ response: await r.fetch({ url: REAL + url.pathname + url.search, headers: { ...r.request().headers(), host: new URL(REAL).host } }) });
  });
  await p.addInitScript(({ KEY, model, espera }) => {
    if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(model));
    if (!espera) return;
    // getRegistration es el primer paso de activateUpdatedWorker: aquí queda «activando».
    // Both the periodic checker and the manual activation may be waiting on
    // the same registration; release every pending reader, not just the last.
    const pending=[];
    window.__soltar=()=>{window.__hold=false;for(const resolve of pending.splice(0))resolve(undefined);};
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: {
      addEventListener() {}, removeEventListener() {}, register: () => new Promise(() => {}), ready: new Promise(() => {}), controller: null,
      getRegistration: () => window.__hold === false ? Promise.resolve(undefined) : new Promise((resolve) => { window.__activando = true; pending.push(resolve); }),
    } });
  }, { KEY, model, espera });
  await p.clock.install({ time: new Date(hora) });
  await p.goto(FAKE + PATH + hash);
  return t;
}
const quick = (p) => p.getByRole("button", { name: "Gasto rápido", exact: true });
const hoja = (p) => p.getByRole("dialog", { name: "Gasto rápido" });
async function dejarBorrador(t, monto = "45.10") {
  await quick(t.p).click();
  await hoja(t.p).locator("#s-quick-amount").fill(monto);
  await t.p.keyboard.press("Escape");
  await hoja(t.p).waitFor({ state: "detached" });
}
async function correr(t, ms) { for (let i = 0; i < ms; i += 100) await t.p.clock.runFor(100); }
async function recupera(t, monto = "45.10") {
  await quick(t.p).click();
  await hoja(t.p).getByText("Seguimos donde lo dejaste.").waitFor({ timeout: 3000 });
  assert.equal(await hoja(t.p).locator("#s-quick-amount").inputValue(), monto);
}
const boton = (p) => p.getByRole("button", { name: /Buscar actualizaciones|Buscando|Actualizando/ });
const BUSCAR = "Buscar actualizaciones";

// The user can keep writing during an update. Do not carry consent across
// worker activation: the only question must describe the actual last draft.
async function consentimientoFinal(manual, limpiar=false) {
  const t=await abrir(manual?"#/herramientas/ajustes":"#/hoy",{espera:true});
  if(!manual){
    // Exercise the slow-start case: the background registration read may
    // already be pending before the first capture. Release that promise too.
    await quick(t.p).waitFor();
    await correr(t,3500);
    await t.p.waitForFunction(()=>window.__activando===true);
  }
  await dejarBorrador(t,"45.10");
  if(!manual){
    await t.p.evaluate(()=>window.__soltar());
    await correr(t,9000);
    await t.p.getByRole("button",{name:"Actualizar",exact:true}).waitFor();
    await t.p.evaluate(()=>{window.__hold=true;window.__activando=false;});
  }
  const updateButton=()=>manual?boton(t.p):t.p.getByRole("button",{name:"Actualizar",exact:true});
  // An old implementation prompts here and records blanket approval. We
  // accept only if it incorrectly asks too early, then dismiss the actual
  // final question after changing the draft.
  t.responder="accept";
  await updateButton().click();
  for(let i=0;i<40&&!(await t.p.evaluate(()=>window.__activando));i++)await t.p.clock.runFor(100);
  assert.equal(await t.p.evaluate(()=>window.__activando),true,"worker activation held");
  assert.deepEqual(t.dialogos,[],"no discard permission before async activation");
  await recupera(t,"45.10");
  if(limpiar){
    await hoja(t.p).getByRole("button",{name:"Empezar de cero"}).click();
    await t.p.keyboard.press("Escape");await hoja(t.p).waitFor({state:"detached"});
  }else{
    await hoja(t.p).locator("#s-quick-amount").fill("99.25");
    assert.equal(await hoja(t.p).locator("#s-quick-amount").inputValue(),"99.25");
  }
  t.responder="dismiss";
  await t.p.evaluate(()=>window.__soltar());
  await correr(t,1500);
  if(limpiar){
    assert.equal(t.cargas,2,"cleared draft does not require old permission");assert.deepEqual(t.dialogos,[]);return t;
  }
  assert.equal(t.cargas,1,"dismissing the current draft prevents reload");
  assert.deepEqual(t.dialogos.map(d=>d.tipo),["confirm"],"one fresh question at final reload boundary");
  assert.equal(await hoja(t.p).locator("#s-quick-amount").inputValue(),"99.25","late edit survives");
  assert.equal(await t.p.evaluate(()=>sessionStorage.getItem("panel-financiero-update-expected")),null);
  await t.p.keyboard.press("Escape");await hoja(t.p).waitFor({state:"detached"});
  if(manual)assert.equal(await boton(t.p).isEnabled(),true);else await updateButton().waitFor();
  // Explicit retry is allowed, but again must wait for the current consent.
  t.responder="accept";t.dialogos.length=0;
  await t.p.evaluate(()=>{window.__hold=true;window.__activando=false;});
  await updateButton().click();
  for(let i=0;i<40&&!(await t.p.evaluate(()=>window.__activando));i++)await t.p.clock.runFor(100);
  assert.equal(await t.p.evaluate(()=>window.__activando),true);
  assert.deepEqual(t.dialogos,[]);
  await t.p.evaluate(()=>window.__soltar());
  for(let i=0;i<40&&t.cargas<2;i++)await t.p.clock.runFor(100);
  assert.equal(t.cargas,2);assert.deepEqual(t.dialogos.map(d=>d.tipo),["confirm"]);
  return t;
}

const casos = {
  async "manual: aprobación final se refiere al nuevo borrador, cancelar protege la edición y reintentar funciona"(){return consentimientoFinal(true);},
  async "automática: aprobación final se refiere al nuevo borrador, cancelar protege la edición y reintentar funciona"(){return consentimientoFinal(false);},
  async "manual: borrador limpiado durante la activación no necesita confirmar"(){return consentimientoFinal(true,true);},

  async "manual: pregunta antes de descartar; cancelar conserva todo y no traba el botón"() {
    const t = await abrir("#/herramientas/ajustes");
    await boton(t.p).waitFor();
    await dejarBorrador(t);
    await boton(t.p).click();
    await correr(t, 1500);
    assert.equal(t.cargas, 1, "cancelar no recarga");
    assert.deepEqual(t.dialogos.map((d) => d.tipo), ["confirm"], "una sola pregunta, la del panel");
    assert.equal(await boton(t.p).innerText(), BUSCAR);
    assert.equal(await boton(t.p).isEnabled(), true);
    assert.equal(await t.p.evaluate(() => sessionStorage.getItem("panel-financiero-update-expected")), null, "sin recarga no queda versión esperada");
    await recupera(t);
    await t.p.keyboard.press("Escape");
    // Aceptar recarga una vez, sin el segundo aviso del navegador.
    t.responder = "accept"; t.dialogos.length = 0;
    await boton(t.p).click();
    for (let i = 0; i < 40 && t.cargas < 2; i += 1) await t.p.clock.runFor(100);
    assert.equal(t.cargas, 2);
    assert.deepEqual(t.dialogos.map((d) => d.tipo), ["confirm"]);
    return t;
  },
  async "manual: un borrador que aparece mientras se activa el service worker frena la recarga"() {
    const t = await abrir("#/herramientas/ajustes", { espera: true });
    await boton(t.p).waitFor();
    await t.p.evaluate(() => { window.__activando = false; });
    await boton(t.p).click();
    for (let i = 0; i < 40 && !(await t.p.evaluate(() => window.__activando)); i += 1) await t.p.clock.runFor(100);
    assert.equal(await t.p.evaluate(() => window.__activando), true);
    await quick(t.p).click();
    await hoja(t.p).locator("#s-quick-amount").fill("7.15");
    await t.p.evaluate(() => window.__soltar());
    await correr(t, 1500);
    assert.equal(t.cargas, 1);
    assert.deepEqual(t.dialogos, [], "nada interrumpe mientras escribes");
    assert.equal(await hoja(t.p).locator("#s-quick-amount").inputValue(), "7.15");
    await t.p.keyboard.press("Escape");
    await hoja(t.p).waitFor({ state: "detached" });
    assert.equal(await boton(t.p).innerText(), BUSCAR);
    return t;
  },
  async "manual: sin borrador recarga como siempre, sin preguntar"() {
    const t = await abrir("#/herramientas/ajustes");
    await boton(t.p).click();
    for (let i = 0; i < 40 && t.cargas < 2; i += 1) await t.p.clock.runFor(100);
    assert.equal(t.cargas, 2);
    assert.deepEqual(t.dialogos, []);
    return t;
  },
  async "automática: el borrador retenido la frena y guardarlo la suelta"() {
    const t = await abrir("#/hoy");
    await dejarBorrador(t);
    await correr(t, 9000);
    assert.equal(t.cargas, 1, "no recarga con el gasto retenido");
    await t.p.getByText(/gasto rápido sin guardar/i).waitFor();
    await recupera(t);
    await hoja(t.p).locator(".s-primary").click();
    await hoja(t.p).waitFor({ state: "detached" });
    for (let i = 0; i < 90 && t.cargas < 2; i += 1) await t.p.clock.runFor(100);
    assert.equal(t.cargas, 2, "guardado: la actualización sigue sola");
    assert.deepEqual(t.dialogos, []);
    return t;
  },
  async "automática: borrar lo escrito también la suelta"() {
    const t = await abrir("#/hoy");
    await dejarBorrador(t);
    await correr(t, 5000);
    assert.equal(t.cargas, 1);
    await recupera(t);
    await hoja(t.p).getByRole("button", { name: "Empezar de cero" }).click();
    await t.p.keyboard.press("Escape");
    await hoja(t.p).waitFor({ state: "detached" });
    for (let i = 0; i < 90 && t.cargas < 2; i += 1) await t.p.clock.runFor(100);
    assert.equal(t.cargas, 2);
    return t;
  },
  async "navegar y cambiar de panel: sin preguntas y sin perder el borrador"() {
    const t = await abrir("#/hoy", { nueva: false });
    await dejarBorrador(t);
    for (const ruta of ["#/plan/cheque", "#/panorama", "#/hoy"]) {
      await t.p.evaluate((r) => { location.hash = r; }, ruta);
      await correr(t, 300);
    }
    await recupera(t);
    assert.deepEqual(t.dialogos, []);
    return t;
  },
  async "medianoche: pasa de día y el borrador sigue"() {
    const t = await abrir("#/hoy", { nueva: false, hora: "2026-12-16T23:58:00-05:00" });
    await dejarBorrador(t);
    await t.p.clock.runFor(150000);
    await t.p.getByText(/jueves 17 de diciembre/i).first().waitFor();
    await recupera(t);
    // Los formularios del día nuevo nacen con la fecha nueva aunque haya un borrador retenido.
    await t.p.keyboard.press("Escape");
    await hoja(t.p).waitFor({ state: "detached" });
    await t.p.evaluate(() => { location.hash = "#/hoy/anotar"; });
    await t.p.locator('input[type="date"]').first().waitFor({ state: "attached" });
    assert.equal(await t.p.locator('input[type="date"]').first().inputValue(), "2026-12-17");
    return t;
  },
};

let mal = 0;
try {
  await Promise.all(Object.entries(casos).map(async ([nombre, caso]) => {
    try {
      const t = await caso();
      assert.deepEqual(t.errores, []);
      await t.cx.unrouteAll({ behavior: "ignoreErrors" });
      await t.cx.close();
      console.log(`ok  ${nombre}`);
    } catch (error) { mal += 1; console.log(`FAIL ${nombre}\n     ${String(error.message).split("\n").slice(0, 3).join(" | ")}`); }
  }));
} finally { await browser.close(); }
if (mal) { console.error(`${mal} casos fallan`); process.exit(1); }
console.log("PASS los borradores sobreviven a actualizaciones y al cambio de día");
