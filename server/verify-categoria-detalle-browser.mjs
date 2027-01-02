/**
 * Presupuesto › Límites › Ver detalle, en iPhone y en los dos diseños: abre una
 * categoría a la vez, cuadra con su «Gastaste», cabe a lo ancho y un gasto
 * editado ahí mismo cambia las cifras.
 */
import "./browserFailureAnnotation.mjs";
import { waitForHouseholdOpen } from "./browserWait.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

mkdirSync("qa-screenshots", { recursive: true });
const today = new Date("2026-12-24T12:00:00");
const raw = initialData(today);
raw.settings.householdName = "QA detalle";
raw.budget.push(
  { group: "variable", name: "Comida", monthlyAmount: 150, week: null, sortOrder: 1 },
  { group: "variable", name: "Gasolina", monthlyAmount: 100, week: null, sortOrder: 2 },
);
const model = seedToModel(raw);
const mes = (year, month) => {
  const existe = model.months.find((row) => row.year === year && row.month === month);
  if (existe) return existe.id;
  const id = Math.max(...model.months.map((row) => row.id)) + 1;
  model.months.push({ id, label: `Hist ${month}-${year}`, year, month, kind: "history", sortOrder: 100000 + year * 100 + month });
  return id;
};
const gastos = [
  [12, 3, 90, "Súper de la semana"], [12, 8, 45.5, "Cena con un nombre bastante largo para una fila de teléfono"], [12, 12, 20, null],
  [12, 15, 12, "Café"], [12, 18, 9, "Pan"], [12, 20, 4, "Agua"],
  [11, 5, 80, "Súper"], [11, 28, 60, "Cena"], [10, 5, 210, "Súper"], [9, 9, 130, "Súper"],
];
model.txns = gastos.map(([month, day, amount, notes], i) => ({
  id: i + 1, monthId: mes(2026, month), week: Math.min(4, Math.ceil(day / 7)), section: "variable", name: "Comida", notes, amount,
  date: `2026-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`, paid: 1, sortOrder: i + 1,
  accountId: null, transferGroupId: null, transferLeg: null, time: null, mood: null, method: null,
}));
const key = "panel-financiero-model-v1";
const base = "http://127.0.0.1:4173/panel-financiero/#";
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
try {
  for (const daily of ["actual", "v3"]) {
    const cx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, serviceWorkers: "block" });
    await cx.route("**/*", (r) => (r.request().url().startsWith("http://127.0.0.1:4173/") ? r.continue() : r.abort()));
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
    await p.goto(`${base}/plan/presupuesto`);

    const abrir = p.getByRole("button", { name: "Ver detalle de Comida" });
    await abrir.waitFor();
    assert.equal(await p.locator(".s-cat-detalle").count(), 0, "cerrado al entrar");
    assert.ok((await abrir.boundingBox()).height >= 44, "se toca con el dedo (44px)");
    assert.ok((await abrir.boundingBox()).width >= 44);
    assert.doesNotMatch(await abrir.innerText(), /Ver detalle|Ocultar detalle/, "la cifra y el nombre son el acceso");
    assert.equal(await abrir.locator(".pf-detail-chevron").count(),1);
    assert.match(await abrir.getAttribute("aria-description"), /Gastaste/);
    // A single contextual control must remain readable/tappable at enlarged text.
    await p.evaluate(()=>{document.documentElement.style.fontSize="200%";});
    for(const width of [320,390,430]){
      await p.setViewportSize({width,height:844});
      await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const box=await abrir.boundingBox();
      assert.ok(box.width>=44&&box.height>=44, "target at 200%, "+width);
      assert.ok(box.x>=0&&box.x+box.width<=width+1,"category header fits "+width);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"root stays narrow at 200%, "+width);
    }
    await p.evaluate(()=>{document.documentElement.style.fontSize="100%";});
    await p.setViewportSize({width:390,height:844});
    if(daily==="actual"&&process.env.CAPTURAS)await p.locator(".s-bars > li").filter({has:abrir}).screenshot({path:process.env.CAPTURAS+"/category-collapsed-390.png"});
    await abrir.focus();
    await abrir.press("Enter");
    const detalle = p.getByRole("region", { name: "Detalle de Comida" });
    await detalle.waitFor();
    let texto = await detalle.innerText();
    assert.match(texto, /\$100\.50 más que el mes pasado a esta fecha/);
    assert.match(texto, /Al 24 de diciembre llevas \$180\.50; al 24 de noviembre llevabas \$80\./);
    assert.match(texto, /Promedio de 3 meses anteriores: \$160\./);
    assert.match(texto, /Son 5 de 6\./);
    assert.equal(await detalle.locator(".s-cat-meses > li").count(), 6);
    assert.equal(await detalle.getByText("Sin datos").count(), 2);
    assert.equal(await detalle.locator(".s-cat-meses .s-bar > span").count(), 4, "un mes sin datos no pinta nada en su barra");
    // Octubre ($210) llena la barra; el promedio ($160) se marca al 76%.
    assert.equal(await detalle.locator(".s-cat-meses").evaluate((el) => el.style.getPropertyValue("--promedio")), "76%");
    assert.equal(await detalle.locator(".s-txn").count(), 5);
    assert.match(await p.locator(".s-bars > li").filter({ has: detalle }).innerText(), /Gastaste \$180\.50/, "misma cifra que la barra");
    for (const ancho of [320, 390]) {
      await p.setViewportSize({ width: ancho, height: 844 });
      // The resize settles before evaluating actual geometry; preserve the
      // exact no-overflow requirement and expose concrete offenders if red.
      await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const roto = await detalle.evaluate((el) => [...el.querySelectorAll(".s-pat-label, .s-cat-meses small, p, h3")]
        .filter((n) => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== "inline").map((n) => n.textContent));
      assert.deepEqual(roto, [], `nada se corta a ${ancho}px`);
      const montadas = await detalle.evaluate((el) => [...el.querySelectorAll(".s-cat-meses > li")].filter((li) => {
        const [a, b, c] = [...li.children].map((n) => { const r = document.createRange(); r.selectNodeContents(n); return n.classList.contains("s-bar") ? n.getBoundingClientRect() : r.getBoundingClientRect(); });
        return a.right > b.left || b.right > c.left || b.width < 40;
      }).length);
      assert.equal(montadas, 0, `mes, barra y monto no se enciman a ${ancho}px`);
      const { anchos, partidos } = await detalle.evaluate((el) => ({
        anchos: [...new Set([...el.querySelectorAll(".s-cat-meses .s-bar")].map((n) => Math.round(n.getBoundingClientRect().width)))],
        partidos: [...el.querySelectorAll(".s-cat-meses .s-pat-label, .s-cat-meses small")].filter((n) => { const r = document.createRange(); r.selectNodeContents(n); return r.getClientRects().length > 1; }).map((n) => n.textContent),
      }));
      assert.equal(anchos.length, 1, `todas las barras miden lo mismo a ${ancho}px, o no se pueden comparar: ${anchos}`);
      assert.deepEqual(partidos, [], `ningún mes ni monto se parte en dos líneas a ${ancho}px`);
      const geometry=await p.evaluate(()=>{const root=document.documentElement;return {scroll:root.scrollWidth,client:root.clientWidth,viewport:innerWidth,offenders:[...document.querySelectorAll("body *")].map(el=>({el,r:el.getBoundingClientRect()})).filter(({r})=>r.width&&r.right>root.clientWidth+.5).slice(0,10).map(({el,r})=>({tag:el.tagName,className:String(el.className).slice(0,100),left:r.left,right:r.right}))};});
      if(geometry.scroll>geometry.client)await p.screenshot({path:`qa-screenshots/categoria-geometry-red-${ancho}.png`});
      assert.ok(geometry.scroll<=geometry.client,`sin desborde a ${ancho}px: ${JSON.stringify(geometry)}`);
    }
    // Alto de sobra: que las barras fijas de la app no tapen la captura.
    await p.setViewportSize({ width: 390, height: 2400 });
    await p.mouse.move(0, 0);
    await p.locator(".s-bars > li").filter({ has: detalle }).screenshot({ path: `qa-screenshots/categoria-detalle-${daily}.png` });

    // Editar el gasto ahí mismo cambia la barra y la comparación.
    await detalle.locator(".s-txn-row").first().click();
    const monto = detalle.getByRole("textbox", { name: "Monto" }).or(detalle.getByRole("spinbutton", { name: "Monto" })).first();
    await monto.fill("100");
    await monto.press("Enter");
    await detalle.getByText(/^\$110\.50 más que el mes pasado/).waitFor();

    // Una a la vez, y «Editar límites» lo esconde.
    await p.getByRole("button", { name: "Ver detalle de Gasolina" }).click();
    await p.getByRole("region", { name: "Detalle de Gasolina" }).waitFor();
    assert.equal(await p.locator(".s-cat-detalle").count(), 1);
    texto = await p.locator(".s-cat-detalle").innerText();
    assert.match(texto, /Igual que el mes pasado a esta fecha/);
    assert.match(texto, /Nada anotado en diciembre\./);
    await p.getByRole("button", { name: "Editar límites" }).click();
    assert.equal(await p.locator(".s-cat-detalle, .s-cat-toggle").count(), 0);
    assert.deepEqual(errors, []);
    await cx.close();
  }
  // Un Plan vacío y un Historial con el mismo mes civil no son el mismo
  // libro. Abrir el detalle no debe mostrar/editar un movimiento viejo.
  for(const [daily,width] of [["v3",320],["actual",390],["v3",430]]){
    const fixture=structuredClone(model);
    const month=fixture.months.find(m=>m.kind==="plan"&&m.year===2026&&m.month===12);
    const history={id:9999,label:"Hist Dic-2026",year:2026,month:12,kind:"history",sortOrder:9999};
    fixture.months.push(history);
    fixture.txns=fixture.txns.filter(t=>t.monthId!==month.id);
    fixture.txns.push({id:9999,monthId:history.id,week:1,section:"variable",name:"Comida",notes:"Solo historial QA",amount:75.01,date:"2026-12-03",sortOrder:1});
    const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
    try{
      await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
      const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(5000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
      await p.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{fixture,key,daily});
      await p.goto(base+"/plan/presupuesto");await waitForHouseholdOpen(p,key);
      const before=await p.evaluate(k=>localStorage.getItem(k),key);
      await p.getByRole("button",{name:"Ver detalle de Comida"}).click();
      const detail=p.getByRole("region",{name:"Detalle de Comida"});
      await detail.getByText("Nada anotado en diciembre.",{exact:true}).waitFor();
      assert.equal(await detail.locator("#mov-9999").count(),0);
      assert.equal(await detail.locator(".s-txn").count(),0);
      assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
      assert.deepEqual(errors,[]);
      console.log("PASS no sustituye libro activo vacío por historial",daily,width);
    }finally{await cx.close();}
  }
  // A legacy impossible date remains visible as a repairable record; it
  // must not be normalized into a different day merely by drawing a chip.
  for(const [daily,width] of [["v3",320],["actual",390],["v3",430]]){
    const fixture=structuredClone(model);const month=fixture.months.find(m=>m.kind==="plan"&&m.year===2026&&m.month===12);
    fixture.txns=[{id:9999,monthId:month.id,week:1,section:"variable",name:"Comida",notes:"Fecha por corregir QA",amount:25.03,date:"2026-12-00",accountId:null,sortOrder:1}];
    const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
    try{
      await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
      const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(5000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
      await p.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{fixture,key,daily});
      await p.goto(base+"/plan/presupuesto");await p.getByRole("button",{name:"Ver detalle de Comida"}).click();
      const row=p.locator("#mov-9999");await row.getByText("Fecha inválida",{exact:true}).waitFor();
      const before=await p.evaluate(k=>localStorage.getItem(k),key);
      await row.locator(".s-txn-row").click();
      const field=row.getByLabel("Fecha",{exact:true}),raw=row.getByText("Fecha registrada no válida: 2026-12-00",{exact:true});await raw.waitFor();
      assert.equal(await field.getAttribute("aria-describedby"),await raw.getAttribute("id"));
      assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
      await field.fill("2026-12-03");await field.press("Enter");
      await row.getByText("3 dic",{exact:true}).waitFor();await raw.waitFor({state:"detached"});
      const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
      assert.equal(after.txns[0].date,"2026-12-03");assert.equal(after.txns[0].amount,25.03);assert.equal(after.txns.length,1);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
      console.log("PASS fecha inválida visible, corrección explícita y centavos intactos",daily,width);
    }finally{await cx.close();}
  }

  // Comparison uses only observed cents, while the category bar retains the
  // recorded book. Missing date/amount and a wrong month block a false trend.
  for(const [daily,width] of [["v3",320],["actual",390],["v3",430]]){
    const fixture=structuredClone(model);
    const ids=Object.fromEntries(fixture.months.filter(m=>m.year===2026).map(m=>[m.month,m.id]));
    const rows=[
      [12,50.01,"2026-12-03"],[12,200,"2026-12-30"],[12,100,"2026-11-31"],
      [12,10,"2026-12-06-extra"],[12,7.005,"2026-12-07"],[12,null,"2026-12-08"],
      [11,50.01,"2026-11-03"],[11,200,"2027-01-05"],[10,50.01,"2026-10-03"]
    ];
    fixture.txns=rows.map(([month,amount,date],i)=>({id:i+1,monthId:ids[month],week:1,section:"variable",name:"Comida",amount,date,accountId:null,sortOrder:i+1}));
    const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
    try{
      await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
      const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(8000);
      const errors=[];p.on("pageerror",e=>errors.push(e.message));
      await p.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{fixture,key,daily});
      await p.goto(base+"/plan/presupuesto");await p.getByRole("button",{name:"Ver detalle de Comida"}).click();
      const detail=p.getByRole("region",{name:"Detalle de Comida"});await detail.getByText("Comparación por confirmar",{exact:true}).waitFor();
      const before=await p.evaluate(k=>localStorage.getItem(k),key);
      assert.match(await detail.locator(".s-cat-comparacion").innerText(),/Importes confirmados: al 24 de diciembre, \$50\.01; al 24 de noviembre, \$50\.01/);
      assert.match(await detail.innerText(),/1 mes excluido del promedio/);
      assert.match(await detail.innerText(),/Solo hay 1 mes anterior completo con gastos \(\$50\.01\)/);
      assert.ok(await detail.getByRole("link",{name:"Revisar movimientos →"}).evaluate(e=>e.getBoundingClientRect().height>=44));
      assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
      if(width===320){await p.evaluate(()=>document.documentElement.style.fontSize="200%");assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));await p.evaluate(()=>document.documentElement.style.fontSize="");}
      if(width===390){await detail.scrollIntoViewIfNeeded();await p.screenshot({path:"qa-screenshots/categoria-evidence-390.png"});}
      assert.deepEqual(errors,[]);console.log("PASS categoría: comparación parcial, promedio confirmado y libro intacto",daily,width);
    }finally{await cx.close();}
  }
  console.log("PASS detalle por categoría: dos diseños, 320 y 390px, edición en el sitio");
} finally {
  await browser.close();
}
