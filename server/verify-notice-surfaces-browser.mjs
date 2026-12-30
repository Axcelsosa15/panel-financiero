/** Financial page notices compact only explanatory detail, never certainty or validation. */
import './browserFailureAnnotation.mjs';
import assert from 'node:assert/strict';import {chromium} from 'playwright';import {initialData} from './initial.js';import {seedToModel} from '../src/clientStore.js';
const root=process.env.BASE_URL||'http://127.0.0.1:4173/panel-financiero/',key='panel-financiero-model-v1',today=new Date('2026-12-16T12:00:00-05:00');
const fixture=seedToModel(initialData(today));fixture.settings.paycheck={net:500,hourlyNet:0,essentials:100,weekly:100,floor:50};fixture.accounts=[{id:1,name:'Banco QA',kind:'banco',openingBalance:500,sortOrder:1}];fixture.budgetLines=[{id:1,name:'Internet QA',group:'fijo',monthlyAmount:60,dueDay:18,sortOrder:1},{id:2,name:'Electricidad QA pendiente',group:'fijo',monthlyAmount:null,dueDay:null,sortOrder:2}];fixture.plans=[{id:1,name:'Reparación QA',section:'variable',amount:300,saved:0,dueDate:'2026-12-17',accountId:1,sortOrder:1}];fixture.txns=[{id:100,monthId:fixture.months.find(m=>m.year===2026&&m.month===12).id,week:2,section:'variable',name:'Compra QA',notes:'Sin cuenta',amount:2.5,date:'2026-12-15',accountId:null,method:null,sortOrder:1}];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{for(const width of [320,390,430]){const cx=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:3,reducedMotion:'reduce',serviceWorkers:'block',timezoneId:'America/New_York'});await cx.route('**/*',r=>r.request().url().startsWith(root)?r.continue():r.abort());await cx.addInitScript(({key,fixture})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem('panel-financiero-layout-prefs-v1',JSON.stringify({full:'patrimonial',daily:'v3'}));}window.qaWrites=0;const old=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return old.call(this,k,v)};},{key,fixture});const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(12000);const errors=[];p.on('pageerror',e=>errors.push(e.message));const read=()=>p.evaluate(k=>localStorage.getItem(k),key),writes=()=>p.evaluate(()=>window.qaWrites),go=async route=>{await p.evaluate(route=>location.hash=route,route);await p.waitForURL(url=>url.hash===route||url.hash.startsWith(route+'?'));};
await p.goto(root+'#/hoy');const pending=p.locator('[aria-label="Previstos pendientes hasta el cobro"]');await pending.waitFor();const before=await read(),w0=await writes();assert.match(await pending.innerText(),/\$300\.00/);assert.match(await p.locator('.s-v3-paycheck').innerText(),/Margen provisional sin previstos pendientes/);
const pause=scope=>scope.locator('.pf-notice-trigger:not([data-hidden="true"])'),restore=scope=>scope.locator('.pf-notice-trigger[data-hidden="true"]');
const hide=async(scope,mode)=>{await pause(scope).click();await p.getByRole('menu').getByRole('menuitem',{name:{session:'Esta sesión',day:'Hasta mañana','24h':'24 horas'}[mode],exact:true}).click();};
const show=async scope=>{await restore(scope).click();await p.getByRole('menu').getByRole('menuitem',{name:'Mostrar aviso',exact:true}).click();};
await hide(pending,'day');await restore(pending).waitFor();assert.match(await pending.innerText(),/margen sigue provisional/i);assert.doesNotMatch(await pending.innerText(),/\$300\.00/);assert.match(await p.locator('.s-v3-paycheck').innerText(),/Margen provisional sin previstos pendientes/);await restore(pending).and(p.locator(':focus')).waitFor();assert.equal(await writes(),w0,"pause does not write model");if(width===390&&process.env.EVIDENCE_DIR)await p.locator('.s-v3-paycheck').screenshot({path:process.env.EVIDENCE_DIR+'/notice-pending-compact-390.png'});
await p.locator('.s-v3-paycheck').getByRole('link',{name:'Ver el plan del cheque →'}).click();await pending.waitFor();await restore(pending).waitFor();const w1=await writes();assert.match(await p.locator('.s-cheque-hero').innerText(),/Margen provisional sin previstos/i);assert.doesNotMatch(await pending.innerText(),/\$300\.00/);await show(pending);await pause(pending).waitFor();assert.match(await pending.innerText(),/\$300\.00/);
const unassigned=p.locator('.s-cheque-warn').filter({hasText:/movimiento sin cuenta/});await unassigned.waitFor();await hide(unassigned,'session');await restore(unassigned).waitFor();assert.match(await unassigned.innerText(),/1 movimiento sin cuenta.*No se incluye/);assert.ok(await unassigned.getByRole('link',{name:'Asignar cuenta'}).isVisible());assert.equal(await writes(),w1);
await p.goto(root+'#/cuentas');const quality=p.locator('.aw-alerts li').filter({hasText:/Movimientos sin cuenta/});await quality.waitFor();await restore(quality).waitFor();const w2=await writes();assert.match(await quality.innerText(),/Movimientos sin cuenta · 1/);await show(quality);assert.ok(await pause(quality).isVisible());assert.equal(await writes(),w2);
await p.goto(root+'#/metas');const incomplete=p.getByRole('region',{name:'Obligaciones por completar'});await incomplete.waitFor();const w3=await writes();assert.match(await incomplete.innerText(),/Electricidad QA pendiente/);await hide(incomplete,'24h');await restore(incomplete).waitFor();assert.match(await incomplete.innerText(),/Por completar.*obligación necesita datos/);assert.doesNotMatch(await incomplete.innerText(),/Electricidad QA pendiente/);assert.match(await incomplete.innerText(),/vencimientos pueden estar incompletos/i);await show(incomplete);assert.match(await incomplete.innerText(),/Electricidad QA pendiente/);assert.equal(await writes(),w3);
await p.goto(root+'#/hoy');await pending.waitFor();const w4=await writes();
const weekly=p.locator('.s-senal').filter({hasText:'Vence en próximos 7 días'});await weekly.waitFor();const status=await weekly.locator('.s-list-main small').innerText(),value=await weekly.locator('.s-senal-value').innerText();assert.ok(await weekly.locator('.s-senal-items').count());await hide(weekly,'session');await restore(weekly).waitFor();assert.equal(await weekly.locator('.s-senal-items').count(),0);assert.equal(await weekly.locator('.s-list-main small').innerText(),status);assert.equal(await weekly.locator('.s-senal-value').innerText(),value);await show(weekly);assert.ok(await weekly.locator('.s-senal-items').count());
await hide(pending,'day');await restore(pending).waitFor();assert.equal(await read(),before);assert.equal(await writes(),w4,'pause/restore does not write model after route mount');
// New financial evidence with the same count and exact total, not just count/rounded text.
await p.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.plans[0].id=2;m.plans[0].name='Nueva reparación QA';localStorage.setItem(k,JSON.stringify(m));},key);const replacement=await read();await p.reload();await pending.waitFor();await pause(pending).waitFor();assert.match(await pending.innerText(),/\$300\.00/);assert.match(await p.locator('.s-v3-paycheck').innerText(),/Margen provisional sin previstos pendientes/);assert.equal(await read(),replacement);
assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(await p.locator('.pf-notice-trigger').evaluateAll(els=>els.filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.height&&r.height<44;}).map(e=>e.outerHTML)),[]);assert.deepEqual(errors,[]);
 // Resolve two missing accounts using the actual review tool, then undo.
 // A recurrence with identical original evidence must be active again.
 await p.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.txns.push({...m.txns.find(t=>t.id===100),id:101,name:'Otra compra QA',amount:3.75,sortOrder:2});localStorage.setItem(k,JSON.stringify(m));},key);
 await p.reload();
 await p.goto(root+'#/herramientas/avisos');
 const center=p.locator('.notice-center'),accountNotice=center.locator('[data-notice-id="accounts:unassigned"]');
 await accountNotice.waitFor();
 await center.getByLabel("Duración al ocultar o reducir").selectOption("24h");
 await accountNotice.getByRole('button',{name:/Reducir temporalmente/}).click();await accountNotice.waitFor({state:'detached'});
 await p.goto(root+'#/detalle#sin-cuenta');
 const bulk=p.getByRole('region',{name:'Asignar cuenta en grupo'});
 await bulk.waitFor();await bulk.getByLabel('Cuenta para todos').selectOption('1');
 await bulk.getByRole('button',{name:/Revisar grupo/}).click();
 await bulk.getByRole('button',{name:/Aplicar asignación/}).click();
 await bulk.getByText('Cuenta asignada a 2 movimientos.',{exact:true}).waitFor();
 assert.equal(JSON.parse(await read()).txns.filter(t=>[100,101].includes(t.id)&&t.accountId===1).length,2);
 p.once("dialog",d=>d.accept());
 await bulk.getByRole('button',{name:/Deshacer asignación del grupo/}).click();
 await bulk.getByText(/Asignación deshecha/).waitFor();
 assert.equal(JSON.parse(await read()).txns.filter(t=>[100,101].includes(t.id)&&t.accountId==null).length,2);
 await p.goto(root+'#/herramientas/avisos');
 await accountNotice.waitFor();
 assert.ok(await accountNotice.getByRole('button',{name:/Reducir temporalmente/}).isVisible());
 assert.match(await accountNotice.innerText(),/2 movimientos necesitan/);
 assert.deepEqual(errors,[]);
 console.log('PASS resolved account notices recur active after actual assign/undo',width);
 await cx.close();console.log('PASS page notices 320/390/430',width,'shared pause/restore, equal total new ID reappears, permanent provisional and repair markers, no model writes, 44px controls');}}
finally{await b.close()}
