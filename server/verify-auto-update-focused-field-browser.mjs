import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const b = await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const real = process.env.UPDATE_TEST_ORIGIN || "http://127.0.0.1:4173";
const fake = "http://pfinance-test.invalid:4173", path="/panel-financiero/", key="panel-financiero-model-v1";
try {
  for (const [width,height,action] of [[390,844,"manual"],[1440,900,"blur"],[390,844,"modal"]]) {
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
    const field=p.locator("input:focus");await field.waitFor();
    assert.equal(await field.inputValue(),"");
    assert.equal(await p.getByRole("dialog").count(),0);
    const before=await p.evaluate(k=>localStorage.getItem(k),key);
    for(let i=0;i<50&&checks===0;i++)await p.clock.runFor(100);
    assert.ok(checks>0,"Se comprobó la versión publicada");
    await p.clock.runFor(130000);
    assert.equal(navigations,1,"No recarga con campo vacío activo");
    assert.equal(await p.locator("input:focus").count(),1,"Conserva el foco en Anotar");
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before,"Sin escrituras");
    const update=p.getByRole("button",{name:"Actualizar",exact:true});
    assert.ok(await update.isVisible(),"Tras 130s con foco vacío hay un aviso con acción manual");
    assert.ok(await p.getByRole("status").filter({has:update}).isVisible(),"Aviso accesible");
    if(action==="manual") await update.click();
    else if(action==="blur") await field.blur();
    else {
      await p.locator(".s-bottom-add").click();
      const dialog=p.getByRole("dialog");await dialog.waitFor();
      await update.waitFor({state:"hidden"});
      await p.clock.runFor(2000);
      assert.equal(navigations,1,"La hoja vacía sigue abierta sin que el aviso la cubra");
      assert.equal(await dialog.count(),1);
      await dialog.getByRole("button",{name:"Cerrar",exact:true}).click();
      await dialog.waitFor({state:"detached"});
      if(await p.locator("input:focus").count()) await p.locator("input:focus").blur();
    }
    for(let i=0;i<50&&navigations<2;i++)await p.clock.runFor(100);
    assert.equal(navigations,2,"La actualización procede una sola vez");
    await p.waitForLoadState("load");await p.locator(".s-narrow .s-quick input").first().waitFor();
    await p.clock.runFor(5000);
    assert.equal(navigations,2,"No repite actualización de misma versión");
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before,"Datos intactos");
    assert.equal(new URL(p.url()).hash,"#/hoy/anotar");
    console.log("PASS focused-field update",width,action);
    await cx.unrouteAll({behavior:"wait"});await cx.close();
  }
} finally {await b.close();}
