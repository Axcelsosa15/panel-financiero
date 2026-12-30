/** Three-year stress: 38 synthetic financial accounts, 24 synthetic creditors,
 * 24 historical + 12 plan months, actual CRUD and recovery under 5 MiB of
 * character-counted storage. Independent cents oracle; no production data. */
import assert from "node:assert/strict";
import {performance} from "node:perf_hooks";
import {initialData} from "./initial.js";
import {seedToModel,clientApi as api} from "../src/clientStore.js";
import {monthLabel} from "./finance.js";
import {STORAGE_KEY} from "../src/storageSafety.js";
import {HISTORY_KEY,HISTORY_MAX_CHARS} from "../src/backupHistory.js";
import {ensayarRestauracion} from "./ensayo-restauracion.js";
const weeks=Number(process.env.QA_SCALE_WEEKS||156),limit=5*1024*1024,start=performance.now();
assert.ok(Number.isInteger(weeks)&&weeks>0&&weeks<=156);
const map=new Map();let peak=0,quotaErrors=0;
function used(){return [...map].reduce((sum,[k,v])=>sum+k.length+v.length,0);}
globalThis.localStorage={getItem:k=>map.get(k)??null,setItem(k,v){v=String(v);const next=used()-(map.has(k)?k.length+map.get(k).length:0)+k.length+v.length;if(next>limit){quotaErrors++;const e=new Error("QuotaExceededError");e.name="QuotaExceededError";throw e;}map.set(k,v);peak=Math.max(peak,next);},removeItem:k=>map.delete(k)};
const m=seedToModel(initialData(new Date(2026,11,1))),sections=["ingreso","fijo","variable","ahorro","deuda"],cents=n=>Math.round(Number(n)*100);
for(let i=24;i>0;i--){const d=new Date(2026,11-i,1);m.months.push({id:100+i,label:monthLabel(d.getFullYear(),d.getMonth()+1),year:d.getFullYear(),month:d.getMonth()+1,kind:"history",sortOrder:100+i});}
m.household.name="Hogar de escala QA";
m.accounts=Array.from({length:38},(_,i)=>({id:i+1,name:"Cuenta QA "+(i+1),kind:i%7===0?"tarjeta":i%5===0?"efectivo":"banco",openingBalance:(i%6===0?-1000:20000+i*1731)/100,sortOrder:i+1}));
m.debts=Array.from({length:24},(_,i)=>({id:i+1,name:"Acreedor QA "+(i+1),currentBalance:(35000+i*24531)/100,originalBalance:(50000+i*25000)/100,apr:.04+(i%10)*.025,minPayment:(2500+i%8*675)/100,dueDay:1+i%28,sortOrder:i+1}));
map.set(STORAGE_KEY,JSON.stringify(m));await api.clearUndo();
const account=new Map(m.accounts.map(a=>[a.id,cents(a.openingBalance)])),kind=new Map(m.accounts.map(a=>[a.id,a.kind]));
const totals=new Map(m.months.map(m=>[m.id,Object.fromEntries(sections.map(s=>[s,0]))]));
const debtPaid=new Map(m.debts.map(d=>[d.id,0]));let txCount=0,transfers=0,plans=0,actions=0;
let rng=20261222;function rand(max){rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng%max;}
const cash=m.accounts.filter(a=>a.kind!=="tarjeta").map(a=>a.id),cards=m.accounts.filter(a=>a.kind==="tarjeta").map(a=>a.id),durations=[];
const dateOf=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
const shift=(id,delta)=>account.set(id,account.get(id)+delta);
async function timed(fn){const start=performance.now();const result=await fn();durations.push(performance.now()-start);actions++;return result;}
function check(state,at){
 const live=api.exportModel();
 assert.equal(live.txns.length,txCount,at+" rows");assert.equal(live.plans.length,plans,at+" plans");assert.equal(state.transfers.length,transfers,at+" transfers");
 assert.equal(new Set(live.txns.map(t=>t.id)).size,txCount,at+" unique ids");
 for(const row of state.accounts.rows)assert.equal(cents(row.balance),account.get(row.id),at+" account "+row.id);
 const liquid=cash.reduce((n,id)=>n+account.get(id),0),debt=m.debts.reduce((n,row)=>n+cents(row.currentBalance),0);
 assert.equal(cents(state.balance.liquid),liquid,at+" liquid");assert.equal(cents(state.balance.netWorth),liquid-debt,at+" net");
 for(const row of state.debts.rows)assert.equal(cents(row.totalPaid),debtPaid.get(row.id),at+" debt credits "+row.id);
 for(const row of state.ledger){const oracle=totals.get(row.month.id);for(const s of sections)assert.equal(cents(row[s]),oracle[s],at+" "+row.month.label+" "+s);}
 for(const s of sections)assert.equal(cents(state.annual.totals[s]),m.months.filter(x=>x.kind==="plan").reduce((sum,x)=>sum+totals.get(x.id)[s],0),at+" annual "+s);
 const history=map.get(HISTORY_KEY);assert.ok(!history||history.length<=HISTORY_MAX_CHARS,"daily history cap");
 assert.ok(used()<=limit,"simulated browser quota");
 const sorted=durations.slice().sort((a,b)=>a-b),p95=sorted[Math.floor(sorted.length*.95)]||0;
 console.log("PASS",at,"rows",txCount,"actions",actions,"live chars",map.get(STORAGE_KEY).length,"all storage",used(),"p95 mutation ms",Math.round(p95),"elapsed",Math.round((performance.now()-start)/1000)+"s");
}
for(let w=0;w<weeks;w++){
 const date=new Date(2024,11,1+w*7),at=dateOf(date),month=m.months.find(x=>x.year===date.getFullYear()&&x.month===date.getMonth()+1);
 const day=date.getDate(),week=day<=7?1:day<=14?2:day<=21?3:4;assert.ok(month);
 const common={monthId:month.id,week,date:at};
 function book(section,id,amount,debtId){
  totals.get(month.id)[section]+=amount;
  if(debtId!=null)debtPaid.set(debtId,debtPaid.get(debtId)+amount);
  // Tarjeta: compra sube lo debido; ingreso (reembolso), deuda y ahorro lo bajan (sprint I, AUD-014).
  shift(id,kind.get(id)==="tarjeta"?["fijo","variable"].includes(section)?amount:-amount:section==="ingreso"?amount:-amount);
  txCount++;
 }
 async function txn(section,id,amount,name,debtId){
  await timed(()=>api.createTxn({...common,section,accountId:id,amount:amount/100,name}));book(section,id,amount,debtId);
 }
 async function transfer(from,to,amount){
  await timed(()=>api.createTransfer({...common,fromAccountId:from,toAccountId:to,amount:amount/100,notes:"QA semanal "+w}));
  shift(from,kind.get(from)==="tarjeta"?amount:-amount);shift(to,kind.get(to)==="tarjeta"?-amount:amount);txCount+=2;transfers++;
 }
 const bank=cash[w%cash.length];
 await txn("ingreso",bank,45000+rand(35000),"Cheque QA "+w);
 for(let i=0;i<18;i++){
  const id=i%3===0?cards[(w+i)%cards.length]:cash[(w*3+i)%cash.length];
  await txn(i%7===0?"fijo":"variable",id,100+rand(8500),"Gasto QA "+w+"-"+i);
 }
 for(let i=0;i<6;i++){
  const d=m.debts[(w*6+i)%24];await txn("deuda",bank,500+rand(7500),d.name,d.id);
 }
 await transfer(bank,cash[(w+1)%cash.length],500+rand(3000));
 await transfer(bank,cards[w%cards.length],500+rand(8000));
 await transfer(cards[(w+1)%cards.length],bank,200+rand(1500));
 const name="Previsto QA "+w,amount=300+rand(5000);
 await timed(()=>api.createPlan({name,section:"variable",amount:amount/100,dueDate:at,accountId:bank}));plans++;
 const plan=api.exportModel().plans.find(x=>x.name===name);
 await timed(()=>api.payPlan(plan.id,{amount:amount/100,date:at,accountId:bank}));book("variable",bank,amount);
 await txn("ahorro",bank,500+rand(1500),"Reserva QA "+w);
 if((w+1)%13===0||w+1===weeks)check(await api.state(),"week "+(w+1));
}
const before=api.exportModel(),trial=await ensayarRestauracion({formatVersion:1,...before});
assert.equal(trial.ok,true,JSON.stringify(trial.fallas));
const raw=map.get(STORAGE_KEY);
try{
 await api.resetToSeed();assert.equal(api.exportModel().txns.length,0);await api.restoreBackup();
 assert.deepEqual(api.exportModel().txns,before.txns);
 console.log("PASS scale reset/restoration",before.txns.length,"rows");
}catch(e){
 assert.match(e.message,/almacenamiento.*lleno/);
 assert.equal(map.get(STORAGE_KEY),raw,"failed quota reset cannot replace model");
 console.log("PASS scale reset safely blocked by quota; external JSON required");
}
console.log("SUMMARY",JSON.stringify({weeks,txCount,transfers,plans,actions,peakChars:peak,quotaErrors,elapsedSeconds:Math.round((performance.now()-start)/1000)}));
