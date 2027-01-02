// Read-only helpers for Pasivos (Deudas).
import { AMOUNT_MAX, leerMonto } from "../server/fieldParsers.js";
import { asDate, centsOf, isoDate } from "../server/financePrimitives.js";
import { monthlyDebtInterest } from "../server/financeSimulator.js";
import { compute } from "../server/finance.js";
import { countsTowardDebtPaid, debtPaymentView, isTransfer } from "../server/ledgerRules.js";
import { observedPaymentsIntact, pagoObservadoConflicto, pagoRetroactivoSinEvidencia, pagoPosteriorAncla, leerAncla } from "./debtBalanceAnchor.js";
import { exactTransferCents, transferEvidenceLookups } from "./transferEvidence.js";
import { APR_MAX } from "../server/validation.js";
import { DELETED_DEBT_PAYMENTS_KEY, deletedDebtPaymentLookup } from "../server/deletedDebtPayments.js";

const deletedPayment = (state) => deletedDebtPaymentLookup({ [DELETED_DEBT_PAYMENTS_KEY]: state?.deletedDebtPayments });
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
// «Lo que se debe» es el saldo tras los pagos ya anotados cuando el motor lo da,
// la misma cifra que el total de Pasivos (PF-AUDIT-123).
export const owedNow = d => d?.owedAfterPayments != null && Number.isFinite(Number(d.owedAfterPayments)) ? Number(d.owedAfterPayments) : d?.currentBalance;
export function debtProgress(rows) {
  const counted = (rows || []).filter(d => num(d.originalBalance) > 0 && d.currentBalance != null);
  const original = round(counted.reduce((s, d) => s + num(d.originalBalance), 0));
  const current = round(counted.reduce((s, d) => s + Math.max(0, num(owedNow(d))), 0));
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

function ultimoDiaMesAnterior(today) {
  const date = asDate(today);
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  return isoDate(new Date(date.getFullYear(), date.getMonth(), 0));
}

/** Complete civil months, clamping the anniversary in shorter months. A
 * confirmation one day before a new calendar month never accrues a full fee. */
export function mesesDelPeriodo(from, to) {
  if (!fechaCivil(from) || !fechaCivil(to) || to <= from) return 0;
  const a = asDate(from), b = asDate(to);
  const months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  return fechaCorte(a, months) > to ? months - 1 : months;
}

function fechaCorte(start, index) {
  const end = new Date(start.getFullYear(), start.getMonth() + index + 1, 0);
  return isoDate(new Date(end.getFullYear(), end.getMonth(), Math.min(start.getDate(), end.getDate())));
}

function ledgerTxns(state) {
  const out = [];
  for (const month of Array.isArray(state?.ledger) ? state.ledger : []) {
    if (Array.isArray(month?.transactions)) out.push(...month.transactions);
    else for (const week of month?.weeks || []) out.push(...(week?.items || []));
  }
  if (!out.length && Array.isArray(state?.txns)) out.push(...state.txns);
  // PF-AUDIT-004: la misma vista de pagos que el motor (Transferir a la tarjeta paga su deuda).
  const accounts = state?.accounts?.rows || state?.accounts || [];
  const deleted = deletedPayment(state);
  return debtPaymentView(out, { debts: state?.debts?.rows || state?.debts || [], accounts: Array.isArray(accounts) ? accounts : [], ignore: (txn) => deleted(txn, "txn") })
    .filter((txn) => !deleted(txn, "txn"));
}

function cuentasPorId(state) {
  const rows = state?.accounts?.rows || state?.accounts || [];
  return new Map((Array.isArray(rows) ? rows : []).map((row) => [row.id, row]));
}

function pagoCuenta(pago, ancla, today, kind) {
  if (!pago || !fechaCivil(pago.date) || pago.date > today) return false;
  const amount = exactTransferCents(pago.amount);
  if (amount == null || amount <= 0 || amount > AMOUNT_MAX * 100) return false;
  return pagoPosteriorAncla(ancla, pago, kind);
}

function pagosDeDeuda(debt, state, today) {
  const name = String(debt?.name || "");
  if (!name) return { pagos: [], ambiguo: false };
  const mismas = (state?.debts?.rows || []).filter((row) => row?.name === name);
  if (mismas.length > 1 || debt.paymentAllocationAmbiguous || debt.recordedAllocationAmbiguous) {
    return { pagos: [], ambiguo: true };
  }
  const stored = leerAncla(debt);
  if (stored.uncertain) return { pagos: [], ambiguo: true };
  const ancla = stored.date
    ? stored
    : { date: ultimoDiaMesAnterior(today), interestStart: ultimoDiaMesAnterior(today), txnId: 0, payId: 0, txnKeys: null, payKeys: null };
  if (!fechaCivil(ancla.date)) return { pagos: [], ambiguo: false, ancla };
  if (stored.date > today || debt.balanceConfirmedAt != null && !stored.date) return { pagos: [], ambiguo: true };
  const byId = cuentasPorId(state);
  const deleted = deletedPayment(state);
  const txns = ledgerTxns(state), manual = (state?.manualPayments || []).filter((payment) => !deleted(payment, "pay"));
  if (!observedPaymentsIntact(stored,txns.filter(row=>row?.name===name && countsTowardDebtPaid(row,byId)),"txn")
    || !observedPaymentsIntact(stored,manual.filter(row=>row?.debtName===name),"pay")) return {pagos:[],ambiguo:true};
  const txnIdentity = transferEvidenceLookups([], txns), manualIdentity = transferEvidenceLookups([], manual);
  const suspect = (row, lookup) => {
    if (fechaCivil(row.date) && (row.date < ancla.date || row.date > today)) return false;
    const cents = exactTransferCents(row.amount);
    return lookup.duplicateTxn(row) || !fechaCivil(row.date) || cents == null || cents <= 0 || cents > AMOUNT_MAX * 100;
  };
  const pagos = [];
  for (const txn of txns) {
    if (!txn || txn.name !== name || isTransfer(txn) || !countsTowardDebtPaid(txn, byId)) continue;
    if (suspect(txn, txnIdentity) || pagoObservadoConflicto(ancla,txn,"txn") || pagoRetroactivoSinEvidencia(ancla,txn,"txn")) return { pagos: [], ambiguo: true };
    if (!pagoCuenta(txn, ancla, today, "txn")) continue;
    pagos.push({ id: txn.id, date: txn.date, amount: Number(txn.amount), kind: "txn" });
  }
  for (const payment of manual) {
    if (!payment || payment.debtName !== name) continue;
    if (suspect(payment, manualIdentity) || pagoObservadoConflicto(ancla,payment,"pay") || pagoRetroactivoSinEvidencia(ancla,payment,"pay")) return { pagos: [], ambiguo: true };
    if (!pagoCuenta(payment, ancla, today, "pay")) continue;
    pagos.push({ id: payment.id, date: payment.date, amount: Number(payment.amount), kind: "pay" });
  }
  // A matching payment recorded through both routes may already be in the
  // ledger. Never offer to persist a double subtraction as a suggested balance.
  if (pagos.some(p => p.kind === "txn") && pagos.some(p => p.kind === "pay")) return { pagos: [], ambiguo: true };
  return { pagos, ambiguo: false, ancla };
}

/**
 * Saldo sugerido = último saldo confirmado − pagos desde esa fecha
 * + interés estimado por APR del periodo. No escribe nada.
 */
export function saldoSugerido(debt, state) {
  const today = state?.today;
  const currentCents = exactTransferCents(debt?.currentBalance);
  if (currentCents == null || currentCents < 0 || currentCents > AMOUNT_MAX * 100 || !fechaCivil(today)) {
    return { suggested: null, current: debt?.currentBalance ?? null, difference: null, payments: 0, interest: null, months: 0, reason: "sin-saldo" };
  }
  const { pagos, ambiguo, ancla } = pagosDeDeuda(debt, state, today);
  if (ambiguo) {
    return { suggested: null, current: currentCents / 100, difference: null, payments: 0, interest: null, months: 0, reason: "ambiguo" };
  }
  // The statement confirmation starts the anniversary schedule. Applying
  // an estimate advances the payment snapshot, not that schedule. Completed
  // months through the previous snapshot were already included.
  const interestStart = ancla?.interestStart || ancla?.date;
  const charged = mesesDelPeriodo(interestStart, ancla?.date);
  const elapsed = mesesDelPeriodo(interestStart, today);
  const months = elapsed - charged;
  const aprKnown = typeof debt.apr === "number" && Number.isFinite(debt.apr) && debt.apr >= 0 && debt.apr <= APR_MAX;
  if (elapsed > 360 || months < 0) return { suggested: null, current: currentCents / 100, difference: null, payments: 0, interest: null, months, reason: "ambiguo" };
  const ordered = [...pagos].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  let balance = Math.max(0, currentCents);
  let interestCents = 0;
  let paidCents = 0;
  let nextPago = 0;
  const aplicarHasta = (hasta, incluir = true) => {
    while (nextPago < ordered.length && (ordered[nextPago].date < hasta || incluir && ordered[nextPago].date === hasta)) {
      const cents = Math.round(ordered[nextPago].amount * 100);
      paidCents += cents;
      balance = Math.max(0, balance - cents);
      nextPago += 1;
    }
  };
  if (aprKnown && months > 0 && fechaCivil(ancla?.date)) {
    const start = asDate(interestStart);
    for (let i = charged + 1; i <= elapsed; i += 1) {
      const corte = fechaCorte(start, i);
      // Payment before the anniversary reduces the next monthly charge.
      // A payment on the anniversary itself is processed after that charge.
      aplicarHasta(corte, false);
      if (balance > 0) {
        const fee = monthlyDebtInterest(balance / 100, debt.apr);
        const feeCents = fee == null ? 0 : Math.round(fee * 100);
        interestCents += feeCents;
        balance += feeCents;
      }
      aplicarHasta(corte);
      if (balance > AMOUNT_MAX * 100 || !Number.isSafeInteger(interestCents)) {
        return { suggested: null, current: currentCents / 100, difference: null, payments: 0, interest: null, months, reason: "ambiguo" };
      }
    }
  }
  aplicarHasta(today);
  if (!Number.isSafeInteger(paidCents) || !Number.isSafeInteger(balance)) {
    return { suggested: null, current: currentCents / 100, difference: null, payments: 0, interest: null, months, reason: "ambiguo" };
  }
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
    interestStart,
    implicitAnchor: !leerAncla(debt).date,
    reason: aprKnown ? null : "sin-apr",
    coversInterest: cubreInteres(debt, state),
  };
}

