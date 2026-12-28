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
// The importer must distinguish a ledger projection from a known opening.
const {bankBalanceReview}=await import('../src/banco/review.js');
const unknow={openingBalance:null,balanceToday:0};
assert.deepEqual(bankBalanceReview(unknow,-725,''),{antes:null,despues:null,banco:null,diferencia:null,aperturaAusente:true,puedeAjustar:false,error:''});
assert.equal(bankBalanceReview(unknow,-725,'-7.25').puedeAjustar,true,'equal nominal does not establish opening');
assert.equal(bankBalanceReview(unknow,0,'0').puedeAjustar,true,'observed zero needs confirmation too');
assert.equal(bankBalanceReview({openingBalance:0,balanceToday:0},-725,'-7.25').diferencia,0);
assert.equal(bankBalanceReview({openingBalance:0,balanceToday:0},-725,'-7.25').puedeAjustar,false);
assert.equal(bankBalanceReview({openingBalance:0,balanceToday:0},-725,'0').puedeAjustar,true);
assert.equal(bankBalanceReview({openingBalance:0,balanceToday:0},-725,'−7.25').banco,-725);
for(const invalid of ['1e3','1-2.00','1.250','1.005','abc'])assert.ok(bankBalanceReview(unknow,-725,invalid).error,invalid);
assert.equal(bankBalanceReview({openingBalance:1.005,balanceToday:0},-725,'-7.25').puedeAjustar,false);
assert.equal(bankBalanceReview({openingBalance:100,balanceToday:null},-725,'-7.25').despues,null);
assert.equal(bankBalanceReview({openingBalance:100,balanceToday:100},NaN,'-7.25').despues,null);
const unknownOpening={...structuredClone(base),txns:[],accounts:base.accounts.map(x=>x.id===a?{...x,openingBalance:null}:x)};
state=await api.importModel(unknownOpening,{replace:true});
const rowNew={...row,accion:'nuevo:variable:QA distinto',centavos:-725};
state=await api.importBank({accountId:a,rows:[rowNew]});
assert.equal(api.exportModel().accounts.find(x=>x.id===a).openingBalance,null,'ordinary import does not confirm opening');
assert.equal(cents(state,a),-725,'nominal amount is not observed balance');
state=await api.importBank({accountId:a,rows:[{...rowNew,ref:'b1:ded:1',centavos:-1}],bankBalance:-7.26});
assert.equal(api.exportModel().accounts.find(x=>x.id===a).openingBalance,0,'explicit matching bank balance confirms zero');
assert.equal(cents(state,a),-726);count++;
// UI concurrency validation must also cross the atomic save boundary. A
// second edit can arrive after the checked preview but before the save.
{
 const old=await load([txn(1,{accountId:null}),txn(2,{accountId:a,date:"2026-12-01"})]);
 const account=old.accounts.rows.find(x=>x.id===a),choice=review(old),target=8000;
 const sig=(st,link,delta)=>JSON.stringify([a,st.openingBalance,st.balanceToday,date,target,delta,[[row.ref,"enlazar:1",[link.bank?.ref??null,link.accountId??null,link.date??null,link.amount,link.section,link.transferGroupId??null,link.transferLeg??null]]]]);
 const approved=sig(account,choice.candidatos.find(x=>x.id===1),-1234);
 const next=api.exportModel();next.txns.find(x=>x.id===1).accountId=a;next.txns.find(x=>x.id===2).accountId=null;
 const changed=await api.importModel(next,{replace:true});
 assert.equal(cents(changed,a),cents(old,a),"same balance can conceal changed selected link");
 const snapshot=JSON.stringify(api.exportModel());
 const request={...body(row,1,a),bankBalance:80,bankBalanceApproval:approved};
 await assert.rejects(async()=>api.importBank(request),/revisa la lista|cambió/i,"stale approval must not alter opening balance");
 assert.equal(JSON.stringify(api.exportModel()),snapshot,"stale approval must preserve every row");
 const fresh=sig(changed.accounts.rows.find(x=>x.id===a),review(changed).candidatos.find(x=>x.id===1),0);
 const saved=await api.importBank({...request,bankBalanceApproval:fresh});
 assert.equal(cents(saved,a),8000);assert.equal(api.exportModel().accounts.find(x=>x.id===a).openingBalance,92.34);
 assert.equal(api.exportModel().txns.length,2);count++;
}
console.log(`PASS bank settlement: ${count} targeted fixtures; future/orphan review + atomic reject; correction, double-sided link, credit payoff, exact observed balance, genuinely separate explicit movement`);


