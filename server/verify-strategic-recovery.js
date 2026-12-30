import assert from "node:assert/strict";
import { analyzeStrategicRecovery } from "./strategicRecovery.js";

/** Build the same ordered cash forecast contract from fictional cent inputs. */
function forecast(start, sequence, floor = 0, provisional = false) {
  let balance = start;
  const rows = sequence.map(([outgoing, incoming, weekly, payday], i) => {
    const opening = balance;
    const closing = opening - outgoing + incoming - weekly;
    const low = Math.min(opening, opening - outgoing, closing);
    balance = closing;
    const money = cents => cents / 100;
    return { date: new Date(Date.UTC(2026, 11, 29+i)).toISOString().slice(0,10),
      opening:money(opening), closing:money(closing), low:money(low),
      outgoing:money(outgoing), incoming:money(incoming), weekly:money(weekly), payday: Boolean(payday) };
  });
  return { today: rows[0].date, days:rows.length,start:start/100,floor:floor/100,
    minimum:Math.min(...rows.map(r=>r.low)),closing:balance/100,rows,provisional };
}
let f = forecast(50000,[[60000,0,0,false],[0,50000,6500,true]]);
let result = analyzeStrategicRecovery(f,{maxWeeklyCut:65,maxExtraPerPaycheck:50});
assert.equal(result.status,"shortfall");
assert.equal(result.baseline.requiredUpfront,100);
assert.equal(result.scenario.requiredUpfront,100,"later changes cannot fix an earlier shortfall");
assert.equal(result.scenario.totalWeeklyCut,65);
assert.equal(result.scenario.totalExtraIncome,50);
assert.deepEqual(result.baseline.milestones,[{date:"2026-12-29",additional:100,cumulative:100}]);

f = forecast(10000,[[11000,20000,0,true]]);
result=analyzeStrategicRecovery(f,{maxExtraPerPaycheck:1000});
assert.equal(result.scenario.requiredUpfront,10,"same-day paycheck cannot prepay the earlier obligation");

f = forecast(10000,[[0,0,4000,false],[8000,0,0,false]]);
const original=JSON.stringify(f);
result=analyzeStrategicRecovery(f,{maxWeeklyCut:40,maxExtraPerPaycheck:100});
assert.equal(result.scenario.weeklyCut,20);
assert.equal(result.scenario.extraPerPaycheck,0);
assert.equal(result.scenario.requiredUpfront,0);
assert.equal(result.scenario.closing,0);
assert.equal(JSON.stringify(f),original);
assert.equal(analyzeStrategicRecovery(f).scenario.requiredUpfront,20,"no levers invented");

f=forecast(10000,[[0,5000,3000,true],[18000,0,0,false]],1000);
result=analyzeStrategicRecovery(f,{maxWeeklyCut:15,maxExtraPerPaycheck:100});
assert.equal(result.baseline.requiredUpfront,70);
assert.equal(result.scenario.extraPerPaycheck,55);
assert.equal(result.scenario.weeklyCut,15);
assert.equal(result.scenario.minimum,10);
assert.equal(result.scenario.modeledFloorCovered,true);

f=forecast(0,[[1000,0,0,false],[0,800,0,false],[1500,0,0,false]],500);
result=analyzeStrategicRecovery(f);
assert.deepEqual(result.baseline.milestones,[{date:"2026-12-29",additional:15,cumulative:15},{date:"2026-12-31",additional:7,cumulative:22}]);
assert.equal(result.baseline.requiredUpfront,22);
assert.equal(result.baseline.firstDeficit,"2026-12-29");

f=forecast(1,[[0,0,0,false]],2,true);
result=analyzeStrategicRecovery(f);
assert.equal(result.status,"provisional");
assert.equal(result.baseline.requiredUpfront,0.01);
assert.equal(result.confidence,"provisional");

f=forecast(0,[[0,100,0,true],[99,0,0,false]],1);
result=analyzeStrategicRecovery(f);
assert.equal(result.baseline.requiredUpfront,0.01,"floor already missing before today's deposit");
for (const limits of [{maxWeeklyCut:-1},{maxExtraPerPaycheck:0.001},{maxWeeklyCut:NaN},{foo:1},null,{maxWeeklyCut:"5"}]) {
  assert.equal(analyzeStrategicRecovery(f,limits).status,"unavailable");
}
for(const patch of [{start:null},{minimum:null},{cashUnknown:true},{invalidScenario:true},{days:9},{today:"2026-02-30"},{rows:[]},{rows:[{...f.rows[0],low:999},f.rows[1]]},{rows:[f.rows[0],{...f.rows[1],opening:999}]}]){
  assert.equal(analyzeStrategicRecovery({...f,...patch}).status,"unavailable");
}
assert.equal(analyzeStrategicRecovery(forecast(10000,[[0,0,0,false]])).status,"covered");
console.log("ok strategic recovery: timing, exact cents, floor, unknowns, no invented resources, immutability");

/** Exhaustive oracle over bounded cent inputs: reference implementation
 * independently enumerates every allowed scenario and chooses least extra,
 * then least cut when the modeled floor is attainable. */
let checked=0;
for(let start=0;start<=8;start++)for(let bill=0;bill<=8;bill++)for(let floor=0;floor<=3;floor++) {
  const sample=forecast(start,[[0,3,3,true],[bill,0,0,false],[1,3,2,true]],floor);
  const cutMax=3, extraMax=5;
  const options={maxWeeklyCut:cutMax/100,maxExtraPerPaycheck:extraMax/100};
  const outcome=analyzeStrategicRecovery(sample,options);
  const oracle=(cut,extra)=>{
    let balance=start, low=start;
    for(const [outgoing,incoming,weekly,payday] of [[0,3,3,true],[bill,0,0,false],[1,3,2,true]]) {
      balance-=outgoing;low=Math.min(low,balance);
      balance+=incoming+(payday?extra:0);
      balance-=weekly-Math.min(cut,weekly);low=Math.min(low,balance);
    }
    return Math.max(0,floor-low);
  };
  let best=null;
  for(let extra=0;extra<=extraMax&&!best;extra++)for(let cut=0;cut<=cutMax;cut++)if(oracle(cut,extra)===0){best={extra,cut};break;}
  if(best){assert.equal(outcome.scenario.extraPerPaycheck,best.extra/100);assert.equal(outcome.scenario.weeklyCut,best.cut/100);}
  else assert.equal(outcome.scenario.requiredUpfront,oracle(cutMax,extraMax)/100);
  assert.equal(outcome.baseline.requiredUpfront,oracle(0,0)/100);
  checked++;
}
console.log("ok exact bounded solver:",checked,"exhaustive scenarios compared with independent oracle");
console.log("PASS strategic recovery");
