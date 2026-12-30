import assert from "node:assert/strict";
import { initialData } from "./initial.js";
import { compute } from "./finance.js";
import { seedToModel } from "../src/clientStore.js";
import { buildCashForecast } from "../src/cashForecast.js";

const today = new Date(2026, 11, 16, 12);
function fixture({ unknown = false, net = 500 } = {}) {
  const model = seedToModel(initialData(today));
  model.accounts = [{ id: 1, name: "Banco QA", kind: "banco", openingBalance: unknown ? null : 100, sortOrder: 1 }];
  model.budgetLines = [
    { id: 1, group: "fijo", name: "Teléfono QA", monthlyAmount: 20, dueDay: 18, sortOrder: 1 },
    { id: 2, group: "fijo", name: "Servicio QA", monthlyAmount: 80, dueDay: 19, sortOrder: 2 },
  ];
  model.debts = []; model.plans = []; model.txns = [];
  model.settings.paycheck = { ...model.settings.paycheck, net, weekly: 50, floor: 0, essentials: 0, extra: 0, hourlyNet: 0 };
  return { ...compute(model, today), settings: model.settings };
}
const state = fixture(), before = JSON.stringify(state);
const regular = buildCashForecast(state, { days: 14 });
const delayed = buildCashForecast(state, { days: 14, nextPaydayDelayDays: 2 });
const row = (forecast, date) => forecast.rows.find(r=>r.date===date);
assert.equal(regular.recovery.baseline.requiredUpfront,0);
assert.equal(delayed.recovery.baseline.requiredUpfront,50,"A delayed paycheck cannot cover a bill on the previous day retroactively");
assert.equal(delayed.recovery.baseline.firstDeficit,"2026-12-19");
assert.equal(row(delayed,"2026-12-18").incoming,0);
assert.equal(row(delayed,"2026-12-18").weekly,50,"Do not shift the spending envelope to pretend it is avoided");
assert.equal(row(delayed,"2026-12-20").incoming,500);
assert.equal(row(delayed,"2026-12-25").incoming,500,"Later paychecks remain on their original dates");
assert.equal(delayed.closing,regular.closing,"A deposit delayed within the same horizon is neither duplicated nor lost");
assert.deepEqual(delayed.timingScenario,{scheduledNextPayday:"2026-12-18",modeledNextPayday:"2026-12-20",delayDays:2,conditional:true});
assert.equal(JSON.stringify(state),before);
console.log("PASS timing sensitivity: exact dates, cash shortfall, unchanged spending and later paychecks");

const outside = buildCashForecast(state,{days:4,nextPaydayDelayDays:2});
assert.equal(outside.closing,-50,"Never credit a delayed deposit beyond horizon");
assert.equal(outside.rows.some(r=>r.incoming>0),false);
assert.equal(outside.recovery.baseline.requiredUpfront,50);
const explicitZero = buildCashForecast(state,{days:14,nextPaydayDelayDays:0});
assert.deepEqual(explicitZero.rows,regular.rows,"Zero delay preserves canonical rows");
for(const value of [null,-1,7,1.5,"2",NaN,Infinity]){
  const invalid=buildCashForecast(state,{days:14,nextPaydayDelayDays:value});
  assert.equal(invalid.invalidScenario,true);assert.equal(invalid.recovery.status,"unavailable");assert.equal(invalid.closing,null);
}
for(const options of [{matchPaycheck:true,nextPaydayDelayDays:1},{nextNet:0,nextPaydayDelayDays:1}]){
  const invalid=buildCashForecast(state,{days:14,...options});assert.equal(invalid.invalidScenario,true);assert.equal(invalid.recovery.status,"unavailable");
}
for(let n=1;n<=6;n++){
  const f=buildCashForecast(state,{days:30,nextPaydayDelayDays:n});
  const expected=new Date(Date.UTC(2026,11,18+n)).toISOString().slice(0,10);
  assert.equal(f.timingScenario.modeledNextPayday,expected);
  assert.equal(row(f,expected).incoming,500);assert.equal(row(f,"2026-12-18").incoming,0);
  assert.equal(row(f,"2026-12-18").weekly,50);
  assert.equal(row(f,"2026-12-25").incoming,500);
  assert.equal(f.closing,buildCashForecast(state,{days:30}).closing);
}
assert.equal(buildCashForecast(fixture({net:0}),{days:14,nextPaydayDelayDays:2}).recovery.status,"unavailable");
assert.equal(JSON.stringify(state),before);
console.log("PASS delay boundaries 0–6, horizon, no-income, malformed values and Cheque contract");