// Source identity must be textual at the CSV write boundary. A previous
// version admitted coercible arrays, so an old backup can have one.
state=await load([]);
const cleanSnapshot=JSON.stringify(api.exportModel());
for(const ref of [["b1:fee:1"],[["b1:fee:1"]]]){
 await assert.rejects(async()=>api.importBank({accountId:a,rows:[{...rowNew,ref,centavos:-1}]}),/fila.*no es válida/);
 assert.equal(JSON.stringify(api.exportModel()),cleanSnapshot);
}
for(const ref of [["b1:fee:1"],[["b1:fee:1"]]]){
 const legacy=txn(1,{amount:.01,bank:{ref,text:"QA"}});
 state=await load([legacy]);
 const snapshot=JSON.stringify(api.exportModel());
 assert.deepEqual(api.exportModel().txns[0].bank.ref,ref,"backup must preserve legacy raw metadata");
 const canonical={...rowNew,centavos:-1,ref:"b1:fee:1"};
 const candidate=review(state,canonical);
 assert.equal(candidate.grupo,"fuera");
 assert.equal(candidate.sugerida,"omitir");
 assert.equal(candidate.referenciaDudosa,true);
 assert.match(candidate.motivo,/referencia.*no válida/);
 assert.deepEqual(candidate.candidatos,[]);
 await assert.rejects(async()=>api.importBank({accountId:a,rows:[{...canonical,ref:"b1:abc:1"},canonical]}),/referencia.*no válida/i);
 assert.equal(JSON.stringify(api.exportModel()),snapshot,"mixed batch rollback");
 // A different ref may be imported, but cannot overwrite the original raw
 // ref via a direct link even if the caller supplies that malformed value.
 await assert.rejects(async()=>api.importBank({accountId:a,rows:[{...canonical,ref:"b1:aaa:1",accion:"enlazar:1",antes:ref}]}));
 assert.equal(JSON.stringify(api.exportModel()),snapshot);
 state=await api.importBank({accountId:a,rows:[{...canonical,ref:"b1:aaa:1"}]});
 assert.equal(cents(state,a),9998);
 assert.deepEqual(api.exportModel().txns.find(t=>t.id===1).bank.ref,ref);
}
state=await load([]);
const good={...rowNew,centavos:-1,ref:"b1:fee:1"};
state=await api.importBank({accountId:a,rows:[good]});
const once=JSON.stringify(api.exportModel());
assert.equal(cents(state,a),9999);
await assert.rejects(async()=>api.importBank({accountId:a,rows:[good]}),/cambió/);
assert.equal(JSON.stringify(api.exportModel()),once);
// A canonical reference appearing on two retained movements is not a
// confirmed match. A numeric account alias also cannot prove identity.
{
 const {referenciasDudosas}=await import('../src/banco/clasificar.js');
 const repeated={...good,ref:"b1:fed:1"};
 state=await load([txn(1,{amount:.01,bank:{ref:repeated.ref,text:"QA"}}),txn(2,{amount:.01,bank:{ref:repeated.ref,text:"QA"}})]);
 const before=JSON.stringify(api.exportModel());
 const candidate=review(state,repeated);
 assert.equal(candidate.referenciaDudosa,true);assert.equal(candidate.sugerida,"omitir");
 await assert.rejects(async()=>api.importBank({accountId:a,rows:[repeated]}),/referencia.*no válida/i);
 await assert.rejects(async()=>api.importBank({accountId:a,rows:[{...repeated,ref:"b1:beef:1",accion:"enlazar:1",antes:repeated.ref}]}),/referencia.*no válida/i);
 assert.equal(JSON.stringify(api.exportModel()),before);
 const unrelated={...repeated,ref:"b1:aaaa:1",fecha:"2026-12-10",centavos:-1000,texto:"QA",crudo:"QA"};
 assert.equal(clasificar({filas:[unrelated],cuentaId:a,state,opciones:new Set(["nuevo:variable:QA","nuevo:variable:"])})[0].sugerida,"nuevo:variable:","uncertain provenance cannot train merchant category memory");
 assert.ok(referenciasDudosas([{id:3,accountId:"0"+a,bank:{ref:repeated.ref,text:"QA"}}],a).has(repeated.ref));
 assert.equal(referenciasDudosas([{id:3,accountId:b,bank:{ref:repeated.ref}}],a).size,0,"other account is not a same-account collision");
}
console.log("PASS bank reference boundary: arrays reject, legacy collisions held without rewrite, other row saves and canonical replay remains idempotent");


// Two numerical ledger rows with the same immutable operation identity are
// not safe CSV link targets even when cent/date/account evidence matches.
await blocked('repeated immutable operation ID',[
 txn(1,{creationId:'a'.repeat(32)}),txn(2,{creationId:'a'.repeat(32)})
],/identidad.*no confirmada/i);
state=await load([txn(1,{creationId:'a'.repeat(32)}),txn(2,{creationId:'b'.repeat(32)})]);
assert.deepEqual(review(state).candidatos.map(t=>t.id).sort(),[1,2]);
state=await api.importBank({accountId:a,rows:body().rows});assert.equal(api.exportModel().txns.length,2);assert.equal(cents(state,a),7532);
