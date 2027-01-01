/**
 * Cabecera: presupuesto de alto y de controles. Solo en CI.
 *
 * Por qué existe: la barra superior es sticky y está en todas las pantallas, así
 * que cada cosa que alguien le añade se la quita al contenido para siempre.
 * Llegó a tener seis controles —de los cuales cuatro eran ajustes de la propia
 * interfaz— y a comerse el 25% de la pantalla de un móvil antes de enseñar un
 * solo dato.
 *
 * Lo que fija:
 *  - Presupuesto de alto: ≤170px en móvil de 390px y ≤180px en escritorio, con
 *    las tres cifras puestas, que es el caso peor. Medido hoy: 163px en móvil
 *    (la tira cae a dos líneas) y 166px en escritorio; con una sola cifra el
 *    móvil baja a 128px. Antes de esto eran 213px. El margen es estrecho a
 *    propósito: es un trinquete contra que la cabecera vuelva a crecer. Se
 *    descartó meter las cifras en un carrusel horizontal para dejarlo en una
 *    línea: en un panel financiero es mejor ver los tres números que esconder
 *    dos detrás de un gesto.
 *  - Presupuesto de controles: como mucho tres botones visibles arriba, y los
 *    ajustes de la vista detrás del menú, no sueltos en la barra.
 *  - La barra es UNA fila en móvil, no dos.
 *  - El menú abre, trae sus tres ajustes, cierra con Escape y con un clic fuera.
 *  - La migaja no repite el grupo de navegación.
 */
import "./browserFailureAnnotation.mjs";
import { waitForPageState } from "./browserWait.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = process.env.TOPSHELL_TEST_URL || "http://127.0.0.1:4173/panel-financiero/";
const key = "panel-financiero-model-v1";

// El caso peor para el alto: las tres cifras con valor.
const seed = initialData();
seed.debts.push({
  name: "Banco prueba", currentBalance: 1200, originalBalance: 1400,
  apr: 0.15, minPayment: 50, dueDay: 28, sortOrder: 1,
});
const firstMonth = seed.months[0];
const day = `${firstMonth.year}-${String(firstMonth.month).padStart(2, "0")}-20`;
seed.transactions.push(
  { monthLabel: firstMonth.label, week: 1, section: "ingreso", name: "Salario prueba", date: day, amount: 2400, sortOrder: 1 },
  { monthLabel: firstMonth.label, week: 1, section: "fijo", name: "Renta prueba", date: day, amount: 900, sortOrder: 2 },
);
const model = seedToModel(seed);

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });

