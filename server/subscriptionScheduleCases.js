import assert from "node:assert/strict";
import { subscriptionForecast as forecast, subscriptionReference as reference } from "./subscriptionSchedule.js";
import { occurrencesInMonth } from "./recurring.js";

const id="a".repeat(32);
const base=(overrides={})=>({
  creationId:id,currency:"USD",anchorDate:"2024-01-31",intervalUnit:"month",intervalCount:1,
  calendarPolicy:"last-day",cancelAt:null,trialUntil:null,pauses:[],
  terms:[{effectiveFrom:"2024-01-31",amountMinor:999}],...overrides,
});
const range=(from,to)=>({from,to});
const dates=result=>result.occurrences.map(x=>x.date);

export function verifySubscriptionSchedule() {
  const month=base();
  const janApr=forecast(month,range("2024-01-01","2024-05-01"));
  assert.equal(janApr.ok,true);
  assert.deepEqual(dates(janApr),["2024-01-31","2024-02-29","2024-03-31","2024-04-30"]);
  assert.equal(janApr.knownDueCents,3996);
  const nonLeap=forecast(base({anchorDate:"2023-01-31",terms:[{effectiveFrom:"2023-01-31",amountMinor:0}]}),range("2023-02-01","2023-04-01"));
  assert.deepEqual(dates(nonLeap),["2023-02-28","2023-03-31"]);
  assert.equal(nonLeap.knownDueCents,0);
  assert.equal(nonLeap.provisional,false,"explicit free is not unknown");
  const leapYear=base({anchorDate:"2024-02-29",intervalUnit:"year",terms:[{effectiveFrom:"2024-02-29",amountMinor:12000}]});
  assert.deepEqual(dates(forecast(leapYear,range("2024-01-01","2029-01-01"))),["2024-02-29","2025-02-28","2026-02-28","2027-02-28","2028-02-29"]);
  const quarter=base({intervalCount:3});
  assert.deepEqual(dates(forecast(quarter,range("2024-01-01","2025-01-01"))),["2024-01-31","2024-04-30","2024-07-31","2024-10-31"]);
  const weekly=base({anchorDate:"2026-01-01",intervalUnit:"week",terms:[{effectiveFrom:"2026-01-01",amountMinor:101}]});
  const year=forecast(weekly,range("2026-01-01","2027-01-01"));
  assert.equal(year.occurrences.length,53);
  assert.equal(year.knownDueCents,5353);
  assert.equal(reference(weekly,"2026-01-01").annualCents,5252);
  assert.equal(reference(weekly,"2026-01-01").weeklyCents,101);
  const biweekly={...weekly,intervalCount:2};
  assert.equal(forecast(biweekly,range("2026-01-01","2027-01-01")).occurrences.length,27);
  assert.equal(reference(biweekly,"2026-01-01").annualCents,2626);
  const anchorOld={...weekly,anchorDate:"1900-01-01",terms:[{effectiveFrom:"1900-01-01",amountMinor:1}]};
  const far=forecast(anchorOld,range("9998-12-01","9998-12-31"));
  assert.equal(far.ok,true);assert.ok(far.occurrences.length>=4&&far.occurrences.length<=5);
  const prices=base({terms:[{effectiveFrom:"2024-01-01",amountMinor:100},{effectiveFrom:"2024-03-01",amountMinor:101},{effectiveFrom:"2024-04-01",amountMinor:null}]});
  const projected=forecast(prices,range("2024-01-01","2024-05-01"));
  assert.deepEqual(projected.occurrences.map(x=>x.amountMinor),[100,100,101,null]);
  assert.equal(projected.knownDueCents,301);assert.equal(projected.unknownDue,1);assert.equal(projected.provisional,true);
  assert.equal(reference(prices,"2024-04-15").annualCents,null);
  const missing=forecast(base({terms:[]}),range("2024-01-01","2024-05-01"));
  assert.equal(missing.unknownDue,4);assert.equal(missing.knownDueCents,0);assert.equal(missing.provisional,true);
  const changes=base({terms:[{effectiveFrom:"2024-01-31",amountMinor:1000}],
    trialUntil:"2024-03-01",pauses:[{from:"2024-03-01",until:"2024-04-01"}],cancelAt:"2024-05-10"});
  const changed=forecast(changes,range("2024-01-01","2025-01-01"));
  assert.deepEqual(dates(changed),["2024-01-31","2024-02-29","2024-04-30"]);
  assert.deepEqual(changed.occurrences.map(x=>x.kind),["trial-potential","trial-potential","scheduled"]);
  assert.equal(changed.potentialTrialCents,2000);assert.equal(changed.knownDueCents,1000);
  assert.equal(changed.occurrences[2].key,janApr.occurrences[3].key,"pause doesn't renumber later cycles");
  assert.equal(reference(changes,"2024-03-15").kind,"inactive");
  assert.equal(reference(changes,"2024-05-10").annualCents,null);
  const ongoing=forecast(base({pauses:[{from:"2024-02-29",until:null}]}),range("2024-01-01","2025-01-01"));
  assert.deepEqual(dates(ongoing),["2024-01-31"]);
  assert.equal(reference(base({intervalCount:3,terms:[{effectiveFrom:"2024-01-31",amountMinor:1}]}),"2024-03-01").monthlyCents,0);
  assert.equal(reference(base({terms:[{effectiveFrom:"2024-01-31",amountMinor:1}]}),"2024-03-01").annualCents,12);
  const identityA=forecast(month,range("2024-03-01","2024-04-01")).occurrences[0];
  const identityB=forecast(prices,range("2024-01-01","2024-05-01")).occurrences[2];
  assert.equal(identityA.key,identityB.key);
  assert.notEqual(forecast(base({creationId:"b".repeat(32)}),range("2024-03-01","2024-04-01")).occurrences[0].key,identityA.key);
  assert.equal(forecast(month,range("2024-02-29","2024-03-31")).occurrences.length,1,"exclusive end");
  for (const mutation of [
    {currency:"EUR"},{creationId:1},{anchorDate:"2024-02-30"},{intervalCount:0},{intervalCount:"1"},{intervalUnit:"__proto__"},{calendarPolicy:null},
    {cancelAt:"2024-01-01"},{trialUntil:"2024-03-40"},{terms:[{effectiveFrom:"2024-01-01",amountMinor:1.5}]},
    {terms:[{effectiveFrom:"2024-01-01",amountMinor:NaN}]},{terms:[{effectiveFrom:"2024-01-01",amountMinor:"100"}]},
    {terms:[{effectiveFrom:"2024-01-01",amountMinor:-1}]},{terms:[{effectiveFrom:"2024-01-01",amountMinor:10000000001}]},
    {terms:[{effectiveFrom:"2024-01-01",amountMinor:1},{effectiveFrom:"2024-01-01",amountMinor:2}]},
    {pauses:[{from:"2024-03-01",until:"2024-04-01"},{from:"2024-03-31",until:null}]},
  ]) {
    const c=base(mutation);assert.equal(forecast(c,range("2024-01-01","2025-01-01")).ok,false,JSON.stringify(mutation));
    assert.equal(reference(c,"2024-02-01").ok,false);
  }
  assert.equal(forecast(month,range("2024-01-01","2036-01-01")).ok,false);
  assert.equal(forecast(month,range("2024-02-30","2024-03-01")).ok,false);

  // Independent oracle by scanning civil dates, not by computing a candidate cycle.
  let random=17291;const pick=n=>{random=(Math.imul(random,1664525)+1013904223)>>>0;return random%n;};
  const iso=n=>new Date(n*86400000).toISOString().slice(0,10);
  const di=s=>Date.parse(s+"T00:00:00Z")/86400000;
  const monthNo=s=>Number(s.slice(0,4))*12+Number(s.slice(5,7))-1;
  for(let attempt=0;attempt<400;attempt++){
    const anchor=iso(di("2020-01-01")+pick(1461));
    const unit=["week","month","year"][pick(3)], intervalCount=1+pick(unit==="week"?4:unit==="month"?6:3);
    const c=base({anchorDate:anchor,intervalUnit:unit,intervalCount,
      terms:[{effectiveFrom:anchor,amountMinor:1+pick(100000)}]});
    const start=di(anchor)-30+pick(1800),end=start+1+pick(600);
    const oracle=[];
    for(let day=start;day<end;day++){
      if(day<di(anchor))continue;
      const t=iso(day);
      if(unit==="week") { if((day-di(anchor))%(7*intervalCount)===0)oracle.push(t); }
      else {
        const md=monthNo(t)-monthNo(anchor),step=intervalCount*(unit==="year"?12:1);
        if(md%step!==0)continue;
        const nextMonth=iso(Math.floor(Date.UTC(Number(t.slice(0,4)),Number(t.slice(5,7)),1)/86400000));
        const lastDay=Number(iso(di(nextMonth)-1).slice(-2));
        if(Number(t.slice(-2))===Math.min(Number(anchor.slice(-2)),lastDay))oracle.push(t);
      }
    }
    const before=JSON.stringify(c),got=forecast(c,range(iso(start),iso(end)));
    assert.deepEqual(dates(got),oracle,`case ${attempt}`);
    assert.equal(got.knownDueCents,oracle.length*c.terms[0].amountMinor);
    assert.equal(new Set(got.occurrences.map(o=>o.key)).size,oracle.length);
    assert.equal(JSON.stringify(c),before);
    // Verify equal calendar behavior for already-supported legacy frequencies.
    if((unit==="month"&&intervalCount===1)||(unit==="week"&&intervalCount<=2)){
      const legacy={kind:"recurring",active:true,cadence:unit==="month"?"monthly":intervalCount===1?"weekly":"biweekly",startDate:anchor,dayOfMonth:Number(anchor.slice(-2))};
      const first=iso(start), last=iso(end-1);
      let y=Number(first.slice(0,4)),m=Number(first.slice(5,7));
      const legacyDates=[];
      while(y*12+m<=Number(last.slice(0,4))*12+Number(last.slice(5,7))){
        legacyDates.push(...occurrencesInMonth(legacy,y,m).filter(v=>v>=first&&v<=last));if(++m===13){m=1;y++;}
      }
      assert.deepEqual(dates(got),legacyDates,"no second interpretation of existing recurrence");
    }
  }
  console.log("PASS subscription schedule: 400 civil-day oracles, stable keys, exact money, legacy parity, unknown and trial separate");
}
