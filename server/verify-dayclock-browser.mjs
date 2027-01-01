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

const origin = `http://127.0.0.1:${process.env.PF_PREVIEW_PORT || "4173"}/`;
const base = origin + "panel-financiero/#";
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
  assert.match(await text(clock), /12 AM · \d\ds/, "cuenta regresiva a las 12:00 AM");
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
  assert.match(await text(clock), /12 AM · 23h 59m \d\ds/, "la cuenta empieza el día nuevo");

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

  // A full overnight session: precise day/week amount and closure refresh
  // independently at midnight and at the 05:00 cutoff, without navigation.
  const nocheModel = seedToModel(initialData(ny("2026-12-18T22:00:00")));
  nocheModel.months = [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic 2026", sortOrder: 1 }];
  nocheModel.settings.monthChoice = "Dic 2026";
  nocheModel.debts = [];
  nocheModel.plans = [];
  nocheModel.accounts = [{ id: 1, kind: "banco", name: "QA", openingBalance: 100, sortOrder: 1 }];
  nocheModel.budgetLines = [{ id: 1, group: "variable", name: "Comida", monthlyAmount: 310, sortOrder: 1 }];
  nocheModel.categories = [{ id: 1, name: "Comida", group: "variable", sortOrder: 1 }];
  nocheModel.txns = [18, 19].map((day, i) => ({
    id: i + 1, monthId: 1, week: 3, date: "2026-12-" + day, section: "variable",
    name: "Comida", amount: i ? 5.02 : 10.01, accountId: 1, time: null, mood: null,
    transferGroupId: null, transferLeg: null, sortOrder: i + 1,
  }));
  nocheModel.journal = [{ id: 1, date: "2026-12-18", mood: "planeado", note: "QA cierre" }];
  for (const [width, daily] of [[320, "actual"], [390, "v3"], [430, "actual"]]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce", timezoneId: "America/New_York", serviceWorkers: "block" });
    await context.route("**/*", route => route.request().url().startsWith(origin) ? route.continue() : route.abort());
    const page = await context.newPage(), errors = [];
    let navigations = 0;
    page.on("pageerror", error => errors.push(error.message));
    page.on("framenavigated", frame => { if (frame === page.mainFrame()) navigations++; });
    await page.addInitScript(({ key, nocheModel, daily }) => {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, JSON.stringify(nocheModel));
      localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ full: "actual", daily }));
    }, { key, nocheModel, daily });
    await page.clock.install({ time: ny("2026-12-18T23:59:40") });
    await page.goto(`${base}/hoy`);
    const cifras = page.locator(".s-hero-ritmo-cifra strong"), moves = page.locator(".s-hoy-moves-total"), cierre = page.locator(".s-widget-cierre");
    await cifras.first().waitFor();
    const rowsBefore = await page.evaluate(k => JSON.parse(localStorage.getItem(k)).txns, key);
    const navsBefore = navigations;
    assert.deepEqual(await cifras.allTextContents(), ["$21.78", "$152.49"]);
    assert.match(await moves.innerText(), /\$10\.01/);
    assert.match(await cierre.innerText(), /Hoy:/);
    await page.clock.runFor(30_000);
    await page.locator(".day-notice").filter({ hasText: "sábado 19 de diciembre" }).waitFor();
    assert.deepEqual(await cifras.allTextContents(), ["$23.08", "$161.53"]);
    assert.match(await moves.innerText(), /\$5\.02/);
    assert.doesNotMatch(await moves.innerText(), /\$10\.01|\$15\.03/);
    assert.match(await cierre.innerText(), /Anoche: Planeado/);

    await page.clock.setSystemTime(ny("2026-12-19T04:59:40"));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    if (daily === "v3") {
      await page.getByRole("button", { name: "Gasto rápido" }).last().click();
      await page.locator("#s-quick-amount").fill("7.25");
    }
    await page.clock.runFor(42_000); // periodic fallback also fires when iPhone slept
    if (daily === "v3") {
      assert.equal(await page.locator("#s-quick-amount").inputValue(), "7.25", "el corte no borra el borrador");
      await page.keyboard.press("Escape");
    }
    await cierre.getByText("Hacer el cierre →").waitFor();
    assert.doesNotMatch(await cierre.innerText(), /Anoche:/);
    assert.deepEqual(await cifras.allTextContents(), ["$23.08", "$161.53"]);
    assert.equal(navigations, navsBefore);
    assert.deepEqual(await page.evaluate(k => JSON.parse(localStorage.getItem(k)).txns, key), rowsBefore);
    await noOverflow(page, `corte de cierre ${width}`);
    assert.deepEqual(errors, []);
    await context.close();
    console.log(`ok  ritmo exacto y Cierre 00:00/05:00 sin recargar, ${width}px ${daily}`);
  }

  // Recuperar un cierre omitido después del corte sin cambiar el cierre de hoy.
  for (const [width, daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]) {
    const missed={...nocheModel, txns:nocheModel.txns.filter(t=>t.date==="2026-12-18"), journal:[]};
    const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce",timezoneId:"America/New_York",serviceWorkers:"block"});
    await context.route("**/*", route=>route.request().url().startsWith(origin)?route.continue():route.abort());
    const page=await context.newPage(), errors=[];
    page.on("pageerror", error=>errors.push(error.message));
    await page.addInitScript(({key,missed,daily})=>{
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(missed));
      localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"actual",daily}));
    },{key,missed,daily});
    await page.clock.install({time:ny("2026-12-19T04:59:40")});
    await page.goto(base+"/hoy");
    const card=page.locator(".s-widget-cierre");
    await card.getByText("Cerrar ayer →").waitFor();
    assert.equal(await card.getByText("Ayer quedó sin cerrar").count(),0);
    const before=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    await page.clock.runFor(42_000);
    await card.getByText("Ayer quedó sin cerrar").waitFor();
    await card.getByText("Hacer el cierre →").waitFor();
    assert.equal(await page.getByText("Ayer quedó sin cerrar").count(),1);
    await noOverflow(page,`recuperar cierre ${width}`);
    await card.getByText("Cerrar ayer →").click();
    const date=page.getByLabel("Día del cierre");
    assert.equal(await date.inputValue(),"2026-12-18");
    assert.deepEqual(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).journal,key),before.journal);
    await page.getByRole("button",{name:"Planeados",exact:true}).click();
    await page.getByRole("button",{name:"+ Escribir una nota",exact:true}).click();
    await page.getByLabel("Nota", {exact:true}).fill("Cierre omitido QA");
    const reject=dialog=>dialog.dismiss();
    page.once("dialog",reject);
    await date.selectOption("2026-12-19");
    assert.equal(await date.inputValue(),"2026-12-18","cancelar mantiene fecha");
    assert.equal(await page.locator(".s-cierre textarea").inputValue(),"Cierre omitido QA","cancelar mantiene borrador");
    await page.getByRole("button",{name:"Guardar cierre",exact:true}).click();
    await page.getByText("Cierre omitido QA",{exact:true}).waitFor();
    const saved=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    assert.deepEqual(saved.txns,before.txns);
    assert.deepEqual(saved.journal.map(({date,mood,note})=>({date,mood,note})),[{date:"2026-12-18",mood:"planeado",note:"Cierre omitido QA"}]);
    await page.goto(base+"/hoy");
    await card.getByText("Hacer el cierre →").waitFor();
    assert.equal(await card.getByText("Ayer quedó sin cerrar").count(),0);
    await card.getByText("Hacer el cierre →").click();
    assert.equal(await date.inputValue(),"2026-12-19");
    assert.equal(await page.getByRole("button",{name:"Planeados",exact:true}).getAttribute("aria-pressed"),"false");
    await noOverflow(page,`cierre recuperado ${width}`);
    assert.deepEqual(errors,[]);
    await context.close();
    console.log("PASS recuperar cierre omitido",width,daily);
  }

  // AUD-124: el inicio sugerido no es una edición. La fecha explícita, el
  // período ya escrito y el formulario de espera sí protegen sus borradores.
  for (const [width, mode] of [[320,"empty"],[390,"date"],[430,"period"],[390,"wait"]]) {
    const time=ny("2026-12-31T22:00:00");
    const retosModel=seedToModel(initialData(time)); // ya incluye enero
    retosModel.settings.retos={retos:[],espera:[]};
    const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce",timezoneId:"America/New_York",serviceWorkers:"block"});
    await context.route("**/*", route=>route.request().url().startsWith(origin)?route.continue():route.abort());
    const page=await context.newPage(), errors=[], prompts=[];
    page.on("pageerror",error=>errors.push(error.message));
    page.on("dialog",dialog=>{prompts.push(dialog.message());return dialog.dismiss();});
    await page.addInitScript(({key,retosModel})=>{
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(retosModel));
    },{key,retosModel});
    await page.clock.install({time});
    await page.goto(base+"/hoy/retos");
    const form=page.locator(".s-reto-form"),inicio=form.getByLabel("Inicio",{exact:true});
    await inicio.waitFor();
    const stored=()=>page.evaluate(k=>localStorage.getItem(k),key);
    // beforeunload uses the same hasUnsaved guard as the update path.
    const blocksReload=()=>page.evaluate(()=>!window.dispatchEvent(new Event("beforeunload",{cancelable:true})));
    const before=await stored();
    assert.equal(await inicio.inputValue(),"2026-12-31");
    assert.equal(await blocksReload(),false,"untouched form never blocks update/reload");
    if(mode==="date")await inicio.fill("2027-01-01"); // becomes equal to tomorrow, but was chosen explicitly
    if(mode==="period"){
      await form.getByRole("button",{name:"Personal · manual",exact:true}).click();
      await form.getByLabel("Nombre",{exact:true}).fill("Reto QA");
      await form.getByLabel("Regla personal (qué se considera cumplido)").fill("Cocinar en casa");
      await form.getByLabel("O fecha objetivo").fill("2027-01-05");
      assert.equal(await form.getByLabel("Cuántos días").inputValue(),"6");
    }
    if(mode==="wait")await page.getByLabel("Qué quieres comprar").fill("Compra QA");
    assert.equal(await blocksReload(),mode!=="empty");
    await page.clock.setSystemTime(ny("2027-01-01T07:00:00"));
    await page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
    const notice=page.locator(".day-notice").filter({hasText:"viernes 1 de enero"});
    await notice.waitFor();
    const dirty=mode!=="empty";
    assert.equal(await blocksReload(),dirty,`guard after rollover: ${mode}`);
    assert.equal(await inicio.inputValue(),mode==="period"?"2026-12-31":"2027-01-01");
    assert.match(await notice.innerText(),dirty?/Lo que estás escribiendo sigue ahí/:/ya muestra el viernes 1 de enero/);
    if(mode==="period"){
      assert.equal(await form.getByLabel("Nombre",{exact:true}).inputValue(),"Reto QA");
      assert.equal(await form.getByLabel("Regla personal (qué se considera cumplido)").inputValue(),"Cocinar en casa");
      assert.equal(await form.getByLabel("O fecha objetivo").inputValue(),"2027-01-05");
      assert.equal(await form.getByLabel("Cuántos días").inputValue(),"6");
    }
    if(mode==="wait")assert.equal(await page.getByLabel("Qué quieres comprar").inputValue(),"Compra QA");
    assert.equal(await stored(),before,"rollover never writes challenges, purchases or transactions");
    await page.goto(base+"/hoy");
    if(dirty){
      await page.waitForURL("**/#/hoy/retos");
      assert.equal(prompts.length,1,"navigation cancel protects actual draft");
      assert.equal(await blocksReload(),true);
      if(mode==="date"){
        await inicio.fill("2026-12-31"); // explicit revert to original: no outstanding edit
        await notice.filter({hasText:"ya muestra el viernes 1 de enero"}).waitFor();
        assert.equal(await inicio.inputValue(),"2027-01-01");
        assert.equal(await blocksReload(),false);
        await page.goto(base+"/hoy");await page.waitForURL("**/#/hoy");
        assert.equal(prompts.length,1,"reverted draft leaves without new prompt");
      }
    }else{
      await page.waitForURL("**/#/hoy");
      assert.equal(prompts.length,0,"empty form leaves without warning");
      await page.goto(base+"/hoy/retos");await inicio.waitFor();
      assert.equal(await inicio.inputValue(),"2027-01-01");
    }
    assert.equal(await stored(),before,"cancel/navigation never saves a challenge");
    assert.deepEqual(errors,[]);await context.close();
    console.log("PASS Retos rollover",mode,width);
  }

  // 2) Escritorio, panel completo, con los temporizadores dormidos.
  const desk = await open({ viewport: { width: 1440, height: 900 } }, ny("2026-12-18T22:00:00"));
  const d = desk.page;
  await d.goto(`${base}/panorama`);
  const deskClock = d.locator(".shell-top .day-clock");
  await deskClock.waitFor();
  const today = d.locator(".shell-today");
  assert.match(await text(today), /Hoy 18\/12\/2026/);
  assert.match(await text(deskClock), /10:00:\d\d PM/);
  assert.match(await text(deskClock), /12 AM · 1h 59m \d\ds|12 AM · 2h 00m 00s/);
  await d.locator(".shell-context").screenshot({ path: "qa-screenshots/72-reloj-escritorio.png" });

  // La hora salta (pantalla apagada toda la noche) y la app vuelve a primer plano.
  await d.clock.setSystemTime(ny("2026-12-19T07:00:00"));
  await d.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await d.locator(".day-notice").filter({ hasText: "sábado 19 de diciembre" }).waitFor();
  assert.match(await text(today), /Hoy 19\/12\/2026/, "el panel completo también pasó al día nuevo");
  await d.clock.runFor(2_000);
  assert.match(await text(deskClock), /7:00:\d\d AM/);
  assert.match(await text(deskClock), /12 AM · 1[67]h \d\dm \d\ds/);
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
    // This case checks compact layout at exactly 13:00, not timer progression.
    // Freeze Date before navigation so runner load cannot tick into 10h59m.
    await compact.page.clock.setFixedTime(ny("2026-12-18T13:00:00"));
    await compact.page.goto(`${base}/herramientas/todas`);
    const timer = compact.page.locator(".s-top .day-clock");
    await timer.waitFor();
    assert.match(await text(timer), /12 AM · 11h 00m/);
    assert.match(await timer.getAttribute("aria-label"), /medianoche/);
    await noOverflow(compact.page, `reloj ${width}`);
    assert.deepEqual(compact.errors, []);
    await compact.context.close();
  }
  console.log("verify-dayclock-browser: ok");
} finally {
  await browser.close();
}