const {compareRecoveryScenarios}=await import("../src/strategicScenarios.js");
const comparison=compareRecoveryScenarios(state,{days:14,variants:[
  {id:"delay",nextPaydayDelayDays:2},
  {id:"cut",label:"Retener gasto semanal",nextPaydayDelayDays:2,maxWeeklyCut:"50.00"},
  {id:"next-zero",nextNet:0},
]});
assert.equal(comparison.baseline.result.requiredUpfront,0);
assert.equal(comparison.variants[0].result.requiredUpfront,50);
assert.equal(comparison.variants[0].differenceFromBaseline.requiredUpfrontReduction,-50);
assert.equal(comparison.variants[1].result.requiredUpfront,0);
assert.equal(comparison.variants[1].result.weeklyCut,50);
assert.equal(comparison.variants[1].beforeBoundedRelief.requiredUpfront,50);
assert.equal(comparison.variants[2].effectiveNextNet,0);
assert.ok(comparison.conditional&&comparison.readOnly&&comparison.modelOnly);
assert.equal(comparison.lowestCapitalRequired.amount,0);
assert.deepEqual(comparison.lowestCapitalRequired.ids,["baseline","cut"],"Do not hide doing nothing or break a tie with an arbitrary recommendation");
for(const variant of [
  {id:"negative",weekly:-1},{id:"null",weekly:null},{id:"exponent",weekly:"1e3"},{id:"cent",nextNet:"12.345"},
  {id:"cash",cash:1000},{id:"floor",floor:0},{id:"empty"},{id:"too-late",nextPaydayDelayDays:7},
]){
  const c=compareRecoveryScenarios(state,{days:14,variants:[variant]});
  assert.equal(c.variants[0].status,"unavailable");assert.equal(c.lowestCapitalRequired,null);
}
for(const options of [null,{variants:[]},{days:100,variants:[{id:"x",weekly:0}]},{days:"14",variants:[{id:"x",weekly:0}]},{variants:[{id:"x",weekly:0},{id:"x",weekly:1}]},{variants:[{id:"baseline",weekly:0}]}]){
  assert.equal(compareRecoveryScenarios(state,options).status,"unavailable");
}
assert.equal(compareRecoveryScenarios(fixture({unknown:true}),{variants:[{id:"a",nextNet:500}]}).status,"unavailable");
assert.equal(JSON.stringify(state),before,"Comparisons never mutate source records");
console.log("PASS scenario comparison: explicit assumptions, exact deltas, ties, unavailable and no mutation");

assert.equal(compareRecoveryScenarios(null,{variants:[{id:"x",weekly:0}]}).status,"unavailable");
assert.equal(compareRecoveryScenarios({...state,today:"2026-12-32"},{variants:[{id:"x",weekly:0}]}).status,"unavailable");
const uncertainModel = seedToModel(initialData(today));
uncertainModel.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1}];
uncertainModel.budgetLines=[];uncertainModel.debts=[];uncertainModel.plans=[];
uncertainModel.txns=[{id:1,monthId:uncertainModel.months[0].id,week:3,section:"variable",name:"Sin cuenta QA",amount:12.34,date:"2026-12-16",accountId:null,sortOrder:1}];
uncertainModel.settings.paycheck={...state.settings.paycheck};
const uncertain={...compute(uncertainModel,today),settings:uncertainModel.settings};
const provisionalComparison=compareRecoveryScenarios(uncertain,{days:14,variants:[{id:"x",weekly:0}]});
assert.equal(provisionalComparison.status,"provisional");
assert.equal(provisionalComparison.variants[0].status,"provisional");
assert.equal(provisionalComparison.lowestCapitalRequired,null,"A provisional forecast does not justify a definitive best scenario");

// Independently check timeline conservation over many bounded scenarios,
// including year transitions, leap days, horizon truncation and overlapping
// ordinary obligations. The original canonical sequence is authoritative.
let seed=13142;
const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
const cents=n=>Math.round(n*100);
const calendarCases=[new Date(2026,11,30,12),new Date(2028,1,25,12),new Date(2027,2,10,12),new Date(2027,10,3,12),new Date(2027,0,31,12)];
let checked=0,inside=0,outsideCount=0;
for(let i=0;i<300;i++){
  const day=calendarCases[i%calendarCases.length],m=seedToModel(initialData(day));
  m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:rand(50000)/100,sortOrder:1}];
  m.debts=[];m.txns=[];m.plans=[];
  m.budgetLines=Array.from({length:3},(_,j)=>({id:j+1,group:"fijo",name:`Obligación QA ${j}`,monthlyAmount:(1+rand(15000))/100,dueDay:1+rand(28),sortOrder:j+1}));
  m.settings.paycheck={...state.settings.paycheck,net:(1+rand(90000))/100,weekly:rand(5000)/100,floor:rand(1000)/100};
  const input={...compute(m,day),settings:m.settings},frozen=JSON.stringify(input),days=1+rand(30),delay=1+rand(6),nextNet=(1+rand(70000))/100;
  const ref=buildCashForecast(input,{days,nextNet});
  const alt=buildCashForecast(input,{days,nextNet,nextPaydayDelayDays:delay});
  assert.equal(alt.invalidScenario,false);
  const from=alt.timingScenario.scheduledNextPayday,to=alt.timingScenario.modeledNextPayday;
  const existsFrom=ref.rows.some(r=>r.date===from),existsTo=alt.rows.some(r=>r.date===to);
  if(existsFrom&&existsTo)inside++;else if(existsFrom)outsideCount++;
  for(let j=0;j<days;j++){
    const r=ref.rows[j],q=alt.rows[j];
    assert.equal(r.date,q.date);
    assert.equal(r.weekly,q.weekly);assert.equal(r.outgoing,q.outgoing);
    const expected=cents(r.incoming)+(r.date===to?cents(nextNet):0)-(r.date===from?cents(nextNet):0);
    assert.equal(cents(q.incoming),expected);
    if(r.date===from)assert.equal(q.payday,false);else if(r.date===to)assert.equal(q.payday,true);else assert.equal(q.payday,r.payday);
    assert.equal(cents(q.closing),cents(q.opening)-cents(q.outgoing)+cents(q.incoming)-cents(q.weekly));
  }
  assert.equal(cents(alt.closing)-cents(ref.closing),existsFrom&&!existsTo?-cents(nextNet):0);
  const minimum=Math.min(...alt.rows.map(r=>cents(r.low)));
  assert.equal(cents(alt.recovery.baseline.requiredUpfront),Math.max(0,cents(alt.floor)-minimum));
  assert.equal(JSON.stringify(input),frozen);checked++;
}
assert.ok(inside>0&&outsideCount>0);
console.log("PASS 300 scenario timing/property cases", {checked,inside,outsideCount});
