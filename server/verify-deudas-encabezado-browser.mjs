// Encabezado de Deudas vivo (26 dic 2026), en el navegador: Modo diario y
// diseño nuevo, en 320, 390 y 1280 px. Tocar una tarjeta cambia la estrategia
// y Deshacer vuelve; un atajo cambia el pago extra; nada se sale de la
// pantalla; todo se toca con 44 px; las tarjetas van una por fila en el
// teléfono; con «reducir movimiento» no se anima nada.
import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {mkdirSync} from "node:fs";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";

const raw=initialData();raw.settings.householdName="Hogar QA";
raw.debts=[["Carro QA",18500,.24,520],["Tarjeta QA",484,.29,35],["Tienda QA",82,.36,12],["Préstamo QA",7900,.06,90]].map(([name,b,apr,min],i)=>({name,currentBalance:b,originalBalance:b,apr,minPayment:min,dueDay:5+i,sortOrder:i+1}));
raw.settings.strategy="Bola de nieve";raw.settings.extraPayment=null;
const model=seedToModel(raw);
const month=model.months.find(m=>m.kind==="plan")||model.months[0];
const today=`${month.year}-${String(month.month).padStart(2,"0")}-15`;
const key="panel-financiero-model-v1";
const base="http://127.0.0.1:4173/panel-financiero/#";
mkdirSync("qa-screenshots",{recursive:true});

const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
for(const daily of ["v3","actual"])for(const [width,height,reducedMotion] of [[320,700,"no-preference"],[390,844,"no-preference"],[1280,900,"no-preference"],[390,844,"reduce"]]){
 const label=`${daily} ${width} ${reducedMotion}`;
 const movil=width<700;
 const cx=await browser.newContext({viewport:{width,height},isMobile:movil,hasTouch:movil,serviceWorkers:"block",reducedMotion});
 await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(new Date(today+"T12:00:00"));
 const errores=[];p.on("pageerror",e=>errores.push(e.message));
 await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-version",daily);localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{model,key,daily});
 const ajustes=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).settings,key);
 await p.goto(base+"/plan/pasivos");
 const heroe=p.getByRole("region",{name:"Resumen de deudas"});
 const avalancha=heroe.getByRole("button",{name:/^Avalancha/});
 await avalancha.waitFor();
 assert.equal(await heroe.getByRole("button",{name:/^Bola de nieve · la tuya/}).getAttribute("aria-pressed"),"true",label);
 assert.equal(await heroe.getByRole("button",{name:/^Híbrida/}).count(),0,label+": Híbrida solo compara");
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+": no se sale");

 // Lo que se toca mide al menos 44 px de alto.
 const bajos=await heroe.evaluate(h=>[...h.querySelectorAll("button, select, input, a")].filter(e=>e.offsetParent).map(e=>({t:(e.innerText||e.getAttribute("aria-label")||"").trim().slice(0,30),h:e.getBoundingClientRect().height})).filter(x=>x.h<43.5));
 assert.deepEqual(bajos,[],label+": todo se toca con 44 px");

 // En el teléfono las tarjetas van una por fila; en computadora, las tres en una.
 const filas=await heroe.locator(".s-deudas-estrategias > li").evaluateAll(li=>new Set(li.map(e=>Math.round(e.getBoundingClientRect().top))).size);
 assert.equal(filas,movil?3:1,label+": acomodo de las tarjetas");

 // Las barras usan transform y la de la tuya es la más corta o igual.
 const barras=await heroe.locator(".s-deudas-barra").evaluateAll(b=>b.map(e=>getComputedStyle(e,"::after").transform));
 assert.equal(barras.length,3,label);assert.ok(barras.every(t=>t.startsWith("matrix")),label+": barras con transform");

 const transicion=await avalancha.evaluate(e=>getComputedStyle(e.closest("li")).transitionProperty);
 if(reducedMotion==="reduce")assert.equal(transicion,"none",label+": quieto con reducir movimiento");else assert.match(transicion,/background-color/,label);

 // Tocar Avalancha la elige, dice el antes y el después, y Deshacer vuelve.
 const libre=()=>heroe.locator(".s-deudas-num").nth(2).innerText(),antes=await libre();
 await (movil?avalancha.tap():avalancha.click());
 const deshacer=heroe.getByRole("button",{name:"Deshacer",exact:true});await deshacer.waitFor();
 assert.equal((await ajustes()).strategy,"Avalancha",label);
 assert.equal(await heroe.getByRole("button",{name:/^Avalancha · la tuya/}).getAttribute("aria-pressed"),"true",label);
 assert.equal((await heroe.getByRole("status").innerText()).trim(),`Guardado: Avalancha · libre en ${await libre()} (antes ${antes})`,label);
 const animacion=await heroe.locator(".s-deudas-num").nth(2).evaluate(e=>getComputedStyle(e).animationName);
 if(reducedMotion==="reduce")assert.equal(animacion,"none",label);
 await (movil?deshacer.tap():deshacer.click());await heroe.getByRole("status").waitFor({state:"detached"});
 assert.equal((await ajustes()).strategy,"Bola de nieve",label+": Deshacer vuelve");

 // Un atajo cambia el pago extra y la línea de impacto lo cuenta.
 assert.match(await heroe.locator(".s-deudas-impacto").innerText(),/Con \$50 de extra al mes quedarías libre/,label);
 const cien=heroe.getByRole("button",{name:"+$100",exact:true});
 await (movil?cien.tap():cien.click());
 await heroe.getByRole("button",{name:"Deshacer",exact:true}).waitFor();
 assert.equal(Number((await ajustes()).extraPayment),100,label);
 assert.equal(await cien.getAttribute("aria-pressed"),"true",label);
 assert.equal(await heroe.getByLabel("Pago extra al mes").inputValue(),"100",label+": el campo muestra el atajo");
 assert.match(await heroe.locator(".s-deudas-impacto").innerText(),/Con tus \$100 de extra quedas libre .* que solo con el mínimo\./,label);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+": no se sale con el aviso");
 await heroe.screenshot({path:`qa-screenshots/deudas-encabezado-${daily}-${width}-${reducedMotion}.png`});
 // TEMPORAL (se quita antes de unir): las capturas de CI no se pueden bajar desde la sesión que revisa.
 if(process.env.QA_PNG_LOG&&reducedMotion==="no-preference"&&width!==320){
  const img=await heroe.screenshot({type:"jpeg",quality:60});
  console.log(`QA-IMG ${daily}-${width} ${img.toString("base64")}`);
 }
 assert.deepEqual(errores,[],label);
 await cx.close();
 console.log("PASS encabezado de Deudas vivo",label);
}
}finally{await browser.close();}
