import { asDate, orderDebts, roundHalfAway, simulate } from "../server/finance.js";

const toCents = n => Math.round(roundHalfAway(n,2)*100);
const strategies = ["Avalancha","Bola de nieve","Híbrida"];

export function compareDebts(rows, today, payment) {
  const missing = rows.filter(d => d.currentBalance == null || (d.currentBalance > 0 &&
    (!d.name || !Number.isFinite(d.apr) || d.apr < 0 || !(d.minPayment > 0))));
  if (missing.length) return {missing:missing.map(d=>d.name || "Sin nombre")};
  const active = rows.filter(d=>d.currentBalance>0);
  if (!active.length) return {empty:true};
  const date = asDate(today);
  const start = new Date(date.getFullYear(),date.getMonth()+1,1);
  const budget = active.reduce((s,d)=>s+toCents(d.minPayment),0);
  const total = active.reduce((s,d)=>s+toCents(d.currentBalance),0);
  const amount = toCents(payment);
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > total) return {limit:total/100};
  const options = strategies.map(strategy=>{
    const ordered = orderDebts(active,strategy);
    const baseline = simulate({debts:ordered,strategy,start,extra:0});
    let left = amount;
    const allocations = [];
    const remaining = ordered.map(d=>{
      const balance = toCents(d.currentBalance);
      const applied = Math.min(balance,left);
      left -= applied;
      if (applied) allocations.push({name:d.name,amount:applied/100});
      return {...d,currentBalance:(balance-applied)/100};
    }).filter(d=>d.currentBalance>0);
    const freed = budget - remaining.reduce((s,d)=>s+toCents(d.minPayment),0);
    // Hybrid keeps its original first target. Once paid off, the rest follow APR.
    const mode = strategy==="Híbrida" && remaining[0]?.id!==ordered[0].id ? "Avalancha" : strategy;
    const result = !remaining.length ? {months:0,interest:0,freeLabel:"Hoy"} :
      !amount ? baseline : simulate({debts:remaining,strategy:mode,start,extra:freed/100});
    const comparable = baseline.months != null && result.months != null;
    return {
      strategy, allocations, target:ordered[0].name, months:result.months, freeLabel:result.freeLabel,
      interest:result.months==null ? null : roundHalfAway(result.interest,2),
      savings:comparable ? roundHalfAway(baseline.interest-result.interest,2) : null,
      sooner:comparable ? baseline.months-result.months : null
    };
  });
  return {options,budget:budget/100,count:active.length};
}