/** Recheck a requested estimate against the latest model immediately before
 * writing. A newer payment, edited statement, or unavailable anchor must
 * never be silently treated as observed by a stale UI confirmation. */
export function assertSuggestedBalance(model, debtId, requested, today, fail) {
  const state = { ...compute(model, today), manualPayments: model.manualPayments || [] };
  const debt = state.debts.rows.find(row => row.id === debtId);
  const info = debt ? saldoSugerido(debt, state) : null;
  if (!info || info.implicitAnchor || info.reason || info.suggested == null
    || exactTransferCents(requested) !== exactTransferCents(info.suggested)) {
    fail("El saldo sugerido cambió o está por confirmar. Revisa la deuda e inténtalo de nuevo.");
  }
  return info;
}

function pagosSueltosDelMes(debt, state) {
  const monthKey = fechaCivil(state?.today) ? state.today.slice(0, 7) : null;
  if (!monthKey || !debt?.name) return { cents: 0, uncertain: true };
  const deleted = deletedPayment(state);
  const all = (state?.manualPayments || []).filter((payment) => !deleted(payment, "pay"));
  const lookup = transferEvidenceLookups([], all);
  let cents = 0, uncertain = false;
  for (const payment of all) {
    if (!payment || payment.debtName !== debt.name) continue;
    if (!fechaCivil(payment.date)) { uncertain = true; continue; }
    if (payment.date > state.today || payment.date.slice(0, 7) !== monthKey) continue;
    const amount = exactTransferCents(payment.amount);
    if (lookup.duplicateTxn(payment) || amount == null || amount <= 0 || amount > AMOUNT_MAX * 100) {
      uncertain = true;
      continue;
    }
    cents += amount;
  }
  return { cents, uncertain: uncertain || !Number.isSafeInteger(cents) };
}

