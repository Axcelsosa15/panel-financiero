/**
 * Pendientes y Límites en navegador real (L2-5 y L2-9):
 *  - Elegir la categoría guarda la fila, y se puede seguir con otra sin esperar.
 *  - Si falla, la fila se queda con lo elegido y se puede reintentar.
 *  - Con flechas del teclado no se guarda a medio camino.
 *  - Editar límites protege lo escrito, dice cuántos guardó y no pregunta de más.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const root = process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/";
const key = "panel-financiero-model-v1";
const raw = initialData();
const month = raw.months[0];
const today = `${month.year}-${String(month.month).padStart(2, "0")}-15`;
["Taxi", "Café", "Farmacia", "Cine"].forEach((notes, i) => raw.transactions.push({ monthLabel: month.label, week: 3, section: "variable", name: null, notes, date: today, amount: 10 + i, sortOrder: i }));
const model = seedToModel(raw);
model.categories = [
  { id: 901, name: "Comida QA", group: "variable", sortOrder: 1 },
  { id: 902, name: "Salud QA", group: "variable", sortOrder: 2 },
  { id: 903, name: "Transporte QA", group: "variable", sortOrder: 3 },
];
model.budgetLines = [
  { id: 801, group: "variable", name: "Comida QA", monthlyAmount: 200, sortOrder: 1 },
  { id: 802, group: "variable", name: "Salud QA", monthlyAmount: 80, sortOrder: 2 },
];

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
await mkdir("qa-screenshots", { recursive: true });

async function open(hash, daily, width, fixture = model) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const page = await context.newPage();
  const errores = [];
  const dialogos = [];
  const respuesta = { aceptar: false };
  page.on("pageerror", (error) => errores.push(String(error)));
  page.on("dialog", (dialog) => {
    dialogos.push(dialog.message());
    return respuesta.aceptar ? dialog.accept() : dialog.dismiss();
  });
  await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
  await page.addInitScript(({ key, model, daily }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
    localStorage.setItem("panel-financiero-layout-version", daily);
    localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily, full: "actual" }));
  }, { key, model: fixture, daily });
  await page.goto(root + hash);
  const leer = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  const cabe = async (label) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: no se sale`);
  return { context, page, errores, dialogos, respuesta, leer, cabe };
}
const nombres = (m) => Object.fromEntries(m.txns.map((t) => [t.notes, t.name]));

try {
 // The native category control must show its prompt and selected option,
 // even when all fields fit inside the document but share a narrow row.
 for(const [daily,width] of [["actual",390],["v3",320],["v3",430],["actual",550]]){
   const {context,page,errores,cabe}=await open("#/plan/presupuesto",daily,width);
   const budget=page.getByRole("region",{name:"Presupuesto por categoría",exact:true});
   const category=budget.getByRole("combobox",{name:"Categoría para el presupuesto",exact:true});await category.waitFor();
   const before=await page.evaluate(k=>localStorage.getItem(k),key);
   for(const zoom of width===320?[100,200]:[100]){
    await page.evaluate(z=>document.documentElement.style.fontSize=z+"%",zoom);
    const dimensions=await category.evaluate(s=>{const c=document.createElement("canvas").getContext("2d"),st=getComputedStyle(s);c.font=st.fontWeight+" "+st.fontSize+" "+st.fontFamily;return {width:s.clientWidth,need:Math.ceil(Math.max(...Array.from(s.options,o=>c.measureText(o.text).width))+40)};});
    assert.ok(dimensions.width>=dimensions.need,`${daily} ${width} texto ${zoom}: categoría legible ${JSON.stringify(dimensions)}`);
    await category.selectOption("variable:Transporte QA");assert.equal(await category.inputValue(),"variable:Transporte QA");await category.selectOption("");
    await cabe("category selector");
    await category.locator("xpath=..").screenshot({path:`qa-screenshots/budget-add-category-${daily}-${width}-${zoom}.png`});
   }
   assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),before);assert.deepEqual(errores,[]);await context.close();
   console.log("PASS readable budget category selector",daily,width);
 }

  for (const daily of ["actual", "v3"]) for (const width of [320, 390]) {
    // --- Pendientes ---------------------------------------------------------
    {
      const label = `Pendientes ${daily} ${width}px`;
      const { context, page, errores, leer, cabe } = await open("#/plan/pendientes", daily, width);
      const lista = page.locator(".s-pending");
      const selector = (nota) => page.getByRole("combobox", { name: new RegExp(`^Categoría para ${nota} `) });
      const asignar = page.getByRole("button", { name: "Asignar", exact: true });
      await lista.waitFor();
      assert.equal(await asignar.count(), 0, `${label}: sin botón Asignar`);
      assert.ok((await selector("Taxi").boundingBox()).height >= 44, `${label}: selector táctil`);

      // Dos filas seguidas, en la misma vuelta: ninguna espera a la otra.
      await page.evaluate(() => {
        const [a, b] = document.querySelectorAll(".s-pending select");
        for (const [select, value] of [[a, "Comida QA"], [b, "Salud QA"]]) {
          select.value = value;
          select.dispatchEvent(new Event("change", { bubbles: true }));
        }
      });
      await page.getByText(/^Asignado a .* · quedan 2$/).waitFor();
      const dos = (await leer()).txns.filter((t) => t.name);
      assert.deepEqual(dos.map((t) => t.name).sort(), ["Comida QA", "Salud QA"], `${label}: se guardaron las dos`);

      // Falla el guardado: la fila sigue, con lo elegido, y se puede reintentar.
      const nota = await lista.locator("strong").first().innerText();
      await page.evaluate(() => {
        const real = Storage.prototype.setItem;
        window.__reparar = () => { Storage.prototype.setItem = real; };
        Storage.prototype.setItem = function (k, v) {
          if (k === "panel-financiero-model-v1") throw new DOMException("lleno", "QuotaExceededError");
          return real.call(this, k, v);
        };
      });
      await selector(nota).selectOption("Transporte QA");
      await asignar.waitFor();
      assert.equal(await selector(nota).inputValue(), "Transporte QA", `${label}: conserva lo elegido`);
      assert.equal(nombres(await leer())[nota], null, `${label}: no se guardó`);
      assert.ok((await asignar.boundingBox()).height >= 44, `${label}: Asignar táctil`);
      await cabe(label);
      await page.evaluate(() => window.__reparar());
      await asignar.click();
      await page.getByText("Asignado a Transporte QA · queda 1", { exact: true }).waitFor();
      assert.equal(nombres(await leer())[nota], "Transporte QA", `${label}: el reintento guarda`);

      // Con el teclado: cambiar de opción no guarda hasta salir del campo.
      const ultima = await lista.locator("strong").first().innerText();
      await selector(ultima).focus();
      await page.keyboard.press("ArrowDown");
      await page.evaluate(() => {
        const select = document.querySelector(".s-pending select");
        select.value = "Salud QA";
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
      assert.equal(nombres(await leer())[ultima], null, `${label}: con flechas no guarda a medio camino`);
      await selector(ultima).evaluate((n) => n.blur());
      await page.getByText("Asignado a Salud QA · no queda ninguno", { exact: true }).waitFor();
      assert.equal(nombres(await leer())[ultima], "Salud QA");
      assert.deepEqual(errores, [], `${label}: sin errores`);
      await context.close();
      console.log(`ok  ${label}`);
    }

    // --- Límites ------------------------------------------------------------
    {
      const label = `Límites ${daily} ${width}px`;
      const { context, page, errores, dialogos, respuesta, leer, cabe } = await open("#/plan/presupuesto", daily, width);
      const editar = page.getByRole("button", { name: "Editar límites", exact: true });
      const cancelar = page.getByRole("button", { name: "Cancelar", exact: true });
      const comida = page.getByRole("textbox", { name: "Límite de Comida QA" });

      await editar.click();
      await cancelar.click();
      await editar.click();
      await comida.fill("250");
      await comida.fill("200");
      await cancelar.click();
      assert.deepEqual(dialogos, [], `${label}: sin cambios reales no pregunta`);

      await editar.click();
      await comida.fill("250");
      await cancelar.click();
      assert.equal(dialogos.length, 1, `${label}: Cancelar pregunta`);
      assert.match(dialogos[0], /1 límite sin guardar/);
      assert.equal(await comida.inputValue(), "250", `${label}: decir que no conserva lo escrito`);

      await page.evaluate(() => { location.hash = "#/plan/pendientes"; });
      await page.waitForFunction(() => location.hash === "#/plan/presupuesto");
      assert.equal(dialogos.length, 2, `${label}: salir de la pestaña pregunta`);
      assert.equal(await comida.inputValue(), "250");

      await page.getByRole("textbox", { name: "Tope de semana de Salud QA" }).fill("20");
      await page.getByRole("textbox", { name: "Tope de día de Comida QA" }).fill("15");
      await cabe(label);
      await page.getByRole("button", { name: "Guardar límites", exact: true }).click();
      await page.getByText("Guardaste 2 límites.", { exact: true }).waitFor();
      const m = await leer();
      assert.equal(m.budgetLines.find((b) => b.id === 801).monthlyAmount, 250, `${label}: guarda el límite`);
      await page.screenshot({ path: `qa-screenshots/68-limites-${daily}-${width}.png` });

      // Guardado, ya no hay nada que proteger.
      respuesta.aceptar = true;
      await page.evaluate(() => { location.hash = "#/plan/pendientes"; });
      await page.locator(".s-pendientes").waitFor();
      assert.equal(dialogos.length, 2, `${label}: después de guardar se sale sin preguntar`);
      assert.deepEqual(errores, [], `${label}: sin errores`);
      await context.close();
      console.log(`ok  ${label}`);
    }
  }
  // --- L2-28: «Plan por categoría» de Mes cuenta igual que Límites ------------
  for (const daily of ["actual", "v3"]) for (const width of [320, 390, 430]) {
    const label = `Mes = Límites ${daily} ${width}px`;
    const otro = model.months.find((row) => row.kind === "plan" && row.id !== model.months.find((m) => m.year === month.year && m.month === month.month).id);
    const activo = model.months.find((m) => m.year === month.year && m.month === month.month);
    const conPlan = structuredClone(model);
    conPlan.budgetLines = [
      { id: 801, group: "variable", name: "Seguro QA", monthlyAmount: 60, sortOrder: 1 },
      { id: 802, group: "variable", name: "Repetida QA", monthlyAmount: 30, sortOrder: 2 },
      { id: 803, group: "variable", name: "Repetida QA", monthlyAmount: 30, sortOrder: 3 },
      { id: 804, group: "variable", name: "Comida QA", monthlyAmount: 200, sortOrder: 4 },
      { id: 805, group: "variable", name: "Comida QA", monthlyAmount: 50, week: 3, sortOrder: 5 },
      { id: 806, group: "ahorro", name: "Colchón QA", monthlyAmount: 40, sortOrder: 6 },
    ];
    const gastos = [
      ["fijo", "Seguro QA", 60.01], // un fijo con el nombre de una línea variable
      ["variable", "Repetida QA", 45.5],
      ["variable", "Comida QA", 25], // semana 3: es de la línea semanal
      ["variable", "Colchón QA", 9], // lo cubre la línea de ahorro
      ["variable", null, 7],
    ];
    const prev = new Date(activo.year, activo.month - 2, 15);
    const historico = {id:9999,year:prev.getFullYear(),month:prev.getMonth()+1,kind:"history",label:"Hist QA",sortOrder:9999};
    conPlan.months.push(historico);
    const meses = [...(otro ? [activo, otro] : [activo]), historico];
    conPlan.txns = meses.flatMap((mes, m) => gastos.map(([section, name, amount], i) => ({
      id: m * 100 + i + 1, monthId: mes.id, week: 3, section, name, amount, sortOrder: i + 1, paid: 1,
      date: `${mes.year}-${String(mes.month).padStart(2, "0")}-15`,
    })));
    const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    const page = await context.newPage();
    const errores = [];
    page.on("pageerror", (error) => errores.push(String(error)));
    await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
    await page.addInitScript(({ key, model, daily }) => {
      localStorage.setItem(key, JSON.stringify(model));
      localStorage.setItem("panel-financiero-layout-version", daily);
      localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily, full: "actual" }));
    }, { key, model: conPlan, daily });
    const dinero = (t) => t.match(/\$[\d,.]+/g).slice(0, 2).join(" / ");
    await page.goto(`${root}#/plan/presupuesto`);
    await page.locator(".s-bars li").first().waitFor();
    const limites = (await page.locator(".s-bars li").evaluateAll((all) => all.map((li) => [li.querySelector("strong").innerText.trim(), li.innerText, li.className.includes("is-over")])))
      .filter(([nombre]) => /QA/.test(nombre)).map(([nombre, texto, over]) => {
        // Límites enseña lo que queda (o de cuánto te pasaste) y el límite: de ahí sale lo gastado.
        const [resto, limite] = dinero(texto).split(" / ").map((t) => Number(t.replace(/[$,]/g, "")));
        const gastado = Math.round((over ? limite + resto : limite - resto) * 100) / 100;
        return [nombre.match(/^.*?QA/)[0], `$${Number.isInteger(gastado) ? gastado : gastado.toFixed(2)} / $${limite}`, over];
      }).sort();
    for (const mes of meses) {
      await page.goto(`${root}#/plan/mes/${mes.id}`);
      const tarjeta = page.locator(".s-card").filter({ has: page.getByRole("heading", { name: "Plan por categoría" }) });
      await tarjeta.waitFor();
      const contexto = tarjeta.getByText(mes.kind === "history" ? "Comparación con los límites vigentes, no es el presupuesto histórico." : "Los límites vigentes se comparten entre meses.", {exact:true});
      await contexto.waitFor({timeout:4000});
      const editar = tarjeta.getByRole("link",{name:"Editar límites vigentes →",exact:true});
      assert.equal(await editar.getAttribute("href"),"#/plan/presupuesto");
      assert.ok((await editar.boundingBox()).height>=44,`${label}: enlace táctil`);
      const filas = await tarjeta.locator(".s-mes-plan li").evaluateAll((all) => all.map((li) => [li.querySelector("span").innerText.trim(), li.querySelector("strong").innerText, li.className.includes("is-over")]));
      const conLimite = filas.filter(([, texto]) => !/sin límite/.test(texto)).map(([nombre, texto, over]) => [nombre, dinero(texto), over]).sort();
      assert.deepEqual(conLimite, limites, `${label}: ${mes === activo ? "mes activo" : "otro mes"}`);
      assert.deepEqual(filas.filter(([, texto]) => /sin límite/.test(texto)).map(([nombre, texto]) => [nombre, dinero(texto)]), [["Sin categoría", "$7"]], `${label}: lo que cubre el ahorro no sale sin límite`);
      await tarjeta.getByText("1 pasada", { exact: true }).waitFor();
      await tarjeta.getByText(/^1 límite es de una sola semana y no sale aquí/).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: no se sale`);
      if (mes === activo) await tarjeta.screenshot({ path: `qa-screenshots/75-mes-plan-${daily}-${width}.png` });
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      assert.ok(await tarjeta.evaluate((n) => n.scrollWidth <= n.clientWidth + 1), `${label}: letra al 200 % cabe en la tarjeta`);
      await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
    }
    assert.deepEqual(errores, [], label);
    await context.close();
    console.log(`ok  ${label} (${meses.length} meses)`);
  }
  // Categorization suggestions use only an explicit current matching rule.
  // Dismissal affects the merchant during this review without a model write.
  for (const [daily, width] of [["v3",320],["actual",390],["v3",430]]) {
    const fixture=structuredClone(model);
    fixture.txns[0].notes="Taxi 123";
    fixture.txns[1].notes="Taxi 456";
    fixture.txns[2].notes="Farmacia";
    fixture.txns[3].notes="Cine";
    fixture.settings.reglas=[
      {texto:"Taxi",seccion:"variable",categoria:"Transporte QA"},
      {texto:"Farmacia",seccion:"variable",categoria:"Salud QA"},
      {texto:"Cine",seccion:"fijo",categoria:"Comida QA"},
    ];
    const {context,page,leer,cabe,errores}=await open("#/plan/pendientes",daily,width,fixture);
    const suggestion=page.getByRole("button",{name:"Usar Transporte QA",exact:true});
    const farmacia=page.getByRole("button",{name:"Usar Salud QA",exact:true});
    await suggestion.first().waitFor();
    const before=await leer();
    assert.equal(await suggestion.count(),2);
    assert.equal(await farmacia.count(),1);
    assert.equal(await page.getByRole("button",{name:"Usar Comida QA",exact:true}).count(),0);
    assert.ok((await suggestion.first().boundingBox()).height>=44);
    assert.ok((await page.getByRole("button",{name:/No sugerir categoría para Taxi/}).first().boundingBox()).height>=44);
    await cabe("sugerencias de reglas");
    await page.getByRole("button",{name:/No sugerir categoría para Taxi 123/}).click();
    assert.equal(await suggestion.count(),0,"misma identidad comercial queda omitida durante revisión");
    assert.deepEqual(await leer(),before,"ver u omitir sugerencia no modifica datos");
    await farmacia.click();
    await page.getByText(/^Asignado a Salud QA · quedan 3$/).waitFor();
    const after=await leer();
    const saved=after.txns.find(t=>t.notes==="Farmacia");
    const original=before.txns.find(t=>t.notes==="Farmacia");
    assert.deepEqual(saved,{...original,name:"Salud QA"},"sólo cambia categoría, no importe ni cuenta");
    assert.deepEqual(after.settings.reglas,before.settings.reglas);
    await page.evaluate(()=>document.documentElement.style.fontSize="200%");
    await cabe("sugerencias a 200%");
    assert.deepEqual(errores,[]);
    await context.close();
    console.log("ok  Pendientes: reglas explícitas, omisión sin escribir y guardar exactamente una categoría",daily,width);
  }
  console.log("\nPASS Pendientes y Límites");

  // The raw input must remain literal; one invalid field must not commit
  // another valid edit in the same budget transaction.
  for(const [daily,width] of [["actual",320],["v3",390],["actual",430]]){
    const {context,page,errores,dialogos,leer,cabe}=await open("#/plan/presupuesto",daily,width);
    const budget=page.getByRole("region",{name:"Presupuesto por categoría",exact:true});
    await budget.getByRole("button",{name:"Editar límites",exact:true}).click();
    const monthly=budget.getByRole("textbox",{name:"Límite de Comida QA"});
    const day=budget.getByRole("textbox",{name:"Tope de día de Comida QA",exact:true});
    const week=budget.getByRole("textbox",{name:"Tope de semana de Salud QA",exact:true});
    const save=budget.getByRole("button",{name:"Guardar límites",exact:true});
    const before=await page.evaluate(k=>localStorage.getItem(k),key);
    await monthly.fill("250.01");await day.fill("12,34");
    for(const raw of ["-15","1e3","abc13","$15","1.234"]){
      await week.fill(raw);assert.equal(await week.inputValue(),raw,"raw week cap must not be coerced");
      await save.click();const alert=budget.getByRole("alert");await alert.waitFor();
      assert.equal(await week.getAttribute("aria-invalid"),"true");
      assert.equal(await week.getAttribute("aria-describedby"),await alert.getAttribute("id"));
      assert.equal(await week.evaluate(el=>document.activeElement===el),true);
      assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),before);
      assert.equal(await monthly.inputValue(),"250.01");assert.equal(await day.inputValue(),"12,34");
    }
    await week.fill("20.01");await day.fill("-9");assert.equal(await day.inputValue(),"-9");
    await save.click();await budget.getByRole("alert").waitFor();
    assert.equal(await day.getAttribute("aria-invalid"),"true");assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),before);
    await day.fill("12,34");await monthly.fill("1e3");assert.equal(await monthly.inputValue(),"1e3");
    await save.click();await budget.getByRole("alert").waitFor();
    assert.equal(await monthly.getAttribute("aria-invalid"),"true");assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),before);
    await monthly.fill("250.01");
    await save.click();await budget.getByText("Guardaste 2 límites.",{exact:true}).waitFor();
    const m=await leer();assert.equal(m.budgetLines.find(b=>b.id===801).monthlyAmount,250.01);
    assert.equal(m.settings.topes.find(t=>t.categoria==="Comida QA").dia,12.34);
    assert.equal(m.settings.topes.find(t=>t.categoria==="Salud QA").semana,20.01);
    const category=budget.getByRole("combobox",{name:"Categoría para el presupuesto",exact:true});
    await category.selectOption("variable:Transporte QA");
    const add=budget.getByRole("textbox",{name:"Límite al mes",exact:true});
    await add.fill("-50");assert.equal(await add.inputValue(),"-50");
    const addBefore=await page.evaluate(k=>localStorage.getItem(k),key);
    await budget.getByRole("button",{name:"Añadir",exact:true}).click();await budget.getByRole("alert").waitFor();
    assert.equal(await add.getAttribute("aria-invalid"),"true");assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),addBefore);
    await add.fill("123,45");await budget.getByRole("button",{name:"Añadir",exact:true}).click();
    await budget.getByText("Transporte QA",{exact:true}).waitFor();
    assert.equal((await leer()).budgetLines.find(b=>b.name==="Transporte QA").monthlyAmount,123.45);
    await cabe("raw budget");assert.deepEqual(errores,[]);assert.deepEqual(dialogos,[]);await context.close();
    console.log("PASS literal budget caps and no partial write",daily,width);
  }
} finally {
  await browser.close();
}
