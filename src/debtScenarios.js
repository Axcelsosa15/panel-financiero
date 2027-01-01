import { addMonths, asDate, isoDate, monthLabel, orderDebts, roundHalfAway, simulate } from "../server/finance.js";
import { centsOf, num } from "../server/financePrimitives.js";
import { projectionDebtRows } from "./simuladorScenarios.js";

const toCents = n => Math.round(roundHalfAway(n,2)*100);

/** Preserve the exact cents when a Number cannot carry a displayed amount. */
function exactWhenLimited(cents) {
  const number = Number(cents) / 100;
  const rounded = Math.round(number * 100);
  return Number.isSafeInteger(rounded) && BigInt(rounded) === cents ? null : cents.toString();
}

import { DEBT_STRATEGIES } from "../server/debtStrategy.js";
const strategies = DEBT_STRATEGIES;

export function compareDebts(rows, today, payment) {
  rows = projectionDebtRows(rows);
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

export const PAYOFF_STRATEGIES = strategies;
const PLAN_MONTHS = 360;

function startAfter(today) {
  const date = asDate(today) || new Date();
  return new Date(date.getFullYear(), date.getMonth() + 1, 1);
}

function labelFor(start, payoff) {
  if (!payoff) return null;
  const date = addMonths(start, payoff - 1);
  return monthLabel(date.getFullYear(), date.getMonth() + 1);
}

// Misma convención de interés mensual que simulate: APR anual exacto y
// redondeo half-up a centavos, en BigInt. monthlyDebtInterest no sirve aquí
// porque devuelve null cuando el saldo en centavos deja de ser un entero seguro.
function monthlyRate(apr) {
  const [coefficient, exponent = "0"] = String(Math.max(0, num(apr))).split("e");
  const [whole, fraction = ""] = coefficient.split(".");
  const scale = fraction.length - Number(exponent);
  const numerator = BigInt(whole + fraction) * 10n ** BigInt(Math.max(0, -scale));
  return { numerator, denominator: 12n * 10n ** BigInt(Math.max(0, scale)) };
}

/** @param {bigint} balance */
function feeCents(balance, rate) {
  if (balance <= 0n) return 0n;
  return (balance * rate.numerator * 2n + rate.denominator) / (2n * rate.denominator);
}

/**
 * Calendario mes a mes de solo lectura. El orden sale de orderDebts y las
 * fechas, el plazo y el interés salen de simulate: aquí solo se reparte el
 * mismo presupuesto (mínimos + extra) para mostrar pago y saldo de cada
 * acreedor. No cambia el motor.
 */
/**
 * @param {Array} debts
 * @param {{ strategy?: string, extra?: number, today?: Date | string, start?: Date }} [options]
 */
export function payoffCalendar(debts, { strategy = "Avalancha", extra = 0, today, start } = {}) {
  debts = projectionDebtRows(debts);
  const begin = start || startAfter(today);
  const sim = simulate({ debts: debts || [], strategy, extra, start: begin });
  const ordered = orderDebts([...(debts || [])], strategy);
  if (!ordered.length) {
    return {
      empty: true,
      sim,
      strategy,
      extra: Number(extra) || 0,
      start: begin,
      months: [],
      creditors: [],
      timeline: [],
      freeLabel: sim.freeLabel,
      monthsCount: sim.months,
      interest: sim.interest,
      matchesEngine: sim.count === 0,
    };
  }

  const mins = ordered.map((debt) => BigInt(centsOf(Math.max(0, num(debt.minPayment)))));
  const rates = ordered.map((debt) => monthlyRate(debt.apr));
  let balances = ordered.map((debt) => BigInt(centsOf(debt.currentBalance)));
  const budget = mins.reduce((sum, value) => sum + value, 0n) + BigInt(centsOf(Math.max(0, num(extra))));
  const payoffs = ordered.map(() => null);
  const months = [];

  for (let month = 1; month <= PLAN_MONTHS; month += 1) {
    const fees = balances.map((balance, index) => feeCents(balance, rates[index]));
    const afterInterest = balances.map((balance, index) => balance + fees[index]);
    const paidMin = afterInterest.map((balance, index) => (balance < mins[index] ? balance : mins[index]));
    balances = afterInterest.map((balance, index) => balance - paidMin[index]);
    let leftover = budget - paidMin.reduce((sum, value) => sum + value, 0n);
    const extraPaid = balances.map((balance) => {
      const payment = balance < leftover ? balance : leftover;
      leftover -= payment;
      return payment;
    });
    balances = balances.map((balance, index) => balance - extraPaid[index]);
    const date = addMonths(begin, month - 1);
    const rows = ordered.map((debt, index) => {
      if (balances[index] === 0n && payoffs[index] == null) payoffs[index] = month;
      return {
        id: debt.id,
        name: debt.name,
        payment: Number(paidMin[index] + extraPaid[index]) / 100,
        interest: Number(fees[index]) / 100,
        balance: Number(balances[index]) / 100,
        balanceExactCents: balances[index].toString(),
        paymentExactCents: (paidMin[index] + extraPaid[index]).toString(),
        interestExactCents: fees[index].toString(),
        paidOff: balances[index] === 0n,
      };
    });
    const totalBalance = balances.reduce((sum, value) => sum + value, 0n);
    const totalPaid = paidMin.reduce((sum, value) => sum + value, 0n) + extraPaid.reduce((sum, value) => sum + value, 0n);
    const totalInterest = fees.reduce((sum, value) => sum + value, 0n);
    months.push({
      month,
      label: monthLabel(date.getFullYear(), date.getMonth() + 1),
      date: isoDate(date),
      totalBalance: Number(totalBalance) / 100,
      totalBalanceExactCents: exactWhenLimited(totalBalance),
      totalPaid: Number(totalPaid) / 100,
      totalPaidExactCents: exactWhenLimited(totalPaid),
      totalInterest: Number(totalInterest) / 100,
      totalInterestExactCents: exactWhenLimited(totalInterest),
      rows,
    });
    if (balances.every((balance) => balance === 0n)) break;
  }

  const creditors = ordered.map((debt, index) => {
    const payoff = payoffs[index];
    return {
      id: debt.id,
      name: debt.name,
      payoff,
      payoffLabel: labelFor(begin, payoff) || "Más de 30 años",
      simPayoff: sim.rows[index]?.payoff ?? null,
      simPayoffLabel: sim.rows[index]?.payoffLabel || "Más de 30 años",
    };
  });
  const timeline = creditors
    .filter((row) => row.payoff)
    .slice()
    .sort((a, b) => a.payoff - b.payoff || String(a.name).localeCompare(b.name, "es"));
  const last = months.at(-1);
  const chartAgrees = months.every((row, index) => {
    const point = sim.projection[index];
    return !point || (point.strategy === row.totalBalance && point.paid === row.totalPaid && point.interest === row.totalInterest);
  });
  const matchesEngine = creditors.every((row) => row.payoff === row.simPayoff)
    && chartAgrees
    && (sim.months == null
      ? months.length === PLAN_MONTHS && last.totalBalance > 0
      : months.length === sim.months && last.totalBalance === 0 && sim.freeLabel === last.label);

  return {
    empty: false,
    sim,
    strategy,
    extra: Number(extra) || 0,
    start: begin,
    months,
    creditors,
    timeline,
    freeLabel: sim.freeLabel,
    monthsCount: sim.months,
    interest: sim.interest,
    matchesEngine,
  };
}

/**
 * @param {Array} debts
 * @param {{ extra?: number, today?: Date | string, start?: Date }} [options]
 */
export function payoffPlans(debts, { extra = 0, today, start } = {}) {
  return PAYOFF_STRATEGIES.map((strategy) => payoffCalendar(debts, { strategy, extra, today, start }));
}
