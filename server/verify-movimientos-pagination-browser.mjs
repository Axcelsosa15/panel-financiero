import { waitForPageState } from "./browserWait.mjs";
/** Daily movements: all pages reachable, explicit scoped batch + protected account draft. */
import './browserFailureAnnotation.mjs';
import assert from 'node:assert/strict';import {chromium} from 'playwright';import {initialData} from './initial.js';import {seedToModel} from '../src/clientStore.js';
const root=process.env.BASE_URL||'http://127.0.0.1:4173/panel-financiero/',key='panel-financiero-model-v1',today=new Date('2026-12-24T12:00:00-05:00'),m=seedToModel(initialData(today));
m.months=[{id:1,year:2026,month:12,kind:'plan',label:'Dic 2026',sortOrder:1}];m.accounts=[{id:1,name:'Cuenta banco principal larga para pagos diarios',kind:'banco',openingBalance:1000,sortOrder:1},{id:2,name:'Cuenta ahorro secundaria de emergencia',kind:'banco',openingBalance:20,sortOrder:2}];
m.categories=[{id:1,name:'Gastos QA',group:'variable',sortOrder:1}];m.txns=Array.from({length:121},(_,i)=>({id:i+1,monthId:1,week:4,section:'variable',name:'Gastos QA',notes:`Compra QA ${String(i+1).padStart(3,'0')} de nombre muy largo`,date:'2026-12-22',amount:(i%10+1)/100,accountId:1,method:null,sortOrder:i+1}));
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{for(const [width,daily] of [[320,'v3'],[390,'actual']]){const cx=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:3,reducedMotion:'reduce',serviceWorkers:'block',timezoneId:'America/New_York'});await cx.route('**/*',r=>r.request().url().startsWith(root)?r.continue():r.abort());await cx.addInitScript(({key,m,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem('panel-financiero-layout-prefs-v1',JSON.stringify({full:'actual',daily}));}window.qaWrites=0;const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return original.call(this,k,v)};},{key,m,daily});const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(10000);const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(root+'#/plan');const card=p.getByRole('region',{name:'Movimientos',exact:true}),list=p.getByRole('list',{name:'Movimientos del periodo'});await list.waitFor();const top=card.getByRole('group',{name:'Paginación de movimientos superior'}),bottom=card.getByRole('group',{name:'Paginación de movimientos inferior'}),next=top.getByRole('button',{name:'Siguiente'}),prev=top.getByRole('button',{name:'Anterior'});const read=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),writes=()=>p.evaluate(()=>window.qaWrites),ids=()=>list.locator('.s-txn').evaluateAll(nodes=>nodes.map(n=>Number(n.id.slice(4))));const before=await read(),w0=await writes();
assert.deepEqual(await ids(),Array.from({length:40},(_,i)=>121-i));assert.match(await card.locator('.s-moves-scope').innerText(),/1–40 de 121.*Últimos 7 días.*solo esta página/);
await list.locator('#mov-121 button.s-txn-row').click();await list.getByRole('combobox',{name:'Cuenta',exact:true}).selectOption('2');let prompt='';p.once('dialog',async d=>{prompt=d.message();await d.dismiss()});await list.locator('#mov-120 button.s-txn-row').click();assert.match(prompt,/cambio de cuenta/);assert.equal(await list.getByRole('combobox',{name:'Cuenta',exact:true}).inputValue(),'2');
p.once('dialog',async d=>d.dismiss());await next.click();assert.equal(await list.getByRole('combobox',{name:'Cuenta',exact:true}).inputValue(),'2');assert.match(await top.innerText(),/Página 1 de 4/);assert.equal(await writes(),w0);
p.once('dialog',async d=>d.accept());await next.click();assert.deepEqual(await ids(),Array.from({length:40},(_,i)=>81-i));assert.match(await card.locator('.s-moves-scope').innerText(),/41–80 de 121/);assert.deepEqual(await read(),before);if(process.env.EVIDENCE_DIR){await card.locator('.s-moves-scope').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));await p.screenshot({path:process.env.EVIDENCE_DIR+`/daily-pagination-controls-${width}.png`});}
const batch=card.getByRole('region',{name:'Editar movimientos en grupo'});await batch.getByRole('button',{name:'Editar movimientos en grupo'}).click();await batch.getByRole('button',{name:'Seleccionar visibles'}).click();assert.match(await batch.innerText(),/40 seleccionados de 40 aptos visibles/);await batch.getByLabel('Nuevo método de pago').fill('Débito QA');p.once('dialog',async d=>{prompt=d.message();await d.dismiss()});await next.click();assert.match(prompt,/cambiar de página/);assert.match(await top.innerText(),/Página 2 de 4/);assert.equal(await batch.getByLabel('Nuevo método de pago').inputValue(),'Débito QA');await batch.getByRole('button',{name:'Revisar 40 cambios'}).click();await batch.getByRole('button',{name:'Aplicar métodos'}).evaluate(el=>{el.click();el.click()});await batch.getByText('Método actualizado en 40 movimientos.').waitFor();const after=await read();assert.deepEqual(after.txns.filter(t=>t.method==='Débito QA').map(t=>t.id).sort((a,b)=>a-b),Array.from({length:40},(_,i)=>42+i));assert.equal(await writes(),w0+1);assert.deepEqual(after.txns.map(t=>[t.id,t.amount,t.accountId]),before.txns.map(t=>[t.id,t.amount,t.accountId]));
await batch.getByRole('button',{name:'Deshacer métodos (40)'}).click();await batch.getByText('Métodos restaurados.').waitFor();assert.deepEqual((await read()).txns,before.txns);assert.equal(await writes(),w0+2);await batch.getByRole('button',{name:'Cerrar edición en grupo'}).click();await next.click();assert.deepEqual(await ids(),Array.from({length:40},(_,i)=>41-i));await bottom.getByRole('button',{name:'Siguiente'}).click();assert.deepEqual(await ids(),[1]);assert.match(await top.innerText(),/Página 4 de 4/);assert.ok(await next.isDisabled());
await list.locator('#mov-1 button.s-txn-row').click();await list.getByRole('combobox',{name:'Cuenta',exact:true}).selectOption('2');p.once('dialog',async d=>d.dismiss());await list.getByRole('button',{name:'Listo'}).click();assert.equal(await list.getByRole('combobox',{name:'Cuenta',exact:true}).inputValue(),'2');await list.getByRole('button',{name:'Guardar cuenta'}).click();await list.locator('#mov-1 button.s-primary.s-small').waitFor({state:'detached'});assert.equal((await read()).txns.find(t=>t.id===1).accountId,2);assert.equal(await writes(),w0+3);
// A confirmed deletion must clamp from a now-empty last page to the preceding page.
p.once('dialog',async d=>d.accept());await list.getByRole('button',{name:'Quitar',exact:true}).click();await waitForPageState(p,()=>document.querySelector('.s-moves-scope')?.textContent.includes('81–120 de 120'));assert.match(await top.innerText(),/Página 3 de 3/);assert.deepEqual(await ids(),Array.from({length:40},(_,i)=>41-i).filter(id=>id!==1));assert.equal(await writes(),w0+4);
assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(await card.locator('.s-moves-paging button').evaluateAll(els=>els.filter(e=>e.getBoundingClientRect().height<44).map(e=>e.textContent)),[]);assert.deepEqual(errors,[]);if(process.env.EVIDENCE_DIR)await p.screenshot({path:process.env.EVIDENCE_DIR+`/daily-page-${width}.png`,fullPage:false});await cx.close();console.log('PASS daily movements pagination',width,daily,'121 rows, account draft cancel, scoped 40 batch/undo, single save, clamp, exact cents');}
// A draft belongs to one transaction, not whichever editor happens to be
// open. Hoy's period and list controls must honor the same draft guard as
// the paginated Movimientos editor.
for(const [width,daily] of [[320,'v3'],[390,'actual'],[430,'v3']]){
 const local=structuredClone(m);
 local.accounts.push({id:3,name:'Tercera cuenta QA',kind:'banco',openingBalance:50,sortOrder:3});
 local.txns=Array.from({length:9},(_,i)=>({id:i+1,monthId:1,week:4,section:'variable',name:'Gastos QA',notes:`Fila QA ${i+1}`,date:i===8?'2026-12-23':'2026-12-24',amount:(i+1)/100,accountId:1,method:null,sortOrder:i+1}));
 const cx=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:3,reducedMotion:'reduce',serviceWorkers:'block',timezoneId:'America/New_York'});
 await cx.route('**/*',r=>r.request().url().startsWith(root)?r.continue():r.abort());
 await cx.addInitScript(({key,m,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem('panel-financiero-layout-prefs-v1',JSON.stringify({full:'actual',daily}));}window.qaWrites=0;const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return original.call(this,k,v)};},{key,m:local,daily});
 const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(10000);const errors=[],prompts=[];let accept=false;
 p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>{prompts.push(d.message());return accept?d.accept():d.dismiss()});
 const row=id=>p.locator('#mov-'+id),account=id=>row(id).getByRole('combobox',{name:'Cuenta',exact:true}),save=id=>row(id).getByRole('button',{name:'Guardar cuenta'});
 const read=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),writes=()=>p.evaluate(()=>window.qaWrites);
 await p.goto(root+'#/hoy#mov-8');await account(8).waitFor();const before=await read(),w0=await writes();
 await account(8).selectOption('2');assert.equal(await account(8).inputValue(),'2');
 await p.goto(root+'#/hoy#mov-7');await p.waitForURL(root+'#/hoy#mov-8');assert.equal(await account(8).inputValue(),'2');
 assert.equal(prompts.length,1);assert.equal(await account(7).count(),0);assert.deepEqual(await read(),before);assert.equal(await writes(),w0);
 accept=true;await p.goto(root+'#/hoy#mov-7');await account(7).waitFor();assert.equal(prompts.length,2);
 assert.equal(await account(7).inputValue(),'1','accepted navigation must not copy account draft to another movement');assert.equal(await save(7).count(),0);assert.deepEqual(await read(),before);
 await account(7).selectOption('2');await save(7).evaluate(el=>{el.click();el.click()});await row(7).locator('button.s-primary.s-small').waitFor({state:'detached'});
 assert.equal(await writes(),w0+1);assert.deepEqual((await read()).txns.map(t=>[t.id,t.accountId]),before.txns.map(t=>[t.id,t.id===7?2:t.accountId]));
 // Opening another row and saving its emotion must not be hijacked by the
 // old URL anchor when the list refreshes.
 await row(8).locator('button.s-txn-row').click();await account(8).selectOption('2');
 await row(8).getByRole('button',{name:'Feliz',exact:true}).click();
 await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)).txns.find(t=>t.id===8).mood==='feliz',key);
 assert.equal(await account(8).inputValue(),'2');assert.equal(await account(7).count(),0);assert.equal(await save(8).count(),1);
 const afterEmotion=await read(),wEmotion=await writes();
 if(daily==='v3'){
  const week=p.getByRole('group',{name:'Período de movimientos'}).getByRole('button',{name:'Semana',exact:true});
  accept=false;const n=prompts.length;await week.click();assert.equal(prompts.length,n+1);assert.equal(await week.getAttribute('aria-pressed'),'false');assert.equal(await account(8).inputValue(),'2');
  accept=true;await week.click();assert.equal(prompts.length,n+2);assert.equal(await week.getAttribute('aria-pressed'),'true');assert.equal(await save(8).count(),0);
 }else{accept=true;await row(8).getByRole('button',{name:'Listo',exact:true}).click();}
 assert.deepEqual(await read(),afterEmotion);assert.equal(await writes(),wEmotion);
 const more=p.getByRole('button',{name:/Ver .* más/});await more.click();await row(1).locator('button.s-txn-row').click();await account(1).selectOption('2');
 const less=p.getByRole('button',{name:/Ver menos/});accept=false;const n=prompts.length;await less.click();assert.equal(prompts.length,n+1);assert.equal(await account(1).inputValue(),'2');
 accept=true;await less.click();assert.equal(prompts.length,n+2);assert.equal(await row(1).count(),0);
 assert.deepEqual(await read(),afterEmotion);assert.equal(await writes(),wEmotion);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 // Removing the movement widget also changes scope. Do not create a
 // layout undo or hide its draft when the user declines.
 await row(8).locator('button.s-txn-row').click();await account(8).selectOption('2');
 await p.getByRole('button',{name:/Editar widgets/}).click();
 const hide=p.getByRole('button',{name:/Movimientos.*tocar para (ocultar|mostrar)/i});
 await hide.waitFor();accept=false;const removalPrompts=prompts.length;await hide.click();assert.equal(prompts.length,removalPrompts+1);
 assert.equal(await hide.getAttribute('aria-pressed'),'true');assert.equal(await account(8).inputValue(),'2');assert.equal(await writes(),wEmotion);
 // A concurrent account edit must not be overwritten by a stale draft.
 if(width===390){
  const other=await cx.newPage();await other.clock.setFixedTime(today);await other.goto(root+'#/hoy');await other.locator('h1').first().waitFor();
  const changed=await other.evaluate(k=>{const model=JSON.parse(localStorage.getItem(k));model.txns.find(t=>t.id===8).accountId=3;localStorage.setItem(k,JSON.stringify(model));return model.txns;},key);
  await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)).txns.find(t=>t.id===8).accountId===3,key);
  await save(8).click();await p.getByText(/La cuenta del movimiento cambió/).first().waitFor();
  assert.deepEqual((await read()).txns,changed);assert.equal(await writes(),wEmotion);assert.equal(await account(8).inputValue(),'2');await other.close();
 }
 accept=true;await hide.click();assert.equal(await hide.getAttribute('aria-pressed'),'false');assert.equal(await row(8).count(),0);assert.equal(await writes(),wEmotion);
 assert.deepEqual(errors,[]);await cx.close();console.log('PASS account draft identity and Hoy controls',width,daily);
}
// One disclosure cue for the full movement row, without repeated words or
// a second target. On narrow screens the chevron sits below the amount.
for(const [width,daily,zoom,route] of [[320,"v3",100,"/hoy"],[390,"actual",200,"/hoy"],[430,"v3",100,"/plan"],[1280,"actual",100,"/plan"]]){
 const fixture=structuredClone(m);fixture.txns=["Compra de supermercado","Gasolina","Transporte","Servicio eléctrico"].map((notes,i)=>({id:303+i,creationId:(i+1).toString(16).repeat(32),monthId:1,week:4,section:"variable",name:"Gastos QA",amount:[123.45,27.50,1.99,1025.01][i],date:"2026-12-24",accountId:1,sortOrder:i+1,notes}));
 const cx=await b.newContext({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  await cx.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}window.qaWrites=0;const real=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return real.call(this,k,v)};},{fixture,key,daily});
  const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(10000);await p.goto(root+"#"+route);
  if(zoom===200)await p.evaluate(()=>document.documentElement.style.setProperty("font-size","200%","important"));
  const list=p.locator(".s-txn-list").first();await list.waitFor();
  const summary=list.locator(".s-txn-row");
  const measurements=await summary.evaluateAll(rows=>rows.map(row=>{const icon=row.querySelector(".pf-detail-chevron"),value=row.querySelector(".s-txn-value"),r=row.getBoundingClientRect(),a=row.querySelector(".s-amount-out").getBoundingClientRect();return {icon:icon?.getBoundingClientRect().width||0,hidden:icon?.getAttribute("aria-hidden"),focusable:icon?.getAttribute("focusable"),layout:getComputedStyle(value).flexDirection,height:r.height,overflow:row.scrollWidth>row.clientWidth,amountOutside:a.right>r.right+1,words:row.querySelector(".s-txn-edit")?.textContent||""};}));
  assert.equal(measurements.length,4);assert.ok(measurements.every(r=>r.icon>0&&r.hidden==="true"&&r.focusable==="false"&&r.words===""&&r.height>=44&&!r.overflow&&!r.amountOutside&&r.layout===(width<700?"column":"row")));
  const row=summary.first(),icon=row.locator(".pf-detail-chevron"),bytes=await p.evaluate(k=>localStorage.getItem(k),key),writes=await p.evaluate(()=>window.qaWrites);
  await row.focus();await row.press("Enter");assert.equal(await row.getAttribute("aria-expanded"),"true");assert.equal(await icon.evaluate(el=>getComputedStyle(el).transform),"matrix(-1, 0, 0, -1, 0, 0)");assert.ok(await icon.evaluate(el=>parseFloat(getComputedStyle(el).transitionDuration)<=0.0001),"the shared reduced-motion cap is effectively immediate");
  assert.match(await row.getAttribute("aria-label"),/^Cerrar /);await row.press("Enter");assert.equal(await row.getAttribute("aria-expanded"),"false");assert.match(await row.getAttribute("aria-label"),/^Editar /);assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),bytes);assert.equal(await p.evaluate(()=>window.qaWrites),writes);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  console.log("PASS movement disclosure",width,zoom,"no repeated label, same amount, 44px, keyboard and reduced motion");
 }finally{await cx.close();}
}
// A draft can outlive a reused numeric ID after a real peer refresh.
for(const [width,daily,mutation] of [[320,"v3","modern"],[390,"actual","legacy"],[430,"v3","generation"],[390,"v3","same-modern"]]){
 const fixture=structuredClone(m);
 fixture.txns=[{id:303,creationId:mutation==="legacy"?null:"ab".repeat(16),monthId:1,week:4,section:"variable",name:"Gastos QA",amount:12.34,date:"2026-12-24",accountId:1,sortOrder:1,notes:"QA original"}];
 const cx=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  await cx.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}window.qaWrites=0;const real=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return real.call(this,k,v)};},{fixture,key,daily});
  const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));await p.goto(root+"#/hoy#mov-303");
  const row=p.locator("#mov-303"),account=row.getByRole("combobox",{name:"Cuenta",exact:true}),save=row.getByRole("button",{name:"Guardar cuenta"});await account.selectOption("2");
  const peer=await cx.newPage();await peer.clock.setFixedTime(today);await peer.goto(root+"#/hoy");await peer.locator(".s-hoy-resumen").waitFor();
  const writes=await p.evaluate(()=>window.qaWrites);
  const expected=await peer.evaluate(({key,mutation})=>{
   if(mutation==="generation"){localStorage.setItem(key+".household-generation","qa-account-replaced");return localStorage.getItem(key);}
   const m=JSON.parse(localStorage.getItem(key));Object.assign(m.txns[0],{notes:"QA nuevo",amount:99.01});
   if(mutation==="modern")m.txns[0].creationId="ff".repeat(16);
   const raw=JSON.stringify(m);localStorage.setItem(key,raw);return raw;
  },{key,mutation});
  if(mutation!=="generation")await row.getByText("QA nuevo",{exact:true}).waitFor();
  else await waitForPageState(p,k=>localStorage.getItem(k+".household-generation")==="qa-account-replaced",key);
  await save.click();
  if(mutation==="same-modern"){
   await row.locator("button.s-primary.s-small").waitFor({state:"detached"});
  }else{
   await p.getByText(mutation==="generation"?/El hogar cambió/:/El movimiento cambió/).first().waitFor();
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),expected);
   assert.equal(await p.evaluate(()=>window.qaWrites),writes);
   assert.equal(await account.inputValue(),"2","keep recoverable draft");
   // A new explicit choice reviews the current movement and household.
   await account.selectOption("1");await account.selectOption("2");await save.click();await row.locator("button.s-primary.s-small").waitFor({state:"detached"});
  }
  const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),before=JSON.parse(expected);
  assert.deepEqual(after.txns[0],{...before.txns[0],accountId:2});assert.equal(await p.evaluate(()=>window.qaWrites),writes+1);
  assert.deepEqual(errors,[]);console.log("PASS account stale draft",width,mutation,"one explicit valid write");
 }finally{await cx.close();}
}
// A dirty inline field remains mounted across a peer refresh. The draft
// must not migrate to a reused ID even if the edited field's value is equal.
for(const [width,daily,mutation,field,next] of [
 [320,"v3","modern","Monto","44.55"],
 [390,"actual","legacy","Monto","44.55"],
 [430,"v3","generation","Monto","44.55"],
 [390,"v3","modern","Método de pago","ACH QA"],
 [430,"actual","modern","Fecha","2026-12-23"],
 [390,"v3","same-modern","Monto","44.55"],
 [320,"v3","during-confirm","Monto","44.55"]
]){
 const fixture=structuredClone(m);
 fixture.txns=[{id:303,creationId:mutation==="legacy"?null:"ab".repeat(16),monthId:1,week:4,section:"variable",name:"Gastos QA",amount:12.34,date:"2026-12-24",accountId:1,sortOrder:1,notes:"QA original",method:null}];
 // For a date field, a valid date inside the same month is intentional.
 const cx=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  await cx.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}window.qaWrites=0;const real=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return real.call(this,k,v)};},{fixture,key,daily});
  const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));await p.goto(root+"#/hoy#mov-303");
  const row=p.locator("#mov-303"),input=row.getByLabel(field,{exact:true});await input.fill(next);
  const peer=await cx.newPage();await peer.clock.setFixedTime(today);await peer.goto(root+"#/hoy");await peer.locator(".s-hoy-resumen").waitFor();
  const writes=await p.evaluate(()=>window.qaWrites);
  let expected=await peer.evaluate(({key,mutation})=>{
   if(mutation==="generation"){localStorage.setItem(key+".household-generation","qa-inline-replaced");return localStorage.getItem(key);}
   const m=JSON.parse(localStorage.getItem(key));m.txns[0].notes="QA nuevo";
   if(mutation==="modern")m.txns[0].creationId="ff".repeat(16);
   if(mutation==="same-modern"||mutation==="during-confirm")m.txns[0].amount=22.33;
   const raw=JSON.stringify(m);localStorage.setItem(key,raw);return raw;
  },{key,mutation});
  if(mutation!=="generation")await row.getByText("QA nuevo",{exact:true}).waitFor();
  else await waitForPageState(p,k=>localStorage.getItem(k+".household-generation")==="qa-inline-replaced",key);
  let confirmed=0,peerError;
  p.on("dialog",async d=>{confirmed++;try{
   if(mutation==="during-confirm")expected=await peer.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));Object.assign(m.txns[0],{creationId:"ff".repeat(16),notes:"QA reemplazado mientras confirma"});const raw=JSON.stringify(m);localStorage.setItem(k,raw);return raw;},key);
  }catch(e){peerError=e;}finally{await d.accept();}});
  await input.press("Enter");
  if(mutation==="same-modern"){
   await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)).txns[0].amount===44.55,key);
   assert.equal(confirmed,1);
  }else{
   await row.getByText(/No guardado\./).waitFor();if(peerError)throw peerError;
   assert.equal(confirmed,mutation==="during-confirm"?1:0);
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),expected);assert.equal(await p.evaluate(()=>window.qaWrites),writes);
   assert.equal(await input.inputValue(),next,"do not lose the unconfirmed draft");
   await row.getByRole("button",{name:"Descartar",exact:true}).click();
   await input.fill(next);await input.press("Enter");
   const prop=field==="Monto"?"amount":field==="Fecha"?"date":"method",value=field==="Monto"?44.55:next;
   await waitForPageState(p,({key,prop,value})=>JSON.parse(localStorage.getItem(key)).txns[0][prop]===value,{key,prop,value});
  }
  const before=JSON.parse(expected),after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),prop=field==="Monto"?"amount":field==="Fecha"?"date":"method",value=field==="Monto"?44.55:next;
  // A date edit also recalculates the week according to the civil date.
  const actual=after.txns[0];assert.equal(actual[prop],value);
  assert.equal(actual.creationId,before.txns[0].creationId);assert.equal(actual.notes,before.txns[0].notes);assert.equal(actual.accountId,before.txns[0].accountId);
  if(prop!=="amount")assert.equal(actual.amount,before.txns[0].amount);
  assert.equal(await p.evaluate(()=>window.qaWrites),writes+1);assert.deepEqual(errors,[]);
  console.log("PASS inline transaction identity",width,mutation,field,"peer preserved; one reviewed write");
 }finally{await cx.close();}
}
// Blurring one edited field and immediately typing in another must not
// turn the first confirmed save into a false conflict on the same modern row.
for(const [width,daily,route,reverse,withPeer] of [[390,"v3","/hoy#mov-303",false,true],[1280,"actual","/mes/1",false,false],[430,"actual","/plan/mes/1/semana/4",true,false]]){
 const fixture=structuredClone(m);fixture.txns=[{id:303,creationId:"ab".repeat(16),monthId:1,week:4,section:"variable",name:"Gastos QA",amount:12.34,date:"2026-12-24",accountId:1,sortOrder:1,notes:"QA original"}];
 const cx=await b.newContext({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  await cx.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}window.qaWrites=0;const real=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return real.call(this,k,v)};},{fixture,key,daily});
  const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));await p.goto(root+"#"+route);
  const row=p.locator("#mov-303"),amount=row.getByLabel("Monto",{exact:true});await amount.waitFor();
  if(route.startsWith("/plan/mes/"))await row.locator(".s-mrow-more").click();
  const noteLabel=route.startsWith("/hoy")?"Concepto":"Notas";await row.getByLabel(noteLabel,{exact:true}).waitFor();
  if(withPeer){const peer=await cx.newPage();await peer.clock.setFixedTime(today);await peer.goto(root+"#/hoy");await peer.locator(".s-hoy-resumen").waitFor();}
  const writes=await p.evaluate(()=>window.qaWrites);
  // Two separate blur gestures within one turn stress the save queue rather
  // than relying on timing luck or allowing a last-write-wins full snapshot.
  await p.evaluate(({noteLabel,reverse})=>{
   const row=document.querySelector("#mov-303"),a=row.querySelector('[aria-label="Monto"]'),n=row.querySelector(`[aria-label="${noteLabel}"]`),set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set;
   const edit=(input,value)=>{input.focus();set.call(input,value);input.dispatchEvent(new Event("input",{bubbles:true}));};
   if(reverse){edit(n,"QA segunda edición");edit(a,"44.55");a.blur();}
   else{edit(a,"44.55");edit(n,"QA segunda edición");n.blur();}
  },{noteLabel,reverse});
  await waitForPageState(p,k=>{const row=JSON.parse(localStorage.getItem(k)).txns[0];return row.amount===44.55&&row.notes==="QA segunda edición";},key);
  assert.equal(await p.evaluate(()=>window.qaWrites),writes+2);assert.equal(await row.locator(".inline-edit-feedback").count(),0);assert.deepEqual(errors,[]);
  console.log("PASS two independent reviewed edits",width,route,reverse?"notes-first":"amount-first",withPeer?"live peer":"single tab");
 }finally{await cx.close();}
}
// Legacy transfer aliases and a duplicate history book must never appear
// as ordinary spending in Hoy/Pendientes or the last-7-days review.
for(const [width,daily] of [[320,"v3"],[390,"actual"],[430,"v3"]]){
 const date=new Date("2026-12-02T12:00:00-05:00"),fixture=seedToModel(initialData(date));
 fixture.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic-2026",sortOrder:1},{id:2,year:2026,month:12,kind:"history",label:"Hist Dic-2026",sortOrder:2}];
 fixture.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1}];
 const txn=(id,amount,date,extra={})=>({id,monthId:1,week:1,section:"variable",name:null,notes:"QA "+id,amount,date,accountId:1,sortOrder:id,...extra});
 fixture.txns=[txn(1,5.02,"2026-12-02"),txn(2,80.01,"2026-12-02",{transfer_group_id:99}),txn(3,90.03,"2026-12-02",{section:"transferencia"}),txn(4,99.99,"2026-12-00",{name:"Fecha inválida QA"}),txn(5,7.25,"2026-12-02",{section:"fijo",transfer_group_id:44}),txn(6,0.01,"2026-12-01",{name:"Comida"}),txn(7,5.02,"2026-12-02",{monthId:2})];
 const cx=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(date);p.setDefaultTimeout(5000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{fixture,key,daily});
  await p.goto(root+"#/hoy");const list=p.getByRole("list",{name:"Movimientos de hoy"});await list.waitFor();
  assert.deepEqual(await list.locator(".s-txn").evaluateAll(els=>els.map(el=>Number(el.id.slice(4)))),[1]);
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  if(daily==="v3"){
   await p.getByRole("group",{name:"Período de movimientos"}).getByRole("button",{name:"Semana"}).click();
   const week=p.getByRole("list",{name:"Movimientos de los últimos 7 días"});await week.waitFor();
   assert.deepEqual(await week.locator(".s-txn").evaluateAll(els=>els.map(el=>Number(el.id.slice(4)))),[1,6]);
  }
  await p.goto(root+"#/plan");
  await p.getByText(/Anotaste 2 gastos por \$5\.03 en los últimos 7 días/).waitFor();
  await p.goto(root+"#/plan/pendientes");const pendientes=p.locator(".s-pending");await pendientes.waitFor();
  assert.equal(await pendientes.locator("li").count(),1);
  assert.match(await pendientes.innerText(),/QA 1/);
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
  console.log("PASS Hoy/Pendientes/revisión sin transferencias ni historial duplicado",width,daily);
 }finally{await cx.close();}
}
}
finally{await b.close()}
