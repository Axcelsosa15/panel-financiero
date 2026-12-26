/** Independent payoff arithmetic checks for generated illustrative scenarios.
 * This validates the existing constant-APR monthly model, not lender terms. */
import assert from "node:assert/strict";
import {simulate} from "./finance.js";
const count=Number(process.env.QA_AMORTIZATION_SEEDS||64);assert.ok(Number.isSafeInteger(count)&&count>0);
const start=new Date(2027,0,1);let checked=0;
const cent=n=>Math.round(n*100);
const close=(a,b,tolerance=1e-5)=>Math.abs(a-b)<=Math.max(tolerance,Math.abs(b)*1e-10);
for(let seed=1;seed<=count;seed++){
 let x=seed>>>0;const rand=n=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x%n;}
 const balance=(1+rand(9000000))/100,payment=(1+rand(120000))/100,apr=(seed%13===0?0:rand(4200)/10000);
 const debt={id:1,name:"Única QA",currentBalance:balance,apr,minPayment:payment};
 const extra=rand(50000)/100,result=simulate({debts:[debt],strategy:"Avalancha",extra,start});
 // Independent recurrence. All monthly payments are capped at remaining principal plus interest.
 let principal=BigInt(cent(balance)),interest=0n,paid=0n,month=0;
 const basisPoints=BigInt(Math.round(apr*10000)), monthlyPayment=BigInt(cent(payment)+cent(extra));
 while(month<360&&principal>0n){
  // Fixture APR has four decimal digits; independent division/remainder half-up.
  const numerator=principal*basisPoints, denominator=120000n;
  const fee=numerator/denominator+(numerator%denominator>=60000n?1n:0n);
  const due=principal+fee,charge=due<monthlyPayment?due:monthlyPayment;
  interest+=fee;paid+=charge;principal=due-charge;month++;
 }
 const expected=principal>0n?null:month;
 assert.equal(result.months,expected,"single debt payoff month seed "+seed);
 // The simulator keeps interest arrays through month 360, so compare exactly
 // when principal is truly zero, not an artificial $0.005 threshold.
 if(principal===0n){assert.equal(BigInt(cent(result.interest)),interest,"single debt accrued interest "+seed);assert.equal(paid,BigInt(cent(balance))+interest,"independent paid identity "+seed);}
 checked++;
 const n=2+rand(23),debts=Array.from({length:n},(_,i)=>({id:i+1,name:"Acreedor QA "+i,currentBalance:(1+rand(5000000))/100,apr:rand(4200)/10000,minPayment:rand(100000)/100}));
 for(const strategy of ["Avalancha","Bola de nieve"]){
  const base=simulate({debts,strategy,extra:0,start}),a=simulate({debts,strategy,extra:100,start}),b=simulate({debts,strategy,extra:500,start});
  const monthNum=r=>r.months==null?361:r.months;
  assert.ok(monthNum(b)<=monthNum(a)&&monthNum(a)<=monthNum(base),"extra never lengthens simulated term "+seed+" "+strategy);
  assert.ok(b.interest<=a.interest+1e-5* Math.max(1,a.interest)&&a.interest<=base.interest+1e-5*Math.max(1,base.interest),"extra never increases interest "+seed);
  for(const result of [base,a,b]){
   let prev=debts.reduce((sum,d)=>sum+cent(d.currentBalance),0);
   for(const row of result.projection){
    assert.ok(Number.isFinite(row.strategy)&&row.strategy>=-1e-8,"non-negative finite balance");
    assert.ok(row.paid>=-1e-7&&row.paid<=result.budget+1e-6,"payment capped by budget");
    assert.equal(prev+cent(row.interest)-cent(row.paid),cent(row.strategy),"cash identity in cents "+seed+" month "+row.month);
    assert.ok(close(result.chart[row.month].strategy,row.strategy,1e-5),"chart agrees with projection");
    assert.ok(row.strategy<=row.minimum+1e-4,"rolling extra cannot exceed minimum-only debt");
    prev=cent(row.strategy);
   }
   checked++;
  }
 }
}
console.log("PASS",count,"generated portfolios",checked,"simulations; independent single-debt arithmetic, budget, chart, interest and monotonic extra invariants");
