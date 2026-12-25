/** Settled bank rows cannot stamp future or incomplete ledger movements. */
import assert from 'node:assert/strict';
const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),key:i=>[...m.keys()][i]??null,get length(){return m.size;}};};
globalThis.localStorage=memory();globalThis.sessionStorage=memory();
const RealDate=Date;const now=new RealDate(2026,11,24,12).getTime();
globalThis.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}};
const {clientApi:api}=await import('../src/clientStore.js');
const {compute}=await import('./finance.js');const {clasificar,cambioDeSaldo}=await import('../src/banco/clasificar.js');
const {buildBankFlow}=await import('../src/bankFlow.js');
await api.resetToSeed();let state=await api.createAccount({name:'Cuenta A',kind:'banco',openingBalance:100});
state=await api.createAccount({name:'Cuenta B',kind:'banco',openingBalance:20});state=await api.createAccount({name:'Tarjeta C',kind:'tarjeta',openingBalance:40});
const [a,b,c]=state.accounts.rows.map(x=>x.id),month=state.months.plan.find(x=>x.year===2026&&x.month===12),base=api.exportModel();
const txn=(id,attrs={})=>({id,monthId:month.id,week:4,section:'variable',name:'QA',amount:12.34,date:'2026-12-24',accountId:a,sortOrder:id,transferGroupId:null,transferLeg:null,...attrs});
const flow=(id,leg,attrs={})=>txn(id,{section:'transferencia',transferGroupId:17,transferLeg:leg,accountId:leg==='out'?a:b,...attrs});
const row={fecha:'2026-12-24',centavos:-1234,ref:'b1:abc:1',texto:'QA',crudo:'QA'};
const load=async txns=>api.importModel({...structuredClone(base),txns},{replace:true});
const review=(state,f=row,account=a)=>clasificar({filas:[f],cuentaId:account,state,opciones:{has:()=>true}})[0];
const cents=(s,id)=>Math.round(s.accounts.rows.find(x=>x.id===id).balanceToday*100);
const date='2026-12-24', body=(f=row,id=1,account=a)=>({accountId:account,rows:[{...f,accion:`enlazar:${id}`}],bankBalance:87.66});
let count=0;
async function blocked(label,txns,pattern){
  const s=await load(txns),f=review(s),snap=JSON.stringify(api.exportModel());
  assert.equal(f.grupo,'revisar',label);assert.equal(f.sugerida,'',label);assert.deepEqual(f.candidatos,[],label);assert.match(f.motivo,pattern,label);
  assert.equal(cambioDeSaldo([{fila:f,accion:f.sugerida}],{cuentaId:a,today:date}),0,label);
  await assert.rejects(async()=>api.importBank(body()),pattern,label);assert.equal(JSON.stringify(api.exportModel()),snap,label);
  await assert.rejects(async()=>api.importBank({...body(),rows:[{...row,ref:'b1:def:2',centavos:-1,accion:'nuevo:variable:QA'},...body().rows]}),pattern,label);
  assert.equal(JSON.stringify(api.exportModel()),snap,label+' atomic rollback');assert.equal((await api.state()).undo,null,label+' no phantom undo');count++;
}
await blocked('future expense',[txn(1,{date:'2026-12-26'})],/registro futuro/);
await blocked('future transfer both legs',[flow(1,'out',{date:'2026-12-26'}),flow(2,'in',{date:'2026-12-26'})],/registro futuro/);
await blocked('orphan',[flow(1,'out')],/transferencia incompleta/);
await blocked('section-only transfer',[flow(1,'out',{transferGroupId:null})],/transferencia incompleta/);
await blocked('same direction',[flow(1,'out'),flow(2,'out',{accountId:b})],/transferencia incompleta/);
await blocked('mismatch cents',[flow(1,'out'),flow(2,'in',{amount:12.33})],/transferencia incompleta/);
await blocked('different posting dates',[flow(1,'out'),flow(2,'in',{date:'2026-12-25'})],/transferencia incompleta/);
await blocked('undated pair',[flow(1,'out',{date:null}),flow(2,'in',{date:null})],/transferencia incompleta/);
await blocked('same account pair',[flow(1,'out'),flow(2,'in',{accountId:a})],/transferencia incompleta/);
await blocked('extra leg',[flow(1,'out'),flow(2,'in'),flow(3,'in',{accountId:c})],/transferencia incompleta/);
// Correction in existing editor settles the expense once; opening remains $100.
state=await load([txn(1,{date:'2026-12-26'})]);state=await api.patchTxn(1,{date});
let f=review(state);assert.equal(f.candidatos.length,1);assert.equal(cambioDeSaldo([{fila:f,accion:'enlazar:1'}],{cuentaId:a,today:date}),0);
state=await api.importBank(body());assert.equal(cents(state,a),8766);assert.equal(api.exportModel().accounts.find(x=>x.id===a).openingBalance,100);assert.equal(cents(compute(api.exportModel(),new Date(2026,11,26,12)),a),8766);assert.equal(api.exportModel().txns.length,1);count++;
// Two institutions: first bank statement links debit leg and other confirms credit leg, no new money.
for(const target of [b,c]){
  state=await load([flow(1,'out'),flow(2,'in',{accountId:target})]);f=review(state);assert.equal(f.candidatos[0].id,1);
  const before=state.accounts.rows.map(x=>[x.id,cents(state,x.id)]);state=await api.importBank(body());assert.deepEqual(state.accounts.rows.map(x=>[x.id,cents(state,x.id)]),before);
  if(target===b){const second={...row,centavos:1234,ref:'b1:ccc:1'};f=review(state,second,b);assert.equal(f.candidatos[0].id,2);state=await api.importBank({...body(second,2,b),bankBalance:32.34});assert.deepEqual(state.accounts.rows.map(x=>[x.id,cents(state,x.id)]),before);}
  else assert.equal(cents(state,c),2766,'credit card owed decreases, not cash income');
  const raw=api.exportModel();assert.equal(raw.txns.length,2);assert.equal(raw.accounts.find(x=>x.id===a).openingBalance,100);
  const directory={institutions:[{id:'a',name:'A'},{id:'b',name:'B'},{id:'c',name:'C'}],assignments:[{accountId:a,institutionId:'a'},{accountId:b,institutionId:'b'},{accountId:c,institutionId:'c'}],cards:[]};
  const bank=buildBankFlow(state,directory,{from:date,to:date});assert.equal(bank.edges[0].cents,1234);assert.equal(bank.edges[0].count,1);count++;
}
// Ordinary undated legacy row is legitimately settled by linking into same month.
state=await load([txn(1,{date:null})]);f=review(state);assert.equal(f.candidatos.length,1);state=await api.importBank(body());assert.equal(api.exportModel().txns[0].date,date);assert.equal(cents(state,a),8766);count++;
// Explicit separate transaction remains possible after the ambiguity is shown.
state=await load([txn(1,{date:'2026-12-26'})]);f=review(state);assert.equal(f.sugerida,'');state=await api.importBank({accountId:a,rows:[{...row,accion:'nuevo:variable:QA distinto'}],bankBalance:87.66});assert.equal(cents(state,a),8766);assert.equal(cents(compute(api.exportModel(),new Date(2026,11,26,12)),a),7532);assert.equal(api.exportModel().accounts.find(x=>x.id===a).openingBalance,100);assert.equal(api.exportModel().txns.length,2);count++;
console.log(`PASS bank settlement: ${count} targeted fixtures; future/orphan review + atomic reject; correction, double-sided link, credit payoff, exact observed balance, genuinely separate explicit movement`);
