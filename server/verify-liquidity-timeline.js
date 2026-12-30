import { paycheckDefaults } from "../src/paycheck.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildLiquidityTimeline } from "../src/liquidityTimeline.js";
import { projectAccounts } from "../src/financialMap.js";
import { graficaLiquidez } from "../src/simple/hoyCatalogo.js";
import "./verify-liquidez.js";
const today="2026-12-17", tomorrow="2026-12-18", later="2026-12-19";
const txns=[
  {id:1,section:"transferencia",date:tomorrow,time:"09:00",transferGroupId:10,transferLeg:"out",accountId:1,amount:80},
  {id:2,section:"transferencia",date:tomorrow,time:"09:00",transferGroupId:10,transferLeg:"in",accountId:2,amount:80},
  {id:3,section:"variable",date:later,accountId:1,amount:400},
  {id:4,section:"variable",date:tomorrow,accountId:3,amount:60},
  {id:5,section:"ingreso",date:"2027-01-01",accountId:1,amount:1000}, // beyond range but removed from baseline
];
const state={today,accounts:{rows:[
  {id:1,name:"Checking",kind:"banco",balance:620},{id:2,name:"Savings bank",kind:"banco",balance:280},{id:3,name:"Card",kind:"tarjeta",balance:360}
]},ledger:[{month:{id:1},transactions:txns}],transfers:[{groupId:10,outId:1,inId:2,fromAccountId:1,toAccountId:2,date:tomorrow,amount:80}],plans:{pending:[
  {id:1,name:"Rent",dueDate:today,dueTime:"08:00",section:"fijo",accountId:1,amount:120},
  {id:2,name:"Payroll",dueDate:today,dueTime:"14:00",section:"ingreso",accountId:1,amount:160},
  {id:3,name:"Deposit",dueDate:later,section:"ingreso",accountId:2,amount:300},
  {id:4,name:"Unassigned expense",dueDate:tomorrow,section:"variable",amount:50},
  {id:5,name:"Unassigned income",dueDate:tomorrow,section:"ingreso",amount:100},
  {id:6,name:"Past due",dueDate:"2026-12-16",section:"fijo",accountId:1,amount:45},
  {id:7,name:"Unknown date",section:"fijo",accountId:1,amount:25},
  {id:8,name:"Unknown amount",dueDate:tomorrow,section:"fijo",accountId:1,amount:null},
  {id:9,name:"Paid",dueDate:tomorrow,section:"fijo",accountId:1,amount:100,paidTxnId:4},
]},upcoming:{rows:[{key:"r",name:"Rent",date:today,remaining:120,status:"Pendiente"},{key:"paid",date:today,remaining:0,status:"Pagado ✓"},{key:"unknown",date:later,remaining:null,status:"Pendiente"}]}};
const unchanged=JSON.stringify(state);
const pool=buildLiquidityTimeline(state,3);
assert.equal(pool.start,300);
assert.equal(pool.horizon,later);
assert.deepEqual(pool.rows.map(r=>[r.opening,r.closing,r.minimum,r.incoming,r.outgoing]),[[300,340,180,160,120],[340,340,340,0,0],[340,240,-60,300,400]]);
assert.equal(pool.nextIncome.name,"Payroll");
assert.equal(pool.nextIncome.before,180);
assert.equal(pool.minBeforeIncome,180);
assert.equal(pool.firstDeficit,later);
assert.equal(pool.firstAccountDeficit.date,today);
assert.equal(pool.firstAccountDeficit.accounts[0].minimum,-20);
assert.equal(pool.rows[2].unknownTime,true);
assert.equal(pool.minimum,-60);
assert.equal(pool.closing,projectAccounts(state,later).projectedLiquid);
assert.equal(pool.accounts.length,2);
assert.equal(pool.excluded.dueOut,120);
assert.equal(pool.excluded.dueUnknown,1);
assert.deepEqual([pool.excluded.unassignedOut,pool.excluded.unassignedIn,pool.excluded.unknownAmount,pool.excluded.undated,pool.excluded.overdueOut],[50,100,1,1,45]);
const focused=buildLiquidityTimeline(state,3,"1");
assert.equal(focused.start,100);
assert.equal(focused.minBeforeIncome,-20);
assert.equal(focused.firstDeficit,today);
assert.equal(focused.closing,-340);
assert.equal(focused.rows[1].outgoing,80);
assert.equal(buildLiquidityTimeline(state,3,"3").focus,"all");
assert.equal(buildLiquidityTimeline({...state,plans:{pending:[]}},1).nextIncome,null);
assert.equal(buildLiquidityTimeline({...state,plans:{pending:[]}},1).nextFriday,tomorrow);

