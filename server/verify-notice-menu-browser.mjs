/** Compact notice menu: all live surface variants, keyboard and mobile geometry. */
import './browserFailureAnnotation.mjs';
import assert from 'node:assert/strict';import {chromium} from 'playwright';import {initialData} from './initial.js';import {seedToModel} from '../src/clientStore.js';
const root=process.env.BASE_URL||'http://127.0.0.1:4173/panel-financiero/',key='panel-financiero-model-v1',today=new Date('2026-12-16T12:00:00-05:00');const fixture=seedToModel(initialData(today));fixture.settings.paycheck={net:500,hourlyNet:0,essentials:100,weekly:100,floor:50};fixture.accounts=[{id:1,name:'Banco QA',kind:'banco',openingBalance:500,sortOrder:1}];fixture.budgetLines=[{id:1,name:'Internet QA',group:'fijo',monthlyAmount:60,dueDay:18,sortOrder:1},{id:2,name:'Electricidad QA pendiente',group:'fijo',monthlyAmount:null,dueDay:null,sortOrder:2}];fixture.plans=[{id:1,name:'Reparación QA',section:'variable',amount:300,saved:0,dueDate:'2026-12-17',accountId:1,sortOrder:1}];fixture.txns=[{id:100,monthId:fixture.months.find(m=>m.year===2026&&m.month===12).id,week:2,section:'variable',name:'Compra QA',notes:'Sin cuenta',amount:2.5,date:'2026-12-15',accountId:null,method:null,sortOrder:1}];fixture.propEvals=[{id:1,firmName:'Firma QA',cost:120,purchaseDate:'2026-12-10',status:'activa',sortOrder:1},{id:2,firmName:'Pago QA',cost:30,purchaseDate:'2026-11-10',status:'pagada',payoutAmount:null,payoutDate:'2026-12-01',sortOrder:2}];fixture.settings.syncConflicts=[{id:'qa',lista:'accounts',fila:1,ruta:['name'],queda:'Banco QA',descartado:'Antes QA'}];
const routes=[['/hoy','Previstos pendientes hasta el cobro'],['/hoy','Vence en próximos 7 días'],['/plan/cheque','Movimientos sin cuenta'],['/plan/cheque','Pagos registrados · 7 días'],['/cheque','Previstos pendientes hasta el cobro'],['/cheque','Movimientos sin cuenta'],['/inmersiva/hoy','Previstos pendientes hasta el cobro'],['/cuentas','Movimientos sin cuenta'],['/metas','Obligaciones por completar'],['/proximos','Obligaciones por completar'],['/plan/presupuesto','Costo de evaluaciones'],['/hoy/patrones','Costo de evaluaciones'],['/metas/resumen','Pagos de fondeo']];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});let total=0;try{for(const width of [320,390,430,1280]){const c=await b.newContext({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700,reducedMotion:'reduce',serviceWorkers:'block',timezoneId:'America/New_York'});await c.route('**/*',r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await c.newPage();await p.clock.setFixedTime(today);await p.addInitScript(({fixture,key})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem('panel-financiero-layout-prefs-v1',JSON.stringify({full:'patrimonial',daily:'v3'}));}},{fixture,key});p.setDefaultTimeout(8000);let errors=[];p.on('pageerror',e=>errors.push(e.message));let raw;
for(const [route,title] of width===1280?routes.filter((r,i)=>[0,4,7,9,10].includes(i)):width===430?routes.filter((r,i)=>[0,7,9].includes(i)):routes){await p.goto(root+'#'+route);const trigger=p.getByRole('button',{name:'Opciones de aviso: '+title,exact:true}).first();await trigger.waitFor();if(!raw)raw=await p.evaluate(k=>localStorage.getItem(k),key);assert.equal(await p.locator('.pf-notice-controls select').count(),0);assert.equal(await p.getByRole('menu').count(),0);assert.equal(await trigger.getAttribute('aria-expanded'),'false');const pre=await trigger.evaluate(e=>{const r=e.getBoundingClientRect();return {w:r.width,h:r.height}});assert.ok(pre.w>=43&&pre.h>=43,JSON.stringify(pre));await trigger.scrollIntoViewIfNeeded();await trigger.click();const menu=p.getByRole('menu',{name:'Opciones de aviso: '+title,exact:true});await menu.waitFor();assert.deepEqual((await menu.getByRole('menuitem').allTextContents()).map(t=>t.trim()),['Esta sesión','Hasta mañana','24 horas']);const rect=await menu.evaluate(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,w:innerWidth,h:innerHeight};});assert.ok(rect.left>=-1&&rect.right<=rect.w+1&&rect.top>=-1&&rect.bottom<=rect.h+1,JSON.stringify(rect));await p.keyboard.press('ArrowDown');assert.equal(await menu.getByRole('menuitem').and(p.locator(':focus')).count(),1);await p.keyboard.press('Escape');await menu.waitFor({state:'detached'});await trigger.and(p.locator(':focus')).waitFor();
// A deferred focus return must not steal focus from the next control
// on a slow device. Hold animation frames to force the race.
if(route==='/hoy'&&title==='Previstos pendientes hasta el cobro'){
 // After closing the notice the user may immediately reach another
 // control before the next frame.
 await trigger.click();await menu.waitFor();
 await p.evaluate(()=>{
   const original=window.requestAnimationFrame, cancel=window.cancelAnimationFrame;
   const queue=new Map();let next=-1;
   window.requestAnimationFrame=fn=>{const id=next--;queue.set(id,fn);return id;};
   window.cancelAnimationFrame=id=>{if(!queue.delete(id))cancel.call(window,id);};
   window.qaReleaseNoticeFrames=()=>{window.requestAnimationFrame=original;window.cancelAnimationFrame=cancel;for(const callback of queue.values())callback(performance.now());queue.clear();};
 });
 await p.keyboard.press('Escape');await menu.waitFor({state:'detached'});
 // Use a visible app control: focus it before the queued frame is released.
 const search=p.locator('.s-search-btn');
 await search.focus();assert.ok(await search.and(p.locator(':focus')).count(),'new target receives focus');
 await p.evaluate(()=>window.qaReleaseNoticeFrames());
 assert.ok(await search.and(p.locator(':focus')).count(),'a closing notice must not steal focus from the next target');
 assert.equal(await p.getByRole('menu').count(),0);
}
// Compare native forward/backward focus with the same Tab from the portal.
if(route==='/hoy'&&title==='Previstos pendientes hasta el cobro'){
  for(const [key,attribute] of [['Tab','data-qa-next'],['Shift+Tab','data-qa-prev']]){
    await trigger.focus();await p.keyboard.press(key);
    await p.evaluate(attr=>document.activeElement.setAttribute(attr,'yes'),attribute);
    await trigger.focus();await trigger.click();await menu.waitFor();
    await p.keyboard.press(key);await menu.waitFor({state:'detached'});
    assert.ok(await p.locator('['+attribute+']').and(p.locator(':focus')).count(),'portal '+key+' must advance to the native adjacent focus target');
    await p.evaluate(attr=>document.querySelector('['+attr+']')?.removeAttribute(attr),attribute);
  }
}
await trigger.click();await menu.waitFor();await p.mouse.click(1,1);await menu.waitFor({state:'detached'});await trigger.click();await menu.getByRole('menuitem',{name:'Hasta mañana',exact:true}).click();await menu.waitFor({state:'detached'});assert.equal(await trigger.getAttribute('data-hidden'),'true');await trigger.and(p.locator(':focus')).waitFor();await trigger.click();await menu.getByRole('menuitem',{name:'Mostrar aviso',exact:true}).click();await menu.waitFor({state:'detached'});assert.notEqual(await trigger.getAttribute('data-hidden'),'true');await trigger.and(p.locator(':focus')).waitFor();
if(route==='/hoy'&&title==='Previstos pendientes hasta el cobro'){
  // Restore may fail in browser storage but intentionally reveal the alert.
  // Its error must not vanish along with the old hidden state.
  await trigger.click();await menu.getByRole('menuitem',{name:'Hasta mañana',exact:true}).click();
  await menu.waitFor({state:'detached'});assert.equal(await trigger.getAttribute('data-hidden'),'true');
  await p.evaluate(()=>{window.qaNoticeWrite=Storage.prototype.setItem;window.qaNoticeRemove=Storage.prototype.removeItem;
    for(const method of ['setItem','removeItem']){
      const original=Storage.prototype[method];
      Storage.prototype[method]=function(key,...args){if(key.startsWith('panel-financiero-notice-prefs-v1:'))throw Error('QA storage fault');return original.call(this,key,...args);};
    }
  });
  await trigger.click();await menu.getByRole('menuitem',{name:'Mostrar aviso',exact:true}).click();
  assert.notEqual(await trigger.getAttribute('data-hidden'),'true');
  const failure=menu.getByRole('alert');await failure.waitFor();assert.match(await failure.innerText(),/No se pudo eliminar la preferencia guardada/);
  assert.ok(await menu.getByRole('menuitem').and(p.locator(':focus')).count());
  await p.evaluate(()=>{Storage.prototype.setItem=window.qaNoticeWrite;Storage.prototype.removeItem=window.qaNoticeRemove;delete window.qaNoticeWrite;delete window.qaNoticeRemove;});
  await menu.getByRole('menuitem',{name:'Hasta mañana',exact:true}).click();await menu.waitFor({state:'detached'});
  await trigger.click();await menu.getByRole('menuitem',{name:'Mostrar aviso',exact:true}).click();await menu.waitFor({state:'detached'});
  assert.notEqual(await trigger.getAttribute('data-hidden'),'true');
  // Reject the write without throwing, as an unavailable browser store may.
  // Report the storage failure, keep the warning visible and allow retry.
  await p.evaluate(()=>{window.qaNoticeWrite=Storage.prototype.setItem;Storage.prototype.setItem=function(k,...args){if(k.startsWith('panel-financiero-notice-prefs-v1:'))return;return window.qaNoticeWrite.call(this,k,...args);};});
  await trigger.click();await menu.getByRole('menuitem',{name:'Hasta mañana',exact:true}).click();
  const noWrite=menu.getByRole('alert');await noWrite.waitFor();assert.match(await noWrite.innerText(),/No se pudo guardar la preferencia/);
  assert.notEqual(await trigger.getAttribute('data-hidden'),'true');
  await p.evaluate(()=>{Storage.prototype.setItem=window.qaNoticeWrite;delete window.qaNoticeWrite;});
  await menu.getByRole('menuitem',{name:'Hasta mañana',exact:true}).click();await menu.waitFor({state:'detached'});
  assert.equal(await trigger.getAttribute('data-hidden'),'true');
  await p.evaluate(()=>{window.qaNoticeWrite=Storage.prototype.setItem;window.qaNoticeRemove=Storage.prototype.removeItem;
    for(const method of ['setItem','removeItem']){const original=Storage.prototype[method];Storage.prototype[method]=function(k,...args){if(k.startsWith('panel-financiero-notice-prefs-v1:'))return;return original.call(this,k,...args);};}
  });
  await trigger.click();await menu.getByRole('menuitem',{name:'Mostrar aviso',exact:true}).click();
  assert.notEqual(await trigger.getAttribute('data-hidden'),'true');
  await menu.getByRole('alert').waitFor();assert.match(await menu.getByRole('alert').innerText(),/No se pudo eliminar la preferencia guardada/);
  await p.evaluate(()=>{Storage.prototype.setItem=window.qaNoticeWrite;Storage.prototype.removeItem=window.qaNoticeRemove;delete window.qaNoticeWrite;delete window.qaNoticeRemove;});
  await menu.getByRole('menuitem',{name:'Hasta mañana',exact:true}).click();await menu.waitFor({state:'detached'});
  await trigger.click();await menu.getByRole('menuitem',{name:'Mostrar aviso',exact:true}).click();await menu.waitFor({state:'detached'});
  assert.notEqual(await trigger.getAttribute('data-hidden'),'true');
}
assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),raw);assert.deepEqual(errors,[]);console.log('PASS',width,route,title,'menu hidden/open/arrow/Escape/outside/pause/restore/focus, model unchanged');total++;}
await p.goto(root+'#/herramientas/avisos');const critical=p.locator('.nc-notice[data-policy="never"]').first();await critical.waitFor();assert.equal(await critical.locator('button.pf-notice-trigger,button[aria-label^="Ocultar temporalmente"],button[aria-label^="Reducir temporalmente"]').count(),0);await c.close();} }finally{await b.close();}console.log('PASS',total,'surface checks plus critical protection');
