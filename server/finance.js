import { expenseLimitLevel } from "./budgetThreshold.js";
import { projectAssistedTransfers } from "./assistedMetadata.js";
import { categoriesWithDuplicateEvidence } from "./nombreCategoria.js";
import { resolveExclusions, activeReviewIndex, pairKey } from "./reconciliationReviews.js";
import { observedPaymentsIntact, hasBalanceAnchor, leerAncla, pagoObservadoConflicto, pagoRetroactivoSinEvidencia, pagoPosteriorAncla } from "../src/debtBalanceAnchor.js";
import { exactTransferCents, transferEvidenceLookups } from "../src/transferEvidence.js";
import { appliedCentsIn, overdueEvidenceIndex, overdueEvidenceIssues } from "../src/overdueApplied.js";
import { leerChoques } from "../src/sync/choques.js";
import {normalizePlanConfirmationConflicts} from "./planConfirmationConflicts.js";
import { partsFor, applyCredit, planContractIssue } from "./installments.js";
import { buildJournal, buildPlans, unlinkDeletedTxns } from "./plansJournal.js";
/**
 * Cálculos del panel, traducidos de las fórmulas del libro
 * Panel_Financiero (Dic-2026 v5). Las celdas vacías siguen vacías (null).
 * Un pago cuenta para una deuda cuando el nombre coincide, en cualquier
 * sección del mes — igual que el SUMIF de la columna A.
 */

import { doubleCountRisks } from "./validation.js";
import { AMOUNT_MAX, SECTIONS } from "./fieldParsers.js";
import {
  accountsById as mapAccountsById,
  cardPurchasePayoffRisks,
  countsTowardDebtPaid,
  isTransfer,
  ledgerMark,
  transferPayoffRisks,
  outsideDebtSectionRisks,
  debtPaymentView,
} from "./ledgerRules.js";

import { earlyPayments, splitEarly } from "./earlyPayments.js";
import { DELETED_DEBT_PAYMENTS_KEY, deletedDebtPaymentLookup, leerPagosDeudasBorradas } from "./deletedDebtPayments.js";

import { MONTH_ABBR, monthLabel, parseMonthLabel, asDate, isoDate, addMonths, daysBetween, roundHalfAway, isBlank, num, weekRange, weekOf, centsOf, sumCents } from "./financePrimitives.js";
import { accountEffect, buildAccounts, buildInvestments, buildSavings, buildEquity, buildPropFirms, buildTransfers } from "./financeBalances.js";
import { orderDebts, simulate, monthlyDebtInterest, payoffWithPayment } from "./financeSimulator.js";
import { normalizeDebtStrategy } from "./debtStrategy.js";

/** The user-recorded emergency reserve needs exact nonnegative cents. */
export function confirmedEmergencyFund(raw) {
  const cents=exactTransferCents(raw);
  return cents==null||cents<0||cents>AMOUNT_MAX*100?null:cents/100;
}

// Keep the existing public entry point stable for both runtimes and callers.
export { MONTH_ABBR, monthLabel, parseMonthLabel, asDate, isoDate, addMonths, daysBetween, roundHalfAway, weekRange, weekOf, sumCents };
export { accountEffect, orderDebts, simulate };

export { isTransfer, isCardPurchase, isDebtPayoff, ledgerMark } from "./ledgerRules.js";

function controlWeek(value, month, start, end) {
  const date = asDate(value);
  return !date || date < start || date > end ? null : weekOf(date,month.year,month.month);
}

function controlWithWeek(txn, weekFor) {
  const name = txn.name || "";
  const amountBlank = isBlank(txn.amount);
  if (!name && amountBlank) return "";
  if (!name) return "Falta nombre";
  if (amountBlank) return "Falta monto";
  if (!txn.date) return "Falta fecha";
  const actual = weekFor(txn.date);
  if (actual === null) return "Fecha de otro mes";
  if (actual !== txn.week) return `Va en Semana ${actual}`;
  return `Semana ${txn.week}`;
}

export function controlMessage(txn, month) {
  return controlWithWeek(txn, value=>controlWeek(value,month,new Date(month.year,month.month-1,1),new Date(month.year,month.month,0)));
}

// Only one computed book, one civil month and one synchronous compute call.
// Exact legacy date behavior stays in controlWeek; never cache across edits,
// time zones or month boundaries.
function monthControl(month) {
  const start=new Date(month.year,month.month-1,1),end=new Date(month.year,month.month,0),weeks=new Map();
  return txn=>controlWithWeek(txn,value=>{
    if(typeof value!=="string")return controlWeek(value,month,start,end);
    if(!weeks.has(value))weeks.set(value,controlWeek(value,month,start,end));
    return weeks.get(value);
  });
}

/**
 * Pagos para liquidar con una cuota constante. Es un número entero de pagos,
 * el mismo que da el Simulador (PF-AUDIT-027): antes era la fórmula continua
 * de Deudas col. J (57.5 meses donde el Simulador dice 58).
 */
export function monthsIfConstantPayment(balance, apr, payment) {
  const payoff = constantPaymentPayoff(balance, apr, payment);
  return payoff && typeof payoff === "object" ? payoff.months : payoff;
}

/** Plazo e interés con una cuota constante: { months, interest }, un texto si no se puede, o null. */
export function constantPaymentPayoff(balance, apr, payment) {
  if (isBlank(balance) || isBlank(payment) || Number(payment) === 0) return null;
  const principal = Number(balance);
  const pay = Number(payment);
  const rate = Number(apr || 0);
  if (principal <= 0) return { months: 0, interest: 0 };
  const monthlyRate = rate / 12;
  if (rate > 0 && pay <= principal * monthlyRate) return "pago no cubre interés";
  const exact = payoffWithPayment(principal, rate, pay);
  if (exact) return exact;
  // Más de 30 años: el plazo en pagos enteros; el interés, con la fórmula
  // continua, que no cobra entero el último pago parcial.
  const months = rate === 0 ? principal / pay : -Math.log(1 - (principal * monthlyRate) / pay) / Math.log(1 + monthlyRate);
  if (!Number.isFinite(months)) return "revisar pago";
  return { months: Math.ceil(months - 1e-9), interest: rate === 0 ? 0 : pay * months - principal };
}

function nextDue(today, dueDay) {
  if (isBlank(dueDay)) return null;
  const day = Number(dueDay);
  if (!day) return null;
  const year = today.getFullYear();
  const month = today.getMonth();
  const dim = new Date(year, month + 1, 0).getDate();
  let due = new Date(year, month, Math.min(day, dim));
  if (due >= today) return due;
  const dimNext = new Date(year, month + 2, 0).getDate();
  return new Date(year, month + 1, Math.min(day, dimNext));
}

/** Due date in the calendar month of `today` (clamped to month length). */
function cycleDue(today, dueDay) {
  if (isBlank(dueDay)) return null;
  const day = Number(dueDay);
  if (!day) return null;
  const year = today.getFullYear();
  const month = today.getMonth();
  const dim = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(day, dim));
}

/**
 * Atrasado: ciclo vencido y sin cubrir, o meses de atraso apuntados a mano.
 *
 * El ciclo solo ve el mes en curso, así que por sí solo nunca puede decir que
 * una deuda lleva cuatro meses sin pagarse: `overdueMonths` es ese dato, el que
 * la persona sí conoce. Reglas:
 *   - `overdueMonths >= 1` manda sobre el ciclo (y vale sin día de pago).
 *   - `overdueMonths === 0` es «al día», sin tener que registrar el pago.
 *   - vacío deja mandar al ciclo: vencido = 1 mes.
 * Monto = mínimo × meses − lo pagado en el ciclo (null cuando no hay mínimo).
 */
function debtOverdue({ today, dueDay, balance, minPayment, paidInCycle, overdueMonths }) {
  const due = cycleDue(today, dueDay);
  const clear = () => ({ overdue: false, daysOverdue: null, monthsOverdue: 0, overdueAmount: null, cycleDue: due, arrearsDue: null });
  const manual = isBlank(overdueMonths) ? null : Math.trunc(Number(overdueMonths));
  // Saldada: no hay atraso que cobrar aunque queden meses apuntados.
  if (!isBlank(balance) && Number(balance) <= 0) return clear();
  if (manual === 0) return clear();
  const paid = num(paidInCycle);
  const min = isBlank(minPayment) ? null : Number(minPayment);
  const cycleOverdue = Boolean(due) && today > due && (min === null || min === 0 ? paid <= 0 : centsOf(paid) < centsOf(min));
  const months = manual != null && manual > 0 ? manual : (cycleOverdue ? 1 : 0);
  if (months < 1) return clear();
  // An explicit existing arrear cannot originate on a date still in the future.
  const arrearsDue = manual > 0 && due && today <= due ? cycleDue(new Date(today.getFullYear(),today.getMonth()-1,1),dueDay) : due;
  return {
    overdue: true,
    daysOverdue: arrearsDue && today > arrearsDue ? daysBetween(arrearsDue, today) : null,
    arrearsDue,
    monthsOverdue: months,
    // Nunca más de lo que se debe: un mínimo de $50 con 4 meses de atraso
    // sobre un saldo de $30 no es un atraso de $200.
    overdueAmount: min === null ? null : Math.max(0, Math.min(centsOf(min)*months,
      isBlank(balance) ? Infinity : centsOf(Number(balance))) - centsOf(paid))/100,
    cycleDue: due,
  };
}

function ranks(items, valueOf, descending) {
  const scored = items
    .map((item, index) => ({ index, value: valueOf(item) }))
    .filter((item) => !isBlank(item.value));
  scored.sort((a, b) => (descending ? b.value - a.value : a.value - b.value));
  const out = new Array(items.length).fill(null);
  scored.forEach((item, index) => {
    if (index > 0 && item.value === scored[index - 1].value) out[item.index] = out[scored[index - 1].index];
    else out[item.index] = index + 1;
  });
  return out;
}

function sumNamed(txns, name, monthId = undefined, week = undefined, opts = {}) {
  const byId = opts.accountsById;
  const forDebtPaid = Boolean(opts.forDebtPaid);
  let total = 0;
  for (const txn of txns) {
    if (isTransfer(txn)) continue;
    if (forDebtPaid && byId && !countsTowardDebtPaid(txn, byId)) continue;
    if ((txn.name || "") !== name) continue;
    if (monthId !== undefined && txn.monthId !== monthId) continue;
    if (week != null && Number(txn.week) !== Number(week)) continue;
    total += centsOf(num(txn.amount));
  }
  return total/100;
}

const EXPENSE_BUDGET_GROUPS = ["fijo", "variable", "ahorro", "deuda"];

/**
 * Reparte los movimientos del mes entre las líneas del presupuesto. Cada uno
 * cuenta una sola vez: en la línea con su nombre de su mismo grupo (o de otro
 * grupo de gasto si ahí no hay), primero la de su semana y si no la del mes.
 * Lo que ninguna línea cubre sale en budgetUnplanned. Montos en centavos.
 */