/** El pago del mes (o el mínimo si aún no hay pago) no alcanza el interés. */
function coberturaPago(debt, state) {
  const interest = debt?.monthlyInterest;
  if (interest == null || !Number.isFinite(interest)) return { ok: null, interest: null, paid: null, expected: null };
  if (!(Number(interest) > 0)) return { ok: true, interest, paid: 0, expected: 0 };
  if ((state?.debts?.rows || []).filter(row=>row?.name===debt.name).length > 1) {
    return {ok:null,interest:Number(interest),paid:null,expected:null};
  }
  const manual = pagosSueltosDelMes(debt, state);
  const byId = cuentasPorId(state);
  // Month choice is a viewing filter, not the actual calendar month.
  const monthKey = fechaCivil(state?.today) ? state.today.slice(0, 7) : null;
  const ledger = ledgerTxns(state);
  const recorded = ledger.filter(txn => txn?.name === debt.name && countsTowardDebtPaid(txn, byId)
    && fechaCivil(txn.date) && txn.date <= state.today && txn.date.slice(0, 7) === monthKey);
  const ids = transferEvidenceLookups([], ledger);
  const paidRows = recorded.map(row => exactTransferCents(row.amount));
  if (debt.paymentAllocationAmbiguous || debt.recordedAllocationAmbiguous || manual.uncertain
    || ledger.some(txn => txn?.name === debt.name && countsTowardDebtPaid(txn, byId) && !fechaCivil(txn.date))
    || recorded.some(row => ids.duplicateTxn(row)) || paidRows.some(amt => amt == null || amt <= 0 || amt > AMOUNT_MAX * 100)
    || (manual.cents > 0 && recorded.length > 0)) return { ok: null, interest: Number(interest), paid: null, expected: null };
  const paidCents = paidRows.reduce((sum, amt) => sum + amt, manual.cents);
  if (!Number.isSafeInteger(paidCents)) return { ok: null, interest: Number(interest), paid: null, expected: null };
  const paid = paidCents / 100;
  const minimum = exactTransferCents(debt.minPayment);
  if (paidCents === 0 && !(minimum > 0)) return { ok: null, interest: Number(interest), paid: 0, expected: null };
  const expected = paid > 0 ? paid : minimum / 100;
  return {
    ok: expected + 1e-9 >= Number(interest),
    interest: Number(interest),
    paid,
    expected,
    shortfall: Math.max(0, round(Number(interest) - expected)),
  };
}