async function check(viewport, label, maxHeight) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await context.newPage();
  // Con la fecha real, el pago del 28 solo cuenta como próximo desde el día 14.
  await page.clock.setFixedTime(new Date(`${day}T12:00:00`));
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  await page.addInitScript(({ storageKey, payload }) => {
    localStorage.setItem(storageKey, JSON.stringify(payload));
  }, { storageKey: key, payload: model });

  try {
    await page.goto(`${base}#/panorama`);
    await page.getByRole("heading", { name: "Panorama", exact: true }).waitFor();
    await page.waitForTimeout(600);

    // La «P.» de la marca va centrada: heredaba flex-end y salía cortada a la derecha.
    const marca = await page.evaluate(() => {
      const box = document.querySelector(".topbar .brand-mark.is-p");
      const range = document.createRange();
      range.selectNodeContents(box);
      const outer = box.getBoundingClientRect(), text = range.getBoundingClientRect();
      return Math.abs((text.left + text.right) / 2 - (outer.left + outer.right) / 2);
    });
    assert.ok(marca <= 1.5, `la «P.» de la marca está descentrada ${marca.toFixed(1)}px`);
    const stats = await page.locator(".shell-stat").count();
    assert.equal(stats, 3, `${label}: esperaba las tres cifras para medir el caso peor, hay ${stats}`);

    // 1) Presupuesto de alto.
    const height = await page.evaluate(() =>
      Math.round(document.querySelector(".shell-top").getBoundingClientRect().height));
    assert.ok(
      height <= maxHeight,
      `${label}: la cabecera mide ${height}px y el presupuesto es ${maxHeight}px. `
      + "Si hace falta más sitio arriba, quita algo antes de subir este número.",
    );

    // 2) Presupuesto de controles: arriba solo lo que es trabajo.
    const visible = await page.evaluate(() =>
      [...document.querySelectorAll(".topbar button, .topbar a.brand")]
        .filter((el) => el.getBoundingClientRect().height > 0)
        .map((el) => (el.getAttribute("aria-label") || el.textContent).replace(/\s+/g, " ").trim()));
    const buttons = visible.filter((name) => !name.startsWith("Panel financiero"));
    assert.ok(
      buttons.length <= 3,
      `${label}: ${buttons.length} controles arriba (${buttons.join(", ")}); el presupuesto es 3.`,
    );
    for (const gone of ["Compacta", "Cómoda", "Colapsar", "Expandir", "Editar"]) {
      assert.ok(
        !buttons.includes(gone),
        `${label}: «${gone}» volvió a la barra; los ajustes de la vista van en el menú.`,
      );
    }

    // 3) Una sola fila en móvil.
    const rows = await page.evaluate(() => {
      const bar = document.querySelector(".topbar").getBoundingClientRect();
      const brand = document.querySelector(".brand-row").getBoundingClientRect();
      return Math.round(bar.height / Math.max(1, brand.height));
    });
    assert.equal(rows, 1, `${label}: la barra ocupa ${rows} filas`);

    // 4) La migaja no repite el grupo de navegación.
    const crumb = await page.evaluate(() =>
      document.querySelector(".shell-context").textContent.replace(/\s+/g, " ").trim());
    for (const group of ["Flujo", "Patrimonio", "Herramientas"]) {
      assert.ok(!crumb.includes(group), `${label}: la migaja «${crumb}» repite el grupo «${group}»`);
    }

    // 4b) El panel clásico tiene salida visible al diseño nuevo, a la misma página.
    if (viewport.width > 980) {
      const href = await page.getAttribute(".shell-new-design", "href");
      assert.equal(href, "#/patrimonio/panorama", `${label}: el enlace al diseño nuevo apunta a ${href}`);
    }
    if (viewport.width > 980) {
      await page.click(".shell-new-design");
      await page.waitForURL(url => url.hash === "#/patrimonio/panorama", {timeout:30000});
      await page.goto(`${base}#/panorama`);
      await page.getByRole("heading", { name: "Panorama", exact: true }).waitFor();
    }

    // 5) El menú guarda los ajustes y se puede cerrar.
    await page.click(".shell-menu-trigger");
    await page.waitForSelector(".shell-menu-sheet");
    const items = await page.locator(".shell-menu-sheet [role=menuitem]").allTextContents();
    assert.equal(items.length, 3, `${label}: el menú tiene ${items.length} ajustes`);
    for (const wanted of ["Densidad", "Panel superior", "Personalizar"]) {
      assert.ok(items.some((text) => text.includes(wanted)), `${label}: falta «${wanted}» en el menú`);
    }
    assert.equal(
      await page.getAttribute(".shell-menu-trigger", "aria-expanded"), "true",
      `${label}: el disparador no anuncia que está abierto`,
    );

    const trigger = page.locator(".shell-menu-trigger");
    const menu = page.locator(".shell-menu-sheet");
    const menuItems = menu.getByRole("menuitem");
    const assertFocus = async (index) => assert.ok(await menuItems.nth(index).evaluate(n => n === document.activeElement), `${label}: foco en ajuste ${index + 1}`);
    await assertFocus(0);
    assert.equal(await trigger.getAttribute("aria-controls"), await menu.getAttribute("id"), `${label}: relaciona botón y menú`);
    await page.keyboard.press("ArrowUp"); await assertFocus(2);
    await page.keyboard.press("ArrowDown"); await assertFocus(0);
    await page.keyboard.press("End"); await assertFocus(2);
    await page.keyboard.press("Home"); await assertFocus(0);
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "detached" });
    assert.ok(await trigger.evaluate(n => n === document.activeElement), `${label}: Escape recupera foco`);
    await page.keyboard.press("ArrowUp"); await menu.waitFor(); await assertFocus(2);
    await page.keyboard.press("Shift+Tab"); await menu.waitFor({state:"detached"});
    assert.ok(await page.locator(".cmd-trigger").evaluate(n => n === document.activeElement), `${label}: Shift+Tab sale del menú a Buscar`);
    await trigger.focus(); await page.keyboard.press("ArrowDown"); await menu.waitFor(); await assertFocus(0);
    await page.keyboard.press("Tab"); await menu.waitFor({state:"detached"});
    assert.ok(!await trigger.evaluate(n => n === document.activeElement), `${label}: Tab sigue a la página`);

    await page.click(".shell-menu-trigger");
    await page.waitForSelector(".shell-menu-sheet");
    await page.mouse.click(viewport.width / 2, Math.round(viewport.height * 0.8));
    await page.waitForSelector(".shell-menu-sheet", { state: "detached" });

    // 6) Un ajuste del menú sigue funcionando de verdad.
    await page.click(".shell-menu-trigger");
    await page.click(".shell-menu-sheet [role=menuitem]:has-text('Densidad')");
    await page.waitForTimeout(400);
    const dense = await page.evaluate(() =>
      document.querySelector(".wrap")?.className.includes("density-compact")
      || document.body.className.includes("density-compact"));
    assert.ok(dense, `${label}: cambiar la densidad desde el menú no hizo nada`);
    assert.equal(await page.locator(".shell-menu-sheet").count(), 0, `${label}: el menú no se cerró al elegir`);

    assert.deepEqual(pageErrors, [], `${label}: la página lanzó errores`);
    console.log(`ok  ${label}: cabecera ${height}px (presupuesto ${maxHeight}), ${buttons.length} controles`);
  } finally {
    await context.close();
  }
}