export function assignToBudget(lines, monthTxns, expenseGroups = EXPENSE_BUDGET_GROUPS) {
  const order = ["ingreso", ...expenseGroups];
  const byName = new Map();
  for (const line of [...lines].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || a.sortOrder - b.sortOrder || a.id - b.id)) {
    if (!line.name || !order.includes(line.group)) continue;
    if (!byName.has(line.name)) byName.set(line.name, []);
    byName.get(line.name).push(line);
  }
  const pools = new Map();
  const unplanned = new Map();
  for (const txn of monthTxns) {
    if (isBlank(txn.amount) || isTransfer(txn) || !order.includes(txn.section)) continue;
    const amount = centsOf(num(txn.amount));
    const income = txn.section === "ingreso";
    const fits = (byName.get(txn.name) || []).filter((line) => (line.group === "ingreso") === income
      && (isBlank(line.week) || Number(line.week) === Number(txn.week)));
    if (!fits.length) {
      if (!income) unplanned.set(txn.name || "", (unplanned.get(txn.name || "") || 0) + amount);
      continue;
    }
    const group = fits.some((line) => line.group === txn.section) ? txn.section : fits[0].group;
    const inGroup = fits.filter((line) => line.group === group);
    const weekly = inGroup.filter((line) => !isBlank(line.week));
    const pool = weekly.length ? weekly : inGroup;
    const entry = pools.get(pool[0].id) || { pool, amount: 0 };
    entry.amount += amount;
    pools.set(pool[0].id, entry);
  }
  const spentByLine = new Map();
  for (const { pool, amount } of pools.values()) {
    // Líneas repetidas a propósito: se llena el plan de cada una y el resto va a la última.
    let rest = amount;
    pool.forEach((line, index) => {
      const part = index === pool.length - 1 ? rest : Math.min(rest, centsOf(num(line.monthlyAmount)));
      spentByLine.set(line.id, part);
      rest -= part;
    });
  }
  const rows = [...unplanned].filter(([, amount]) => amount !== 0).sort((a, b) => b[1] - a[1])
    .map(([name, amount]) => ({ name, amount: amount / 100 }));
  return { spentByLine, budgetUnplanned: { total: sumCents(rows, (row) => row.amount), rows } };
}

function dayDistanceIso(a, b) {
  return Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;
}

/**
 * By default, assign each ledger payment to at most one same-name bill (exclusive).
 * Same calendar month as the bill due; prefer closest due date, then amount.
 * A payment made days ahead arrives already split by splitEarly(), and its
 * `cycle` ("YYYY-MM") says which month it covers instead of its date.
 * Optional liquidIds: only credit payments that hit banco/efectivo (cash-safe).
 * Optional poolFixedCycle: distribute fixed-section credits conservatively across
 * same-name/date/week fixed slots, and match a unique near-date aggregate
 * exactly for other expense sections, without spilling to distinct cycles.
 */
export function allocateNamedPayments(bills, txns, opts = {}) {
  const paid = new Map(bills.map((bill) => [bill.key, 0]));
  const liquidIds = opts.liquidIds;
  const requireLiquid = liquidIds instanceof Set;
  const forDebtPaid = Boolean(opts.forDebtPaid);
  const byId = opts.accountsById;
  const applied = new Set();
  const skippedNoAccount = [];
  // Keep source order for stable ties; skip unrelated bills before testing
  // dates/amounts. Same-name matching retains the original exclusive semantics.
  const billsByName = new Map();
  for (const bill of bills) {
    if (!billsByName.has(bill.name)) billsByName.set(bill.name, []);
    billsByName.get(bill.name).push(bill);
  }
  const candidates = (txns || [])
    .filter((t) => {
      if (!t || t.id == null || !t.name || !billsByName.has(t.name) || !t.date || isBlank(t.amount) || isTransfer(t)) return false;
      // Debt status / totalPaid path: card purchases are spend, not payoff.
      if (forDebtPaid && byId && !countsTowardDebtPaid(t, byId)) return false;
      return true;
    })
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.id - b.id);

  for (const t of candidates) {
    const paymentKey = t.cycle ? `${t.id}|${t.cycle}` : t.id;
    if (applied.has(paymentKey)) continue;
    const amount = num(t.amount);
    const sameCycle = (billsByName.get(t.name) || []).filter((bill) => {
      if (typeof opts.acceptPayment === "function" && !opts.acceptPayment(t, bill)) return false;
      if (bill.week != null && t.week != null && Number(t.week) !== Number(bill.week)) return false;
      if ((t.cycle || String(t.date).slice(0, 7)) !== String(bill.date).slice(0, 7)) return false;
      return true;
    });
    const eligible = sameCycle.filter(bill => {
      const section = t.section || "";
      if (bill.kind === "deuda") {
        if (section === "deuda") return true;
      } else if (section === "fijo") {
        return true;
      } else if (section === "deuda") {
        return false;
      }
      // Cross-section credit only when name + amount + near due date match.
      return Math.abs(amount - num(bill.amount)) < 1e-9 && dayDistanceIso(t.date, bill.date) <= 3;
    });
    // The parent pooled same-name fixed lines before allocation. When no
    // individual matches, allow their original aggregate amount to match a
    // cross-section expense, but only for one exact near-date group. Never
    // infer partial, excessive or ambiguous cross-section credits.
    let aggregate = [];
    if (opts.poolFixedCycle && !eligible.length && amount > 0 &&
        (t.section === "variable" || t.section === "ahorro")) {
      const groups = new Map();
      for (const b of sameCycle) {
        if (b.kind !== "fijo" || b.once || dayDistanceIso(t.date, b.date) > 3 || !(num(b.amount) > 0)) continue;
        const key = JSON.stringify([b.date, b.day ?? null, b.week ?? null]);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(b);
      }
      const matches = [...groups.values()].filter(group => group.length > 1 &&
        Math.abs(amount - group.reduce((sum, b) => sum + centsOf(num(b.amount)), 0) / 100) < 1e-9);
      if (matches.length === 1) aggregate = matches[0];
    }
    if (!eligible.length && !aggregate.length) continue;

    const hasLiquid = t.accountId != null && (!requireLiquid || liquidIds.has(t.accountId));
    if (requireLiquid && !hasLiquid) {
      skippedNoAccount.push(t);
      continue;
    }

    eligible.sort((a, b) => {
      const byDate = dayDistanceIso(t.date, a.date) - dayDistanceIso(t.date, b.date);
      if (byDate) return byDate;
      return Math.abs(num(a.amount) - amount) - Math.abs(num(b.amount) - amount);
    });
    const best = eligible[0] || aggregate[0];
    applied.add(paymentKey);
    const pool = aggregate.length ? aggregate : opts.poolFixedCycle && t.section === "fijo" && best.kind === "fijo" && amount > 0
      ? eligible.filter(b => b.kind === "fijo" && b.date === best.date &&
        (b.week ?? null) === (best.week ?? null) && Boolean(b.once) === Boolean(best.once))
      : [];
    if (pool.length > 1) {
      // Preserve original match priority, then consume only uncredited cents
      // in equivalent slots. No payment is credited twice; excess remains an
      // ordinary ledger outflow (not a credit to a different cycle).
      let left = centsOf(amount);
      for (const bill of pool) {
        const due = bill.parts
          ? bill.parts.reduce((sum, part) => sum + centsOf(num(part.amount)), 0)
          : centsOf(num(bill.amount));
        const prior = centsOf(num(paid.get(bill.key)));
        const used = Math.min(left, Math.max(0, due - prior));
        if (used <= 0) continue;
        paid.set(bill.key, (prior + used) / 100);
        if (typeof opts.onApplied === "function") opts.onApplied({ ...t, amount: used / 100 }, bill);
        left -= used;
        if (!left) break;
      }
    } else {
      paid.set(best.key, (centsOf(num(paid.get(best.key)))+centsOf(amount))/100);
      if(typeof opts.onApplied==="function")opts.onApplied(t,best);
    }
  }

  if (typeof opts.onSkippedNoAccount === "function" && skippedNoAccount.length) {
    opts.onSkippedNoAccount(skippedNoAccount);
  }
  return paid;
}

/** Due date in the calendar month of `today` (clamped to month length). */
export function cycleDueDate(today, dueDay) {
  return cycleDue(today, dueDay);
}

function monthTotals(txns, monthId) {
  const totals = { ingreso: 0, fijo: 0, variable: 0, ahorro: 0, deuda: 0 };
  for (const txn of txns) {
    if (txn.monthId !== monthId || isBlank(txn.amount) || isTransfer(txn)) continue;
    if (totals[txn.section] != null) totals[txn.section] += centsOf(num(txn.amount));
  }
  const flow = totals.ingreso - totals.fijo - totals.variable - totals.ahorro - totals.deuda;
  const spent = totals.fijo + totals.variable + totals.deuda;
  const hasData = totals.ingreso + totals.fijo + totals.variable + totals.ahorro + totals.deuda > 0;
  return { ingreso:totals.ingreso/100, fijo:totals.fijo/100, variable:totals.variable/100, ahorro:totals.ahorro/100, deuda:totals.deuda/100, flow:flow/100, spent:spent/100, hasData };
}

function paymentStatus(balance, minPayment, paidInDueMonth, hasDue) {
  if (!hasDue) return "";
  if (!isBlank(balance) && Number(balance) <= 0) return "Liquidada";
  const min = centsOf(num(minPayment));
  const paid = centsOf(num(paidInDueMonth));
  if (min === 0) return paid > 0 ? "Pagado ✓" : "Pendiente";
  if (paid >= min) return "Pagado ✓";
  if (paid > 0) return "Pago parcial";
  return "Pendiente";
}

/** Lo que se debe de una deuda: null sin saldo anotado; un saldo a favor cuenta como 0. */
function owedBalance(debt) {
  if (!debt || isBlank(debt.currentBalance)) return null;
  return Math.max(0, Number(debt.currentBalance));
}

/** Lo que se debe tras los pagos ya anotados; sin ese dato, el saldo guardado. */
function owedNowOf(debt) {
  if (debt?.owedAfterPayments != null && Number.isFinite(Number(debt.owedAfterPayments))) return Math.max(0, Number(debt.owedAfterPayments));
  return owedBalance(debt);
}

/** Totales de un día o conjunto de movimientos, con la misma regla que Mes. */
export function ledgerFlowTotals(items) {
  const cents = { ingreso: 0, fijo: 0, variable: 0, ahorro: 0, deuda: 0 };
  for (const item of items) {
    if (!isTransfer(item) && Object.hasOwn(cents, item.section)) cents[item.section] += centsOf(num(item.amount));
  }
  const spent = cents.fijo + cents.variable + cents.deuda;
  return { ...Object.fromEntries(Object.entries(cents).map(([key, value]) => [key, value / 100])),
    spent: spent / 100, flow: (cents.ingreso - spent - cents.ahorro) / 100 };
}

/** Totales de la tabla del simulador (interés solo de deudas liquidables). */
export function simulatorOrderTotals(rows) {
  return {
    balance: sumCents(rows, row => row.balance),
    min: sumCents(rows, row => row.minPayment),
    interest: sumCents(rows, row => row.payoff != null ? row.interest : 0),
  };
}

/** Pasivos: total y mínimo de las deudas con saldo conocido, positivo y nombre.
 * No modifica el mínimo general que consumen los ratios y la exportación.
 */
