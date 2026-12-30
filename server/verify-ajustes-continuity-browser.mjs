import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import {initialData} from "./initial.js";
import {seedToModel,migrateModel} from "../src/clientStore.js";
import {cerrarMeses} from "../src/patrimonioMensual.js";
const root=process.env.AJUSTES_TEST_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",today=new Date("2026-12-24T12:00:00-05:00"),model=cerrarMeses(migrateModel(seedToModel(initialData(today))),today);
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {
 for(const [width,height,daily,full,path] of [[320,568,"v3","actual","/herramientas/ajustes"],[390,844,"actual","actual","/herramientas/ajustes"],[430,932,"v3","patrimonial","/ajustes"],[1280,900,"v3","actual","/ajustes"]]) {
  const cx=await b.newContext({viewport:{width,height},hasTouch:width<760,isMobile:width<760,serviceWorkers:"block",reducedMotion:"no-preference",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(8000);
  await p.addInitScript(({key,model,daily,full})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));const orig=Element.prototype.scrollIntoView;window.__settingsScroll=[];Element.prototype.scrollIntoView=function(opts){if(this.closest(".ajustes-tower"))window.__settingsScroll.push({id:this.id,opts});return orig.call(this,opts);};},{key,model,daily,full});
  await p.goto(root+"#"+path+"#ajustes-datos");
  await p.locator("#ajustes-datos:focus").waitFor();
  const first=await p.evaluate(()=>window.__settingsScroll.filter(x=>x.id==="ajustes-datos"));
  console.log("direct anchor",width,path,JSON.stringify(first));
  assert.equal(first.length,1,"Ajustes debe tener un solo desplazamiento al ancla de la Guía");
  assert.equal(first[0].opts.behavior,"instant");
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  // Start at index and select appearance via the real control. A keyboard
  // user should continue from the visible section, not the offscreen button.
  await p.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
  const index=p.getByRole("navigation",{name:"Secciones de Ajustes"});
  const appearance=index.getByRole("button",{name:"Apariencia",exact:true});
  if(width<760)await appearance.tap();else await appearance.click();
  const target=p.locator("#ajustes-apariencia h2");
  assert.ok(await target.evaluate(e=>document.activeElement===e),"El índice enfoca el destino visible");
  const geometry=await target.evaluate(e=>({top:e.getBoundingClientRect().top,bottom:e.getBoundingClientRect().bottom,viewport:innerHeight,header:document.querySelector(".s-top,.shell-top")?.getBoundingClientRect().bottom||0}));
  assert.ok(geometry.top>=geometry.header-2&&geometry.bottom<geometry.viewport-50,JSON.stringify(geometry));
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  console.log("PASS settings anchor and index focus",width,daily,full,geometry);
  const cierre=index.getByRole("button",{name:"Horario de cierre",exact:true});
  await cierre.click();
  const tarjeta=p.getByRole("region",{name:"Horario del aviso de cierre"});
  assert.ok(await tarjeta.getByRole("heading").evaluate(e=>document.activeElement===e));
  const dias=["Lunes","Martes","Miércoles","Jueves","Viernes","Sábado","Domingo"];
  const horas=tarjeta.getByRole("combobox");
  assert.equal(await horas.count(),7);
  for(const dia of dias)assert.equal(await tarjeta.getByLabel(dia,{exact:true}).inputValue(),"21");
  assert.match(await tarjeta.innerText(),/solo el aviso de cierre tiene permiso/);
  await tarjeta.getByLabel("Lunes",{exact:true}).focus();
  await p.keyboard.press("Tab");
  assert.ok(await tarjeta.getByLabel("Martes",{exact:true}).evaluate(e=>document.activeElement===e),"orden del teclado por días");
  await tarjeta.getByLabel("Lunes",{exact:true}).selectOption("7");
  await tarjeta.getByLabel("Martes",{exact:true}).selectOption("23");
  await tarjeta.getByLabel("Domingo",{exact:true}).selectOption("22");
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before,"editar sin guardar no modifica datos");
  await tarjeta.getByRole("button",{name:"Guardar horario",exact:true}).click();
  await tarjeta.getByText("Horario guardado en el panel.",{exact:true}).waitFor();
  const actual=JSON.parse(await p.evaluate(k=>localStorage.getItem(k),key));
  const esperado=JSON.parse(before);
  esperado.settings.cierrePorDia=[7,23,21,21,21,21,22];
  assert.deepEqual(actual,esperado,"solo cambia el horario en el modelo");
  await p.reload();
  assert.equal(await tarjeta.getByLabel("Martes",{exact:true}).inputValue(),"23","permanece al recargar");
  // Más no repite el editor: muestra lo guardado, incluso sin red, y vuelve
  // a la misma sección de Ajustes con foco y ancla.
  await p.goto(root+"#/mas");
  const avisos=p.getByRole("region",{name:"Notificaciones y widget"});
  const hora=avisos.getByRole("heading",{name:"Hora del aviso de cierre",exact:true});
  await hora.waitFor();
  assert.match(await hora.locator("..").innerText(),/Mar 11 PM/);
  assert.equal(await hora.locator("..").getByRole("combobox").count(),0);
  await avisos.getByRole("link",{name:"Cambiar horario en Ajustes",exact:false}).click();
  await p.locator("#ajustes-cierre:focus").waitFor();
  assert.equal(new URL(p.url()).hash,"#/herramientas/ajustes#ajustes-cierre");
  assert.equal(await tarjeta.getByLabel("Martes",{exact:true}).inputValue(),"23");
  await tarjeta.getByRole("button",{name:"Restaurar 9 PM",exact:true}).click();
  await tarjeta.getByText("Horario restaurado: 9 PM todos los días.",{exact:true}).waitFor();
  for(const dia of dias)assert.equal(await tarjeta.getByLabel(dia,{exact:true}).inputValue(),"21");
  assert.deepEqual(JSON.parse(await p.evaluate(k=>localStorage.getItem(k),key)),JSON.parse(before),"restaurar quita la preferencia sin alterar el hogar");
  const medidas=()=>tarjeta.locator("select,button").evaluateAll(es=>es.map(e=>{const r=e.getBoundingClientRect();return {alto:r.height,left:r.left,right:r.right,viewport:innerWidth};}));
  for(const m of await medidas())assert.ok(m.alto>=44&&m.left>=-1&&m.right<=m.viewport+1,JSON.stringify(m));
  if(width<760){
   await p.evaluate(()=>document.documentElement.style.fontSize="200%");
   for(const m of await medidas())assert.ok(m.alto>=44&&m.left>=-1&&m.right<=m.viewport+1,"horario al 200% "+JSON.stringify(m));
  }
  console.log("PASS cierre horario diario, teclado, persistencia y restauración",width,path);
  await cx.close();
 }
}finally{await b.close();}
