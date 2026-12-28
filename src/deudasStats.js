// Read-only helpers for Pasivos (Deudas).
import { leerMonto } from "../server/fieldParsers.js";
import { asDate, centsOf, isoDate } from "../server/financePrimitives.js";
import { monthlyDebtInterest } from "../server/financeSimulator.js";
import { countsTowardDebtPaid, isTransfer } from "../server/ledgerRules.js";
import { clavePago, leerAncla } from "./debtBalanceAnchor.js";
const num = v => Number(v) || 0;
const round = n => Math.round(n * 100) / 100;
const dayNumber = iso => {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return NaN;
  const day = Date.parse(iso + "T00:00:00Z");
  return Number.isFinite(day) && new Date(day).toISOString().slice(0,10) === iso ? day / 86400000 : NaN;
};
const isPaidOff = d => d.currentBalance != null && Number(d.currentBalance) <= 0;

export const sameName = (a, b) => String(a || "").trim().toLocaleLowerCase("es") === String(b || "").trim().toLocaleLowerCase("es");
export const isDuplicateDebt = (rows, name) => !!String(name || "").trim() && (rows || []).some(d => sameName(d.name, name));

// How much of the original balances is already gone, only for debts with both numbers.
export function debtProgress(rows) {
  const counted = (rows || []).filter(d => num(d.originalBalance) > 0 && d.currentBalance != null);
  const original = round(counted.reduce((s, d) => s + num(d.originalBalance), 0));
  const current = round(counted.reduce((s, d) => s + Math.max(0, num(d.currentBalance)), 0));
  return { counted: counted.length, original, current, paid: round(Math.max(0, original - current)), share: original ? Math.min(1, Math.max(0, (original - current) / original)) : null };
}

// Next unpaid installment from the same schedule as Próximos. Use its
// actual remaining amount, including split installments and early payments.
// Older callers without a schedule can use the engine's next due row.
const moneyCents = value => {
  const parsed = leerMonto(value).value;
  return parsed == null ? null : Math.round(parsed * 100);
};
const ambiguous = row => Boolean(row?.paymentAllocationAmbiguous || row?.recordedAllocationAmbiguous);
const covered = row => row.status === "Pagado ✓" || row.status === "Liquidada";
export function nextDueDebt(rows, today, upcomingRows = undefined) {
  const from = dayNumber(today);
  if (!Number.isFinite(from)) return null;
  const byId = new Map((rows || []).map(row => [row.id, row]));
  const open = (Array.isArray(upcomingRows) ? upcomingRows
    .filter(row => row.source === "deuda" && !covered(row) && !isPaidOff(byId.get(row.id) || {}))
    .map(row => ({ id: row.id, name: row.name, date: row.date,
      remaining: ambiguous(byId.get(row.id)) ? null : moneyCents(row.remaining) }))
    : (rows || []).filter(row => !isPaidOff(row) && !covered({status:row.paymentStatus}))
      .map(row => {
        const min = moneyCents(row.minPayment), paid = moneyCents(row.paidInDueMonth);
        return { id: row.id, name: row.name, date: row.nextDue,
          remaining: min == null || ambiguous(row) || (row.paidInDueMonth != null && paid == null) ? null : Math.max(0, min - (paid ?? 0)) };
      })
  ).filter(row => dayNumber(row.date) >= from && row.remaining !== 0);
  open.sort((a, b) => a.date.localeCompare(b.date) || (b.remaining ?? -1) - (a.remaining ?? -1));
  const d = open[0];
  if (!d) return null;
  return { id: d.id, name: d.name, date: d.date, days: dayNumber(d.date) - from,
    amount: d.remaining == null ? null : d.remaining / 100, sameDay: open.filter(o => o.date === d.date).length };
}

// Settlement offer deadline: "" when there is none or it is far away.
export function deadlineNote(deadline, today) {
  if (!deadline || !today) return "";
  const days = dayNumber(deadline) - dayNumber(today);
  if (!Number.isFinite(days)) return "";
  if (days < 0) return `La fecha límite de la oferta pasó hace ${-days === 1 ? "1 día" : -days + " días"}.`;
  if (days === 0) return "La oferta vence hoy.";
  if (days <= 7) return `La oferta vence en ${days === 1 ? "1 día" : days + " días"}.`;
  return "";
}

export const paymentsTotal = payments => round((payments || []).reduce((s, p) => s + num(p.amount), 0));

