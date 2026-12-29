import assert from "node:assert/strict";
import { allocateStrategicCapacity } from "./strategicAllocation.js";

/** Pure user-independent fixtures. Values passed in integer cents. */
const money=n=>n/100;
const request=(id,kind,date,amount,priority=0,allowPartial=true)=>({id,kind,date,amount:money(amount),priority,allowPartial,incremental:true});
function fixture(start, events, floor=0, provisional=false) {
  let balance=start;
  const rows=events.map(([outgoing,incoming,weekly,payday],i)=>{
    const opening=balance;
    balance=opening-outgoing+incoming-weekly;
    return {date:new Date(Date.UTC(2026,11,29+i)).toISOString().slice(0,10),
      opening:money(opening),closing:money(balance),low:money(Math.min(opening,opening-outgoing,balance)),
      outgoing:money(outgoing),incoming:money(incoming),weekly:money(weekly),payday:Boolean(payday)};
  });
  return {today:rows[0].date,days:rows.length,start:money(start),floor:money(floor),minimum:Math.min(...rows.map(r=>r.low)),
    closing:money(balance),provisional,rows};
}

export function verifyStrategicAllocation() {
  const d0="2026-12-29",d1="2026-12-30",d2="2026-12-31";
  const base=fixture(50000,[[0,0,0,false],[30000,0,0,false],[0,50000,0,true]],10000);
  const proposals=[
    request("purchase","purchase",d0,10000,0),
    request("goal","goal-reserve",d0,5000,10),
    request("debt","debt-extra",d0,8000,20)
  ];
  const before=JSON.stringify([base,proposals]);
  let result=allocateStrategicCapacity(base,proposals);
  assert.equal(result.status,"modeled");
  assert.deepEqual(result.allocations.map(r=>[r.id,r.allocated]),[["debt",80],["goal",20],["purchase",0]]);
  assert.equal(result.allocatedTotal,100);
  assert.equal(result.projectedMinimum,100);
  assert.equal(result.projectedClosing,600);
  assert.equal(result.capacity[0].additionalCapacity,0);
  assert.equal(JSON.stringify([base,proposals]),before);
  // Money deposited on the final day is not available before the day's
  // outflows; no capacity on d2 unless another *later* day can use it.
  result=allocateStrategicCapacity(base,[request("later","other",d2,50000,1)]);
  assert.equal(result.allocations[0].allocated,100);
  const later=fixture(50000,[[0,0,0,false],[30000,50000,0,true],[0,0,0,false]],10000);
  result=allocateStrategicCapacity(later,[request("after","goal-reserve",d2,50000)]);
  assert.equal(result.allocations[0].allocated,500);
  assert.equal(result.projectedMinimum,200,"earlier minimum not changed by a later allocation");
  const noPartial=request("whole","purchase",d0,10001,2,false);
  result=allocateStrategicCapacity(base,[noPartial,request("small","other",d0,10000,1)]);
  assert.deepEqual(result.allocations.map(r=>r.allocated),[0,100]);
  // Exact priority order, not arrival order.
  const ties=[request("b","other",d1,9000,1),request("z","other",d0,9000,1),request("a","other",d1,9000,1)];
  assert.deepEqual(allocateStrategicCapacity(base,ties).allocations.map(r=>r.id),["z","a","b"]);
  result=allocateStrategicCapacity({...base,provisional:true},proposals);
  assert.equal(result.status,"blocked");assert.equal(result.allocatedTotal,0);
  result=allocateStrategicCapacity({...base,provisional:true},proposals,{allowProvisionalPreview:true});
  assert.equal(result.status,"provisional");assert.ok(result.modelOnly);assert.equal(result.allocatedTotal,100);
  result=allocateStrategicCapacity(fixture(100,[[101,10000,0,true],[0,0,0,false]]),[request("future","other",d1,50)]);
  assert.equal(result.reason,"baseline-below-floor");assert.equal(result.allocatedTotal,0);
  for(const invalid of [
    [proposals[0],proposals[0]], [{...proposals[0],date:"2027-02-01"}], [{...proposals[0],incremental:false}],
    [{...proposals[0],allowPartial:null}], [{...proposals[0],amount:.001}], [{...proposals[0],amount:0}],
    [{...proposals[0],priority:-1}], [{...proposals[0],kind:"transfer"}], [{...proposals[0],id:" a"}]
  ]) assert.equal(allocateStrategicCapacity(base,invalid).status,"unavailable");
  assert.equal(allocateStrategicCapacity({...base,minimum:null},proposals).status,"unavailable");
  assert.equal(allocateStrategicCapacity(base,proposals,{allowProvisionalPreview:"yes"}).status,"unavailable");

  // Independent cent-by-cent oracle: maximal spend for each request that
  // leaves every dated minimum above floor, preserving higher priorities.
  let checked=0;
  for(let start=0;start<=10;start++)for(let bill=0;bill<=10;bill++)for(let floor=0;floor<=3;floor++) {
    const sample=fixture(start,[[0,0,0,false],[bill,3,0,true],[1,0,0,false]],floor);
    const a=request("a","debt-extra",d0,4,10),b=request("b","goal-reserve",d2,7,9);
    const got=allocateStrategicCapacity(sample,[b,a]);
    let bestA=0,bestB=0;
    const stays=(x,y)=>sample.rows.every((r,i)=>Math.round(r.low*100)-x-(i===2?y:0)>=floor);
    if(stays(0,0)) {
      for(let x=1;x<=4;x++) if(stays(x,0)) bestA=x;
      for(let y=1;y<=7;y++) if(stays(bestA,y)) bestB=y;
    }
    assert.deepEqual(got.allocations.map(r=>Math.round(r.allocated*100)),[bestA,bestB]);
    checked++;
  }
  console.log("PASS strategic allocation:",checked,"exhaustive scenarios; timing, priority, no double reservation, confidence and validation");
}
