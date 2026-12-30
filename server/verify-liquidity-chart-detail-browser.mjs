/** Synthetic visual QA: scale clarity, bar/date geometry and comparable numbers. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",now=new Date("2026-12-24T12:00:00-05:00");
const model=seedToModel(initialData(now)),monthId=model.months.find(m=>m.year===2026&&m.month===12).id;
model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:5218.33,sortOrder:1}];
model.txns=[
 {id:1,monthId,date:"2026-12-26",section:"variable",week:4,name:"Pago QA",amount:6500.12,accountId:1},
 {id:2,monthId,date:"2026-12-29",section:"ingreso",week:4,name:"Ingreso QA",amount:9988.85,accountId:1},
 {id:3,monthId,date:"2026-12-31",section:"fijo",week:4,name:"Pago QA 2",amount:8428.2,accountId:1}
];
const darkTokens={primary:"#8BC9A8",background:"#111819",surface:"#1B2426",textPrimary:"#E8EFEC",positive:"#77D6A0",warning:"#F1C36A",negative:"#FF9C96",editable:"#253537"};
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {
 // Native selects do not expose a scrollWidth for clipped selected text.
 for(const [width,route,full,zoom] of [[320,"/mapa-financiero","patrimonial",100],[390,"/mapa-financiero","actual",100],[430,"/patrimonio/mapa-financiero","patrimonial",100],[320,"/mapa-financiero","actual",200],[390,"/patrimonio/mapa-financiero","patrimonial",200],[1280,"/mapa-financiero","actual",100]]){
  const cx=await browser.newContext({viewport:{width,height:844},isMobile:width<600,hasTouch:width<600,reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
  await cx.addInitScript(({key,model,full})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full}));},{key,model,full});
  const p=await cx.newPage();await p.clock.setFixedTime(now);await p.goto(base+"#"+route);
  await p.locator(".lt-panel").waitFor();await p.evaluate(zoom=>document.documentElement.style.fontSize=zoom+"%",zoom);await p.evaluate(()=>document.fonts.ready);
  const before=await p.evaluate(key=>localStorage.getItem(key),key);
  for(const name of ["Filtrar por cuenta","Cuenta de liquidez"]){
   const control=p.getByLabel(name,{exact:true});await control.waitFor();
   const sizes=await control.evaluate(s=>{const c=document.createElement("canvas").getContext("2d"),st=getComputedStyle(s);c.font=st.fontWeight+" "+st.fontSize+" "+st.fontFamily;return {label:s.options[s.selectedIndex].text,width:s.clientWidth,need:Math.ceil(c.measureText(s.options[s.selectedIndex].text).width+40)};});
   assert.ok(sizes.width>=sizes.need,`${width} ${route} texto ${zoom}: ${name} tiene que leerse entero ${JSON.stringify(sizes)}`);
   await control.selectOption("1");assert.equal(await control.inputValue(),"1");
   await control.selectOption("all");assert.equal(await control.inputValue(),"all");
  }
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  assert.equal(await p.evaluate(key=>localStorage.getItem(key),key),before);
  if(process.env.EVIDENCE_DIR){await p.locator(".fm-toolbar").screenshot({path:process.env.EVIDENCE_DIR+"/map-filters-"+width+"-"+zoom+".png"});await p.locator(".lt-controls").screenshot({path:process.env.EVIDENCE_DIR+"/liquidity-filters-"+width+"-"+zoom+".png"});}
  await cx.close();console.log("PASS readable account filters",width,route,zoom);
 }

 for(const [width,height,dpr,route,glass,dark,zoom] of [
  [390,844,3,"/patrimonio/mapa-financiero",true,false,100],
  [430,932,3,"/mapa-financiero",false,true,100],
  [1280,900,2,"/mapa-financiero",false,false,100],
  [390,844,3,"/patrimonio/mapa-financiero",true,false,200],
 ]){
  const c=await browser.newContext({viewport:{width,height},deviceScaleFactor:dpr,isMobile:width<760,hasTouch:width<760,reducedMotion:"reduce",colorScheme:dark?"dark":"light",serviceWorkers:"block",timezoneId:"America/New_York"});
  await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
  const p=await c.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(now);
  await p.addInitScript(({model,key,glass,dark,darkTokens})=>{
   if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));
   localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));
   if(glass)localStorage.setItem("panel-financiero-vidrio","on");
   if(dark)localStorage.setItem("panel-financiero-patrimonial-prefs-v1:panel-financiero-ui-prefs-v1",JSON.stringify({paletteId:"patrimonial",paletteTokens:darkTokens}));
  },{model,key,glass,dark,darkTokens});
  await p.goto(base+"#"+route);const panel=p.locator(".lt-panel");await panel.locator(".lt-chart").waitFor();
  await p.evaluate(zoom=>document.documentElement.style.fontSize=zoom+"%",zoom);
  await p.evaluate(()=>document.fonts.ready);
  if(glass)await p.locator("html[data-vidrio]").waitFor();
  const scale=panel.getByRole("group",{name:"Rango vertical del gráfico"});
  assert.match(await scale.innerText(),/Máximo de escala\s*\$8,707\.06/);
  assert.match(await scale.innerText(),/Mínimo de escala\s*-\$1,281\.79/);
  const reference=panel.locator('[data-payday-reference="2026-12-25"]');await reference.waitFor({state:"attached"});
  assert.match(await panel.locator(".lt-payday-legend").innerText(),/Fecha sugerida de Cheque.*no suma ingreso/);
  const marker=await panel.evaluate(el=>{const line=el.querySelector('[data-payday-reference]'),hit=el.querySelectorAll('.lt-hit')[1];return {x:line.x1.baseVal.value,center:hit.x.baseVal.value+hit.width.baseVal.value/2,pointer:getComputedStyle(line).pointerEvents};});
  assert.ok(Math.abs(marker.x-marker.center)<.01);assert.equal(marker.pointer,"none");
  assert.match(await panel.locator(".lt-kpis").innerText(),/Próximo ingreso\s*\$9,988\.85/);
  const geometry=await panel.evaluate(el=>{
   const chart=el.querySelector(".lt-chart"),axis=el.querySelector(".lt-chart-dates"),axisRect=axis.getBoundingClientRect(),hits=[...chart.querySelectorAll(".lt-hit")];
   const ticks=[...axis.querySelectorAll(".lt-date-tick")].map(n=>{
    const index=Number(n.dataset.tickIndex),hit=hits[index],x=hit.x.baseVal.value+hit.width.baseVal.value/2;
    const expected=new DOMPoint(x,0).matrixTransform(chart.getScreenCTM()).x;
    const r=n.getBoundingClientRect(),l=n.querySelector(".lt-date-label").getBoundingClientRect();
    return{index,position:getComputedStyle(n).position,error:Math.abs(r.x-expected),left:l.left,right:l.right,top:l.top,bottom:l.bottom};
   });
   const head=[...el.querySelector(".lt-day-labels").children].map(n=>({align:getComputedStyle(n).textAlign,right:n.getBoundingClientRect().right}));
   const rows=[...el.querySelectorAll(".lt-day-row")].slice(0,8).map(n=>[...n.children].slice(1,3).map(e=>{
    const range=document.createRange();range.selectNodeContents(e);const ink=range.getBoundingClientRect();
    return {text:e.textContent,right:ink.right,cellRight:e.getBoundingClientRect().right,align:getComputedStyle(e).textAlign,numeric:getComputedStyle(e).fontVariantNumeric,scroll:e.scrollWidth,width:e.clientWidth};
   }));
   const rgb=s=>(s.match(/[\d.]+/g)||[]).slice(0,3).map(Number);
   const light=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
   const contrast=(a,b)=>{const v=[light(a),light(b)].sort((x,y)=>y-x);return(v[0]+.05)/(v[1]+.05);};
   const bg=rgb(getComputedStyle(el.querySelector(".lt-chart-wrap")).backgroundColor);
   const fg=rgb(getComputedStyle(el.querySelector(".lt-chart-scale strong")).color);
   const labelContrasts=[...el.querySelectorAll(".lt-chart-scale small,.lt-date-label,.lt-payday-legend")].map(n=>contrast(rgb(getComputedStyle(n).color),bg));
   return {ticks,head,rows,axisLeft:axisRect.left,axisRight:axisRect.right,doc:document.documentElement.scrollWidth,dpr:devicePixelRatio,font:getComputedStyle(document.documentElement).fontSize,scaleContrast:contrast(fg,bg),labelContrasts,surface:bg};
  });
  assert.equal(geometry.dpr,dpr);assert.ok(geometry.doc<=width+2,JSON.stringify(geometry));
  assert.ok(geometry.scaleContrast>=4.5&&geometry.labelContrasts.every(n=>n>=4.5),JSON.stringify(geometry));
  if(dark)assert.ok(geometry.surface.every(n=>n<80),"dark custom palette actually applied");
  assert.equal(geometry.head[1].align,"right");assert.equal(geometry.head[2].align,"right");
  assert.equal(geometry.ticks.length,4);
  for(const tick of geometry.ticks){
   assert.ok(tick.left>=geometry.axisLeft-1&&tick.right<=geometry.axisRight+1,JSON.stringify(tick));
   if(zoom===100){assert.equal(tick.position,"absolute");assert.ok(tick.error<1.1,JSON.stringify(tick));}
   else assert.notEqual(tick.position,"absolute","large text must use wrapping date labels");
  }
  for(const a of geometry.ticks)for(const b of geometry.ticks)if(a!==b)assert.ok(Math.min(a.right,b.right)-Math.max(a.left,b.left)<=1||Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)<=1,"date labels overlap");
  for(const row of geometry.rows)for(let i=0;i<2;i++){
   const n=row[i];assert.equal(n.align,"right");assert.match(n.numeric,/tabular-nums/);assert.ok(Math.abs(n.right-n.cellRight)<=1.1,JSON.stringify(n));assert.ok(n.scroll<=n.width+1);
   assert.ok(Math.abs(n.cellRight-geometry.head[i+1].right)<=1.1);
  }
  assert.ok(geometry.rows.flat().some(n=>n.text==="-$1,281.79"));
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  await panel.locator(".lt-hit").nth(2).click();
  assert.equal(await panel.locator('[data-liquidity-date="2026-12-26"]').getAttribute("aria-pressed"),"true");
  await panel.getByLabel("Solo riesgos").check();
  assert.equal(await panel.locator('[data-liquidity-date="2026-12-24"]').count(),0);
  await panel.getByLabel("Solo riesgos").uncheck();
  // Both shorter and longer horizons keep the original chart hit targets.
  for(const days of [7,90]){
   await panel.getByLabel("Horizonte de liquidez").selectOption(String(days));
   assert.equal(await panel.locator(".lt-hit").count(),days);
   assert.equal(await panel.locator(".lt-date-tick").count(),4);
   if(zoom===100){
    const errors=await panel.locator(".lt-chart-dates").evaluate(axis=>{
     const chart=axis.previousElementSibling,hits=[...chart.querySelectorAll(".lt-hit")];
     return [...axis.querySelectorAll(".lt-date-tick")].map(tick=>{
      const hit=hits[Number(tick.dataset.tickIndex)],x=hit.x.baseVal.value+hit.width.baseVal.value/2;
      return Math.abs(tick.getBoundingClientRect().x-new DOMPoint(x,0).matrixTransform(chart.getScreenCTM()).x);
     });
    });
    assert.ok(errors.every(e=>e<=1.1),JSON.stringify(errors));
   }
  }
  await panel.getByLabel("Horizonte de liquidez").selectOption("14");
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  assert.deepEqual(errors,[]);
  if(process.env.EVIDENCE_DIR){await panel.locator(".lt-chart-wrap").screenshot({path:process.env.EVIDENCE_DIR+"/verified-chart-"+width+"-"+dark+"-"+zoom+".png"});await panel.locator(".lt-day-list").screenshot({path:process.env.EVIDENCE_DIR+"/verified-list-"+width+"-"+dark+"-"+zoom+".png"});}
  console.log("PASS liquidity chart detail",width,dpr,glass,dark,zoom,"tick errors",geometry.ticks.map(t=>t.error),"contrast",geometry.scaleContrast.toFixed(2));
  await c.close();
 }

 // A missing baseline is not a zero balance or a guarantee of no deficit.
 // Keep a known account's deficit and linked income/outflow visible in a mixed pool.
 const incomplete=structuredClone(model);
 incomplete.accounts=[
  {id:1,name:"Banco conocido QA",kind:"banco",openingBalance:100,sortOrder:1},
  {id:2,name:"Banco pendiente QA",kind:"banco",openingBalance:null,sortOrder:2},
  {id:3,name:"Banco cero QA",kind:"banco",openingBalance:0,sortOrder:3}
 ];
 incomplete.txns=[
  {id:1,monthId,date:"2026-12-26",section:"variable",week:4,name:"Salida vinculada QA",amount:150,accountId:1},
  {id:2,monthId,date:"2026-12-29",section:"ingreso",week:4,name:"Ingreso vinculado QA",amount:25,accountId:2},
  {id:3,monthId,date:"2026-12-32",section:"variable",week:4,name:"Fecha imposible QA",amount:12.34,accountId:1},
  {id:4,monthId,date:null,section:"variable",week:4,name:"Sin fecha QA",amount:7,accountId:2}
 ];
 for(const [width,height,zoom,route] of [
  [320,720,100,"/patrimonio/mapa-financiero"],
  [390,844,200,"/patrimonio/mapa-financiero"],
  [430,932,100,"/mapa-financiero"],
  [1280,900,100,"/mapa-financiero"]
 ]){
  const c=await browser.newContext({viewport:{width,height},deviceScaleFactor:width<760?3:2,isMobile:width<760,hasTouch:width<760,reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/New_York"});
  await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
  const p=await c.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(now);
  await p.addInitScript(({incomplete,key})=>{
   if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(incomplete));
   localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));
  },{incomplete,key});
  await p.goto(base+"#"+route);
  const panel=p.locator(".lt-panel"),summary=p.locator(".fm-summary"),account=panel.getByLabel("Cuenta de liquidez");
  const kpis=panel.locator(".lt-kpis"),snapshot=panel.locator(".lt-snapshot"),day=panel.locator(".lt-inspector");
  await kpis.waitFor();
  await p.evaluate(zoom=>document.documentElement.style.fontSize=zoom+"%",zoom);
  await p.evaluate(()=>document.fonts.ready);
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  assert.equal(await summary.locator("article").nth(3).locator("strong").innerText(),"Saldo sin confirmar");
  assert.equal(await summary.locator("article").nth(4).locator("strong").innerText(),"Saldo sin confirmar");
  assert.match(await p.locator(".fm-warnings").innerText(),/1 movimiento con fecha inválida/);
  assert.match(await p.locator(".fm-warnings").innerText(),/1 movimiento sin fecha/);
  assert.match(await kpis.innerText(),/Disponible registrado\s*Saldo sin confirmar/);
  assert.match(await kpis.innerText(),/Próximo ingreso\s*\$25/);
  assert.match(await panel.innerText(),/Banco pendiente QA/);
  assert.match(await panel.innerText(),/Banco conocido QA: faltan \$50/);
  assert.doesNotMatch(await panel.innerText(),/El total aguanta|Sin déficit|Ni el total ni ninguna cuenta/);
  assert.equal(await panel.locator(".lt-chart,.lt-bar,.lt-minimum-line").count(),0);
  assert.match(await snapshot.innerText(),/Cambio en el horizonte\s*Sin confirmar/);
  await panel.locator('[data-liquidity-date="2026-12-26"]').click();
  assert.match(await day.innerText(),/Salidas netas\s*−\$150/);
  assert.match(await day.innerText(),/Saldo al cierre\s*Saldo sin confirmar/);
  assert.match(await day.innerText(),/Banco conocido QA\s*-\$50/);
  await panel.locator('[data-liquidity-date="2026-12-29"]').click();
  assert.match(await day.innerText(),/Entradas netas\s*\+\$25/);
  await panel.getByLabel("Solo riesgos").check();
  await account.selectOption("2");
  assert.match(await panel.locator(".lt-day-list").innerText(),/No se detectaron riesgos con los datos disponibles/);
  assert.doesNotMatch(await panel.innerText(),/Sin déficit|El total aguanta|Ni el total ni ninguna cuenta/);
  await panel.getByLabel("Solo riesgos").uncheck();
  assert.equal(await panel.locator(".lt-chart").count(),0);
  // Known, but dated evidence is incomplete: retain the estimate and mark it.
  await account.selectOption("1");
  assert.match(await kpis.innerText(),/Disponible registrado\s*\$100/);
  assert.match(await panel.innerText(),/Proyección provisional/);
  assert.equal(await panel.locator(".lt-chart").count(),1);
  // A genuinely known zero on an unaffected account stays a numeric zero.
  await account.selectOption("3");
  assert.match(await kpis.innerText(),/Disponible registrado\s*\$0/);
  assert.match(await kpis.innerText(),/Sin déficit/);
  assert.equal(await panel.locator(".lt-chart").count(),1);
  assert.doesNotMatch(await kpis.innerText(),/Saldo sin confirmar/);
  await account.selectOption("all");
  assert.equal(await panel.locator(".lt-chart").count(),0);
  const mapAccount=p.getByLabel("Filtrar por cuenta");
  await mapAccount.selectOption("2");
  assert.match(await summary.locator("article").nth(3).innerText(),/Banco pendiente QA\s*Saldo sin confirmar/);
  await mapAccount.selectOption("3");
  assert.match(await summary.locator("article").nth(3).innerText(),/Banco cero QA\s*\$0/);
  assert.equal(await summary.locator("article").nth(4).locator("strong").innerText(),"$0");
  await mapAccount.selectOption("all");
  if(width===320)assert.equal(await p.getByRole("group",{name:"Vista de calendario"}).getByRole("button",{name:"Lista"}).getAttribute("aria-pressed"),"true");
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  assert.deepEqual(errors,[]);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),`overflow ${width} @ ${zoom}%`);
  console.log("PASS saldo desconocido, cero confirmado y fechas inválidas",width,zoom);
  await c.close();
 }
 // An unmatched inbound leg must not make coverage look guaranteed.
 const unmatched=structuredClone(model);
 unmatched.accounts=[
  {id:1,name:"Checking QA",kind:"banco",openingBalance:17.50,sortOrder:1},
  {id:2,name:"Savings QA",kind:"banco",openingBalance:200,sortOrder:2}
 ];
 unmatched.txns=[{id:1,monthId,date:"2026-12-26",section:"transferencia",week:4,
  name:"Depósito sin par QA",amount:75.03,accountId:1,transferGroupId:1,transferLeg:"in"}];
 for(const width of [320,390,430]){
  const c=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/New_York"});
  await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
  const p=await c.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(now);
  await p.addInitScript(({unmatched,key})=>{
   if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(unmatched));
   localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));
  },{unmatched,key});
  await p.goto(base+"#/mapa-financiero");
  const panel=p.locator(".lt-panel"),account=panel.getByLabel("Cuenta de liquidez"),kpis=panel.locator(".lt-kpis");
  await kpis.waitFor();
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  assert.match(await p.locator(".fm-warnings").innerText(),/Proyección provisional/);
  await account.selectOption("1");
  assert.match(await kpis.innerText(),/Disponible registrado\s*\$17\.5/);
  assert.match(await panel.locator(".lt-snapshot").innerText(),/Saldo al final del horizonte\s*\$92\.53/);
  assert.match(await panel.innerText(),/Proyección provisional\.[\s\S]*transferencias sin conciliar/);
  assert.match(await kpis.innerText(),/Primer riesgo de liquidez\s*Por confirmar/);
  assert.doesNotMatch(await kpis.innerText(),/Sin déficit/);
  await account.selectOption("2");
  assert.match(await kpis.innerText(),/Sin déficit/,"unrelated account retains its own evidence");
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  assert.deepEqual(errors,[]);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),`overflow ${width}`);
  console.log("PASS liquidez sin conciliación",width);
  await c.close();
 }
 // Friday's reference is next Friday, even when actual entries are absent.
 // A 7-day horizon on Friday does not contain the next Friday. The reference
 // outside the range must not fabricate a mark or change the account balance.
 const friday=new Date("2026-12-25T12:00:00-05:00"),empty=structuredClone(model);
 empty.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000.01,sortOrder:1}];empty.txns=[];empty.plans=[];
 for(const [width,route,zoom] of [[320,"/patrimonio/mapa-financiero",100],[390,"/mapa-financiero",200],[430,"/mapa-financiero",100]]){
  const c=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/New_York"});
  await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
  const p=await c.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(friday);
  await p.addInitScript(({empty,key})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(empty));localStorage.setItem("panel-financiero-layout-prefs-v1",'{"daily":"v3","full":"patrimonial"}');},{empty,key});
  await p.goto(base+"#"+route);const panel=p.locator(".lt-panel");await panel.locator(".lt-chart").waitFor();await p.evaluate(zoom=>document.documentElement.style.fontSize=zoom+"%",zoom);
  const before=await p.evaluate(k=>localStorage.getItem(k),key),select=panel.getByLabel("Horizonte de liquidez"),legend=panel.locator(".lt-payday-legend");
  assert.match(await panel.locator(".lt-kpis").innerText(),/Próximo ingreso\s*Sin registrar/);
  await select.selectOption("7");assert.equal(await panel.locator("[data-payday-reference]").count(),0);assert.match(await legend.innerText(),/fuera del horizonte/);
  for(const days of [14,30,90]){
   await select.selectOption(String(days));const reference=panel.locator('[data-payday-reference="2027-01-01"]');await reference.waitFor({state:"attached"});
   const aligned=await panel.evaluate(el=>{const line=el.querySelector('[data-payday-reference]'),hit=el.querySelectorAll('.lt-hit')[7];return Math.abs(line.x1.baseVal.value-hit.x.baseVal.value-hit.width.baseVal.value/2);});assert.ok(aligned<.01);
   assert.doesNotMatch(await legend.innerText(),/fuera del horizonte/);assert.match(await legend.innerText(),/no suma ingreso/);
   await panel.locator('.lt-hit').nth(7).click();assert.equal(await panel.locator('[data-liquidity-date="2027-01-01"]').getAttribute("aria-pressed"),"true");
   assert.match(await panel.locator(".lt-snapshot").innerText(),/Saldo al final del horizonte\s*\$1,000\.01/);
   assert.match(await panel.locator(".lt-kpis").innerText(),/Próximo ingreso\s*Sin registrar/);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),`overflow ${width} @${zoom}%`);
  }
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);assert.deepEqual(errors,[]);console.log("PASS referencia Cheque viernes siguiente, no ingreso",width,zoom);await c.close();
 }
}finally{await browser.close();}