// Cheque's default is the NEXT Friday, not today's Friday. This is a
// calendar reference, not an income event: all balance rows remain exact.
for(const [date,expected] of [["2026-12-24","2026-12-25"],["2026-12-25","2027-01-01"],["2026-12-26","2027-01-01"],["2027-01-01","2027-01-08"]]){
 const fixture={today:date,accounts:{rows:[{id:1,name:"QA",kind:"banco",balance:1000.01,openingBalance:1000.01}]},ledger:[],transfers:[],plans:{pending:[]},upcoming:{rows:[]}};
 const before=JSON.stringify(fixture);
 const reference=paycheckDefaults(fixture).payday;
 for(const days of [7,14,30,90]){
  const timeline=buildLiquidityTimeline(fixture,days);
  assert.equal(timeline.nextFriday,expected,"misma fecha civil en Cheque y Liquidez");
  assert.equal(timeline.nextFriday,reference);
  assert.equal(timeline.nextIncome,null,"una referencia no crea un ingreso");
  assert.equal(timeline.closing,1000.01);assert.equal(timeline.minimum,1000.01);
  assert.ok(timeline.rows.every(r=>r.incoming===0&&r.outgoing===0&&r.closing===1000.01));
 }
 assert.equal(JSON.stringify(fixture),before);
}

assert.equal(buildLiquidityTimeline({...state,accounts:{rows:[]}},1).start,0);
const sameTime={...state,plans:{pending:[{id:11,dueDate:today,dueTime:"00:00",section:"ingreso",accountId:1,amount:100},{id:12,dueDate:today,section:"variable",accountId:1,amount:200}]}};
assert.equal(buildLiquidityTimeline(sameTime,1,"1").minimum,-100,"unknown debit precedes known midnight credit");
const cardPay={...state,ledger:[{month:{id:1},transactions:[{id:1,section:"transferencia",date:tomorrow,amount:50,accountId:1,transferGroupId:22,transferLeg:"out"},{id:2,section:"transferencia",date:tomorrow,amount:50,accountId:3,transferGroupId:22,transferLeg:"in"}]}],transfers:[{groupId:22,outId:1,inId:2,fromAccountId:1,toAccountId:3,date:tomorrow,amount:50}],plans:{pending:[]},accounts:{rows:[{id:1,name:"Bank",kind:"banco",balance:50},{id:3,name:"Card",kind:"tarjeta",balance:250}]}};
assert.deepEqual(buildLiquidityTimeline(cardPay,2).rows.map(r=>[r.closing,r.outgoing]),[[100,0],[50,50]]);
// A lonely future deposit is still visible as a recorded amount, not proof
// of funds. An incomplete transfer invalidates confidence for the account
// affected within the chosen horizon, but not unrelated verified accounts.
const loneDeposit = {...state,accounts:{rows:[
  {id:1,name:"Checking",kind:"banco",balance:92.53,balanceToday:17.50},
  {id:2,name:"Savings bank",kind:"banco",balance:200,balanceToday:200}
]},ledger:[{month:{id:1},transactions:[
  {id:101,section:"transferencia",date:tomorrow,amount:75.03,accountId:1,transferLeg:"in",transferGroupId:201}
]}],plans:{pending:[]},upcoming:{rows:[]}};
const projected = projectAccounts(loneDeposit,tomorrow);
assert.equal(projected.accounts[0].projected,92.53,"recorded amount is not silently changed");
assert.equal(projected.accounts[0].provisional,true,"unverified cash cannot be confirmed");
assert.equal(projected.accounts[1].provisional,false,"unrelated account remains usable");
assert.equal(projected.provisional,true);
const projectedTimeline = buildLiquidityTimeline(loneDeposit,2,"1");
assert.equal(projectedTimeline.start,17.50);
assert.equal(projectedTimeline.closing,92.53);
assert.equal(projectedTimeline.provisional,true);
assert.equal(projectedTimeline.excluded.incompleteTransfer,1);
assert.equal(buildLiquidityTimeline(loneDeposit,1,"1").provisional,false,"outside horizon is not today's balance");
assert.equal(buildLiquidityTimeline(loneDeposit,2,"2").provisional,false);
const pastOrphan=structuredClone(loneDeposit);
pastOrphan.ledger[0].transactions[0].date=today;
pastOrphan.accounts.rows[0].balanceToday=92.53;
assert.equal(buildLiquidityTimeline(pastOrphan,1,"1").provisional,true,"historical unmatched leg affects today's certainty");
const verifiedDeposit=structuredClone(loneDeposit);
verifiedDeposit.ledger[0].transactions.push({id:102,section:"transferencia",date:tomorrow,amount:75.03,accountId:2,transferLeg:"out",transferGroupId:201});
verifiedDeposit.accounts.rows[1].balance=124.97;
assert.equal(buildLiquidityTimeline(verifiedDeposit,2).provisional,false);
assert.equal(buildLiquidityTimeline(verifiedDeposit,2).closing,217.50,"verified internal transfer conserves liquidity");

