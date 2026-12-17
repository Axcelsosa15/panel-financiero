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
