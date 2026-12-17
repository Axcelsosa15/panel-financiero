const cents=n=>Math.round(Number(n)*100);
export function distribute(capacity, amount) {
  const result=capacity.map(()=>0);
  let remaining=amount;
  while(remaining>0){
    const eligible=result.map((n,i)=>i).filter(i=>capacity[i]>result[i]);
    if(!eligible.length) break;
    const share=Math.floor(remaining/eligible.length);
    const residue=remaining%eligible.length;
    eligible.forEach((i,k)=>{
      const add=Math.min(capacity[i]-result[i],share+(k>=eligible.length-residue?1:0));
      result[i]+=add;
      remaining-=add;
    });
  }
  return {result,remaining};
}

export function forecast(plan,input){
  const checks=[], gaps=[];
  let cash=cents(input.cash)-cents(input.floor)-cents(input.extra)-cents(input.essentials);
  function allocate(date,name,amount){
    const {result,remaining}=distribute(checks.map(c=>c.free),amount);
    result.forEach((n,i)=>{
      if(n) checks[i].items.push({name,date,cents:n});
      checks[i].free-=n;
    });
    cash-=remaining;
    if(cash<0) gaps.push({date,name,missing:-cash});
  }
  for(const e of plan.timeline){
    for(const t of e.items) allocate(e.date,t.name,cents(t.amount));
    if(e.payday){
      if(checks.length===4) break;
      const net=cents(e.deposit)-cents(input.weekly);
      if(net<0) allocate(e.date,"Gastos semanales",-net);
      const covered=Math.min(Math.max(0,-cash),Math.max(net,0));
      cash+=covered;
      checks.push({date:e.date,free:Math.max(0,net)-covered,items:[],covered});
    }
  }
  return {checks,gaps};
}

export function simulate(plan,input,today,date,price){
  if(!/^\d+(\.\d{1,2})?$/.test(price)||!Number.isSafeInteger(cents(price))||cents(price)<=0) return null;
  const day=i=>new Date(Date.parse(today)+86400000*i).toISOString().slice(0,10);
  if(!date || date<today || date>day(364)) return null;
  const events=new Map(plan.timeline.map(e=>[e.date,e]));
  let cash=cents(input.cash)-cents(input.essentials)-cents(input.extra);
  const floor=cents(input.floor);
  const days=[];
  for(let i=0;i<365;i++){
    const d=day(i), e=events.get(d);
    for(const t of e?.items||[]) cash-=cents(t.amount);
    const before=cash;
    if(e?.payday) cash+=cents(e.deposit)-cents(input.weekly);
    const low=Math.min(before,cash);
    days.push({date:d,low,adjusted:low-(d>=date?cents(price):0),items:e?.items||[]});
  }
  const gap=days.find(d=>d.adjusted<floor);
  const lastUnsafe=days.findLastIndex(d=>d.low-cents(price)<floor);
  return {base:Math.min(...days.map(d=>d.low)),low:Math.min(...days.map(d=>d.adjusted)),gap,
    viable:days.some(d=>d.low<floor)?null:days[Math.max(lastUnsafe+1,days.findIndex(d=>d.date===date))]?.date};
}