export function activeDebtSummary(rows) {
  const finite = (value) => {
    const amount = Number(value);
    return Number.isFinite(amount) ? amount : 0;
  };
  const active = (Array.isArray(rows) ? rows : []).filter((debt) => debt && debt.name && finite(debt.currentBalance) > 0);
  // Lo que se debe tras los pagos ya anotados (`owedAfterPayments`), la misma
  // cifra que el patrimonio; sin ella, el saldo guardado. Decisión de Axcel
  // del 30 de diciembre: Pasivos y Patrimonio dicen el mismo total.
  const owed = (debt) => debt.owedAfterPayments != null && Number.isFinite(Number(debt.owedAfterPayments))
    ? Math.max(0, Number(debt.owedAfterPayments)) : finite(debt.currentBalance);
  return {
    rows: active,
    totalBalance: active.reduce((sum, debt) => sum + centsOf(owed(debt)), 0) / 100,
    totalMin: active.reduce((sum, debt) => sum + Math.max(0, centsOf(finite(debt.minPayment))), 0) / 100,
  };
}

/**
 * Semáforo de un renglón, el mismo que Organizar/Topes (`nivelBarra`,
 * src/simple/topes.js). AUD-027, decisión de Axcel del 30 de diciembre: un
 * solo aviso desde el 80 % usado, y un gasto fijo solo avisa cuando se pasa
 * (pagar la renta completa es lo esperado).
 */
export function budgetStatus(amount, spent, group) {
  const level = expenseLimitLevel(amount, spent);
  return level === "pasado" ? "⚠ Te pasaste" : level === "apretado" ? (group === "fijo" ? "OK" : "Cuidado") : level === "bien" ? "OK" : "";
}

export function incomeStatus(amount, actual) {
  if (isBlank(amount) || Number(amount) === 0) return "";
  if (centsOf(actual) >= centsOf(amount)) return "OK";
  if (centsOf(actual) >= Math.round(0.9 * centsOf(amount))) return "Casi";
  return "Falta";
}

export function optionalBudgetWeek(value) {
  if (isBlank(value)) return null;
  const week = Number(value);
  if (![1, 2, 3, 4].includes(week)) return null;
  return week;
}

function slope(xs, ys) {
  const n = xs.length;
  if (n < 2) return null;
  const meanX = xs.reduce((sum, value) => sum + value, 0) / n;
  const meanY = ys.reduce((sum, value) => sum + value, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i += 1) {
    num += (xs[i] - meanX) * (ys[i] - meanY);
    den += (xs[i] - meanX) ** 2;
  }
  if (!den) return null;
  return num / den;
}

