/**
 * Herramientas › Reglas y «Siempre así» en Importar del banco, en iPhone y en
 * los dos diseños: crear y quitar una regla, avisar lo que falta, crear una
 * desde una fila del banco y que la siguiente vez el banco proponga solo la
 * categoría (sin guardar nada hasta aprobar). Datos inventados.
 */
import "./browserFailureAnnotation.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

mkdirSync("qa-screenshots", { recursive: true });
const today = new Date("2026-12-24T12:00:00");
const raw = initialData(today);
raw.settings.householdName = "QA reglas";
const model = seedToModel(raw);
model.accounts = [{ id: 1, name: "Cheques QA", kind: "banco", openingBalance: 100, sortOrder: 1 }];
const categoria = model.categories.find((c) => c.group === "variable").name;
const archivo = (texto) => ({ name: "movimientos.csv", mimeType: "text/csv", buffer: Buffer.from(texto) });
const key = "panel-financiero-model-v1";
const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:4173";
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
try {
  for (const daily of ["actual", "v3"]) {
    const tag = daily;
    const cx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    await cx.route("**/*", (r) => (r.request().url().startsWith(BASE_URL + "/") ? r.continue() : r.abort()));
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
    const reglasGuardadas = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)).settings.reglas ?? null, key);

    // 1. Herramientas › Reglas: lo que falta se dice, y una regla entra y sale.
    await p.goto(`${BASE_URL}/panel-financiero/#/herramientas/reglas`);
    const agregar = p.getByRole("button", { name: "Agregar regla" });
    await agregar.click();
    assert.equal(await p.getByRole("alert").innerText(), "Escribe las palabras que aparecen en el banco", `${tag}: sin palabras avisa`);
    await p.getByLabel("Si el banco dice").fill("Netflix");
    await agregar.click();
    assert.equal(await p.getByRole("alert").innerText(), "Elige a qué categoría va", `${tag}: sin categoría avisa`);
    await p.getByLabel("va a").selectOption({ label: `${categoria} · Variable` });
    await agregar.click();
    await p.getByRole("status").filter({ hasText: "Regla guardada" }).waitFor();
    assert.deepEqual(await reglasGuardadas(), [{ texto: "Netflix", seccion: "variable", categoria }], `${tag}: la regla se guardó`);
    assert.equal(await p.getByLabel("Si el banco dice").inputValue(), "", `${tag}: el campo queda limpio`);
    const fit=await p.evaluate(()=>{const root=document.documentElement;return {delta:root.scrollWidth-innerWidth,viewport:innerWidth,offenders:[...document.querySelectorAll("body *")].map(el=>({el,r:el.getBoundingClientRect()})).filter(({r})=>r.width&&r.right>innerWidth+.5).slice(0,10).map(({el,r})=>({tag:el.tagName,className:String(el.className).slice(0,100),left:r.left,right:r.right}))};});
    if(fit.delta)await p.screenshot({path:`qa-screenshots/reglas-geometry-red-${tag}.png`});
    assert.equal(fit.delta,0,`${tag}: nada se sale a lo ancho: ${JSON.stringify(fit)}`);
    await p.screenshot({ path: `qa-screenshots/reglas-${daily}-390.png`, fullPage: true });
    await p.getByRole("button", { name: "Quitar la regla «Netflix»" }).click();
    await p.getByRole("status").filter({ hasText: "Quitaste la regla" }).waitFor();
    assert.equal(await reglasGuardadas(), null, `${tag}: sin reglas no queda una lista vacía`);

    // 2. Importar del banco: «Siempre así» crea la regla desde la fila.
    await p.goto(`${BASE_URL}/panel-financiero/#/plan`);
    await p.getByRole("button", { name: "Importar del banco" }).click();
    await p.getByRole("combobox", { name: "Cuenta", exact: true }).selectOption({ label: "Cheques QA" });
    await p.getByLabel("Archivo CSV").setInputFiles(archivo("Date,Description,Amount\n12/16/2026,GASOLINERA 77 CENTRO,-30.00\n"));
    const nuevos = p.getByRole("region", { name: "Nuevos" });
    const gas = nuevos.getByRole("combobox", { name: /GASOLINERA/ });
    await gas.selectOption({ label: categoria });
    await nuevos.getByRole("button", { name: `Siempre así: GASOLINERA 77 CENTRO va a ${categoria}` }).click();
    await nuevos.getByText("Regla: «gasolinera centro»").waitFor();
    assert.deepEqual(await reglasGuardadas(), [{ texto: "gasolinera centro", seccion: "variable", categoria }], `${tag}: la regla nace de la fila`);
    assert.equal(await nuevos.getByRole("button", { name: /^Siempre así/ }).count(), 0, `${tag}: con regla ya no se ofrece otra`);
    const txns = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).txns.filter((t) => t.bank).length, key);
    assert.equal(txns, 0, `${tag}: crear la regla no importa nada`);

    // 3. La próxima vez el banco propone solo.
    await p.getByLabel("Archivo CSV").setInputFiles(archivo("Date,Description,Amount\n12/21/2026,GASOLINERA 90 CENTRO,-28.00\n"));
    const otra = p.getByRole("region", { name: "Nuevos" }).getByRole("combobox", { name: /GASOLINERA/ });
    assert.equal(await otra.inputValue(), `nuevo:variable:${categoria}`, `${tag}: la regla eligió la categoría`);
    assert.deepEqual(errors, [], `${tag}: sin errores`);
    await cx.close();
  }
  // Captura manual: el mismo negocio propone la categoría sin escribir datos.
  // Una elección o descarte explícito gana, incluso después de cerrar el borrador.
  for(const [width,daily] of [[320,"actual"],[390,"v3"],[430,"actual"],[390,"actual"]]){
    const sample=structuredClone(model);
    sample.categories.push({id:9090,group:"variable",name:"Otro QA",sortOrder:9090});
    sample.settings.reglas=[{texto:"Sunoco",seccion:"variable",categoria}];
    const cx=await browser.newContext({ viewport:{width,height:844},hasTouch:true,isMobile:true,reducedMotion:"reduce",serviceWorkers:"block" });
    await cx.route("**/*",r=>r.request().url().startsWith(BASE_URL)?r.continue():r.abort());
    const p=await cx.newPage();await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));
    await p.addInitScript(({sample,key,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(sample));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));},{sample,key,daily});
    await p.goto(`${BASE_URL}/panel-financiero/#/hoy/anotar`);
    const form=p.getByRole("dialog",{name:"Gasto rápido"});await form.waitFor();
    const records=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns,key);
    const before=await records();
    await form.locator("#s-quick-amount").fill("7.25");
    await form.getByRole("button",{name:/Añadir detalles/}).click();
    await form.getByPlaceholder("Café, gasolina, farmacia…").fill("SUNOCO 123");
    await form.getByRole("status").filter({hasText:"Por tu regla:"}).waitFor();
    const suggested=form.getByRole("button",{name:categoria,exact:true});
    assert.equal(await suggested.getAttribute("aria-pressed"),"true");
    assert.equal(await form.getByRole("combobox",{name:"Cuenta",exact:true}).inputValue(),"","no account inferred by text");
    assert.deepEqual(await records(),before);
    const all=form.getByRole("button",{name:/Todas \(/});
    if(await all.count())await all.click();
    await form.getByRole("button",{name:"Otro QA",exact:true}).click();
    assert.equal(await form.getByRole("button",{name:"Otro QA",exact:true}).getAttribute("aria-pressed"),"true");
    assert.equal(await form.getByRole("status").filter({hasText:"Por tu regla:"}).count(),0);
    await form.getByRole("button",{name:"Otro QA",exact:true}).click();
    await form.getByRole("button",{name:`Usar regla: ${categoria}`}).click();
    await form.getByRole("button",{name:"Quitar sugerencia",exact:true}).click();
    await form.getByRole("button",{name:"Cerrar",exact:true}).click();await form.waitFor({state:"detached"});
    await p.waitForURL("**/#/hoy");await p.goto(`${BASE_URL}/panel-financiero/#/hoy/anotar`);await form.waitFor();
    await form.getByRole("button",{name:`Usar regla: ${categoria}`}).click();
    assert.equal(await suggested.getAttribute("aria-pressed"),"true");
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    await form.getByRole("combobox",{name:"Cuenta",exact:true}).selectOption("1");
    await form.getByRole("button",{name:/^Guardar gasto/}).click();
    await form.waitFor({state:"detached"});
    const after=await records();
    assert.equal(after.length,before.length+1);assert.equal(after.at(-1).amount,7.25);assert.equal(after.at(-1).name,categoria);assert.equal(after.at(-1).accountId,1);
    assert.deepEqual(errors,[]);
    await cx.close();console.log("PASS regla de comercio captura",width,daily);
  }
  console.log("PASS reglas en el navegador: crear, quitar, «Siempre así» y la propuesta al importar");
} finally {
  await browser.close();
}