// A conflicting ledger section is not transfer evidence, even when both
// amounts and identities match. Keep recorded arithmetic provisional.
for(const [leg,section] of [[0,"ingreso"],[1,"variable"]]){
 const mixed=structuredClone(verifiedDeposit);
 mixed.ledger[0].transactions[leg].section=section;
 const snapshot=JSON.stringify(mixed),tl=buildLiquidityTimeline(mixed,2);
 assert.equal(tl.provisional,true,"mixed classification cannot certify funds");
 assert.equal(tl.excluded.incompleteTransfer,2);
 assert.equal(tl.closing,217.50,"preserve book amounts for explicit review");
 assert.equal(JSON.stringify(mixed),snapshot);
}

const unknownState=structuredClone(state);
unknownState.accounts.rows[0].balanceToday=null;
const unknown=buildLiquidityTimeline(unknownState,3);
assert.equal(unknown.start,null);
assert.equal(unknown.closing,null);
assert.equal(unknown.minimum,null);
assert.equal(unknown.minBeforeIncome,null);
assert.equal(unknown.minimumDate,null);
assert.equal(unknown.firstDeficit,null);
assert.deepEqual(unknown.unknownAccounts,[{id:"1",name:"Checking"}]);
assert.equal(unknown.provisional,true);
assert.equal(graficaLiquidez(unknownState),null,"el catálogo no dibuja una línea de ceros sin saldo inicial");
assert.equal(unknown.nextIncome.amount,160,"known flows survive unknown starting point");
assert.equal(unknown.nextIncome.before,null);
assert.equal(unknown.nextIncome.minBefore,null);
assert.deepEqual(unknown.rows.map(r=>[r.opening,r.closing,r.minimum,r.incoming,r.outgoing]),[[null,null,null,160,120],[null,null,null,0,0],[null,null,null,300,400]]);
assert.equal(buildLiquidityTimeline(unknownState,3,"2").start,200,"known account remains usable independently");
unknownState.accounts.rows[1].balanceToday=-0.01;
assert.equal(buildLiquidityTimeline(unknownState,3).firstAccountDeficit.accounts[0].minimum,-0.01,"confirmed account risk survives incomplete aggregate");
unknownState.accounts.rows[0].balanceToday=0;
unknownState.accounts.rows[0].openingBalance=0;
const zero=buildLiquidityTimeline(unknownState,3,"1");
assert.equal(zero.start,0);
assert.equal(zero.firstDeficit,today);
assert.equal(JSON.stringify(state),unchanged,"no finance mutations");
const ltCss = readFileSync(new URL("../src/pages/liquidityTimeline.css", import.meta.url), "utf8");
assert.match(ltCss, /\.lt-kpis article span,\.lt-snapshot span \{ font-size:\.8rem/, "las etiquetas de liquidez deben leerse (0.8rem)");
assert.match(ltCss, /\.lt-panel \.lt-step-btn \{ min-width:44px; min-height:44px/, "cambiar de día en liquidez debe poder tocarse (44px)");
assert.match(ltCss, /\.lt-panel \.lt-day-row \{[^}]*min-height:44px/, "cada día de liquidez debe poder tocarse (44px)");
assert.match(ltCss, /\.lt-day-labels \{ font-size:\.8rem/, "los encabezados del desglose de liquidez deben leerse (0.8rem)");
console.log("PASS liquidity timeline: exact daily reconciliation, same-day temporary deficit, before-income floor, atomic transfers, credit vs cash, excluded obligations, read-only forecast");
