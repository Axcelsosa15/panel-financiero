/** Payoff order and exact-cent amortization, independent of UI/storage. */
import { addMonths, centsOf, isBlank, isoDate, monthLabel, num } from "./financePrimitives.js";

// Shared exact fee convention: APR is an annual decimal fraction, balance is
// integer cents, monthly fee uses half-up to the nearest cent. The same
// convention feeds Pasivos and the first-month amortization projection.
function monthlyRate(apr) {
  const [coefficient, exponent = "0"] = String(Math.max(0, num(apr))).split("e");
  const [whole, fraction = ""] = coefficient.split(".");
  const scale = fraction.length - Number(exponent);
  const numerator = BigInt(whole + fraction) * 10n ** BigInt(Math.max(0, -scale));
  return { numerator, denominator: 12n * 10n ** BigInt(Math.max(0, scale)) };
}

/** @param {bigint} balance */
function monthlyFee(balance, { numerator, denominator }) {
  return (balance * numerator * 2n + denominator) / (2n * denominator);
}

export function monthlyDebtInterest(balance, apr) {
  const cents = balance == null ? null : centsOf(Math.max(0, balance));
  if (cents == null || !Number.isSafeInteger(cents)) return null;
  return Number(monthlyFee(BigInt(cents), monthlyRate(apr))) / 100;
}

/**
 * Pagos enteros para liquidar un saldo con una cuota fija, con el mismo cálculo
 * del Simulador (interés de cada mes en centavos y el último pago parcial).
 * Devuelve { months, interest } o null si no termina en 360 meses.
 */
export function payoffWithPayment(balance, apr, payment) {
  const start = centsOf(Math.max(0, num(balance)));
  const pay = centsOf(Math.max(0, num(payment)));
  if (start == null || pay == null || !Number.isSafeInteger(start) || !Number.isSafeInteger(pay)) return null;
  if (start === 0) return { months: 0, interest: 0 };
  if (pay === 0) return null;
  const rate = monthlyRate(apr);
  let left = BigInt(start), interest = 0n;
  const cuota = BigInt(pay);
  for (let month = 1; month <= 360; month += 1) {
    const fee = monthlyFee(left, rate);
    interest += fee;
    left += fee;
    left -= left < cuota ? left : cuota;
    if (left === 0n) return { months: month, interest: Number(interest) / 100 };
  }
  return null;
}

export function orderDebts(debts, strategy) {
  const active = debts.filter((d) => d.name && Number(d.currentBalance) > 0);
  const tie = (a, b) => (a.sourceRow || a.id || 0) - (b.sourceRow || b.id || 0);
  const rate = (a, b) => num(b.apr) - num(a.apr);
  const balance = (a, b) => Number(a.currentBalance) - Number(b.currentBalance);
  const snow = (a, b) => balance(a, b) || rate(a, b) || tie(a, b);
  const avalanche = (a, b) => rate(a, b) || balance(a, b) || tie(a, b);
  if (strategy === "Bola de nieve") return active.sort(snow);
  if (strategy === "Híbrida" && active.length) {
    const first = active.sort(snow).shift();
    return [first, ...active.sort(avalanche)];
  }
  return active.sort(avalanche);
}

/**
 * Simulador: mínimo primero y el sobrante (extra + mínimos que ya no hacen falta)
 * se aplica en el orden de la estrategia. 360 meses como máximo, saldo exacto a centavos.
 * Sin tope de 15 saldos; Híbrida = menor saldo primero, luego Avalancha.
 */