export function compute(model, todayInput) {
  const today = asDate(todayInput);
  const months = [...model.months].sort((a, b) => a.year - b.year || a.month - b.month || a.id - b.id);
  const plan = months.filter((month) => month.kind === "plan");
  const history = months.filter((month) => month.kind === "history");
  const currentPlanMonth = plan.find(month => month.year === today.getFullYear() && month.month === today.getMonth() + 1) || null;
  const choice = (model.settings.monthChoice || "AUTO").trim();
  let active = null;
  if (choice && choice.toUpperCase() !== "AUTO") {
    active = plan.find((month) => month.label === choice) || null;
  }
  // Un mes elegido que ya no existe (borrado) cae en AUTO: nunca «sin mes activo».
  if (!active) {
    active = currentPlanMonth;
  }
  const monthById = new Map(months.map((month) => [month.id, month]));
  const reconciliation = resolveExclusions(model);
  const txns = reconciliation.effectiveTxns;
  const liveById=new Map(txns.map(t=>[t.id,t]));
  const distinctConfirmations=activeReviewIndex(model.settings.reconciliationReviews);
  const planConfirmationConflicts=Object.values(normalizePlanConfirmationConflicts(model.settings.planConfirmationConflicts))
    .filter(e=>e.ids.every(id=>liveById.has(id)))
    .map(e=>{const key=pairKey(...e.ids.map(id=>liveById.get(id)));return {...e,pending:!distinctConfirmations.has(key)||reconciliation.conflictKeys.has(key)};});
  const txnsByMonth=new Map();
  for(const txn of txns){
    if(!txnsByMonth.has(txn.monthId))txnsByMonth.set(txn.monthId,[]);
    txnsByMonth.get(txn.monthId).push(txn);
  }
  const totalsByMonth=new Map(months.map(month=>[month.id,monthTotals(txnsByMonth.get(month.id)||[],month.id)]));
  const planTotals = plan.map(month=>({month,...totalsByMonth.get(month.id)}));
  const historyTotals = history.map(month=>({month,...totalsByMonth.get(month.id)}));
  const activeTotals = active ? totalsByMonth.get(active.id) : { ingreso: 0, fijo: 0, variable: 0, ahorro: 0, deuda: 0, flow: 0, spent: 0, hasData: false };

  const debtNames = new Set(model.debts.map((debt) => debt.name).filter(Boolean));
  const accountIndex = mapAccountsById(model.accounts);
  const debtsByName = new Map();
  for (const debt of model.debts) if (debt.name) {
    if (!debtsByName.has(debt.name)) debtsByName.set(debt.name, []);
    debtsByName.get(debt.name).push(debt);
  }
  const todayIso = isoDate(today);
  const civilValidity=new Map();
  const validDate = date => {
    if(typeof date!=="string"||date.length!==10)return false;
    if(!civilValidity.has(date))civilValidity.set(date,isoDate(asDate(date))===date);
    return civilValidity.get(date);
  };
  const actualDate = (date) => validDate(date) && date <= todayIso;
  // Misma prioridad que allocateNamedPayments: vencimiento más cercano,
  // después importe más cercano. Un empate real no inventa asociación.
  const resolveDebt = (payment, name) => {
    const candidates = debtsByName.get(name) || [];
    if (candidates.length === 1) return candidates[0].id;
    if (!validDate(payment.date) || isBlank(payment.amount) || !Number.isFinite(Number(payment.amount))) return null;
    const date = asDate(payment.date);
    if (candidates.some(debt => debt.plan || isBlank(debt.dueDay) || Number(debt.dueDay) < 1 || Number(debt.dueDay) > 31
      || isBlank(debt.minPayment) || !Number.isFinite(Number(debt.minPayment)))) return null;
    const scored = candidates.map(debt => ({
      debt,
      distance: dayDistanceIso(payment.date, isoDate(cycleDue(date, debt.dueDay))),
      amount: Math.abs(centsOf(payment.amount) - centsOf(debt.minPayment)),
    })).filter(row => payment.section == null || payment.section === "deuda" || (row.amount === 0 && row.distance <= 3))
      .sort((a,b) => a.distance - b.distance || a.amount - b.amount);
    if (!scored.length || (scored[1] && scored[0].distance === scored[1].distance && scored[0].amount === scored[1].amount)) return null;
    return scored[0].debt.id;
  };
  // PF-AUDIT-004: pagar la tarjeta con «Transferir» también es pagar su deuda.
  // PF-AUDIT-020: los pagos de una deuda ya borrada no cuentan para otra con su nombre.
  const deletedDebtPayment = deletedDebtPaymentLookup(model.settings);
  // Se quedan en la lista: un fijo con el mismo nombre sigue cobrando su pago. Solo dejan de ser pago de deuda.
  const debtTxns = debtPaymentView(txns, { debts: model.debts, accounts: model.accounts, ignore: txn => deletedDebtPayment(txn, "txn") });
  const recordedDebtTxns = debtTxns.filter(txn => debtNames.has(txn.name) && countsTowardDebtPaid(txn, accountIndex) && !deletedDebtPayment(txn, "txn"));
  const recordedManual = model.manualPayments.filter(payment => debtNames.has(payment.debtName) && !deletedDebtPayment(payment, "pay"));
  const actualDebtTxns = recordedDebtTxns.filter(txn => actualDate(txn.date));
  const actualManual = recordedManual.filter(payment => actualDate(payment.date));
  const assignment = new Map(recordedDebtTxns.map(txn => [txn.id, resolveDebt(txn, txn.name)]));
  const manualAssignment = new Map(recordedManual.map(payment => [payment.id, resolveDebt(payment, payment.debtName)]));
  const debtPaidOpts = { forDebtPaid: true, accountsById: accountIndex,
    acceptPayment: (txn, bill) => assignment.get(txn.id) === bill.id };
  const ambiguousAmount = (records, manual) => (centsOf(sumCents(records.filter(txn => assignment.get(txn.id) == null), txn => txn.amount))
    + centsOf(sumCents(manual.filter(payment => manualAssignment.get(payment.id) == null), payment => payment.amount))) / 100;
  const unallocatedPaid = ambiguousAmount(actualDebtTxns, actualManual);
  const unallocatedRecordedPaid = ambiguousAmount(recordedDebtTxns, recordedManual);
  const ambiguityNames = (records, manual) => new Set([
    ...records.filter(txn => assignment.get(txn.id) == null).map(txn => txn.name),
    ...manual.filter(payment => manualAssignment.get(payment.id) == null).map(payment => payment.debtName),
  ]);
  const ambiguousActual = ambiguityNames(actualDebtTxns, actualManual);
  const ambiguousRecorded = ambiguityNames(recordedDebtTxns, recordedManual);
  // Solo deudas con saldo por pagar: una saldada (0 o a favor) no tiene turno.
  const owes = (debt) => !isBlank(debt.currentBalance) && Number(debt.currentBalance) > 0;
  const avalancheRank = ranks(model.debts, (debt) => (owes(debt) ? num(debt.apr) : null), true);
  const snowballRank = ranks(model.debts, (debt) => (owes(debt) ? Number(debt.currentBalance) : null), false);

  // Pagos hechos días antes del vencimiento del mes que sigue. Solo nombres con
  // un único vencimiento mensual; con cuotas a medida o atraso anotado, no aplica.
  const monthKeyById = new Map(months.map((month) => [month.id, `${month.year}-${String(month.month).padStart(2, "0")}`]));
  const monthlyDues = [
    ...model.debts.map((debt) => ({
      name: debt.name, dueDay: debt.dueDay, amount: debt.minPayment,
      skip: Boolean(debt.plan) || num(debt.overdueMonths) > 0,
      accepts: (txn) => countsTowardDebtPaid(txn, accountIndex) && !deletedDebtPayment(txn, "txn"),
    })),
    ...model.budgetLines.filter((line) => line.group === "fijo" && !debtNames.has(line.name)).map((line) => ({
      name: line.name, dueDay: line.dueDay, amount: line.monthlyAmount,
      skip: Boolean(line.plan) || !isBlank(line.week),
      accepts: (txn) => txn.section === "fijo" && !isTransfer(txn),
    })),
  ];
  const dueNameCount = new Map();
  for (const due of monthlyDues) dueNameCount.set(due.name, (dueNameCount.get(due.name) || 0) + 1);
  const early = earlyPayments(
    debtTxns,
    monthlyDues.filter((due) => due.name && !due.skip && Number(due.dueDay) >= 1 && dueNameCount.get(due.name) === 1),
    (txn) => monthKeyById.get(txn.monthId) ?? null,
  );
  const paymentTxns = splitEarly(debtTxns, early);
  const actualEarly = earlyPayments(actualDebtTxns,
    monthlyDues.filter(due => due.name && !due.skip && Number(due.dueDay) >= 1 && dueNameCount.get(due.name) === 1),
    txn => monthKeyById.get(txn.monthId) ?? null);
  const actualPaymentTxns = splitEarly(actualDebtTxns, actualEarly);
  const groupByAssignment = (items, assignments) => {
    const grouped = new Map();
    for (const item of items) {
      const id = assignments.get(item.id);
      if (id == null) continue;
      if (!grouped.has(id)) grouped.set(id, []);
      grouped.get(id).push(item);
    }
    return grouped;
  };
  const actualByDebt = groupByAssignment(actualDebtTxns, assignment);
  const recordedByDebt = groupByAssignment(recordedDebtTxns, assignment);
  const manualByDebt = groupByAssignment(actualManual, manualAssignment);
  const recordedManualByDebt = groupByAssignment(recordedManual, manualAssignment);
  const actualEarlyByDebt = groupByAssignment(actualPaymentTxns.filter(txn => txn.cycle), assignment);
  const lastMonth = new Date(today.getFullYear(),today.getMonth()-1,1);
  const lastKey = isoDate(lastMonth).slice(0,7);
  const priorMonths = months.filter(m=>`${m.year}-${String(m.month).padStart(2,"0")}`===lastKey);
  const reviewPrior = priorMonths.length>0 && model.debts.some(debt=>{
    const due=cycleDue(today,debt.dueDay);return debt.name && isBlank(debt.overdueMonths) && num(debt.currentBalance)>0 && due && today<=due;
  });
  const actualCyclesByDebt = reviewPrior?groupByAssignment(actualPaymentTxns, assignment):new Map();
  const earlyByName = new Map();
  for (const item of early) {
    if (!earlyByName.has(item.name)) earlyByName.set(item.name, new Map());
    const cycles = earlyByName.get(item.name);
    cycles.set(item.cycle, (cycles.get(item.cycle) || 0) + centsOf(item.amount));
  }
  const paidEarlyFor = (name, date) =>
    (earlyByName.get(name)?.get(isoDate(date).slice(0, 7)) || 0) / 100;
  const debtPaymentIdentities = reviewPrior||model.debts.some(hasBalanceAnchor)?transferEvidenceLookups([], txns):null;
  const markEvidence = overdueEvidenceIndex(model.txns, model.debts, leerChoques(model.settings));
  const debtRows = model.debts.map((debt, index) => {
    const paymentAllocationAmbiguous = ambiguousActual.has(debt.name);
    const recordedAllocationAmbiguous = ambiguousRecorded.has(debt.name);
    const confirmedTxns = actualByDebt.get(debt.id) || [];
    const recorded = recordedByDebt.get(debt.id) || [];
    const markIssues = overdueEvidenceIssues(debt, confirmedTxns, markEvidence);
    const actualPaidViaMes = sumCents(confirmedTxns, txn => txn.amount);
    const actualPaidViaManual = sumCents(manualByDebt.get(debt.id) || [], payment => payment.amount);
    const actualPaid = debt.name ? (centsOf(actualPaidViaMes) + centsOf(actualPaidViaManual)) / 100 : null;
    const paidAllTxns = sumNamed(recorded, debt.name, undefined, undefined, debtPaidOpts);
    const paidManual = sumCents(recordedManualByDebt.get(debt.id) || [], payment => payment.amount);
    const totalPaid = debt.name ? (centsOf(paidAllTxns) + centsOf(paidManual)) / 100 : null;
    const paidViaMes = debt.name ? paidAllTxns : 0;
    const paidViaManual = debt.name ? paidManual : 0;
    const doubleCountRisk = Boolean(debt.name) && paidViaMes > 0 && paidViaManual > 0;
    // Same confirmed, exclusively allocated ledger payments as Pasivos, by
    // book month. Reports never infer creditor payments from matching names.
    const confirmedByMonth = new Map();
    for (const txn of confirmedTxns) {
      if (!confirmedByMonth.has(txn.monthId)) confirmedByMonth.set(txn.monthId, []);
      confirmedByMonth.get(txn.monthId).push(txn);
    }
    const actualPaymentsByMonth = Object.fromEntries([...confirmedByMonth].map(([id, rows]) => [id, sumCents(rows, txn => txn.amount)]));
    const confirmedMonthRows = active ? confirmedTxns.filter(txn => txn.monthId === active.id) : [];
    const actualPaymentThisMonth = debt.name && active ? sumCents(confirmedMonthRows, txn => txn.amount) : debt.name ? 0 : null;
    const anchor = leerAncla(debt);
    // A current household balance must not change when the user selects a
    // historical/future ledger. Legacy balances keep the current-cycle rule,
    // but only a dated statement can safely carry older payments forward.
    const currentCycle = todayIso.slice(0,7);
    const currentBalanceRows = currentPlanMonth ? confirmedTxns.filter(row =>
      row.monthId === currentPlanMonth.id && row.date.slice(0,7) === currentCycle) : [];
    const unanchoredCurrentPaid = sumCents(currentBalanceRows,row=>row.amount);
    const unanchoredOutsideCycle = confirmedTxns.some(row=>row.monthId !== currentPlanMonth?.id || row.date.slice(0,7) !== currentCycle)
      || (manualByDebt.get(debt.id) || []).some(row=>row.date?.slice(0,7)!==currentCycle);
    let balanceAfter = isBlank(debt.currentBalance) ? null : (centsOf(debt.currentBalance) - centsOf(unanchoredCurrentPaid)) / 100;
    if (anchor.uncertain || anchor.date > todayIso) balanceAfter = null;
    else if (anchor.date) {
      // The stored statement or applied estimate already includes observed
      // payments. The dated statement proves which confirmed rows after it
      // may reduce the balance, even across civil months and selected books.
      const pending = confirmedTxns.filter(row => pagoPosteriorAncla(anchor,row,"txn"));
      const pendingCents = pending.reduce((sum,row)=>sum+(exactTransferCents(row.amount) ?? NaN),0);
      if (paymentAllocationAmbiguous || !Number.isSafeInteger(pendingCents)
        || !observedPaymentsIntact(anchor,confirmedTxns,"txn")
        || !observedPaymentsIntact(anchor,manualByDebt.get(debt.id) || [],"pay")
        || confirmedTxns.some(row=>pagoObservadoConflicto(anchor,row,"txn") || pagoRetroactivoSinEvidencia(anchor,row,"txn"))
        || (manualByDebt.get(debt.id) || []).some(row=>pagoObservadoConflicto(anchor,row,"pay") || pagoRetroactivoSinEvidencia(anchor,row,"pay"))
        || pending.some(row=>debtPaymentIdentities?.duplicateTxn(row) || !(exactTransferCents(row.amount)>0))) balanceAfter = null;
      else balanceAfter = (centsOf(debt.currentBalance) - pendingCents) / 100;
    }
    const paymentThisMonth = debt.name && active ? sumCents(recorded.filter(txn => txn.monthId === active.id), txn => txn.amount) : debt.name ? 0 : null;
    const due = debt.name ? nextDue(today, debt.dueDay) : null;
    const dueMonth = due ? months.find((month) => month.year === due.getFullYear() && month.month === due.getMonth() + 1) : null;
    // Placeholder — exclusive same-name allocation runs below.
    const paidInDueMonth = debt.name && due ? (dueMonth ? sumCents(confirmedTxns.filter(txn => txn.monthId === dueMonth.id), txn => txn.amount) : 0) : null;
    const status = debt.name ? paymentStatus(debt.currentBalance, debt.minPayment, paidInDueMonth, Boolean(due)) : "";
    // Lo que se debe: un saldo a favor (negativo) no es deuda ni genera interés.
    // Lo que se debe tras los pagos efectivos ya anotados: la misma regla que
    // «Saldo tras el pago del mes». Si el motor no puede afirmarlo (ancla
    // dudosa, pagos ambiguos), queda el saldo guardado. Patrimonio, Simulador,
    // interés y plazo leen esta cifra para no contar un pago dos veces
    // (el banco baja, la deuda también).
    const owedNow = balanceAfter != null ? Math.max(0, balanceAfter) : owedBalance(debt);
    const knownApr = typeof debt.apr === "number" && Number.isFinite(debt.apr) && debt.apr >= 0;
    // Un saldo conocido de $0 no genera interés; una tasa desconocida sobre
    // saldo positivo no equivale a 0% ni permite proyectar el plazo.
    const monthlyInterest = owedNow === 0 || knownApr ? monthlyDebtInterest(owedNow, debt.apr) : null;
    // Plazo desde el saldo tras el pago, con el mínimo como cuota recurrente:
    // un abono puntual no se repite cada mes. Sin mínimo, el pago del mes.
    const payoffPayment = !isBlank(debt.minPayment) && Number(debt.minPayment) > 0 ? Number(debt.minPayment)
      : num(actualPaymentThisMonth) > 0 ? actualPaymentThisMonth : (isBlank(debt.minPayment) ? null : Number(debt.minPayment));
    const payoff = owedNow > 0 && !knownApr ? null : constantPaymentPayoff(owedNow, debt.apr, payoffPayment);
    const monthsToPayoff = payoff && typeof payoff === "object" ? payoff.months : payoff;
    // Interés del mismo calendario de pagos que el Simulador, en centavos.
    const projectedInterest = payoff && typeof payoff === "object" ? (num(debt.apr) === 0 ? 0 : payoff.interest) : null;
    // PF-AUDIT-107: una deuda con saldo anotado en 0 o a favor ya está saldada;
    // no le faltan datos por no tener APR, mínimo o día (misma regla que
    // «Por completar», obligacionesIncompletas.js). La ambigüedad sí cuenta.
    const settled = !isBlank(debt.currentBalance) && Number.isFinite(Number(debt.currentBalance)) && Number(debt.currentBalance) <= 0;
    const incomplete = paymentAllocationAmbiguous || (Boolean(debt.name) && !settled && [debt.currentBalance, debt.apr, debt.minPayment, debt.dueDay].some(isBlank));
    const cycle = debt.name ? cycleDue(today, debt.dueDay) : null;
    const cycleMonth = cycle ? months.find(month => month.year === cycle.getFullYear() && month.month === cycle.getMonth() + 1) : null;
    // Evidencia de la atribución que ya calcula el motor: solo pagos efectivos,
    // asignados a este acreedor, de su ciclo actual o próximo vencimiento.
    const relevantDues = new Map([cycle, due].filter(Boolean).map(date => [isoDate(date).slice(0, 7), isoDate(date)]));
    const earlyPaymentEvidence = (actualEarlyByDebt.get(debt.id) || [])
      .filter(txn => relevantDues.has(txn.cycle))
      .map(txn => ({ txnId: txn.id, monthId: txn.monthId, date: txn.date, due: relevantDues.get(txn.cycle), amount: txn.amount }));
    // Conserva la regla previa para el primer pago anticipado; se excluye lo no ejecutado.
    const cycleTxns = debt.name && cycle ? confirmedTxns.filter(txn => cycleMonth && txn.monthId === cycleMonth.id) : [];
    const cycleEarly = debt.name && cycle ? (actualEarlyByDebt.get(debt.id) || []).filter(txn => txn.cycle === isoDate(cycle).slice(0, 7)) : [];
    const paidInCycle = debt.name && cycle
      ? (centsOf(sumCents(cycleTxns, txn => txn.amount)) + centsOf(sumCents(cycleEarly, txn => txn.amount))) / 100
      : 0;
    // PF-AUDIT-106: la parte de un pago que ya bajó los meses no vuelve a restarse.
    const appliedCents = isBlank(debt.overdueMonths) ? 0 : appliedCentsIn(debt, [...cycleTxns, ...cycleEarly]);
    const paidForArrears = Math.max(0, centsOf(paidInCycle) - appliedCents) / 100;
    // AUD-118: the remaining confirmed balance is a final cap, not an input
    // to the formula that already subtracts payments. Doing the latter would
    // subtract an unmarked payment twice. Don't cap against an uncertain
    // balance (historical payments without a dated statement or ambiguity).
    const civilMonth = months.find(row=>row.year===today.getFullYear()&&row.month===today.getMonth()+1);
    const civilCycle = todayIso.slice(0,7);
    const arrearsBalanceKnown = balanceAfter != null && Number.isFinite(balanceAfter) && !paymentAllocationAmbiguous
      && (Boolean(anchor.date) || (!doubleCountRisk && confirmedTxns.every(row=>row.monthId===civilMonth?.id&&row.date.slice(0,7)===civilCycle)
        && (manualByDebt.get(debt.id)||[]).every(row=>row.date?.slice(0,7)===civilCycle)));
    const overdueInfo = debt.name
      ? debtOverdue({
          today,
          dueDay: debt.dueDay,
          balance: arrearsBalanceKnown && balanceAfter<=0 ? 0 : debt.currentBalance,
          minPayment: debt.minPayment,
          paidInCycle: paidForArrears,
          overdueMonths: debt.overdueMonths,
        })
      : { overdue: false, daysOverdue: null, monthsOverdue: 0, overdueAmount: null, cycleDue: null };
    // We cannot infer when an unscheduled debt was opened or historical APR/minimum.
    // At rollover, absent evidence of the last cycle is not evidence of being current.
    const priorKey = cycle ? lastKey : null;
    const priorPayments = priorMonths.length===1 ? (actualCyclesByDebt.get(debt.id)||[]).filter(t=>t.cycle ? t.cycle===priorKey : t.monthId===priorMonths[0].id && t.date?.slice(0,7)===priorKey) : [];
    const priorAmounts = priorPayments.map(t=>exactTransferCents(t.amount));
    const minimumCents = exactTransferCents(debt.minPayment);
    const priorCovered = !paymentAllocationAmbiguous && !doubleCountRisk && minimumCents!=null && minimumCents>0
      && priorAmounts.every(n=>n!=null&&n>0) && !priorPayments.some(t=>debtPaymentIdentities?.duplicateTxn(t))
      && new Set(priorPayments.map(t=>t.id)).size===priorAmounts.length
      && priorAmounts.reduce((sum,n)=>sum+(n??0),0)>=minimumCents;
    const previousCycleUnconfirmed = Boolean(debt.name && isBlank(debt.overdueMonths) && num(debt.currentBalance)>0
      && cycle && today<=cycle && priorMonths.length>0 && !priorCovered);
    let overdueAmount = overdueInfo.overdueAmount;
    if (overdueInfo.overdue && !isBlank(debt.overdueOverride)) {
      overdueAmount = Math.max(0, Number(debt.overdueOverride));
    } else if (overdueInfo.overdue && paymentAllocationAmbiguous) {
      overdueAmount = null;
    } else if (overdueAmount != null && arrearsBalanceKnown) {
      overdueAmount = Math.min(centsOf(overdueAmount), centsOf(Math.max(0,balanceAfter))) / 100;
    }
    return {
      ...debt,
      paymentThisMonth: debt.name ? paymentThisMonth : null,
      actualPaymentThisMonth,
      actualPaymentsByMonth,
      actualPaid,
      actualPaidViaMes,
      actualPaidViaManual,
      earlyPaymentEvidence,
      balanceAfter,
      balanceProvisional: !isBlank(debt.currentBalance) && (balanceAfter == null || paymentAllocationAmbiguous || (!anchor.date && (unanchoredOutsideCycle || doubleCountRisk))),
      monthlyInterest,
      monthsToPayoff,
      owedAfterPayments: owedNow,
      payoffBasis: monthsToPayoff == null ? null : payoffPayment === Number(debt.minPayment) ? "mínimo" : "pago del mes",
      projectedInterest,
      avalancheRank: avalancheRank[index],
      snowballRank: snowballRank[index],
      totalPaid,
      paidViaMes,
      paidViaManual,
      paymentAllocationAmbiguous,
      recordedAllocationAmbiguous,
      doubleCountRisk,
      actualPercentPaid: !isBlank(debt.originalBalance) && Number(debt.originalBalance) !== 0 && actualPaid != null ? actualPaid / Number(debt.originalBalance) : null,
      percentPaid: !isBlank(debt.originalBalance) && Number(debt.originalBalance) !== 0 && totalPaid != null ? totalPaid / Number(debt.originalBalance) : null,
      nextDue: due ? isoDate(due) : null,
      daysUntil: due ? daysBetween(today, due) : null,
      paidInDueMonth,
      paidInCycle: debt.name && cycle ? paidInCycle : null,
      paymentStatus: status,
      incomplete,
      overdue: overdueInfo.overdue,
      daysOverdue: overdueInfo.daysOverdue,
      monthsOverdue: overdueInfo.monthsOverdue,
      overdueAmount,
      // Existing totals stay unchanged: no historical minimum or month count
      // can be reconstructed from {key,amount}. Consumers can disclose this
      // provisional evidence separately from explicit manual amount overrides.
      overdueEvidenceIssues: markIssues,
      overdueProvisional: markIssues.length > 0 && !(overdueInfo.overdue && !isBlank(debt.overdueOverride)),
      overdueOverride: isBlank(debt.overdueOverride) ? null : Number(debt.overdueOverride),
      overdueMonths: isBlank(debt.overdueMonths) ? null : Math.trunc(Number(debt.overdueMonths)),
      cycleDue: overdueInfo.cycleDue ? isoDate(overdueInfo.cycleDue) : null,
      arrearsDue: overdueInfo.arrearsDue ? isoDate(overdueInfo.arrearsDue) : null,
      previousCycleUnconfirmed,
    };
  });
  // Turnos con lo que se debe tras los pagos ya anotados, la misma cifra que
  // el total, el patrimonio y el Simulador (PF-AUDIT-116): una deuda saldada
  // este mes ya no es «Mayor APR» ni «Menor saldo».
  const owesNow = (debt) => { const owed = owedNowOf(debt); return owed != null && owed > 0; };
  const avalancheNow = ranks(debtRows, (debt) => (owesNow(debt) ? num(debt.apr) : null), true);
  const snowballNow = ranks(debtRows, (debt) => (owesNow(debt) ? owedNowOf(debt) : null), false);
  debtRows.forEach((debt, index) => { debt.avalancheRank = avalancheNow[index]; debt.snowballRank = snowballNow[index]; });

  // Exclusive allocation: one payment cannot fully cover two same-named debts.
  {
    const debtBills = debtRows
      .filter((debt) => debt.name && debt.nextDue)
      .map((debt) => ({
        key: `debt:${debt.id}`,
        id: debt.id,
        name: debt.name,
        date: debt.nextDue,
        amount: num(debt.minPayment),
        kind: "deuda",
      }));
    if (debtBills.length) {
      const allocated = allocateNamedPayments(debtBills, actualPaymentTxns, debtPaidOpts);
      const scheduled = allocateNamedPayments(debtBills, paymentTxns.filter(txn => validDate(txn.date) && txn.date > todayIso), debtPaidOpts);
      for (const debt of debtRows) {
        if (!debt.name || !debt.nextDue) continue;
        const paidExclusive = num(allocated.get(`debt:${debt.id}`));
        debt.paidInDueMonth = paidExclusive;
        debt.scheduledPaidInDueMonth = num(scheduled.get(`debt:${debt.id}`));
        debt.paymentStatus = paymentStatus(debt.currentBalance, debt.minPayment, paidExclusive, true);
      }
    }
  }

  // Saldo total = lo que se debe: los saldos a favor cuentan como 0, no restan.
  const balances = debtRows.filter((debt) => owedBalance(debt) != null);
  // Tras los pagos ya anotados, igual que `balance.debts` (patrimonio).
  const totalBalance = balances.reduce((sum, debt) => sum + centsOf(debt.owedAfterPayments ?? owedBalance(debt)), 0)/100;
  const totalMin = sumCents(debtRows, (debt) => debt.minPayment);
  const activeDebt = activeDebtSummary(debtRows);
  // Carga mensual de mínimos para ratios y alertas: todo mínimo salvo el de
  // deudas que ya se sabe que están saldadas (saldo anotado ≤ 0). Un saldo
  // desconocido sigue contando: no saberlo no es haberla pagado.
  const owedMin = sumCents(debtRows.filter((debt) => isBlank(debt.currentBalance) || Number(debt.currentBalance) > 0), (debt) => debt.minPayment);
  // APR ponderado solo con las deudas que tienen tasa: no saber el APR no es pagar 0%.
  const owing = balances.filter((debt) => owedBalance(debt) > 0);
  const owingWithApr = owing.filter((debt) => !isBlank(debt.apr));
  const owedWithApr = sumCents(owingWithApr, (debt) => owedBalance(debt));
  const weightedApr = owedWithApr ? owingWithApr.reduce((sum, debt) => sum + owedBalance(debt) * num(debt.apr), 0) / owedWithApr : null;
  const weightedAprMissing = owing.length - owingWithApr.length;
  const interestMonth = sumCents(debtRows, debt => debt.monthlyInterest);
  const interestMonthMissing = debtRows.filter(debt => debt.name && debt.monthlyInterest == null).length;
  const totalPaidAll = sumCents(debtRows, (debt) => debt.totalPaid);
  // «Mayor APR»: la primera en avalancha, que ya deja fuera las saldadas.
  // Empate de APR: mismo desempate que el simulador (menor saldo, luego fila),
  // para que «Mayor APR» y el destino del extra sean la misma deuda.
  const highest = debtRows.filter((debt) => debt.avalancheRank === 1 && !isBlank(debt.apr))
    .sort((a, b) => num(owedNowOf(a)) - num(owedNowOf(b)) || (a.sourceRow || a.id || 0) - (b.sourceRow || b.id || 0))[0] || null;
  const smallest = debtRows.find((debt) => debt.snowballRank === 1) || null;
  const inCollection = debtRows.filter((debt) => debt.inCollection === "Sí" || debt.inCollection === "Si");
  const collectionBalance = sumCents(inCollection, (debt) => owedNowOf(debt));
  const collectionOffers = sumCents(inCollection, (debt) => debt.settlementOffer);
  const overdueRows = debtRows.filter((debt) => debt.overdue);
  const overdueCount = overdueRows.length;
  const overdueTotal = sumCents(overdueRows, (debt) => debt.overdueAmount);
  const overdueMonthsMax = overdueRows.reduce((worst, debt) => Math.max(worst, num(debt.monthsOverdue)), 0);

  const activeId = active?.id;

  const expenseBudgetGroups = EXPENSE_BUDGET_GROUPS;
  const { spentByLine, budgetUnplanned } = assignToBudget(model.budgetLines, txnsByMonth.get(activeId) || [], expenseBudgetGroups);
  const budgetGroups = ["ingreso", ...expenseBudgetGroups];
  const budget = {};
  for (const group of budgetGroups) {
    const lines = model.budgetLines
      .filter((line) => line.group === group)
      .sort((a, b) => (a.week ?? 0) - (b.week ?? 0) || a.sortOrder - b.sortOrder || a.id - b.id)
      .map((line) => {
        const week = line.week == null || line.week === "" ? null : Number(line.week);
        const spent = (spentByLine.get(line.id) || 0) / 100;
        const due = group === "fijo" ? nextDue(today, line.dueDay) : null;
        const amount = line.monthlyAmount;
        return {
          ...line,
          week,
          spent,
          difference: isBlank(amount) ? null : (centsOf(amount)-centsOf(spent))/100,
          used: isBlank(amount) || Number(amount) === 0 ? null : spent / Number(amount),
          status: group === "ingreso" ? incomeStatus(amount, spent) : budgetStatus(amount, spent, group),
          nextDue: due ? isoDate(due) : null,
          daysUntil: due ? daysBetween(today, due) : null,
          ...(group === "fijo" ? { paidEarly: paidEarlyFor(line.name, today) } : {}),
        };
      });
    const amount = lines.reduce((sum,line)=>sum+centsOf(num(line.monthlyAmount)),0)/100;
    const spent = lines.reduce((sum,line)=>sum+centsOf(num(line.spent)),0)/100;
    budget[group] = { lines, amount, spent, difference:(centsOf(amount)-centsOf(spent))/100 };
  }
  const budgetTotal = sumCents(expenseBudgetGroups, (group) => budget[group].amount);
  // Todo lo gastado en el mes, tenga línea o no: la misma cifra que Hoy.
  const budgetSpent = sumCents(expenseBudgetGroups, (group) => activeTotals[group]);
  const budgetLeft = (centsOf(budgetTotal) - centsOf(budgetSpent)) / 100;
  const budgetIncome = budget.ingreso.amount;
  // Recibido es flujo real del mes, no solo ingreso que encontró una línea.
  const budgetIncomeActual = activeTotals.ingreso;
  const incomeByWeek = new Map();
  for (const txn of txnsByMonth.get(activeId) || []) {
    if (txn.section !== "ingreso" || isBlank(txn.amount) || isTransfer(txn)) continue;
    const week = Number(txn.week);
    if ([1, 2, 3, 4].includes(week)) incomeByWeek.set(week, (incomeByWeek.get(week) || 0) + centsOf(num(txn.amount)));
  }
  const budgetWeeks = [null, 1, 2, 3, 4].map((week) => {
    const ranges = active && week != null ? weekRange(active.year, active.month, week) : null;
    const groups = {};
    for (const group of budgetGroups) {
      const lines = budget[group].lines.filter((line) => (week == null ? line.week == null : line.week === week));
      const amount = sumCents(lines, (line) => line.monthlyAmount);
      const spent = sumCents(lines, (line) => line.spent);
      groups[group] = { lines, amount, spent, difference: (centsOf(amount) - centsOf(spent)) / 100 };
    }
    const expenseAmount = sumCents(expenseBudgetGroups, (group) => groups[group].amount);
    const expenseSpent = sumCents(expenseBudgetGroups, (group) => groups[group].spent);
    return {
      week,
      from: ranges ? isoDate(ranges.from) : null,
      to: ranges ? isoDate(ranges.to) : null,
      groups,
      income: groups.ingreso.amount,
      incomeActual: week == null ? groups.ingreso.spent : (incomeByWeek.get(week) || 0) / 100,
      amount: expenseAmount,
      spent: expenseSpent,
    };
  });

  const windowDays = Number(model.settings.windowDays || 30);
  const upcomingForWindow = (days) => {
    const bills = [];
    function schedule(item, source, order, amount) {
      const planIssue=planContractIssue(item.plan,amount);
      const usablePlan=planIssue?null:item.plan;
      if (!item.name || (!item.nextDue && !usablePlan)) return;
      for (let i = 0; i <= (usablePlan ? 13 : 0); i++) {
        const month = isoDate(new Date(today.getFullYear(), today.getMonth()+i, 1)).slice(0,7);
        const parts = partsFor(usablePlan, month, amount);
        const standard = item.nextDue && (!usablePlan || item.nextDue.startsWith(month));
        if (!parts && !standard) continue;
        const date = parts?.at(-1).date ?? item.nextDue;
        if (daysBetween(today, asDate(date)) > days && !parts) continue;
        const cycle=parts ? month : date.slice(0,7);
        const [cy,cm]=cycle.split("-").map(Number);
        const contractualDate=item.dueDay ? cycle+"-"+String(Math.min(Number(item.dueDay),new Date(cy,cm,0).getDate())).padStart(2,"0") : null;
        bills.push({
          key: source + ":" + item.id + ":" + date, cycle, cycleKey: source+":"+item.id+":"+cycle, contractualDate, id: item.id, source, order,
          name: item.name, type: source === "deuda" ? "Deuda" : "Gasto fijo",
          dueDay: item.dueDay ?? null, week: item.week, date, kind: source,
          amount: isBlank(amount) ? null : Number(amount), parts, ...(planIssue?{planIssue:true}:{}),
        });
      }
    }
    // Una deuda que ya no se debe tras los pagos anotados no pide su mínimo
    // (PF-AUDIT-121), igual que el total y el Simulador.
    debtRows.forEach((d,i) => {
      if (isBlank(d.currentBalance) || num(owedNowOf(d))>0) schedule(d,"deuda",i,d.minPayment);
    });
    budget.fijo.lines.forEach((line,i) => {
      if (!debtNames.has(line.name)) schedule(line,"fijo",1000+i,line.monthlyAmount);
    });
    const credits = new Map([
      ...allocateNamedPayments(bills.filter(b => b.kind === "deuda"), actualPaymentTxns, debtPaidOpts),
      ...allocateNamedPayments(bills.filter(b => b.kind === "fijo"), paymentTxns),
    ]);
    const upcomingRaw = bills.flatMap(({ parts, week, kind, ...bill }) => {
      const paid = num(credits.get(bill.key));
      const rows = applyCredit(parts ?? [{date:bill.date,amount:bill.amount}], paid);
      return rows.map(part => ({
        ...bill, ...part, week, key: bill.key + ":" + part.index, count: rows.length,
        days: daysBetween(today, asDate(part.date)),
        originalDate:part.originalDate??bill.date,
        origin:part.origin??0,
        contractualLate:!!bill.contractualDate&&bill.contractualDate<isoDate(today)&&part.remaining>0,
        remaining: part.amount == null ? null : part.remaining,
        status: paymentStatus(null,part.amount,parts ? part.paid : paid,true),
      }));
    });
    return upcomingRaw
      .filter(item => item.days <= days && (item.days >= 0 || item.remaining > 0))
      .sort((a,b) => a.date.localeCompare(b.date) || a.order-b.order);
  };
  const upcoming = upcomingForWindow(windowDays);
  // The list window is a display preference, not the scope of fixed-horizon
  // alerts. Preserve the original default 30-day credit allocation independently
  // from the visible list, including the 7- and 15-day metrics.
  const upcoming30 = windowDays === 30 ? upcoming : upcomingForWindow(30);
  const horizonRows = upcoming30.filter(item => item.days <= 15);
  // Vencimientos para Hoy, Calendario, Liquidez, Deudas y Planificar: nunca
  // menos de 30 días. Bajar la ventana de Próximos no los recorta (AUD-045);
  // subirla los alarga como antes.
  const dueRows = windowDays > 30 ? upcoming : upcoming30;
  function sumUpcoming(maxDays) {
    return horizonRows
      .filter((item) => item.days <= maxDays && item.status !== "Pagado ✓" && !isBlank(item.amount))
      .reduce((sum, item) => sum + Math.round(item.remaining*100), 0)/100;
  }
  function countUpcoming(maxDays) {
    return horizonRows.filter((item) => item.days <= maxDays && item.status !== "Pagado ✓").length;
  }

  const start = new Date(today.getFullYear(), today.getMonth() + 1, 1);
  // El simulador arranca del saldo tras los pagos ya anotados (misma cifra que Patrimonio).
  const owedAfterById = new Map(debtRows.map((row) => [row.id, row.owedAfterPayments]));
  const simulator = simulate({
    debts: model.debts.map((debt) => owedAfterById.get(debt.id) != null && !isBlank(debt.currentBalance)
      ? { ...debt, currentBalance: owedAfterById.get(debt.id) } : debt),
    strategy: normalizeDebtStrategy(model.settings.strategy),
    extra: model.settings.extraPayment,
    start,
  });
  const focusDebt = simulator.rows?.length ? debtRows.find((debt) => debt.id === simulator.rows[0].id) || null : null;

  // El plan registrado se conserva íntegro, pero una previsión no es una
  // observación. Solo un mes cerrado con fechas civiles del mes y montos
  // exactos puede sostener promedios, tendencia y estimación. Una fila
  // material incierta invalida la base del mes, sin borrarla ni reasignarla.
  const monthIndex = month => month.year * 12 + month.month;
  const originIndex = plan.length ? monthIndex(plan[0]) : 0;
  const currentIndex = today.getFullYear()*12+today.getMonth()+1;
  const observed = plan.filter(month=>monthIndex(month)<=currentIndex).map(month=>{
    const key=`${month.year}-${String(month.month).padStart(2,"0")}`;
    const verified=[];let pending=0,expensePending=0;
    for(const txn of txnsByMonth.get(month.id)||[]){
      if(isTransfer(txn))continue;
      // Ignore an entirely empty placeholder, not a named or linked row
      // whose amount is missing. Intentionally planned dates stay in the plan.
      if(isBlank(txn.amount)&&!txn.name&&!txn.notes&&txn.accountId==null)continue;
      const couldBeExpense=txn.section==="fijo"||txn.section==="variable"||!SECTIONS.has(txn.section);
      if(!validDate(txn.date)||txn.date.slice(0,7)!==key){pending++;if(couldBeExpense)expensePending++;continue;}
      if(!actualDate(txn.date))continue;
      const cents=exactTransferCents(txn.amount);
      if(!SECTIONS.has(txn.section)||cents==null||cents<0||cents>AMOUNT_MAX*100||(cents===0&&txn.amount!==0)){pending++;if(couldBeExpense)expensePending++;continue;}
      verified.push(txn);
    }
    return {month,x:monthIndex(month)-originIndex+1,...monthTotals(verified,month.id),pending,expensePending,verifiedCount:verified.length,material:verified.length+pending};
  });
  // Two material plan buckets for the same civil month are not two months
  // of history. Keep their independent records and require clarification.
  const byCivilMonth=new Map();
  for(const row of observed)if(row.material){
    const index=monthIndex(row.month),same=byCivilMonth.get(index)||[];
    same.push(row);byCivilMonth.set(index,same);
  }
  for(const rows of byCivilMonth.values())if(rows.length>1)
    for(const row of rows){row.pending=row.material;row.expensePending=row.material;}
  const closedObserved=observed.filter(row=>monthIndex(row.month)<currentIndex);
  const closedRows=closedObserved.filter(row=>row.hasData&&!row.pending);
  const hasClosedEvidence=closedObserved.some(row=>row.hasData||row.pending>0);
  const currentRows=observed.filter(row=>monthIndex(row.month)===currentIndex);
  const basis=hasClosedEvidence?closedObserved:currentRows;
  const pendingMonths=basis.filter(row=>row.pending>0).map(row=>({monthId:row.month.id,label:row.month.label,count:row.pending}));
  const averageProvisional=pendingMonths.length>0;
  const evidenceByMonth=new Map(observed.map(row=>[row.month.id,row.pending]));
  const baseRows=hasClosedEvidence?closedRows:currentRows.filter(row=>row.hasData&&!row.pending);
  const average = (key) => (baseRows.length ? baseRows.reduce((sum, row) => sum + centsOf(row[key]), 0) / 100 / baseRows.length : 0);
  // A streak is measured across consecutive confirmed closed calendar months,
  // never compressed across missing history or extended by future plans.
  let observedStreak=0;
  for(let expectedMonth=currentIndex-1;;expectedMonth--){
    const candidates=byCivilMonth.get(expectedMonth);
    if(!candidates||candidates.length!==1)break;
    const row=candidates[0];
    if(row.pending||!row.hasData||row.flow<=0)break;
    observedStreak++;
  }
  // YTD is the selected calendar year through its active month, not the lifetime plan.
  const ytdRows = active ? planTotals.filter(row => Number(row.month.year) === Number(active.year) && Number(row.month.month) <= Number(active.month)) : [];
  const sumRows = (rows, key) => rows.reduce((sum, row) => sum + centsOf(row[key]), 0)/100;
  const trendSlope = averageProvisional ? null : slope(closedRows.map((row) => row.x), closedRows.map((row) => row.flow));
  let forecast = null;
  let forecastLabel = null;
  if (trendSlope != null) {
    const meanX = closedRows.reduce((sum, row) => sum + row.x, 0) / closedRows.length;
    const meanY = closedRows.reduce((sum, row) => sum + row.flow, 0) / closedRows.length;
    // El mes que viene, contado desde el último cerrado: el actual ya empezó.
    const last = closedRows.at(-1);
    const next = new Date(today.getFullYear(), today.getMonth() + 1, 1);
    const ahead = (next.getFullYear() - last.month.year) * 12 + next.getMonth() + 1 - last.month.month;
    forecast = meanY + trendSlope * (last.x + ahead - meanX);
    forecastLabel = monthLabel(next.getFullYear(), next.getMonth() + 1);
  }
  const best = baseRows.length ? baseRows.reduce((a, b) => (b.flow > a.flow ? b : a)) : null;
  const worst = baseRows.length ? baseRows.reduce((a, b) => (b.flow < a.flow ? b : a)) : null;

  const daysInMonth = active ? new Date(active.year, active.month, 0).getDate() : new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const monthStart = active ? new Date(active.year, active.month - 1, 1) : new Date(today.getFullYear(), today.getMonth(), 1);
  const monthEnd = active ? new Date(active.year, active.month, 0) : new Date(today.getFullYear(), today.getMonth() + 1, 0);
  let elapsed = daysInMonth;
  let remaining = 0;
  if (today > monthEnd) {
    elapsed = daysInMonth;
    remaining = 0;
  } else if (today < monthStart) {
    elapsed = 0;
    remaining = daysInMonth;
  } else {
    elapsed = today.getDate();
    remaining = daysInMonth - today.getDate() + 1;
  }
  // Lo que salió hoy vuelve a sumarse antes de repartir entre los días que
  // quedan, contando hoy (AUD-022): si no, el diario del día se encoge con
  // cada gasto. Es la regla de Hoy («lo que había al amanecer»).
  // Como Hoy, solo el gasto variable del día: un fijo pagado hoy sí consume el plan.
  const variableTodayCents = active ? Math.round(monthTotals((txnsByMonth.get(active.id) || []).filter((txn) => txn.date === todayIso), active.id).variable * 100) : 0;

  const income = activeTotals.ingreso;
  const suggestions = [];
  const activeMoved = num(activeTotals.ingreso) + num(activeTotals.fijo) + num(activeTotals.variable) + num(activeTotals.deuda) + num(activeTotals.ahorro) > 0;
  if (!activeMoved) suggestions.push("Todavía no anotas movimientos este mes. Empieza por tu ingreso para ver cuánto te queda.");
  else if (activeTotals.flow < 0) suggestions.push("Estás gastando más de lo que ganas este mes. Recorta gasto variable o busca ingreso extra esta semana.");
  else if (activeTotals.flow === 0) suggestions.push("Este mes sale exactamente lo que entra. Cualquier gasto extra te deja en negativo.");
  const debtRatio = income ? owedMin / income : 0;
  if (debtRatio > 0.36) suggestions.push("Tu deuda consume más del 36% de tu ingreso (umbral de riesgo). Prioriza avalancha y considera negociar con acreedores.");
  if (activeMoved && activeTotals.ahorro === 0) suggestions.push("No registraste ahorro este mes. Mete aunque sea $20 al fondo de emergencia.");
  if (inCollection.length > 0) suggestions.push("Tienes cuentas en colección. Revisa las ofertas de liquidación en Pasivos antes de que venzan.");
  if (interestMonth > 150) suggestions.push("Estás pagando más de $150 al mes solo en interés. Ataca primero la deuda de mayor APR.");
  const healthy = activeTotals.flow > 0 && debtRatio <= 0.36 && activeTotals.ahorro > 0 && inCollection.length === 0;
  if (healthy) suggestions.push("Tus números están saludables este mes. Sigue así.");

  const overBudget = budgetGroups.flatMap((group) => budget[group].lines).filter((line) => line.status === "⚠ Te pasaste");
  const uncovered = debtRows.filter((debt) => debt.monthsToPayoff === "pago no cubre interés");
  const negativeMonths = planTotals.filter((row) => row.flow < 0);
  const incomplete = debtRows.filter((debt) => debt.incomplete);
  const noIncome = income === 0 ? 1 : 0;
  // En centavos: 1000 + 500.11 no es mayor que 1500.11.
  const monthExpenseCents = centsOf(num(activeTotals.fijo)) + centsOf(num(activeTotals.variable)) + centsOf(num(activeTotals.deuda));
  const overIncome = monthExpenseCents > centsOf(num(income)) ? 1 : 0;
  const horizonDetail = (days) => {
    const pending = horizonRows.filter(row => row.days <= days && row.status !== "Pagado ✓");
    if (!pending.length) return `Sin pagos pendientes registrados en ${days} días`;
    const unknown = pending.filter(row => isBlank(row.amount)).length;
    const amount = unknown === pending.length
      ? "Importes por confirmar"
      : `Total registrado ${moneyPlain(sumUpcoming(days))}${unknown ? " · importes por confirmar" : ""}`;
    return `${amount} — el más próximo: ${pending[0].name}`;
  };

  const alerts = [
    {
      title: "Pagos pendientes en los próximos 7 días",
      count: countUpcoming(7),
      detail: horizonDetail(7),
    },
    {
      title: "Pagos pendientes en los próximos 15 días",
      count: countUpcoming(15),
      detail: horizonDetail(15),
    },
    {
      title: "Categorías pasadas de presupuesto",
      count: overBudget.length,
      detail: overBudget.length === 0 ? "Ninguna" : `Primera: ${overBudget[0].name} — ver Presupuesto`,
    },
    {
      title: "Deudas cuyo pago no cubre el interés",
      count: uncovered.length,
      detail: uncovered.length === 0 ? "Ninguna" : `Revisa: ${uncovered[0].name}`,
    },
    {
      title: "Meses con flujo neto negativo",
      count: negativeMonths.length,
      detail: negativeMonths.length === 0 ? "Ninguno" : `Primero: ${negativeMonths[0].month.label}`,
    },
    {
      title: "Deudas con datos incompletos",
      count: incomplete.length,
      detail: incomplete.length === 0 ? "Completas" : `Completa en Pasivos lo que falta de ${incomplete.length === 1 ? "1 deuda" : `${incomplete.length} deudas`}: saldo, APR, pago mínimo o día límite`,
    },
    {
      title: "Mes en uso sin ingresos registrados",
      count: noIncome,
      detail: noIncome === 0 ? "Hay ingresos" : `Aún no anotas ingresos en ${active?.label || monthLabel(today.getFullYear(), today.getMonth() + 1)}`,
    },
    {
      title: "Gasto del mes por encima del ingreso",
      count: overIncome,
      detail: overIncome === 0
        ? "Gastas menos de lo que entra"
        : monthExpenseCents - centsOf(num(income)) < 100
          ? `Gastos ${moneyCents(monthExpenseCents)} vs ingreso ${moneyCents(centsOf(num(income)))}`
          : `Gastos ${moneyPlain(monthExpenseCents / 100)} vs ingreso ${moneyPlain(income)}`,
    },
  ];

  const rawEmergency = model.settings.emergencyFund;
  const emergency = confirmedEmergencyFund(rawEmergency);
  const avgSpend = average("spent");
  const observedActive=active?observed.find(row=>row.month.id===active.id):null;
  const dailySpendProvisional=Boolean(observedActive?.expensePending);
  const dailySpend=elapsed&&observedActive?.verifiedCount&&!dailySpendProvisional
    ? (centsOf(observedActive.fijo)+centsOf(observedActive.variable))/100/elapsed : null;
  const kpis = {
    savingsRate: income ? activeTotals.ahorro / income : 0,
    debtPayRate: income ? activeTotals.deuda / income : 0,
    minVsAverageIncome: !averageProvisional&&average("ingreso") ? owedMin / average("ingreso") : null,
    debtVsAnnualIncome: !averageProvisional&&average("ingreso") ? totalBalance / (average("ingreso") * 12) : null,
    averageProvisional,
    emergencyFund: emergency,
    ...(!isBlank(rawEmergency)&&emergency==null?{emergencyFundProvisional:true}:{}),
    averageSpend: baseRows.length ? avgSpend : 0,
    // Sin un mes cerrado, el gasto medio sale de los días que van del mes en
    // curso: dividir el fondo entre ese gasto parcial lo infla (PF-AUDIT-030).
    averageFromCurrentMonth: !hasClosedEvidence && baseRows.length > 0,
    emergencyMonths: emergency==null||averageProvisional||!hasClosedEvidence ? null : avgSpend ? emergency / avgSpend : null,
    elapsed,
    remaining,
    daysInMonth,
    dailySpend,
    dailySpendProvisional,
    budgetTotal,
    budgetLeft,
    dailyBudget: remaining <= 0 ? null : budgetTotal === 0 ? null : (Math.round(budgetLeft * 100) + variableTodayCents) / 100 / remaining,
    dailyFree: remaining <= 0 ? null : (Math.round(activeTotals.flow * 100) + variableTodayCents) / 100 / remaining,
  };

  const cardRisks = cardPurchasePayoffRisks({
    debts: model.debts,
    accounts: model.accounts,
    txns,
    manualPayments: model.manualPayments,
  });
  const transferRisks = transferPayoffRisks({
    debts: model.debts,
    accounts: model.accounts,
    txns,
  });
  // AUD-032: «variable» o «ahorro» con el nombre de una deuda ya no la paga; se avisa.
  const outsideSectionRisks = outsideDebtSectionRisks({ debts: model.debts, accounts: model.accounts, txns });

  const groupedTxns = months.map((month) => {
    const control=monthControl(month);
    const rows = [...(txnsByMonth.get(month.id)||[])]
      .sort((a, b) => a.week - b.week || a.sortOrder - b.sortOrder || a.id - b.id)
      .map((txn) => ({
        ...txn,
        control: control(txn),
        ledgerMark: ledgerMark(txn, accountIndex),
      }));
    const weeks = [1, 2, 3, 4].map((week) => {
      const range = weekRange(month.year, month.month, week);
      const items = rows.filter((txn) => txn.week === week);
      return {
        week,
        from: isoDate(range.from),
        to: isoDate(range.to),
        items,
        ...ledgerFlowTotals(items),
      };
    });
    return { ...totalsByMonth.get(month.id), month, weeks, transactions: rows };
  });

  const accountsBlock=buildAccounts(model,txns,isoDate(today));
  const investmentsBlock=buildInvestments(model);
  const savingsBlock=buildSavings(model,txns,isoDate(today));
  const propBlock=buildPropFirms(model,isoDate(today));
  return {
    today: isoDate(today),
    reconciliationReviews: model.settings.reconciliationReviews || {},
    reconciliationExclusions: reconciliation.records,
    reconciliationConflictKeys: [...reconciliation.conflictKeys],
    planConfirmationConflicts,
    activeMonth: active,
    months: { plan, history },
    monthChoice: choice || "AUTO",
    dashboard: {
      income,
      expenses: (centsOf(activeTotals.fijo) + centsOf(activeTotals.variable) + centsOf(activeTotals.deuda)) / 100,
      fixed: activeTotals.fijo,
      variable: activeTotals.variable,
      savings: activeTotals.ahorro,
      debtPaid: activeTotals.deuda,
      flow: activeTotals.flow,
      totalBalance,
      totalMin: owedMin,
      weightedApr,
      interestMonth,
      interestMonthMissing,
      freeLabel: simulator.freeLabel,
      simulatorInterest: simulator.interest,
      due15: sumUpcoming(15),
      due15Count: countUpcoming(15),
      savingsRate: income ? activeTotals.ahorro / income : 0,
    },
    alerts,
    suggestions,
    healthy,
    traffic: {
      flow: !activeMoved ? "Sin movimientos todavía" : activeTotals.flow > 0 ? "OK — estás positivo" : activeTotals.flow < 0 ? "ALERTA — gastas más de lo que entra" : "Justo — entra lo mismo que sale",
      coverage: num(activeTotals.deuda) === 0 && debtRows.every((debt) => num(debt.paymentThisMonth) === 0)
        ? "Sin pagos a deudas en el mes activo"
        : uncovered.length === 0
          ? "OK — ninguna"
          : "ALERTA — revisa Pasivos",
    },
    debts: {
      rows: debtRows,
      totalBalance,
      totalOriginal: sumCents(debtRows, (debt) => debt.originalBalance),
      totalMin,
      activeTotalBalance: activeDebt.totalBalance,
      activeTotalMin: activeDebt.totalMin,
      weightedApr,
      weightedAprMissing,
      interestMonth,
      interestMonthMissing,
      totalPaid: totalPaidAll,
      actualPaid: sumCents(debtRows, debt => debt.actualPaid),
      actualPaymentThisMonth: sumCents(debtRows, debt => debt.actualPaymentThisMonth),
      unallocatedPaid,
      unallocatedRecordedPaid,
      overdueUnknownCount: overdueRows.filter(debt => debt.overdueAmount == null).length,
      previousCycleUnconfirmedCount: debtRows.filter(debt=>debt.previousCycleUnconfirmed).length,
      paymentThisMonth: sumCents(debtRows, (debt) => debt.paymentThisMonth),
      highest: highest ? { name: highest.name, apr: highest.apr, months: highest.monthsToPayoff } : null,
      smallest: smallest ? { name: smallest.name, balance: owedNowOf(smallest) } : null,
      // Primer objetivo del plan con la estrategia guardada: el mismo que da
      // dashboard.freeLabel, para que foco y fecha salgan del mismo plan.
      focus: focusDebt ? { name: focusDebt.name, apr: focusDebt.apr, months: focusDebt.monthsToPayoff, strategy: normalizeDebtStrategy(model.settings.strategy) } : null,
      collections: {
        count: inCollection.length,
        balance: collectionBalance,
        offers: inCollection.length ? collectionOffers : 0,
      },
      incomplete: incomplete.length,
      overdueCount,
      overdueTotal,
      overdueMonthsMax,
      doubleCountRisks: doubleCountRisks({
        debts: model.debts,
        txns,
        manualPayments: model.manualPayments,
        accounts: model.accounts,
      }),
      cardPurchasePayoffRisks: cardRisks,
      transferPayoffRisks: transferRisks,
      outsideSectionRisks,
    },
    // Modo simple: lo planeado nunca suma a los totales del mes (planeado no es pagado).
    plans: {...buildPlans(unlinkDeletedTxns(model.plans || [], txns.map((txn) => txn.id)), today, txns),...(model.settings.assistedPlanning!=null?{transfers:projectAssistedTransfers(model.settings.assistedPlanning,model.accounts,txns,isoDate(today))}:{})},
    journal: buildJournal(model.journal || [], today),
    budget,
    budgetTotal,
    budgetSpent,
    budgetUnplanned,
    earlyPayments: early,
    // Reutilizado por Cheque: null denota un homónimo no resoluble.
    debtPaymentAssignments: Object.fromEntries(assignment),
    // PF-AUDIT-020: los pagos de deudas borradas, para que las pantallas tampoco los cuenten.
    deletedDebtPayments: leerPagosDeudasBorradas(model.settings?.[DELETED_DEBT_PAYMENTS_KEY]),
    budgetIncome,
    budgetIncomeActual,
    budgetWeeks,
    upcoming: {
      windowDays,
      rows: upcoming,
      horizonRows,
      dueRows,
      sum7: sumUpcoming(7),
      sum15: sumUpcoming(15),
      sumAll: upcoming.filter((item) => item.status !== "Pagado ✓" && !isBlank(item.amount)).reduce((sum, item) => sum + Math.round(item.remaining*100), 0)/100,
      count7: countUpcoming(7),
      count15: countUpcoming(15),
    },
    simulator,
    annual: {
      rows: planTotals.map((row, index) => ({
        ...row,
        index: index + 1,
        label: row.month.label,
        monthId: row.month.id,
        evidencePending:evidenceByMonth.get(row.month.id)||0,
        savingsRate: row.ingreso ? row.ahorro / row.ingreso : null,
        debtRate: row.ingreso ? row.deuda / row.ingreso : null,
        cumulative: planTotals.slice(0, index + 1).reduce((sum, item) => sum + centsOf(item.flow), 0) / 100,
        vsPrevious: index === 0 || !row.hasData || !planTotals[index - 1].hasData ? null : row.flow - planTotals[index - 1].flow,
      })),
      totals: {
        ingreso: sumRows(planTotals, "ingreso"),
        fijo: sumRows(planTotals, "fijo"),
        variable: sumRows(planTotals, "variable"),
        ahorro: sumRows(planTotals, "ahorro"),
        deuda: sumRows(planTotals, "deuda"),
        spent: sumRows(planTotals, "spent"),
        flow: sumRows(planTotals, "flow"),
      },
      ytd: {
        ingreso: sumRows(ytdRows, "ingreso"),
        fijo: sumRows(ytdRows, "fijo"),
        variable: sumRows(ytdRows, "variable"),
        ahorro: sumRows(ytdRows, "ahorro"),
        deuda: sumRows(ytdRows, "deuda"),
        spent: sumRows(ytdRows, "spent"),
        flow: sumRows(ytdRows, "flow"),
      },
      average: {
        ingreso: average("ingreso"),
        fijo: average("fijo"),
        variable: average("variable"),
        ahorro: average("ahorro"),
        deuda: average("deuda"),
        spent: average("spent"),
        flow: average("flow"),
        months: baseRows.length,
        closed: closedRows.length,
        provisional:averageProvisional,
      },
      evidence:{pendingMonths,excludedRows:pendingMonths.reduce((sum,row)=>sum+row.count,0)},
      observedStreak,
      best: best ? best.month.label : null,
      bestFlow: best?.flow ?? null,
      worst: worst ? worst.month.label : null,
      worstFlow: worst?.flow ?? null,
      negative: negativeMonths.length,
      slope: trendSlope,
      forecast,
      forecastLabel,
      history: historyTotals.map((row) => ({
        label: row.month.label,
        monthId: row.month.id,
        ingreso: row.ingreso,
        spent: row.spent,
        ahorro: row.ahorro,
        flow: row.flow,
      })),
    },
    kpis,
    ledger: groupedTxns,
    categories: categoriesWithDuplicateEvidence(model.categories),
    accounts: accountsBlock,
    transfers: buildTransfers(txns, model.accounts),
    propFirms: propBlock,
    investments: investmentsBlock,
    savings: savingsBlock,
    equity: buildEquity(investmentsBlock,savingsBlock,activeTotals.ahorro),
    balance: (() => {
      const debtTotal = debtRows.reduce((sum, row) => sum + centsOf(num(row.owedAfterPayments ?? owedBalance(row))), 0)/100;
      const liquid=accountsBlock.totalLiquid,liquidToday=accountsBlock.totalLiquidToday,invest=investmentsBlock.totalValue,save=savingsBlock.totalBalance;
      return {liquid,liquidToday,investments:invest,savings:save,debts:debtTotal,
        propNet:propBlock.net,netWorth:(centsOf(liquid)+centsOf(invest)+centsOf(save)-centsOf(debtTotal))/100,
        netWorthToday:(centsOf(liquidToday)+centsOf(invest)+centsOf(save)-centsOf(debtTotal))/100,
        withoutAccount:accountsBlock.withoutAccount};
    })(),
  };
}

function moneyCents(cents) {
  const sign = cents < 0 ? "-" : "";
  return `${sign}$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function moneyPlain(value) {
  const rounded = roundHalfAway(Number(value) || 0, 0);
  const sign = rounded < 0 ? "-" : "";
  return `${sign}$${Math.abs(rounded).toLocaleString("en-US")}`;
}
