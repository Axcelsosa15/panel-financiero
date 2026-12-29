import {chromium} from "playwright";import assert from "node:assert/strict";import {initialData} from "./initial.js";import {seedToModel} from "../src/clientStore.js";
const base="http://127.0.0.1:4173/panel-financiero/",mode=process.argv[2]||"after",now=new Date(2026,11,24,12),m=seedToModel(initialData(now));
m.budgetLines=[{id:1,group:"fijo",name:"Internet",monthlyAmount:65.49,dueDay:26,sortOrder:1},{id:2,group:"fijo",name:"Vivienda",monthlyAmount:750.27,dueDay:28,sortOrder:2}];
m.txns=[{id:1,monthId:m.months[0].id,week:3,name:"Pago de ejemplo",section:"fijo",amount:40.02,date:"2026-12-24",sortOrder:1}];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{for(const w of [320,390,430,1280]){
 const c=await b.newContext({viewport:{width:w,height:844},hasTouch:w<760,isMobile:w<760,serviceWorkers:"block",reducedMotion:"reduce"});await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());const p=await c.newPage();await p.clock.setFixedTime(now);await p.addInitScript(m=>{localStorage.setItem("panel-financiero-model-v1",JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));},m);
 await p.goto(base+"#/presupuesto");await p.locator(".presupuesto-tower .budget-lines tfoot").first().waitFor();
 const rows=await p.locator(".presupuesto-tower .budget-lines tfoot").evaluateAll(nodes=>nodes.flatMap(n=>[...n.querySelectorAll("td[data-label]")].map(x=>{const r=x.getBoundingClientRect();const table=x.closest("table").getBoundingClientRect();return {label:x.dataset.label,text:x.textContent.trim(),x:Math.round(r.x),right:Math.round(r.right),width:Math.round(r.width),tableRight:Math.round(table.right),clipped:r.right>Math.min(innerWidth,table.right)+2||r.width<15||x.scrollWidth>x.clientWidth+2}})));
 console.log(mode,w,JSON.stringify(rows));if(mode==="after")assert.ok(rows.length>=4&&rows.every(x=>!x.clipped),JSON.stringify(rows));
 await c.close();
}
 // Full and daily budget tables must report the same recorded plan and disclose uncertain amounts.
 for(const [w,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]){
  const model=structuredClone(m),key="panel-financiero-model-v1";
  model.budgetLines=[
   {id:51,group:"variable",name:"Comida QA",monthlyAmount:100.01,sortOrder:1},
   {id:52,group:"variable",name:"Texto QA",monthlyAmount:"80.01",sortOrder:2},
   {id:53,group:"variable",name:"Legado QA",monthlyAmount:.005,sortOrder:3},
  ];
  model.txns=[
   {id:81,monthId:model.months[0].id,week:4,name:"Comida QA",section:"variable",amount:5.03,date:"2026-12-24",sortOrder:1},
   {id:82,monthId:model.months[0].id,week:4,name:"Texto QA",section:"variable",amount:5.01,date:"2026-12-24",sortOrder:2},
  ];
  const c=await b.newContext({viewport:{width:w,height:844},hasTouch:true,isMobile:true,serviceWorkers:"block",reducedMotion:"reduce"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());const p=await c.newPage();p.setDefaultTimeout(8000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
   await p.clock.setFixedTime(now);
   await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));}},{model,key,daily});
   let before;
   for(const path of ["#/plan/presupuesto/completo","#/presupuesto"]){
    await p.goto(base+path);const row=p.locator("#budget-line-52");await row.waitFor();before??=await p.evaluate(k=>localStorage.getItem(k),key);
    assert.match(await row.innerText(),/Monto por confirmar/);
    assert.equal(await row.locator('td[data-label="Diferencia"],td[data-label="Δ"]').innerText(),"—");
    const indicators=p.getByRole("region",{name:"Indicadores de presupuesto"});
    assert.match(await indicators.innerText(),/Margen provisional/);assert.match(await indicators.innerText(),/\$89\.98/);
    if(path==="#/presupuesto"){
     const footer=row.locator("xpath=ancestor::table").locator("tfoot");
     assert.equal(await footer.locator('td[data-label="Plan"]').innerText(),"$100.02");
     assert.equal(await footer.locator('td[data-label="% del plan"]').innerText(),"—");
    }
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   }
   assert.deepEqual(errors,[]);console.log("PASS tabla presupuesto evidencia legado",w,daily);
  }finally{await c.close();}
 }
