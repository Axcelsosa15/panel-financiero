import assert from "node:assert/strict";
import {weeklySpendComparison} from "../src/weeklySpendComparison.js";
const period=(from,to,spent)=>({from,to,spent});
const prev=period("2026-12-15","2026-12-21",700);
const dec=period("2026-12-22","2026-12-31",1000);
assert.deepEqual(weeklySpendComparison(dec,prev,"2027-01-01"),{kind:"daily",direction:0,amount:0});
assert.deepEqual(weeklySpendComparison({...dec,spent:990},prev,"2027-01-01"),{kind:"daily",direction:-1,amount:1});
assert.deepEqual(weeklySpendComparison({...dec,spent:1000.01},prev,"2027-01-01"),{kind:"daily",direction:1,amount:0});
assert.deepEqual(weeklySpendComparison(prev,period("2026-12-08","2026-12-14",630),"2027-01-01"),{kind:"total",direction:1,amount:70});
assert.deepEqual(weeklySpendComparison(dec,prev,"2026-12-31"),{kind:"incomplete"});
assert.deepEqual(weeklySpendComparison(dec,prev,"2026-12-20"),{kind:"future"});
assert.equal(weeklySpendComparison(dec,null,"2027-01-01"),null);
assert.equal(weeklySpendComparison({...dec,spent:0},{...prev,spent:0},"2027-01-01"),null);
assert.equal(weeklySpendComparison({...dec,to:"2026-12-32"},prev,"2027-01-01"),null);
assert.equal(weeklySpendComparison({...dec,spent:null},prev,"2027-01-01"),null);
// Leap, short February, 30/31-day months: integer cents with exact rational comparison.
for(const [to,days] of [["2028-02-29",8],["2027-02-28",7],["2026-04-30",9],["2026-12-31",10]]){
 const mo=to.slice(0,7),a=period(mo+"-22",to,days*3.23),b=period(mo+"-15",mo+"-21",7*3.23);
 const result=weeklySpendComparison(a,b,"2029-01-01");
 assert.equal(result?.direction,0);
 for(let i=1;i<=100;i++){
  const cents=i,spent=cents/100;
  const r=weeklySpendComparison({...a,spent},{...b,spent:0},"2029-01-01");
  assert.equal(r.direction,1);assert.equal(r.amount,Math.round(days===7?cents:cents/days)/100);
 }
}
console.log("PASS 410+ comparable week cases, cent accuracy, range lengths, status");