async function checkDrawer(full, width, reducedMotion) {
  const context=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:1,reducedMotion,hasTouch:true});
  await context.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
  const page=await context.newPage();page.setDefaultTimeout(10000);
  if(reducedMotion==="no-preference"){const cdp=await context.newCDPSession(page);await cdp.send("Emulation.setCPUThrottlingRate",{rate:4});}
  await page.clock.setFixedTime(new Date(`${day}T12:00:00`));
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(({key,model,full})=>{
    if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full}));}
  },{key,model,full});
  try {
    await page.goto(base+"#/panorama");
    await page.locator(".app-main h1").first().waitFor();
    const original=await page.evaluate(k=>localStorage.getItem(k),key);
    const settings=page.locator(".shell-menu-trigger");
    const settingsMenu=page.locator(".shell-menu-sheet");
    await settings.tap(); await settingsMenu.waitFor();
    const opts=settingsMenu.getByRole("menuitem");
    assert.ok(await opts.first().evaluate(n=>n===document.activeElement),`${full} ${width}: touch opens with menu focus`);
    assert.ok(await opts.evaluateAll(nodes=>nodes.every(n=>n.getBoundingClientRect().height>=44)),"Menu options have 44px tap targets");
    await page.keyboard.press("End");
    assert.ok(await opts.last().evaluate(n=>n===document.activeElement));
    await page.keyboard.press("Escape"); await settingsMenu.waitFor({state:"detached"});
    assert.ok(await settings.evaluate(n=>n===document.activeElement));
    await page.evaluate(()=>{document.documentElement.style.fontSize="200%";});
    if(full==="patrimonial"){
      const add = page.getByRole("button",{name:"Agregar movimiento",exact:true});
      const search = page.getByRole("button",{name:"Salto rápido",exact:true});
      for(const control of [add,search]){
        const geometry=await control.evaluate(n=>{
          const r=n.getBoundingClientRect();
          const points=[[.5,.5],[.22,.5],[.78,.5],[.5,.22],[.5,.78]];
          return {width:r.width,height:r.height,left:r.left,right:r.right,screen:innerWidth,
            hits:points.map(([x,y])=>n.contains(document.elementFromPoint(r.left+x*r.width,r.top+y*r.height)))};
        });
        assert.ok(geometry.width>=44&&geometry.height>=44&&geometry.left>=0&&geometry.right<=geometry.screen+1&&geometry.hits.every(Boolean),`${full} ${width} 200%: Nuevo y Buscar alcanzables ${JSON.stringify(geometry)}`);
      }
      await add.tap();await page.getByRole("dialog",{name:"Captura rápida",exact:true}).waitFor();
      await page.keyboard.press("Escape");await page.getByRole("dialog",{name:"Captura rápida",exact:true}).waitFor({state:"detached"});
      assert.ok(await add.evaluate(el=>el===document.activeElement),"Nuevo recupera foco, no activa Buscar");
      assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),original);
    }
    await settings.tap(); await settingsMenu.waitFor();
    const bounds=await settingsMenu.evaluate(n=>{const r=n.getBoundingClientRect();return {left:r.left,right:r.right,viewport:innerWidth,items:[...n.querySelectorAll("button")].map(b=>({scroll:b.scrollWidth,client:b.clientWidth}))};});
    assert.ok(bounds.left>=0&&bounds.right<=bounds.viewport+1&&bounds.items.every(b=>b.scroll<=b.client+1),`${full} ${width}: 200% text menu visible ${JSON.stringify(bounds)}`);
    await page.keyboard.press("Escape"); await settingsMenu.waitFor({state:"detached"});
    await page.evaluate(()=>{document.documentElement.style.fontSize="";});
    const trigger=page.locator(".nav-toggle:visible");
    const drawer=page.locator("#main-side-panel");
    const close=drawer.getByRole("button",{name:"Cerrar",exact:true});
    await trigger.click();await drawer.locator("a").first().waitFor();
    await waitForPageState(page,()=>document.activeElement?.matches(".side-panel-close"));
    assert.ok(await close.evaluate(el=>el===document.activeElement),"opening moves focus into navigation");
    assert.equal(await drawer.getAttribute("role"),"dialog","mobile drawer announces a modal navigation surface");
    assert.equal(await drawer.getAttribute("aria-modal"),"true");
    for(const key of ["Tab","Shift+Tab"])for(let i=0;i<25;i++){
      await page.keyboard.press(key);
      assert.ok(await drawer.evaluate(el=>el.contains(document.activeElement)),`${full} ${width}: focus cannot leave the open drawer`);
    }
    await page.keyboard.press("Control+k");assert.equal(await page.locator(".cmd-dialog").count(),0);
    await page.keyboard.press("Escape");await page.locator("#main-side-panel[inert]").waitFor({state:"attached"});
    assert.ok(await trigger.evaluate(el=>el===document.activeElement),"Escape returns focus to mobile menu trigger");
    await trigger.click();await drawer.waitFor();
    await page.setViewportSize({width:1024,height:900});
    await waitForPageState(page,()=>!document.documentElement.classList.contains("side-panel-open"));
    assert.notEqual(await drawer.getAttribute("role"),"dialog","desktop sidebar stays non-modal");
    await page.setViewportSize({width,height:844});
    await page.locator("#main-side-panel[inert]").waitFor({state:"attached"});
    assert.equal(await trigger.getAttribute("aria-expanded"),"false","returning to mobile does not resurrect an old drawer");
    await trigger.click();await close.click();await page.locator("#main-side-panel[inert]").waitFor({state:"attached"});
    assert.ok(await trigger.evaluate(el=>el===document.activeElement),"explicit close restores trigger too");
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),original);
    assert.deepEqual(errors,[]);
    console.log("PASS drawer",full,width,reducedMotion,"focus, keyboard containment, exit and resize without financial writes");
  }finally{await context.close();}
}
try {
  await check({ width: 390, height: 844 }, "móvil 390px", 170);
  await check({ width: 1440, height: 900 }, "escritorio", 180);
  for (const [full,width,motion] of [["actual",320,"reduce"],["patrimonial",320,"reduce"],["patrimonial",390,"no-preference"],["actual",430,"no-preference"],["patrimonial",430,"reduce"]]) await checkDrawer(full,width,motion);
  console.log("PASS cabecera: presupuesto de alto y de controles, menú de ajustes");
} finally {
  await browser.close();
}