// A confirmed plan can still have unknown actual expenses. The known
 // subtotal reconciles, but neither layout certifies the affected period or line.
 for(const [w,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]){
  const model=structuredClone(m),key="panel-financiero-model-v1",month=model.months[0].id;
  model.budgetLines=[
    {id:61,group:"variable",name:"Comida QA",monthlyAmount:100.01,sortOrder:1,week:1},
    {id:62,group:"variable",name:"Gas QA",monthlyAmount:50.01,sortOrder:2,week:2}
  ];
  model.txns=[
    {id:91,monthId:month,week:1,name:"Comida QA",section:"variable",amount:5.03,date:"2026-12-02",sortOrder:1},
    {id:92,monthId:month,week:1,name:"Comida QA",section:"variable",amount:null,date:"2026-12-02",sortOrder:2},
    {id:93,monthId:month,week:2,name:"Gas QA",section:"variable",amount:1,date:"2026-12-09",sortOrder:3}
  ];
  const c=await b.newContext({viewport:{width:w,height:844},hasTouch:true,isMobile:true,serviceWorkers:"block",reducedMotion:"reduce"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());const p=await c.newPage();p.setDefaultTimeout(10000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
   await p.clock.setFixedTime(now);await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));}},{model,key,daily});
   let before;
   for(const path of ["#/plan/presupuesto/completo","#/presupuesto"]){
    await p.goto(base+path);const indicators=p.getByRole("region",{name:"Indicadores de presupuesto"});await indicators.waitFor();before??=await p.evaluate(k=>localStorage.getItem(k),key);
    assert.match(await indicators.innerText(),/Margen provisional · hay movimientos por confirmar/);
    assert.match(await indicators.innerText(),/\$143\.99/);
    await p.goto(base+path+"/1");const row=p.locator("#budget-line-61");await row.waitFor();
    assert.match(await indicators.innerText(),/Margen provisional · hay movimientos por confirmar/);
    assert.match(await indicators.innerText(),/\$94\.98/);
    assert.match(await row.innerText(),/Movimiento por confirmar/);
    assert.equal(await row.locator('td[data-label="Diferencia"],td[data-label="Δ"]').innerText(),"—");
    assert.equal(await row.locator('td[data-label="% del plan"]').innerText(),"—");
    const repair=p.getByRole("link",{name:"Revisar movimientos por confirmar →"});
    assert.match(await repair.getAttribute("href"),new RegExp("/mes/"+month+"/semana/1"));
    await p.goto(base+path+"/2");await p.locator("#budget-line-62").waitFor();
    assert.doesNotMatch(await indicators.innerText(),/Margen provisional/);
    assert.match(await indicators.innerText(),/\$49\.01/);
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   }
   assert.deepEqual(errors,[]);console.log("PASS presupuesto actual pendiente, margen conocido y semana aislada",w,daily);
  }finally{await c.close();}
 }
 // A legacy negative limit must show the same provisional status in the
 // card and its trace: valid cents are not proof of a valid budget input.
 for(const [w,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]){
  const model=structuredClone(m),key="panel-financiero-model-v1";
  model.budgetLines=[
    {id:71,group:"variable",name:"Comida QA",monthlyAmount:100.01,sortOrder:1,week:1},
    {id:72,group:"variable",name:"Límite negativo QA",monthlyAmount:-5.03,sortOrder:2,week:1},
  ];model.txns=[];
  const c=await b.newContext({viewport:{width:w,height:844},hasTouch:true,isMobile:true,serviceWorkers:"block",reducedMotion:"reduce"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());const p=await c.newPage();p.setDefaultTimeout(10000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
   await p.clock.setFixedTime(now);await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));}},{model,key,daily});
   let before;
   for(const path of ["#/plan/presupuesto/completo","#/presupuesto","#/plan/presupuesto/completo/1","#/presupuesto/1"]){
    await p.goto(base+path);const indicators=p.getByRole("region",{name:"Indicadores de presupuesto"});await indicators.waitFor();before??=await p.evaluate(k=>localStorage.getItem(k),key);
    assert.match(await indicators.innerText(),/Margen provisional/);assert.match(await indicators.innerText(),/\$94\.98/);
    await indicators.locator(".cifra-traza").click();const hoja=p.getByRole("dialog");await hoja.waitFor();
    assert.equal(await hoja.locator("[data-traza-cuadra]").getAttribute("data-traza-cuadra"),"no");
    assert.equal(await hoja.locator("[data-traza-registro]").getAttribute("data-traza-registro"),"provisional");
    assert.match(await hoja.locator("[data-traza-provisional]").innerText(),/importe negativo/);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    await hoja.getByRole("button",{name:"Cerrar de dónde sale"}).click();await hoja.waitFor({state:"detached"});
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
   }
   assert.deepEqual(errors,[]);console.log("PASS presupuesto negativo legado, tarjeta y traza coherentes",w,daily);
  }finally{await c.close();}
 }
 // Identity and date uncertainty must not disappear between the month,
 // weekly card and trace; a different week remains confirmed.
 for(const [w,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]){
  const model=structuredClone(m),key="panel-financiero-model-v1",month=model.months[0].id,op="000000000000000000000000000000a1";
  model.budgetLines=[{id:81,group:"variable",name:"Comida QA",monthlyAmount:100.01,sortOrder:1,week:1},{id:82,group:"variable",name:"Gas QA",monthlyAmount:50.01,sortOrder:2,week:2}];
  model.txns=[
   {id:101,creationId:op,monthId:month,week:1,name:"Comida QA",section:"variable",amount:.01,date:"2026-12-02",sortOrder:1},
   {id:102,creationId:op,monthId:month,week:1,name:"Comida QA",section:"variable",amount:.01,date:"2026-12-02",sortOrder:2},
   {id:103,monthId:month,week:1,name:"Comida QA",section:"variable",amount:.01,date:"2026-12-32",sortOrder:3},
   {id:104,monthId:month,week:2,name:"Gas QA",section:"variable",amount:1,date:"2026-12-09",sortOrder:4}
  ];
  const c=await b.newContext({viewport:{width:w,height:844},hasTouch:true,isMobile:true,serviceWorkers:"block",reducedMotion:"reduce"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());const p=await c.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(10000);
   await p.clock.setFixedTime(now);await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));}},{model,key,daily});
   let before;
   for(const path of ["#/plan/presupuesto/completo","#/presupuesto"]){
    for(const [suffix,amount] of [["","$148.99"],["/1","$99.98"]]){
     await p.goto(base+path+suffix);const indicators=p.getByRole("region",{name:"Indicadores de presupuesto"});await indicators.waitFor();before??=await p.evaluate(k=>localStorage.getItem(k),key);
     assert.match(await indicators.innerText(),/Margen provisional · hay movimientos por confirmar/);
     assert.ok((await indicators.innerText()).includes(amount));
     await indicators.locator(".cifra-traza").click();const sheet=p.getByRole("dialog");await sheet.waitFor();
     assert.equal(await sheet.locator("[data-traza-cuadra]").getAttribute("data-traza-cuadra"),"no");
     const evidence=await sheet.locator("[data-traza-provisional]").innerText();assert.match(evidence,/identidad/i);assert.match(evidence,/fecha/i);
     await sheet.getByRole("button",{name:"Cerrar de dónde sale"}).click();
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    }
    await p.goto(base+path+"/2");await p.locator("#budget-line-82").waitFor();const indicators=p.getByRole("region",{name:"Indicadores de presupuesto"});
    assert.doesNotMatch(await indicators.innerText(),/Margen provisional/);assert.match(await indicators.innerText(),/\$49\.01/);
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
   }
   assert.deepEqual(errors,[]);console.log("PASS budget identity/date exact provisional and clean independent week",w,daily);
  }finally{await c.close();}
 }
 // Aliased budget line identities cannot target an edit or a delete.
 for(const [w,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]){
  const model=structuredClone(m),key="panel-financiero-model-v1";
  model.budgetLines=[{id:1,group:"fijo",name:"Renta QA",monthlyAmount:100.01,dueDay:18,sortOrder:1,week:1},{id:"01",group:"variable",name:"Comida QA",monthlyAmount:20.02,sortOrder:2,week:2},{id:2,group:"variable",name:"Gas QA",monthlyAmount:30.03,sortOrder:3,week:3}];
  model.txns=[];model.debts=[];
  const c=await b.newContext({viewport:{width:w,height:844},hasTouch:true,isMobile:true,serviceWorkers:"block",reducedMotion:"reduce"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());const p=await c.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(10000);await p.clock.setFixedTime(now);
   await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));}},{model,key,daily});
   let before;
   for(const path of ["#/plan/presupuesto/completo","#/presupuesto"]){
    await p.goto(base+path);const indicators=p.getByRole("region",{name:"Indicadores de presupuesto"});await indicators.waitFor();before??=await p.evaluate(k=>localStorage.getItem(k),key);
    assert.match(await indicators.innerText(),/líneas con identidad por confirmar/);assert.match(await indicators.innerText(),/\$150\.06/);
    for(const [suffix,amount] of [["/1","$100.01"],["/2","$20.02"]]){
     await p.goto(base+path+suffix);const row=p.locator("[data-budget-identity-uncertain]");await row.waitFor();
     assert.match(await row.innerText(),/Identidad por confirmar/);assert.ok((await row.innerText()).includes(amount));
     assert.equal(await row.locator("input").count(),0);assert.equal(await row.getByRole("button",{name:/Quitar/}).isEnabled(),false);
     assert.equal(await row.getAttribute("id"),null);assert.equal(await row.locator('td[data-label="Diferencia"],td[data-label="Δ"]').innerText(),"—");
     await indicators.locator(".cifra-traza").click();const sheet=p.getByRole("dialog");await sheet.waitFor();
     assert.equal(await sheet.locator("[data-traza-cuadra]").getAttribute("data-traza-cuadra"),"no");assert.match(await sheet.locator("[data-traza-provisional]").innerText(),/identidad/i);
     assert.equal(await sheet.locator('a[href*="#budget-line-"]').count(),0);
     await sheet.getByRole("button",{name:"Cerrar de dónde sale"}).click();
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    }
    await p.goto(base+path+"/3");const clean=p.locator("#budget-line-2");await clean.waitFor();
    assert.equal(await clean.getByRole("button",{name:/Quitar/}).isEnabled(),true);assert.ok(await clean.locator("input").count()>0);
    assert.doesNotMatch(await indicators.innerText(),/Margen provisional/);
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
   }
   assert.deepEqual(errors,[]);console.log("PASS ambiguous plan edits blocked, valid independent line editable",w,daily);
  }finally{await c.close();}
 }
 // A booked future expense is a commitment in the plan, not money already
 // spent. Exact date partitions explain the existing total in both layouts.
 for(const [w,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]){
  const model=structuredClone(m),key="panel-financiero-model-v1",month=model.months[0].id;
  model.budgetLines=[{id:91,group:"variable",name:"Comida QA",monthlyAmount:100,week:4,sortOrder:1},{id:92,group:"variable",name:"Gas QA",monthlyAmount:20,week:3,sortOrder:2}];
  model.txns=[
   {id:111,monthId:month,week:4,name:"Comida QA",section:"variable",amount:10.01,date:"2026-12-24",sortOrder:1},
   {id:112,monthId:month,week:4,name:"Comida QA",section:"variable",amount:20.02,date:"2026-12-28",sortOrder:2},
   {id:113,monthId:month,week:4,name:"Comida QA",section:"variable",amount:.01,date:"2026-12-32",sortOrder:3},
   {id:114,monthId:month,week:3,name:"Gas QA",section:"variable",amount:2,date:"2026-12-18",sortOrder:4}
  ];
  const c=await b.newContext({viewport:{width:w,height:844},hasTouch:true,isMobile:true,serviceWorkers:"block",reducedMotion:"reduce"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());const p=await c.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(10000);await p.clock.setFixedTime(now);
   await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));}},{model,key,daily});
   let before;
   for(const path of ["#/plan/presupuesto/completo","#/presupuesto"]){
    for(const [suffix,dated,margin] of [["","$12.01","$87.96"],["/4","$10.01","$69.96"]]){
     await p.goto(base+path+suffix);const indicators=p.getByRole("region",{name:"Indicadores de presupuesto"});await indicators.waitFor();before??=await p.evaluate(k=>localStorage.getItem(k),key);
     assert.ok((await indicators.innerText()).includes(margin));const timing=indicators.locator("[data-budget-timing]");await timing.waitFor({timeout:3500});
     assert.ok((await timing.innerText()).includes(dated));assert.match(await timing.innerText(),/\$20\.02[\s\S]*\$0\.01/);
     if(path.includes("/plan/")){
      const colors=await indicators.locator(".s-hero-foot .s-link").evaluateAll(links=>links.map(link=>{
       const style=getComputedStyle(link),hero=link.closest(".s-hero"),background=getComputedStyle(hero);
       const rgb=(v)=>v.match(/\d+/g).slice(0,3).map(Number);
       const lum=(v)=>v.map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;}).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);
       const bg=background.backgroundImage==="none"?[rgb(background.backgroundColor)]:[...background.backgroundImage.matchAll(/rgb\([^)]+\)/g)].map(m=>rgb(m[0]));
       const alpha=Number(getComputedStyle(link.parentElement).opacity);
       const contrast=Math.min(...bg.map(a=>{const composed=rgb(style.color).map((x,i)=>x*alpha+a[i]*(1-alpha));const l=[lum(a),lum(composed)].sort((a,b)=>a-b);return(l[1]+.05)/(l[0]+.05);}));
       return {contrast,underline:style.textDecorationLine.includes("underline"),height:link.getBoundingClientRect().height};
      }));
      assert.ok(colors.length>=2&&colors.every(c=>c.contrast>=4.5&&c.underline&&c.height>=44),JSON.stringify(colors));
     }
     assert.match(await timing.innerText(),/posterior a hoy|fecha futura/);assert.match(await timing.innerText(),/sin fecha válida/);
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    }
    await p.goto(base+path+"/3");await p.locator("#budget-line-92").waitFor();assert.equal(await p.locator("[data-budget-timing]").count(),0);
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
   }
   assert.deepEqual(errors,[]);console.log("PASS budget actual/future/unknown dates reconcile and keep margin",w,daily);
  }finally{await c.close();}
 }
}finally{await b.close();}
