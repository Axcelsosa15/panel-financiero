/**
 * La hoja de Gasto rápido en navegador real:
 *  - Monto grande, categorías frecuentes a un toque y Guardar dice cuánto.
 *  - Un solo teclado en el teléfono; en computadora se escribe normal.
 *  - Cerrar sin guardar no pierde lo escrito; guardar sí limpia el borrador.
 *  - El foco no se sale de la hoja y vuelve al botón que la abrió.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { waitForPageState } from "./browserWait.mjs";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = (process.env.QUICK_PREVIEW_ORIGIN || "http://127.0.0.1:4173") + "/panel-financiero/";
const url = base + "#/hoy";
const key = "panel-financiero-model-v1";
const raw = initialData();
const month = raw.months[0];
const today = `${month.year}-${String(month.month).padStart(2, "0")}-15`;
["Gasolina", "Comida fuera", "Gasolina"].forEach((name, i) => raw.transactions.push({ monthLabel: month.label, week: 3, section: "variable", name, date: today, amount: 10 + i, sortOrder: i }));
const model = seedToModel(raw);
["Comida fuera", "Suscripciones", "Ropa", "Farmacia", "Gasolina"].forEach((name, i) => model.categories.push({ id: 900 + i, name, group: "variable", sortOrder: 900 + i }));

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
await mkdir("qa-screenshots", { recursive: true });

async function open(width, height, daily) {
  const movil = width < 700;
  const context = await browser.newContext({ viewport: { width, height }, isMobile: movil, hasTouch: movil, reducedMotion: "reduce" });
  const page = await context.newPage();
  const errores = [];
  page.on("pageerror", (error) => errores.push(String(error)));
  await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
  await page.addInitScript(({ key, model, daily }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
    localStorage.setItem("panel-financiero-layout-version", daily);
    localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily, full: "actual" }));
  }, { key, model, daily });
  await page.goto(url);
  const abrir = page.locator(movil ? ".s-bottom-add" : ".s-quick-btn");
  await abrir.click();
  const hoja = page.getByRole("dialog", { name: "Gasto rápido" });
  await hoja.waitFor();
  return { context, page, abrir, hoja, monto: hoja.locator("#s-quick-amount"), errores };
}
const ultimo = (page) => page.evaluate((k) => {
  const { amount, name } = JSON.parse(localStorage.getItem(k)).txns.at(-1);
  return { amount, name };
}, key);

try {
  for (const daily of ["actual", "v3"]) {
    for (const [width, height] of [[320, 568], [390, 844], [375, 667], [1280, 900]]) {
      const label = `${daily} ${width}px`;
      const { context, page, abrir, hoja, monto, errores } = await open(width, height, daily);
      const movil = width < 700;
      if (!movil) {
        await page.emulateMedia({ reducedMotion: "no-preference" });
        const opacity = await hoja.evaluate((node) => {
          node.style.animation = "none";
          void node.offsetWidth;
          node.style.animation = "";
          node.style.animationDuration = "10s";
          const a = node.getAnimations().find((item) => item.animationName === "s-hoja-crece");
          if (!a) throw new Error("Falta animación de entrada");
          a.pause();
          a.currentTime = 1;
          return getComputedStyle(node).opacity;
        });
        assert.equal(opacity, "1", `${label}: la hoja entra opaca`);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await hoja.evaluate((node) => { node.style.animationDuration = ""; });
      }
      if (movil) {
        const checks = await hoja.getByRole("group", { name: "Dirección del movimiento" }).locator("button").evaluateAll((buttons) => buttons.map((button) => {
          const range = document.createRange();
          range.selectNodeContents(button);
          return { label: button.textContent.trim(), lines: range.getClientRects().length, overflow: button.scrollWidth > button.clientWidth, height: button.getBoundingClientRect().height };
          }));
          assert.deepEqual(checks.map((item) => item.label), ["Salida", "Entrada", "Deuda", "Ahorro"], `${label}: cuatro direcciones`);
          assert.equal(await hoja.getByRole("group", { name: "Dirección del movimiento" }).evaluate((node) => Array.from(node.childNodes).filter((child) => child.nodeType === 3).map((child) => child.textContent.trim()).join("")), "", label + ": sin texto suelto");
          for (const item of checks) {
          assert.equal(item.lines, 1, `${label}: ${item.label} en una línea`);
          assert.ok(!item.overflow && item.height >= 44, `${label}: ${item.label} legible y táctil`);
          }
          assert.ok(await hoja.locator(".s-keypad button").evaluateAll((buttons) => buttons.length === 12 && buttons.every((button) => { const r = button.getBoundingClientRect(); return r.width >= 44 && r.height >= 44; })), `${label}: teclas táctiles`);
          }
      assert.equal(await monto.getAttribute("inputmode"), movil ? "none" : "decimal", `${label}: un solo teclado`);
      assert.equal(await hoja.locator(".s-keypad").isVisible(), movil, `${label}: teclado propio solo en el teléfono`);
      assert.ok(await monto.evaluate((n) => parseFloat(getComputedStyle(n).fontSize)) >= 40, `${label}: el monto se ve grande`);

      // La más usada va primero y se alcanza sin deslizar.
      const chips = hoja.getByRole("group", { name: "Categoría" }).getByRole("button");
      assert.equal(await chips.first().innerText(), "Gasolina", `${label}: la más usada primero`);
      const tapada = await chips.first().evaluate((n) => {
        const r = n.getBoundingClientRect();
        return !n.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 3));
      });
      assert.equal(tapada, false, `${label}: la categoría no queda debajo de Guardar`);

      if (movil) for (const tecla of ["1", "2", "5", "0"]) await hoja.locator(".s-keypad").getByRole("button", { name: tecla, exact: true }).click();
      else await monto.fill("1,250");
      await chips.first().click();
      const guardar = hoja.getByRole("button", { name: "Guardar gasto · $1,250", exact: true });
      await guardar.waitFor();
      await page.screenshot({ path: `qa-screenshots/65-gasto-rapido-${daily}-${width}.png` });

      // Tab da la vuelta dentro de la hoja.
      for (let i = 0; i < 45; i += 1) {
        await page.keyboard.press("Tab");
        assert.ok(await hoja.evaluate((n) => n.contains(document.activeElement)), `${label}: el foco no sale de la hoja (Tab ${i + 1})`);
        const escondido = await page.evaluate(() => {
          const n = document.activeElement;
          if (n.matches(".s-primary")) return "";
          const guardar = document.querySelector(".s-sheet .s-primary").getBoundingClientRect();
          const r = n.getBoundingClientRect();
          return r.bottom > guardar.top + 1 && r.top < guardar.bottom ? n.getAttribute("aria-label") || n.textContent || n.type : "";
        });
        assert.equal(escondido, "", `${label}: con Tab, nada queda detrás de Guardar`);
      }

      // Los campos condicionales también se alcanzan en ambos sentidos de Tab,
      // incluso en el teléfono más bajo con el botón sticky.
      if (width === 320) {
        const cuenta = hoja.getByRole("combobox", { name: "Cuenta", exact: true });
        await cuenta.selectOption("new");
        const detalles = hoja.getByRole("button", { name: /Añadir detalles/ });
        await detalles.click();
        await monto.focus();
        const seen = new Set();
        for (const key of ["Tab", "Shift+Tab"]) {
          for (let i = 0; i < 44; i += 1) {
            await page.keyboard.press(key);
            const focus = await hoja.evaluate((node) => {
              const active = document.activeElement;
              const r = active.getBoundingClientRect();
              const sheet = node.getBoundingClientRect();
              const primary = node.querySelector(".s-primary");
              const save = primary.getBoundingClientRect();
              const hidden = active !== primary && r.bottom > save.top + 1 && r.top < save.bottom;
              const label = active.getAttribute("aria-label") || active.getAttribute("placeholder") || active.textContent.trim() || active.type;
              return { label, inside: node.contains(active), hidden, visible: r.top >= sheet.top - 1 && r.bottom <= sheet.bottom + 1 };
            });
            seen.add(focus.label);
            assert.ok(focus.inside && focus.visible && !focus.hidden, `${label}: ${key} muestra ${focus.label}`);
          }
        }
        for (const field of ["Ej. Chase Visa", "0.00", "Café, gasolina, farmacia…", "ACH, débito, tarjeta…"]) {
          assert.ok(seen.has(field), `${label}: Tab alcanza ${field}`);
        }
        await cuenta.selectOption("");
        await detalles.click();
      }

      // El enlace debe estar antes de Guardar, de modo que su tapa opaca
      // (::after) no lo cubra incluso si recibe el foco.
      const varios = hoja.getByRole("link", { name: /Varios gastos/ });
      await varios.focus();
      assert.ok(await varios.evaluate((node) => {
        const guardar = node.closest("form").querySelector(".s-primary");
        return Boolean(node.compareDocumentPosition(guardar) & Node.DOCUMENT_POSITION_FOLLOWING) &&
          node.getBoundingClientRect().bottom < guardar.getBoundingClientRect().top;
      }), `${label}: enlace Presupuesto visible encima de Guardar`);

      // Cerrar no pierde nada; el foco vuelve a quien abrió.
      await page.keyboard.press("Escape");
      await hoja.waitFor({ state: "detached" });
      assert.ok(await abrir.evaluate((n) => n === document.activeElement), `${label}: el foco vuelve al botón`);
      await abrir.click();
      await hoja.getByText("Seguimos donde lo dejaste.").waitFor();
      assert.equal(await hoja.getByRole("button", { name: "Gasolina", exact: true }).getAttribute("aria-pressed"), "true", `${label}: vuelve la categoría`);
      await guardar.click();
      await hoja.waitFor({ state: "detached" });
      assert.deepEqual(await ultimo(page), { amount: 1250, name: "Gasolina" }, `${label}: guarda monto y categoría`);

      // Guardado: el borrador ya no está. «Empezar de cero» también lo borra.
      await abrir.click();
      assert.equal(await monto.inputValue(), "", `${label}: después de guardar empieza vacío`);
      await monto.fill("7");
      await hoja.getByRole("button", { name: "Cerrar", exact: true }).click();
      await abrir.click();
      assert.equal(await monto.inputValue(), "7", `${label}: × también conserva`);
      await hoja.getByRole("button", { name: "Empezar de cero" }).click();
      assert.equal(await monto.inputValue(), "", `${label}: empezar de cero`);

      // La lista completa sigue a un toque.
      await hoja.getByRole("button", { name: /^Todas/ }).click();
      assert.equal(await chips.count(), model.categories.filter((c) => c.group === "variable" || c.group === "fijo").length + 1, `${label}: Todas las muestra`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: no se sale`);
      assert.deepEqual(errores, [], `${label}: sin errores`);
      await context.close();
      console.log(`ok  ${label}`);
    }
  }
  // Borrar la cuenta y la categoría elegidas con un borrador pendiente: el
  // borrador vuelve sin ellas y se puede guardar (antes: «Cuenta no válida»).
  {
    const conCuenta = structuredClone(model);
    conCuenta.accounts.push({ id: 991, name: "Cuenta QA", kind: "banco", openingBalance: 100, sortOrder: 1 });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.on("dialog", (dialog) => dialog.accept());
    await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
    await page.addInitScript(({ key, model }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
      localStorage.setItem("panel-financiero-vidrio", "on");
    }, { key, model: conCuenta });
    await page.goto(`${base}#/hoy`);
    const hoja = page.getByRole("dialog", { name: "Gasto rápido" });
    const abrir = page.getByRole("button", { name: "Gasto rápido", exact: true });
    await abrir.click();
    await hoja.locator("#s-quick-amount").fill("45");
    await hoja.getByRole("button", { name: "Gasolina", exact: true }).click();
    await hoja.locator("select").first().selectOption("991");
    assert.notEqual(await hoja.locator(".s-primary").evaluate((n) => getComputedStyle(n, "::after").backgroundColor), "rgb(255, 255, 255)", "sin franja blanca bajo Guardar con el vidrio encendido");
    await page.screenshot({ path: "qa-screenshots/66-gasto-rapido-vidrio.png" });
    await page.keyboard.press("Escape");
    await page.goto(`${base}#/patrimonio/cuentas`);
    await page.getByRole("button", { name: "Quitar Cuenta QA" }).click();
    await page.goto(`${base}#/herramientas/categorias`);
    await page.getByRole("button", { name: /^(Quitar|Borrar|Eliminar).*Gasolina/ }).first().click();
    await page.goto(`${base}#/hoy`);
    await abrir.click();
    await hoja.getByText("Seguimos donde lo dejaste.").waitFor();
    await hoja.getByRole("button", { name: "Guardar gasto · $45", exact: true }).click();
    await hoja.waitFor({ state: "detached" });
    assert.deepEqual(await ultimo(page), { amount: 45, name: null }, "se guarda sin la categoría ni la cuenta borradas");
    await context.close();
    console.log("ok  borrador con cuenta y categoría borradas");
  }
  // La hoja abierta un rato: el gasto se guarda con la hora en que tocas
  // Guardar, y pasada la medianoche con el día nuevo. Lo elegido a mano, no.
  {
    const manana = `${today.slice(0, 8)}16`;
    const cuando = (page) => page.evaluate((k) => {
      const { date, time } = JSON.parse(localStorage.getItem(k)).txns.at(-1);
      return { date, time };
    }, key);
    const guardar = async (hoja) => {
      await hoja.locator(".s-primary").click();
      await hoja.waitFor({ state: "detached" });
    };
    const { context, page, abrir, hoja, monto, errores } = await open(390, 844, "actual");
    const fecha = hoja.locator(".s-capture-datetime input[type=date]");
    const hora = hoja.locator(".s-capture-datetime input[type=time]");

    await monto.fill("21");
    await page.clock.setFixedTime(new Date(`${today}T12:40:00`));
    await guardar(hoja);
    assert.deepEqual(await cuando(page), { date: today, time: "12:40:00" }, "40 minutos después: la hora de guardar");

    await abrir.click();
    await monto.fill("22");
    await hora.fill("09:15:00");
    await page.clock.setFixedTime(new Date(`${today}T13:00:00`));
    await guardar(hoja);
    assert.deepEqual(await cuando(page), { date: today, time: "09:15:00" }, "la hora elegida a mano se respeta");

    await page.clock.setFixedTime(new Date(`${today}T23:58:00`));
    await abrir.click();
    await monto.fill("23");
    await page.clock.setFixedTime(new Date(`${manana}T00:02:00`));
    await guardar(hoja);
    assert.deepEqual(await cuando(page), { date: manana, time: "00:02:00" }, "después de medianoche: el día nuevo");

    await page.clock.setFixedTime(new Date(`${manana}T10:00:00`));
    await abrir.click();
    await monto.fill("24");
    await page.clock.setFixedTime(new Date(`${manana}T10:30:00`));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await waitForPageState(page, () => document.querySelector(".s-capture-datetime input[type=time]").value.startsWith("10:30"));
    assert.equal(await fecha.inputValue(), manana, "lo que se ve es lo que se va a guardar");
    assert.deepEqual(errores, []);
    await context.close();
    console.log("ok  fecha y hora al guardar");
  }
  // «+ Anotar» y «Anotar un gasto» de Hoy abren esta misma hoja (no la pestaña
  // Anotar), y la emoción está a la vista solo en Salida y Realizado.
  for (const daily of ["actual", "v3"]) for (const [width, height] of [[320, 568], [375, 600], [390, 664], [393, 740], [390, 844]]) {
    const label = `Hoy → hoja ${daily} ${width}x${height}`;
    const { context, page, hoja, monto, errores } = await open(width, height, daily);
    await page.keyboard.press("Escape");
    await hoja.waitFor({ state: "detached" });
    // Sin movimientos de hoy sale la acción del estado vacío; con ellos, «+ Anotar».
    await page.evaluate((k) => {
      const m = JSON.parse(localStorage.getItem(k));
      m.txns = [];
      localStorage.setItem(k, JSON.stringify(m));
    }, key);
    await page.reload();
    for (const [name, valor] of [["Anotar un gasto", "31"], ["+ Anotar", "32"]]) {
      const accion = page.getByRole("button", { name, exact: true });
      await accion.waitFor();
      const caja = await accion.boundingBox();
      assert.ok(caja.height >= 44 && caja.width >= 44, `${label}: ${name} mide 44 px o más`);
      await accion.tap();
      await hoja.waitFor();
      assert.equal(new URL(page.url()).hash, "#/hoy", `${label}: ${name} no cambia de pantalla`);

      const animo = hoja.getByRole("group", { name: /¿Cómo te sentías\?/ });
      assert.equal(await hoja.getByRole("button", { name: /Añadir detalles/ }).getAttribute("aria-expanded"), "false", `${label}: detalles cerrados`);
      assert.equal(await animo.getByRole("button").count(), 5, `${label}: las 5 emociones a la vista`);
      assert.ok(await animo.getByRole("button").evaluateAll((all) => all.every((n) => n.getBoundingClientRect().height >= 44)), `${label}: emociones táctiles`);
      const estado = hoja.getByRole("group", { name: "Estado del movimiento" });
      const direccion = hoja.getByRole("group", { name: "Dirección del movimiento" });
      for (const otra of ["Entrada", "Deuda", "Ahorro"]) {
        await direccion.getByRole("button", { name: otra, exact: true }).click();
        assert.equal(await animo.count(), 0, `${label}: ${otra} no pregunta la emoción`);
      }
      await direccion.getByRole("button", { name: "Salida", exact: true }).click();
      await estado.getByRole("button", { name: "Previsto", exact: true }).click();
      assert.equal(await animo.count(), 0, `${label}: Previsto no pregunta la emoción`);
      await estado.getByRole("button", { name: "Realizado", exact: true }).click();

      await monto.fill(valor);
      await animo.getByRole("button", { name: "Estresado", exact: true }).click();
      await hoja.evaluate((n) => { n.scrollTop = 0; });
      assert.ok(await hoja.locator(".s-primary").evaluate((n) => {
        const r = n.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= innerHeight + 1 && n.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      }), `${label}: Guardar visible sin deslizar`);
      // El 320x568 (iPhone SE de 2016) es la única medida donde hay que deslizar.
      if (height >= 600) assert.ok(await animo.getByRole("button").last().evaluate((n) => {
        const guardar = n.closest("form").querySelector(".s-primary").getBoundingClientRect();
        return n.getBoundingClientRect().bottom <= guardar.top;
      }), `${label}: la emoción no queda detrás de Guardar`);
      if (name === "+ Anotar") await page.screenshot({ path: `qa-screenshots/67-emocion-${daily}-${width}x${height}.png` });
      await hoja.locator(".s-primary").click();
      await hoja.waitFor({ state: "detached" });
      assert.equal(new URL(page.url()).hash, "#/hoy", `${label}: al guardar sigue en Hoy`);
      await page.getByText(`Guardado: $${valor}`).first().waitFor();
      assert.deepEqual(await page.evaluate((k) => {
        const { amount, mood } = JSON.parse(localStorage.getItem(k)).txns.at(-1);
        return { amount, mood };
      }, key), { amount: Number(valor), mood: "estresado" }, `${label}: guarda monto y emoción`);
      await page.locator(".s-widget-movimientos").getByText(`$${valor}`).first().waitFor();
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: no se sale`);
    assert.deepEqual(errores, [], `${label}: sin errores`);
    await context.close();
    console.log(`ok  ${label}`);
  }
  // A rounded/textual opening balance does not become available cash just
  // because the existing aggregate has already converted it to a number.
  for(const width of [320,390,430]) for(const daily of ["actual","v3"]){
    const fixture=structuredClone(model);
    fixture.accounts=[
      {id:1,name:"Saldo legado QA",kind:"banco",openingBalance:"100.01",sortOrder:1},
      {id:2,name:"Saldo exacto QA",kind:"banco",openingBalance:100.01,sortOrder:2},
      {id:3,name:"Saldo subcentavo QA",kind:"efectivo",openingBalance:100.005,sortOrder:3}
    ];
    const live=fixture.months.find(m=>m.kind==="plan" && m.year===month.year && m.month===month.month);
    fixture.budgetLines=[{id:1,group:"variable",name:"Comida QA",monthlyAmount:3100,sortOrder:1}];
    fixture.txns=[{id:1,monthId:live.id,week:3,date:today,section:"variable",name:"Comida QA",amount:0,accountId:2,sortOrder:1}];
    const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block"});
    const origin=new URL(url).origin;
    await context.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
    const page=await context.newPage();
    await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
    await page.addInitScript(({fixture,key,daily})=>{
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));
      localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));
    },{fixture,key,daily});
    await page.goto(url);await page.locator(".s-bottom-add").click();
    const sheet=page.getByRole("dialog",{name:"Gasto rápido"});await sheet.waitFor();
    const before=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    const amount=sheet.locator("#s-quick-amount"),account=sheet.getByRole("combobox",{name:"Cuenta",exact:true});
    const warn=sheet.locator("[data-gasto-cash-warning]");
    await amount.fill("1");await account.selectOption("1");
    await warn.waitFor();assert.equal(await warn.innerText(),"Saldo legado QA: saldo sin confirmar");
    await account.selectOption("3");await warn.waitFor();assert.equal(await warn.innerText(),"Saldo subcentavo QA: saldo sin confirmar");
    await account.selectOption("2");await warn.waitFor({state:"hidden"});
    await amount.fill("100.02");await warn.waitFor();assert.match(await warn.innerText(),/Saldo exacto QA: faltarían \$0\.01/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    const after=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    assert.deepEqual(after.accounts,before.accounts);assert.deepEqual(after.txns,before.txns);
    await context.close();console.log("PASS selected cash account exact opening evidence",width,daily);
  }
  console.log("\nPASS hoja de Gasto rápido");
} finally {
  await browser.close();
}