export function simulate({ debts, strategy, extra, start }) {
  const ordered = orderDebts(debts, strategy);

  if (!ordered.length) return emptySimulation(strategy, extra, start, debts);

  const omitted = debts.filter((debt) => Number(debt.currentBalance) > 0).length - ordered.length;
  // APR decimal exacto: se calcula y redondea cada interés mensual en centavos,
  // no se arrastra un saldo fraccional ni se redondea solo al final.
  const rates = ordered.map(debt => monthlyRate(debt.apr));
  const mins = ordered.map((debt) => BigInt(centsOf(Math.max(0, num(debt.minPayment)))));
  const initialBalances = ordered.map((debt) => BigInt(centsOf(debt.currentBalance)));
  const sum = (values) => values.reduce((total, value) => total + value, 0n);
  const budgetCents = sum(mins) + BigInt(centsOf(Math.max(0, num(extra))));
  const months = 360, chartMonths = 120;
  const smaller = (a, b) => a < b ? a : b;
  /** @param {bigint} balance @param {number} index */
  const feeFor = (balance, index) => monthlyFee(balance, rates[index]);
  let centPrecisionLimited = false;
  const dollars = (value) => {
    const amount = Number(value) / 100;
    if (!Number.isSafeInteger(Math.round(amount * 100)) || BigInt(Math.round(amount * 100)) !== value) centPrecisionLimited = true;
    return amount;
  };

  function run(rollExtra) {
    let balances = [...initialBalances];
    const interest = ordered.map(() => 0n);
    const payoffs = ordered.map(() => null);
    const totals = [], details = [];
    for (let month = 1; month <= months; month += 1) {
      const fees = balances.map(feeFor);
      fees.forEach((fee, index) => { interest[index] += fee; });
      const afterInterest = balances.map((balance, index) => balance + fees[index]);
      const paidMin = afterInterest.map((balance, index) => smaller(balance, mins[index]));
      balances = afterInterest.map((balance, index) => balance - paidMin[index]);
      if (rollExtra) {
        let leftover = budgetCents - sum(paidMin);
        balances = balances.map((balance) => {
          const payment = smaller(balance, leftover);
          leftover -= payment;
          return balance - payment;
        });
      }
      balances.forEach((balance, index) => {
        if (balance === 0n && payoffs[index] == null) payoffs[index] = month;
      });
      const end = sum(balances);
      totals.push(end);
      if (month <= chartMonths) details.push({ paid: sum(afterInterest) - end, interest: sum(fees) });
      // No hay más intereses ni pagos después de liquidar todo el portafolio.
      if (end === 0n) {
        while (totals.length < months) totals.push(0n);
        while (details.length < chartMonths) details.push({ paid: 0n, interest: 0n });
        break;
      }
    }
    const free = totals.indexOf(0n);
    const rows = ordered.map((debt, index) => ({ debt, interest: interest[index], payoff: payoffs[index] }));
    return { rows, portfolioMonths: free < 0 ? null : free + 1, totals, details };
  }
  const strategyRun = run(true), minimumRun = run(false);
  const interestCents = sum(strategyRun.rows.map(row => row.interest));
  const minimumInterestCents = sum(minimumRun.rows.map(row => row.interest));

  function labelFor(payoff) {
    if (!payoff) return null;
    const date = addMonths(start, payoff - 1);
    return monthLabel(date.getFullYear(), date.getMonth() + 1);
  }

  const initial = dollars(sum(initialBalances));
  const chart = [{ month: 0, strategy: initial, minimum: initial }];
  const precise = [];
  for (let month = 1; month <= chartMonths; month += 1) {
    const date = addMonths(start, month - 1);
    const strategy = dollars(strategyRun.totals[month - 1]);
    const minimum = dollars(minimumRun.totals[month - 1]);
    chart.push({ month, strategy, minimum });
    const detail = strategyRun.details[month - 1];
    precise.push({ month, label: monthLabel(date.getFullYear(), date.getMonth() + 1), date: isoDate(date),
      strategy, minimum, paid: dollars(detail.paid), interest: dollars(detail.interest) });
  }

  const withoutBalance = debts.filter((debt) => debt.name && !(Number(debt.currentBalance) > 0)).map((debt) => debt.name);

  return {
    strategy,
    extra: isBlank(extra) ? null : Number(extra),
    budget: dollars(budgetCents),
    count: ordered.length,
    omitted: Math.max(0, omitted),
    withoutBalance,
    months: strategyRun.portfolioMonths,
    monthsLabel: strategyRun.portfolioMonths ? String(strategyRun.portfolioMonths) : ordered.length ? "Más de 30 años" : "Sin deudas con balance",
    freeLabel: strategyRun.portfolioMonths ? labelFor(strategyRun.portfolioMonths) : "—",
    minimumMonths: minimumRun.portfolioMonths,
    minimumMonthsLabel: minimumRun.portfolioMonths ? String(minimumRun.portfolioMonths) : ordered.length ? "No se liquida (30+ años)" : "—",
    interest: dollars(interestCents),
    minimumInterest: dollars(minimumInterestCents),
    savings: dollars(minimumInterestCents - interestCents),
    monthsSaved: strategyRun.portfolioMonths && minimumRun.portfolioMonths ? minimumRun.portfolioMonths - strategyRun.portfolioMonths : null,
    startLabel: monthLabel(start.getFullYear(), start.getMonth() + 1),
    rows: strategyRun.rows.map((row, index) => ({
      id: row.debt.id,
      name: row.debt.name,
      balance: Number(row.debt.currentBalance),
      apr: isBlank(row.debt.apr) ? null : Number(row.debt.apr),
      minPayment: isBlank(row.debt.minPayment) ? null : Number(row.debt.minPayment),
      payoff: row.payoff,
      payoffLabel: labelFor(row.payoff) || (row.payoff ? null : "Más de 30 años"),
      interest: dollars(row.interest),
      minimumPayoff: minimumRun.rows[index].payoff,
      minimumPayoffLabel: labelFor(minimumRun.rows[index].payoff) || "No se liquida",
      minimumInterest: dollars(minimumRun.rows[index].interest),
    })),
    chart,
    projection: precise,
    centPrecisionLimited,
  };
}

function emptySimulation(strategy, extra, start, debts) {
  return {
    strategy,
    extra: isBlank(extra) ? null : Number(extra),
    budget: 0,
    count: 0,
    omitted: 0,
    withoutBalance: debts.filter((debt) => debt.name).map((debt) => debt.name),
    months: null,
    monthsLabel: "Sin deudas con balance",
    freeLabel: "—",
    minimumMonths: null,
    minimumMonthsLabel: "—",
    interest: 0,
    minimumInterest: 0,
    savings: 0,
    monthsSaved: null,
    startLabel: monthLabel(start.getFullYear(), start.getMonth() + 1),
    rows: [],
    chart: [],
    projection: [],
    centPrecisionLimited: false,
  };
}
