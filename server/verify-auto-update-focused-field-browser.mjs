/**
 * Actualización automática con la hoja «Gasto rápido» abierta.
 *
 * Premisa nueva (26 dic 2026): la ruta #/hoy/anotar ya no pinta un
 * formulario en línea; abre la hoja modal sobre Hoy, con el foco en el
 * monto. La protección que esta suite fija es la misma de antes, sobre
 * la superficie que ahora existe:
 *  - Con la hoja abierta (role="dialog" aria-modal) la actualización
 *    detectada ESPERA: no recarga y ni siquiera muestra el aviso con el
 *    botón «Actualizar» — la hoja queda completamente despejada.
 *  - Los datos no se tocan mientras espera.
 *  - Al cerrar la hoja (botón «Cerrar» o Escape) la actualización
 *    pendiente procede sola, con UNA sola recarga, y no se repite para
 *    la misma versión.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const b = await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const real = process.env.UPDATE_TEST_ORIGIN || "http://127.0.0.1:4173";
const fake = "http://pfinance-test.invalid:4173", path="/panel-financiero/", key="panel-financiero-model-v1";
try {
  for (const [width,height,closeVia] of [[390,844,"cerrar"],[390,844,"escape"],[1440,900,"cerrar"]]) {
    const cx=await b.newContext({viewport:{width,height},serviceWorkers:"block",reducedMotion:"reduce"});
    const p=await cx.newPage(); p.setDefaultTimeout(10000);
    const html=await (await p.request.get(real+path)).text(), newHtml=html.replace(/assets\/index-([^".]+)\.js/,"assets/index-NEW$1.js");
    assert.notEqual(html,newHtml);
    let checks=0,navigations=0;
    await cx.route("**/*",async r=>{
      const u=new URL(r.request().url());if(u.origin!==fake)return r.abort();
      if(u.pathname===path&&r.request().resourceType()==="fetch"){checks++;return r.fulfill({status:200,contentType:"text/html",body:newHtml});}
      if(u.pathname===path&&r.request().isNavigationRequest())navigations++;
      const response=await r.fetch({url:real+u.pathname+u.search,headers:{...r.request().headers(),host:new URL(real).host}});
      return r.fulfill({response});
    });
    const model=seedToModel(initialData());
    await p.addInitScript(({key,model})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));}},{key,model});
    await p.clock.install({time:new Date("2026-12-24T12:00:00-05:00")});
    await p.goto(fake+path+"#/hoy/anotar");
    const dialog=p.getByRole("dialog",{name:"Gasto rápido"});
    await dialog.waitFor();
    assert.equal(await dialog.getAttribute("aria-modal"),"true","La ruta abre la hoja modal");
    const amount=dialog.locator("#s-quick-amount");
    await amount.waitFor();
    assert.ok(await amount.evaluate(n=>document.activeElement===n),"El foco arranca en el monto de la hoja");
    const before=await p.evaluate(k=>localStorage.getItem(k),key);
    for(let i=0;i<50&&checks===0;i++)await p.clock.runFor(100);
    assert.ok(checks>0,"Se comprobó la versión publicada");
    await p.clock.runFor(130000);
    assert.equal(navigations,1,"No recarga con la hoja abierta");
    assert.equal(await dialog.count(),1,"La hoja sigue abierta mientras la actualización espera");
    assert.equal(await p.getByRole("button",{name:"Actualizar",exact:true}).count(),0,"Ni siquiera se ofrece el botón: la hoja queda despejada");
    assert.ok(await amount.evaluate(n=>document.activeElement===n||n.closest('[role="dialog"]').contains(document.activeElement)),"El foco sigue dentro de la hoja");
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before,"Sin escrituras mientras espera");
    if(closeVia==="escape"){
      // Latido de teclado: con el reloj congelado, el primer evento real
      // tras montar la hoja puede perderse contra el montaje (la app sí
      // escucha el Escape; lo prueba la suite de Gasto rápido). Un Tab
      // que mueve el foco dentro de la hoja sincroniza antes del Escape.
      let latido=false;
      for(let i=0;i<5&&!latido;i++){
        await p.keyboard.press("Tab");
        latido=await p.evaluate(()=>{const a=document.activeElement;return Boolean(a&&a.id!=="s-quick-amount"&&a.closest('[role="dialog"]'));}).catch(()=>false);
        if(!latido)await p.waitForTimeout(300);
      }
      assert.ok(latido,"Latido: Tab mueve el foco dentro de la hoja antes del Escape");
      await p.keyboard.press("Escape");
    } else {
      await dialog.getByRole("button",{name:"Cerrar",exact:true}).click();
    }
    await dialog.waitFor({state:"detached"});
    assert.equal(new URL(p.url()).hash,"#/hoy","Al cerrar, la ruta vuelve a Hoy");
    for(let i=0;i<50&&navigations<2;i++)await p.clock.runFor(100);
    assert.equal(navigations,2,"Al cerrar la hoja, la actualización pendiente procede una sola vez");
    await p.waitForLoadState("load");
    await p.locator(".simple").first().waitFor();
    await p.clock.runFor(5000);
    assert.equal(navigations,2,"No repite actualización de misma versión");
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before,"Datos intactos");
    assert.equal(new URL(p.url()).hash,"#/hoy");
    assert.equal(await p.getByRole("dialog").count(),0,"Tras la recarga no se reabre ninguna hoja");
    console.log("PASS update waits for sheet",width,closeVia);
    await cx.unrouteAll({behavior:"wait"});await cx.close();
  }
} finally {await b.close();}
