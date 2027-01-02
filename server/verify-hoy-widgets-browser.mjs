/**
 * Editar widgets de Hoy en navegador real (diseño de siempre y V3, teléfono
 * y computadora):
 *  - Sin preferencias, Hoy se ve como siempre y no hay catálogo agregado.
 *  - «+ Agregar» trae «Avance de la deuda» a Hoy, con su enlace a Deudas.
 *  - ↑ mueve el widget en el editor y en la pantalla, y se guarda al recargar.
 *  - «Ordenar en pantalla» (botón o mantener presionado): ↓ mueve la tarjeta,
 *    Quitar la saca y Deshacer la trae de vuelta.
 *  - «Volver al diseño de siempre» quita el catálogo y el orden.
 *  - Ningún error de la página en todo el recorrido.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import seed from "./seed-data.json" with { type: "json" };
import { seedToModel } from "../src/clientStore.js";

const url = "http://127.0.0.1:4173/panel-financiero/#/hoy";
const key = "panel-financiero-model-v1";
const widgetsKey = "panel-financiero-hoy-widgets-v1";
const model = seedToModel(seed);

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
await mkdir("qa-screenshots", { recursive: true });

async function open(width, height, daily) {
  const movil = width < 700;
  const context = await browser.newContext({ viewport: { width, height }, isMobile: movil, hasTouch: movil, reducedMotion: "reduce" });
  const page = await context.newPage();
  const errores = [];
  page.on("pageerror", (error) => errores.push(String(error)));
  await page.addInitScript(({ key, model, daily }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
    localStorage.setItem("panel-financiero-layout-version", daily);
    localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily, full: "actual" }));
  }, { key, model, daily });
  await page.goto(url);
  await page.locator(".s-widgets-toggle").waitFor();
  return { context, page, errores };
}

async function ordenEditor(page) {
  return page.locator('ul[aria-label="Tus widgets, en el orden de la pantalla"] .s-widget-row-label').allTextContents();
}

try {
  for (const daily of ["actual", "v3"]) {
    for (const [width, height] of [[390, 844], [1280, 900]]) {
      const tag = `${daily}-${width}`;
      const { context, page, errores } = await open(width, height, daily);

      assert.equal(await page.locator(".s-widget-catalogo").count(), 0, `${tag}: sin catálogo de entrada`);
      await page.locator(".s-widgets-toggle").click();
      const panel = page.locator("#s-widgets-panel");
      await panel.waitFor();

      // Los dos widgets de hábitos se ofrecen en «Agregar widget».
      for (const name of ["En qué se va el mes", "A qué hora gastas"]) {
        assert.equal(await panel.getByRole("button", { name: `Agregar ${name} a Hoy` }).count(), 1, `${tag}: falta ${name} en el catálogo`);
      }

      // Agregar «Avance de la deuda».
      await panel.getByRole("button", { name: "Agregar Avance de la deuda a Hoy" }).click();
      const tarjeta = page.locator(".s-widget-catalogo.s-widget-deuda");
      await tarjeta.waitFor();
      // El título va en versalitas por CSS (s-eyebrow): innerText lo trae en mayúsculas.
      assert.match(await tarjeta.innerText(), /Avance de la deuda/i);
      assert.match(await tarjeta.innerText(), /\$21,235\.50/, `${tag}: mismo total que Deudas`);
      assert.ok(await tarjeta.getByRole("link", { name: "Ver tus deudas →" }).count(), `${tag}: falta el enlace a Deudas`);
      // Mini gráfica: barra de lo pagado, con su texto.
      assert.equal(await tarjeta.getByRole("img", { name: /Llevas pagado \d+% de lo que debías/ }).count(), 1, `${tag}: falta la gráfica de lo pagado`);
      assert.match(await tarjeta.locator(".s-cat-chart-cap").innerText(), /Pagado \$[\d,.]+ de \$22,350/);
      assert.equal(await panel.getByRole("button", { name: "Agregar Avance de la deuda a Hoy" }).count(), 0, `${tag}: ya no se ofrece`);

      // Subirlo un lugar en el editor.
      const antes = await ordenEditor(page);
      const i = antes.indexOf("Avance de la deuda");
      assert.ok(i > 0, `${tag}: el agregado sale en Tus widgets`);
      // Toques de 44px o más (AGENTS.md): flechas y filas del editor.
      for (const name of ["Subir Avance de la deuda", "Bajar Avance de la deuda"]) {
        const box = await panel.getByRole("button", { name }).boundingBox();
        assert.ok(box.width >= 44 && box.height >= 44, `${tag}: ${name} mide ${box.width}×${box.height}`);
      }
      await panel.getByRole("button", { name: "Subir Avance de la deuda" }).click();
      const despues = await ordenEditor(page);
      assert.equal(despues.indexOf("Avance de la deuda"), i - 1, `${tag}: ↑ lo sube un lugar`);

      // Se guarda en este aparato.
      const saved = JSON.parse(await page.evaluate((k) => localStorage.getItem(k), widgetsKey));
      assert.deepEqual(saved.added, ["deuda"]);
      assert.ok(saved.order.length > 0);
      await page.screenshot({ path: `qa-screenshots/hoy-widgets-${tag}.png`, fullPage: true });
      // Se recarga desde arriba: si no, el panel vuelve al punto guardado hasta
      // 120 ms después (scrollRecarga.js) y el mouse presionaba fuera de la tarjeta.
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await page.reload();
      await page.locator(".s-widget-catalogo.s-widget-deuda").waitFor();
      await page.evaluate(() => new Promise((listo) => requestAnimationFrame(() => requestAnimationFrame(listo))));

      // Ordenar en pantalla: Quitar deja Deshacer, y Deshacer la trae de vuelta.
      if (width >= 700) {
        // Mantener presionada la tarjeta entra al modo de ordenar.
        // La tarjeta queda abajo de la primera pantalla: el mouse solo llega a lo que se ve.
        const valor = page.locator(".s-widget-catalogo.s-widget-deuda .s-cat-value");
        await valor.scrollIntoViewIfNeeded();
        const box = await valor.boundingBox();
        const enTarjeta = await page.evaluate(({ x, y, width, height }) => Boolean(document.elementFromPoint(x + width / 2, y + height / 2)?.closest(".s-widget-deuda")), box);
        assert.ok(enTarjeta, `${tag}: el mouse no queda sobre la tarjeta: ${JSON.stringify(box)}`);
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.waitForTimeout(800);
        await page.mouse.up();
      } else {
        await page.getByRole("button", { name: "Ordenar en pantalla" }).click();
      }
      const ordenando = page.getByRole("region", { name: "Ordenando Hoy" });
      await ordenando.waitFor();
      await page.getByRole("button", { name: "Quitar Avance de la deuda de Hoy" }).click();
      assert.equal(await page.locator(".s-widget-catalogo.s-widget-deuda").count(), 0, `${tag}: Quitar la saca de Hoy`);
      await page.locator(".s-widgets-undo").getByRole("button", { name: "Deshacer" }).click();
      await page.locator(".s-widget-catalogo.s-widget-deuda").waitFor();
      // ↓ en pantalla la baja un lugar entre lo que se ve.
      const enPantalla = () => page.locator(".s-arreglo").evaluateAll((nodes) => nodes.map((node) => node.dataset.hoyWidget));
      const antesBajar = await enPantalla();
      const iDeuda = antesBajar.indexOf("deuda");
      assert.ok(iDeuda >= 0 && iDeuda < antesBajar.length - 1, `${tag}: la deuda sale en el modo de ordenar`);
      await page.getByRole("button", { name: "Bajar Avance de la deuda" }).click();
      assert.equal((await enPantalla()).indexOf("deuda"), iDeuda + 1, `${tag}: ↓ en pantalla la baja`);
      await ordenando.getByRole("button", { name: "Listo" }).click();
      assert.equal(await page.locator(".s-arreglo").count(), 0, `${tag}: Listo sale del modo de ordenar`);

      // Volver al diseño de siempre.
      await page.locator(".s-widgets-toggle").click();
      await page.getByRole("button", { name: "Volver al diseño de siempre" }).click();
      assert.equal(await page.locator(".s-widget-catalogo").count(), 0, `${tag}: restablecer quita el catálogo`);
      const limpio = JSON.parse(await page.evaluate((k) => localStorage.getItem(k), widgetsKey));
      assert.deepEqual(limpio, { hidden: [], added: [], order: [] });

      assert.deepEqual(errores, [], `${tag}: errores de la página`);
      await context.close();
      console.log(`ok  editar widgets de Hoy (${tag})`);
    }
  }
  // L2-4: lo gastado sin categoría se dice aparte en los topes, con «Asignar».
  for (const daily of ["actual", "v3"]) for (const width of [320, 390]) for (const conTopes of [true, false]) {
    const tag = `sin categoría ${daily} ${width} ${conTopes ? "con topes" : "sin topes"}`;
    const raw = initialData();
    const mes = raw.months.find((row) => row.kind === "plan") || raw.months[0];
    const hoy = `${mes.year}-${String(mes.month).padStart(2, "0")}-15`;
    raw.transactions.push({ monthLabel: mes.label, week: 3, section: "variable", name: null, notes: "Taxi QA", date: hoy, amount: 20, sortOrder: 1 });
    const m = seedToModel(raw);
    m.categories = [{ id: 901, name: "Comida QA", group: "variable", sortOrder: 1 }];
    m.budgetLines = conTopes ? [{ id: 801, group: "variable", name: "Comida QA", monthlyAmount: 200, sortOrder: 1 }] : [];
    m.settings.topes = conTopes ? [{ categoria: "Comida QA", seccion: "variable", dia: 30, semana: 90 }] : null;
    const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    const page = await context.newPage();
    const errores = [];
    page.on("pageerror", (error) => errores.push(String(error)));
    await page.clock.setFixedTime(new Date(`${hoy}T12:00:00`));
    await page.addInitScript(({ key, m, daily }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(m));
      localStorage.setItem("panel-financiero-layout-version", daily);
      localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily, full: "actual" }));
    }, { key, m, daily });
    await page.goto(url);
    const lineas = page.locator(".s-topes-sin");
    await lineas.first().waitFor();
    const texto = conTopes ? "$20 sin categoría · excluido de topes" : "$20 sin categoría este mes · excluido de topes";
    assert.deepEqual(await lineas.locator("span").allInnerTexts(), Array(conTopes ? 3 : 1).fill(texto), tag);
    assert.ok(await lineas.locator("a").evaluateAll((all) => all.every((a) => a.getBoundingClientRect().height >= 44)), `${tag}: Asignar táctil`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${tag}: no se sale`);
    if (!conTopes) {
      const tarjeta=page.locator(".s-topes-vacios");
      assert.equal(await tarjeta.locator(":scope > .s-muted").innerText(),"Sin topes: día, semana y mes.");
      assert.equal(await tarjeta.getByRole("link",{name:"Poner topes →"}).getAttribute("href"),"#/plan/presupuesto");
      assert.equal(await tarjeta.getByRole("link",{name:"Asignar →"}).getAttribute("href"),"#/plan/pendientes");
      const bytes=await page.evaluate(k=>localStorage.getItem(k),key);
      await page.evaluate(()=>document.documentElement.style.fontSize="200%");
      await page.evaluate(()=>document.fonts.ready);
      await tarjeta.scrollIntoViewIfNeeded();
      const geom=await tarjeta.evaluate(e=>({overflow:document.documentElement.scrollWidth-innerWidth,links:[...e.querySelectorAll("a")].map(a=>{const r=a.getBoundingClientRect();return [r.width,r.height];}),texts:[e.querySelector(":scope > .s-muted"),e.querySelector(".s-topes-sin span")].map(t=>t.scrollWidth-t.clientWidth)}));
      assert.ok(geom.overflow<=1&&geom.links.every(([w,h])=>w>=44&&h>=44)&&geom.texts.every(n=>n<=1),JSON.stringify(geom));
      assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),bytes,"presentation must not write the financial book");
    }
    if (conTopes) {
      const tarjeta = page.locator("section[aria-labelledby='s-topes-dia']");
      await tarjeta.getByText("Quedan $30", { exact: true }).first().waitFor();
      await tarjeta.screenshot({ path: `qa-screenshots/73-topes-${daily}-${width}.png` });
      await tarjeta.getByRole("link", { name: "Asignar →" }).tap();
      await page.locator(".s-pending select").first().selectOption("Comida QA");
      await page.getByText("Asignado a Comida QA", { exact: false }).waitFor();
      await page.goto(url);
      await tarjeta.getByText("Quedan $10", { exact: true }).first().waitFor();
      assert.equal(await lineas.count(), 0, `${tag}: asignado, la línea se va y el tope baja`);
    }
    assert.deepEqual(errores, [], tag);
    await context.close();
    console.log(`ok  ${tag}`);
  }
  // The displayed summary must tie the existing engine's numeric evidence,
  // not turn legacy numeric-looking text into real money.
  for(const [daily,width] of [["v3",320],["actual",390],["v3",430]]){
    const date=new Date("2026-12-24T12:00:00"),fixture=seedToModel(initialData(date));
    fixture.months=[{id:1,year:2026,month:12,label:"Dic 2026",kind:"plan",sortOrder:1}];
    fixture.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1}];
    const row=(id,section,amount,name)=>({id,monthId:1,week:4,section,amount,name,date:"2026-12-24",accountId:1,sortOrder:id});
    fixture.txns=[row(1,"variable",5.02,"Real QA"),row(2,"variable","120","Texto QA"),row(3,"fijo","80.01","Renta QA"),row(4,"ingreso","1000","Cheque QA"),row(5,"variable",0.01,"Centavo QA"),row(6,"variable",1.005,"Legado QA")];
    fixture.budgetLines=[{id:1,group:"fijo",name:"Renta QA",monthlyAmount:80.01,sortOrder:1}];
    const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
    try{
      await cx.route("**/*",r=>r.request().url().startsWith(url.split("#")[0])?r.continue():r.abort());
      const p=await cx.newPage();await p.clock.setFixedTime(date);p.setDefaultTimeout(5000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
      await p.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{fixture,key,daily});
      await p.goto(url);
      const summary=p.locator(".s-hoy-moves-total");await summary.getByText("6 movimientos · salieron $6.03",{exact:true}).or(summary.filter({hasText:"6 movimientos · salieron $6.03"})).waitFor();
      assert.equal(await summary.innerText(),"6 movimientos · salieron $6.03");
      await p.getByText("3 importes por confirmar no suman en estos totales.",{exact:true}).waitFor();
      await p.getByText("1 importe legado requiere revisión. Total provisional.",{exact:true}).waitFor();
      if(daily==="v3"){const kpis=p.locator(".s-v3-move-kpis");assert.match(await kpis.innerText(),/Entradas\s*\$0/);assert.match(await kpis.innerText(),/Salidas\s*\$6\.03/);}
      assert.equal((await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key)).txns.find(t=>t.id===2).amount,"120","no reescribir legado");
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
      console.log("PASS resumen diario no convierte texto legado en dinero",width,daily);
    }finally{await cx.close();}
  }
  // Topes are actionable only if every displayed cent uses the ledger's rules.
  for(const [daily,width] of [["actual",320],["v3",390],["actual",430]]){
    const date=new Date("2026-12-24T12:00:00"),fixture=seedToModel(initialData(date));
    const month=fixture.months[0].id;
    fixture.settings.topes=[{categoria:"Comida QA",seccion:"variable",dia:10,semana:30}];
    fixture.budgetLines=[{id:1,group:"variable",name:"Comida QA",monthlyAmount:50,sortOrder:1}];
    const row=(id,name,amount,extra={})=>({id,monthId:month,week:4,section:"variable",name,amount,date:"2026-12-24",sortOrder:id,...extra});
    fixture.txns=[row(1,"Comida QA",5.03),row(2,"Comida QA",.005),row(3,"Comida QA",.005),
      row(4,"Comida QA","80.01"),row(5,"Comida QA",25.02,{transfer_group_id:4}),
      row(6,null,.005),row(7,null,.005),row(8,null,"9.99"),row(9,null,15.02,{transfer_group_id:2})];
    const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
    try{
      await cx.route("**/*",r=>r.request().url().startsWith(url.split("#")[0])?r.continue():r.abort());
      const p=await cx.newPage();await p.clock.setFixedTime(date);p.setDefaultTimeout(5000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
      await p.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{fixture,key,daily});
      await p.goto(url);
      const day=p.locator("section[aria-labelledby='s-topes-dia']"),week=p.locator("section[aria-labelledby='s-topes-semana']");
      await day.waitFor();assert.match(await day.innerText(),/Margen conocido \$4\.95/);
      await week.waitFor();assert.match(await week.innerText(),/Margen conocido \$24\.95/);
      for(const card of [day,week]){
        assert.match(await card.innerText(),/Total provisional · hay movimientos por confirmar/);
        assert.match(await card.innerText(),/Registrado \$5\.05/);
        assert.equal(await card.locator('[role="img"]').count(),0);
      }
      for(const card of [day,week])assert.match(await card.locator(".s-topes-sin").innerText(),/\$0\.02 sin categoría/);
      const stored=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns,key);
      assert.equal(stored.find(t=>t.id===4).amount,"80.01");
      assert.equal(stored.length,9);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
      console.log("PASS topes día/semana y sin categoría exactos",width,daily);
    }finally{await cx.close();}
  }

  // Dated allowance remains exact, but unresolved same-category spending
  // cannot be presented as a guaranteed amount left. Cross-year future
  // commitments remain separate from today's uncertainty.
  for(const [daily,width] of [["actual",320],["v3",390],["actual",430]]){
    const date=new Date("2026-12-31T12:00:00"),fixture=seedToModel(initialData(date));
    const dec=fixture.months.find(m=>m.year===2026&&m.month===12).id,jan=fixture.months.find(m=>m.year===2027&&m.month===1).id;
    fixture.settings.topes=[{categoria:"Comida QA",seccion:"variable",dia:30,semana:100},{categoria:"Gas QA",seccion:"variable",dia:20,semana:50}];
    fixture.budgetLines=[{id:1,group:"variable",name:"Comida QA",monthlyAmount:100,sortOrder:1},{id:2,group:"variable",name:"Gas QA",monthlyAmount:50,sortOrder:2}];
    fixture.txns=[
     {id:101,monthId:dec,week:4,section:"variable",name:"Comida QA",amount:1.01,date:"2026-12-31",sortOrder:1},
     {id:102,monthId:dec,week:4,section:"variable",name:"Comida QA",amount:90,date:"2026-12-32",sortOrder:2},
     {id:103,monthId:dec,week:4,section:"variable",name:"Gas QA",amount:2.02,date:"2026-12-31",sortOrder:3},
     {id:104,monthId:jan,week:1,section:"variable",name:"Gas QA",amount:5.05,date:"2027-01-01",sortOrder:4}
    ];
    const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
    try{
     await cx.route("**/*",r=>r.request().url().startsWith(url.split("#")[0])?r.continue():r.abort());
     const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(date);p.setDefaultTimeout(5000);
     await p.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{fixture,key,daily});
     await p.goto(url);const day=p.locator("section[aria-labelledby='s-topes-dia']"),week=p.locator("section[aria-labelledby='s-topes-semana']");await day.waitFor();await week.waitFor();
     const before=await p.evaluate(k=>localStorage.getItem(k),key);
     for(const card of [day,week]){
      const comida=card.locator("li").filter({hasText:"Comida QA"}),gas=card.locator("li").filter({hasText:"Gas QA"});
      assert.match(await card.innerText(),/Total provisional · hay movimientos por confirmar/);
      assert.match(await comida.innerText(),/Registrado \$1\.01[\s\S]*Movimientos por confirmar/);
      assert.equal(await comida.locator('[role="img"]').count(),0);assert.equal(await gas.locator('[role="img"]').count(),1);
     }
     assert.match(await week.locator("li").filter({hasText:"Gas QA"}).innerText(),/Quedan \$42\.93[\s\S]*Incluye \$5\.05 con fecha futura/);
     assert.match(await day.locator("li").filter({hasText:"Gas QA"}).innerText(),/Quedan \$17\.98/);
     assert.doesNotMatch(await day.innerText(),/fecha futura/);

     const monthly=p.locator("section[aria-labelledby='s-topes-mes']");await monthly.waitFor();
     assert.equal(await day.locator("[data-period-start]").innerText(),"31 dic 2026");
     assert.equal(await week.locator("[data-period-start]").innerText(),"28 dic 2026 – 3 ene 2027");
     assert.equal(await monthly.locator("[data-period-start]").innerText(),"1–31 dic 2026");
     assert.equal(await monthly.locator("[data-period-end]").getAttribute("data-period-end"),"2026-12-31");
     const mComida=monthly.locator("li").filter({hasText:"Comida QA"}),mGas=monthly.locator("li").filter({hasText:"Gas QA"});
     assert.match(await monthly.innerText(),/Margen por confirmar/);
     assert.match(await mComida.innerText(),/Registrado \$91\.01[\s\S]*Movimientos por confirmar/);
     assert.equal(await mComida.locator('[role="img"]').count(),0);
     assert.match(await mGas.innerText(),/Quedan \$47\.98/);
     assert.equal(await mGas.locator('[role="img"]').count(),1);
     if(width===390){await monthly.scrollIntoViewIfNeeded();await p.screenshot({path:"qa-screenshots/topes-month-evidence-390.png"});}

     assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
     const editLink=monthly.getByRole("link",{name:"Cambiar topes →",exact:true});
     assert.match(await editLink.getAttribute("href"),/#limites-categoria$/);
     await editLink.click();
     const target=p.locator("#limites-categoria");await target.waitFor();
     assert.equal(await target.locator("[data-budget-period]").innerText(),"1–31 dic 2026");
     await target.getByRole("button",{name:"Editar límites",exact:true}).click();
     assert.equal(Number(await target.getByLabel("Límite de Gas QA").inputValue()),50);
     await target.getByRole("button",{name:"Cancelar",exact:true}).click();
     assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before,"contextual editing does not write without saving");
     await p.goBack();await monthly.waitFor();
     assert.equal(await monthly.locator("[data-period-start]").innerText(),"1–31 dic 2026");
     if(width===390){
       // Explicitly select a different existing book month. Today's day/week
       // remain in December and the monthly card follows January exactly.
       await p.evaluate(({key,jan})=>{const model=JSON.parse(localStorage.getItem(key));model.settings.monthChoice=model.months.find(m=>m.id===jan).label;localStorage.setItem(key,JSON.stringify(model));},{key,jan});
       await p.reload();await monthly.waitFor();
       assert.equal(await monthly.locator("[data-period-start]").innerText(),"1–31 ene 2027");
       assert.equal(await day.locator("[data-period-start]").innerText(),"31 dic 2026");
       assert.equal(await week.locator("[data-period-start]").innerText(),"28 dic 2026 – 3 ene 2027");
       assert.match(await monthly.locator("li").filter({hasText:"Gas QA"}).innerText(),/Quedan \$44\.95/);
     }
     assert.deepEqual(errors,[]);
     console.log("PASS category caps exact and provisional scoped cross-year",width,daily);
    }finally{await cx.close();}
  }
} finally {
  await browser.close();
}