/** El abono registrado y el mínimo guardado son dos evidencias distintas.
 * Un pago extraordinario no cambia el mínimo ni el saldo del estado de cuenta. */
export function cubreInteres(debt, state) {
  const actual = coberturaPago(debt, state);
  const interest = exactTransferCents(actual.interest);
  const minimum = exactTransferCents(debt?.minPayment);
  const minimumShortfall = actual.interest == null || interest == null
    ? null : interest === 0 ? 0 : minimum > 0 ? Math.max(0, interest - minimum) / 100 : null;
  return { ...actual, minimum: minimum > 0 ? minimum / 100 : null,
    minimumOk: minimumShortfall == null ? null : minimumShortfall === 0, minimumShortfall };
}

/** Intereses estimados del mes y del periodo, por deuda. */
export function interesesDeudas(state) {
  const today = state?.today;
  const monthKey = fechaCivil(today) ? today.slice(0, 7) : null;
  const rows = [];
  let monthTotal = 0;
  let periodTotal = 0;
  let monthMissing = 0;
  let periodMissing = 0;
  for (const debt of state?.debts?.rows || []) {
    if (!debt?.name) continue;
    const monthly = debt.monthlyInterest;
    const suggestion = saldoSugerido(debt, state);
    const cover = cubreInteres(debt, state);
    if (monthly == null && Number(debt.currentBalance) > 0) monthMissing += 1;
    if (monthly != null) monthTotal += centsOf(monthly);
    if (suggestion.interest != null) periodTotal += centsOf(suggestion.interest);
    else if (Number(debt.currentBalance) > 0) periodMissing += 1;
    rows.push({
      id: debt.id,
      name: debt.name,
      monthly: monthly ?? null,
      period: suggestion.interest,
      months: suggestion.months,
      payments: suggestion.payments,
      shortfall: cover.ok === true ? 0 : cover.shortfall ?? null,
      unpaidInterest: cover.ok === false,
      coverageUnknown: cover.ok === null,
      minimumUncovered: cover.minimumOk === false,
      minimumCoverageUnknown: cover.minimumOk === null,
    });
  }
  return {
    monthKey,
    monthTotal: monthTotal / 100,
    periodTotal: periodTotal / 100,
    monthMissing,
    periodMissing,
    rows,
    uncovered: rows.filter((row) => row.unpaidInterest),
  };
}