const fechaCivil = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && isoDate(asDate(value)) === value;

const centsOrNull = (value) => {
  const parsed = leerMonto(value).value;
  return parsed == null ? null : Math.round(parsed * 100);
};

function ultimoDiaMesAnterior(today) {
  const date = asDate(today);
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  return isoDate(new Date(date.getFullYear(), date.getMonth(), 0));
}

/** Meses de calendario entre el ancla y hoy. Confirmar ayer no suma un mes entero. */
export function mesesDelPeriodo(from, to) {
  if (!fechaCivil(from) || !fechaCivil(to) || to <= from) return 0;
  const a = asDate(from), b = asDate(to);
  return (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
}

function ultimoDiaDelMes(year, monthIndex) {
  return isoDate(new Date(year, monthIndex + 1, 0));
}

function ledgerTxns(state) {
  const out = [];
  for (const month of Array.isArray(state?.ledger) ? state.ledger : []) {
    if (Array.isArray(month?.transactions)) out.push(...month.transactions);
    else for (const week of month?.weeks || []) out.push(...(week?.items || []));
  }
  if (!out.length && Array.isArray(state?.txns)) out.push(...state.txns);
  return out;
}

function cuentasPorId(state) {
  const rows = state?.accounts?.rows || state?.accounts || [];
  return new Map((Array.isArray(rows) ? rows : []).map((row) => [row.id, row]));
}

function pagoCuenta(pago, ancla, today, kind) {
  if (!pago || !fechaCivil(pago.date) || pago.date > today) return false;
  const amount = Number(pago.amount);
  if (!Number.isFinite(amount) || amount <= 0) return false;
  if (pago.date > ancla.date) return true;
  if (pago.date < ancla.date) return false;
  const keys = kind === "pay" ? ancla.payKeys : ancla.txnKeys;
  if (keys) return !keys.has(clavePago(pago, kind));
  const seen = kind === "pay" ? ancla.payId : ancla.txnId;
  return Number(pago.id) > seen;
}

function pagosDeDeuda(debt, state, today) {
  const name = String(debt?.name || "");
  if (!name) return { pagos: [], ambiguo: false };
  const mismas = (state?.debts?.rows || []).filter((row) => row?.name === name);
  if (mismas.length > 1 || debt.paymentAllocationAmbiguous || debt.recordedAllocationAmbiguous) {
    return { pagos: [], ambiguo: true };
  }
  const stored = leerAncla(debt);
  const ancla = stored.date
    ? stored
    : { date: ultimoDiaMesAnterior(today), txnId: 0, payId: 0, txnKeys: null, payKeys: null };
  if (!fechaCivil(ancla.date)) return { pagos: [], ambiguo: false, ancla };
  const byId = cuentasPorId(state);
  const pagos = [];
  for (const txn of ledgerTxns(state)) {
    if (!txn || txn.name !== name || isTransfer(txn) || !countsTowardDebtPaid(txn, byId)) continue;
    if (!pagoCuenta(txn, ancla, today, "txn")) continue;
    pagos.push({ id: txn.id, date: txn.date, amount: Number(txn.amount), kind: "txn" });
  }
  for (const payment of state?.manualPayments || []) {
    if (!payment || payment.debtName !== name) continue;
    if (!pagoCuenta(payment, ancla, today, "pay")) continue;
    pagos.push({ id: payment.id, date: payment.date, amount: Number(payment.amount), kind: "pay" });
  }
  return { pagos, ambiguo: false, ancla };
}

/**
 * Saldo sugerido = último saldo confirmado − pagos desde esa fecha
 * + interés estimado por APR del periodo. No escribe nada.
 */
export function saldoSugerido(debt, state) {
  const today = state?.today;
  const currentCents = centsOrNull(debt?.currentBalance);
  if (currentCents == null || !fechaCivil(today)) {
    return { suggested: null, current: debt?.currentBalance ?? null, difference: null, payments: 0, interest: null, months: 0, reason: "sin-saldo" };
  }
  const { pagos, ambiguo, ancla } = pagosDeDeuda(debt, state, today);
  if (ambiguo) {
    return { suggested: null, current: currentCents / 100, difference: null, payments: 0, interest: null, months: 0, reason: "ambiguo" };
  }
  const months = mesesDelPeriodo(ancla?.date, today);
  const aprKnown = typeof debt.apr === "number" && Number.isFinite(debt.apr) && debt.apr >= 0;
  const ordered = [...pagos].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  let balance = Math.max(0, currentCents);
  let interestCents = 0;
  let paidCents = 0;
  let nextPago = 0;
  const aplicarHasta = (hasta) => {
    while (nextPago < ordered.length && ordered[nextPago].date <= hasta) {
      const cents = Math.round(ordered[nextPago].amount * 100);
      paidCents += cents;
      balance = Math.max(0, balance - cents);
      nextPago += 1;
    }
  };
  if (aprKnown && months > 0 && fechaCivil(ancla?.date)) {
    const start = asDate(ancla.date);
    for (let i = 1; i <= months; i += 1) {
      if (balance > 0) {
        const fee = monthlyDebtInterest(balance / 100, debt.apr);
        const feeCents = fee == null ? 0 : Math.round(fee * 100);
        interestCents += feeCents;
        balance += feeCents;
      }
      const corte = i === months ? today : ultimoDiaDelMes(start.getFullYear(), start.getMonth() + i);
      aplicarHasta(corte);
    }
  }
  aplicarHasta(today);
  const suggestedCents = Math.max(0, balance);
  const suggested = suggestedCents / 100;
  const current = currentCents / 100;
  return {
    suggested,
    current,
    difference: round(suggested - current),
    payments: paidCents / 100,
    interest: aprKnown ? interestCents / 100 : null,
    months,
    confirmedAt: ancla?.date || null,
    implicitAnchor: !leerAncla(debt).date,
    reason: aprKnown ? null : "sin-apr",
    coversInterest: cubreInteres(debt, state),
  };
}

function pagosSueltosDelMes(debt, state) {
  const monthKey = fechaCivil(state?.today) ? state.today.slice(0, 7) : null;
  if (!monthKey || !debt?.name) return 0;
  let cents = 0;
  for (const payment of state?.manualPayments || []) {
    if (!payment || payment.debtName !== debt.name) continue;
    if (typeof payment.date !== "string" || payment.date.slice(0, 7) !== monthKey) continue;
    const amount = Number(payment.amount);
    if (Number.isFinite(amount) && amount > 0) cents += Math.round(amount * 100);
  }
  return cents / 100;
}

/** El pago del mes (o el mínimo si aún no hay pago) no alcanza el interés. */
export function cubreInteres(debt, state) {
  const interest = debt?.monthlyInterest;
  if (interest == null || !(Number(interest) > 0)) return { ok: true, interest: interest ?? null, paid: 0, expected: 0 };
  const paid = (Number(debt.actualPaymentThisMonth ?? debt.paidInCycle ?? 0) || 0) + pagosSueltosDelMes(debt, state);
  const expected = paid > 0 ? paid : (Number(debt.minPayment) || 0);
  return {
    ok: expected + 1e-9 >= Number(interest),
    interest: Number(interest),
    paid,
    expected,
    shortfall: Math.max(0, round(Number(interest) - expected)),
  };
}

/** Intereses estimados del mes y del periodo, por deuda. */
export function interesesDeudas(state) {
  const today = state?.today;
  const monthKey = fechaCivil(today) ? today.slice(0, 7) : null;
  const rows = [];
  let monthTotal = 0;
  let periodTotal = 0;
  let monthMissing = 0;
  for (const debt of state?.debts?.rows || []) {
    if (!debt?.name) continue;
    const monthly = debt.monthlyInterest;
    const suggestion = saldoSugerido(debt, state);
    const cover = cubreInteres(debt, state);
    if (monthly == null && Number(debt.currentBalance) > 0) monthMissing += 1;
    if (monthly != null) monthTotal += centsOf(monthly);
    if (suggestion.interest != null) periodTotal += centsOf(suggestion.interest);
    rows.push({
      id: debt.id,
      name: debt.name,
      monthly: monthly ?? null,
      period: suggestion.interest,
      months: suggestion.months,
      payments: suggestion.payments,
      shortfall: cover.ok ? 0 : cover.shortfall,
      unpaidInterest: !cover.ok,
    });
  }
  return {
    monthKey,
    monthTotal: monthTotal / 100,
    periodTotal: periodTotal / 100,
    monthMissing,
    rows,
    uncovered: rows.filter((row) => row.unpaidInterest),
  };
}
