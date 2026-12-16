import { asDate, isoDate, roundHalfAway } from "../server/finance.js";

const cents = n => Math.round(roundHalfAway(Number(n), 2) * 100);
const dollars = n => n / 100;
function offset(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export function paycheckDefaults(state) {
  const today = asDate(state.today);
  const cash = state.accounts.rows.filter(a => ["efectivo","banco"].includes(a.kind));
  return {
    cash: cash.length ? String(dollars(cash.reduce((sum,a)=>sum+cents(a.balance),0))) : "",
    payday: isoDate(offset(today,(5 - today.getDay() + 7) % 7 || 7)),
    net: "", hours:"0", hourlyNet:"0", essentials: "", weekly: "", floor: "0", extra: "0"
  };
}

// Use the due dates from the finance engine, independent of the Próximos filter.
// Never assume an unrecorded amount is zero without flagging the omission.
function obligations(state) {
  const bills = [], warnings = [];
  const debts = new Set(state.debts.rows.map(d => d.name));
  const fixed = new Map();
  const applied = new Set();
  for (const d of state.debts.rows) {
    if (d.currentBalance != null && d.currentBalance <= 0) continue;
    if (d.currentBalance == null || !d.nextDue || !(d.minPayment > 0)) {
      warnings.push(d.name || "Deuda sin nombre");
      continue;
    }
    bills.push({name:d.name, date:d.nextDue, day:d.dueDay, amount:cents(d.minPayment), paid:cents(d.paidInDueMonth || 0)});
  }
  for (const line of state.budget.fijo.lines) {
    if (debts.has(line.name)) {
      warnings.push(line.name + " (también en Deudas, se excluye el fijo)");
      continue;
    }
    if (!line.nextDue || !(line.monthlyAmount > 0) || !line.name) {
      warnings.push(line.name || "Gasto sin nombre");
      continue;
    }
    const key = JSON.stringify([line.name,line.nextDue,line.dueDay,line.week ?? null]);
    if (fixed.has(key)) {
      fixed.get(key).amount += cents(line.monthlyAmount);
      continue;
    }
    fixed.set(key,{name:line.name,date:line.nextDue,day:line.dueDay,week:line.week,amount:cents(line.monthlyAmount),paid:0});
  }
  for (const bill of [...fixed.values()].sort((a,b)=>a.date.localeCompare(b.date))) {
    const month = state.ledger.find(l => l.month.kind === "plan" &&
      l.month.year === Number(bill.date.slice(0,4)) && l.month.month === Number(bill.date.slice(5,7)));
    for (const t of month?.transactions || []) {
      if (t.section !== "fijo" || t.name !== bill.name || (bill.week != null && t.week !== bill.week)) continue;
      if (applied.has(t.id)) {
        if (!warnings.includes(bill.name)) warnings.push(bill.name);
        continue;
      }
      applied.add(t.id);
      bill.paid += cents(t.amount || 0);
    }
    bills.push(bill);
  }
  return {bills,warnings};
}

export function planPaycheck(state, input) {
  const today = asDate(state.today), payday = asDate(input.payday);
  const {bills,warnings} = obligations(state);
  if (!payday || isoDate(payday) !== input.payday || payday <= today || payday > offset(today,7))
    return {error:"Elige el próximo cobro entre mañana y los próximos 7 días.",warnings};
  const amounts = {};
  for (const key of ["cash","net","essentials","weekly","floor","extra","hours","hourlyNet"]) {
    const raw = String(input[key] ?? "").trim();
    if (!/^-?\d+(\.\d{1,2})?$/.test(raw) || Math.abs(Number(raw)) > 1e9 || (key !== "cash" && Number(raw)<0))
      return {error:"Completa los importes en dólares, con hasta dos decimales. Usa 0 si no aplica.",warnings};
    amounts[key] = cents(raw);
  }
  const {cash,net,essentials,weekly,floor,extra} = amounts;
  if (amounts.hours > 16800 || (amounts.hours > 0 && !amounts.hourlyNet))
    return {error:"Revisa las horas extra y el importe neto por hora.", warnings};
  const overtime = Math.round(amounts.hours * amounts.hourlyNet / 100);
  const events = new Map();
  for (const bill of bills) {
    const start = asDate(bill.date);
    const day = Number(bill.day);
    for (let i=0;i<=12;i++) {
      const month = start.getMonth()+i;
      const due = new Date(start.getFullYear(),month,Math.min(day,new Date(start.getFullYear(),month+1,0).getDate()));
      const date = isoDate(due);
      const cost = Math.max(0,bill.amount - (i===0 ? bill.paid : 0));
      if (!cost) continue;
      if (!events.has(date)) events.set(date,[]);
      events.get(date).push({name:bill.name,amount:cost});
    }
  }
  let balance = cash - essentials - extra, lowest = balance;
  let firstGap = balance < floor ? state.today : null;
  let next = input.payday, due = 0;
  const timeline = [], horizons = [];
  function check(date) {
    lowest = Math.min(lowest,balance);
    if (!firstGap && balance < floor) firstGap = date;
  }
  for (let i=0;i<365;i++) {
    const day = offset(today,i), date = isoDate(day);
    const items = events.get(date) || [];
    const cost = items.reduce((sum,row)=>sum+row.amount,0);
    balance -= cost;
    check(date);
    // Reserve bills on payday before the deposit clears.
    if (date <= input.payday) due += cost;
    const paydayNow = date === next;
    const deposit = paydayNow ? net + (date === input.payday ? overtime : 0) : 0;
    if (paydayNow) {
      balance += deposit - weekly;
      next = isoDate(offset(day,7));
      check(date);
    }
    if (cost || paydayNow) timeline.push({date,items:items.map(t=>({...t,amount:dollars(t.amount)})),payday:paydayNow,deposit:dollars(deposit),balance:dollars(balance)});
    if ([7,30,90,365].includes(i+1)) horizons.push({days:i+1,balance:dollars(balance),low:dollars(lowest),gap:firstGap});
  }
  const free = cash - essentials - extra - due - floor;
  return {overtime:dollars(overtime),nextDeposit:dollars(net+overtime),due:dollars(due),available:dollars(Math.max(0,free)),shortfall:dollars(Math.max(0,-free)),
    margin30:dollars(horizons[1].low-floor),timeline,horizons,warnings};
}
