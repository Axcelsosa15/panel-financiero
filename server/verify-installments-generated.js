import assert from "node:assert/strict";
import {validatePlan,partsFor,splitRemaining,applyCredit} from "./installments.js";
const rounds=Number(process.env.QA_INSTALLMENT_SEEDS||256),cycles=["2026-02","2028-02","2027-04","2027-01","2027-12"];
const cent=n=>Math.round(n*100),sum=rows=>rows.reduce((n,p)=>n+cent(p.amount),0),day=s=>Number(s.slice(-2));
const rng=seed=>{let v=seed>>>0;return n=>{v=(Math.imul(v,1664525)+1013904223)>>>0;return v%n;};};
for(let i=1;i<=rounds;i++){
 const r=rng(i),cycle=cycles[i%cycles.length],m=cycle.slice(0,4),month=Number(cycle.slice(5)),last=new Date(Number(m),month,0).getDate(),date=d=>cycle+"-"+String(d).padStart(2,"0");
 const amounts=[100+r(90000),100+r(90000),100+r(90000)],total=amounts.reduce((a,b)=>a+b,0)/100;
 const plan=validatePlan({repeat:true,parts:[{date:"2026-01-07",amount:amounts[0]/100},{date:"2026-01-15",amount:amounts[1]/100},{date:"2026-01-31",amount:amounts[2]/100}]},total);
 const before=partsFor(plan,cycle),index=i%3,part=before[index],paid=i%4?r(cent(part.amount)-1):0,rem=cent(part.amount)-paid;
 const count=Math.min(rem,1+r(5)),start=paid?day(part.date):index?day(before[index-1].date):1,end=index===before.length-1?last:day(before[index+1].date);
 const newParts=Array.from({length:count},(_,n)=>({date:date(start+Math.floor((end-start)*n/Math.max(1,count-1))),amount:(Math.floor(rem/count)+(n<rem%count?1:0))/100,note:"QA "+n}));
 const changed=splitRemaining(plan,cycle,index,paid/100,newParts,total);
 const after=partsFor(changed,cycle);
 assert.equal(sum(after),cent(total));assert.equal(sum(after.filter(p=>p.origin===part.origin)),cent(part.amount));
 assert.deepEqual(changed.parts,plan.parts);
 const nextDate=new Date(Number(m),month,1),next=nextDate.getFullYear()+"-"+String(nextDate.getMonth()+1).padStart(2,"0");
 assert.deepEqual(partsFor(changed,next),partsFor(plan,next));
 if(paid){const preserved=after.find(p=>p.origin===part.origin);assert.equal(cent(preserved.amount),paid);assert.equal(preserved.date,part.date);}
 const credit=before.slice(0,index).reduce((n,p)=>n+cent(p.amount),0)+paid;
 const residual=applyCredit(after,credit/100);
 assert.equal(residual.reduce((n,p)=>n+cent(p.paid),0),credit);
 assert.equal(residual.reduce((n,p)=>n+cent(p.remaining),0),cent(total)-credit);
 const invalid=newParts.map((p,j)=>j===0?{...p,amount:(cent(p.amount)+1)/100}:p);
 assert.throws(()=>splitRemaining(plan,cycle,index,paid/100,invalid,total),/exactamente/);
 assert.throws(()=>splitRemaining(plan,cycle,index,paid/100,[{date:next+"-01",amount:rem/100}],total),/ciclo original/);
}
console.log("PASS "+rounds+" installment calendar fixtures: exact cents, preserved payments, leap/end-month, original/next cycle unchanged, invalid split rejected");
