import { resolveExclusions, activeReviewIndex, pairKey } from "./reconciliationReviews.js";
import {normalizePlanConfirmationConflicts} from "./planConfirmationConflicts.js";
import { partsFor, applyCredit } from "./installments.js";
import { buildJournal, buildPlans, unlinkDeletedTxns } from "./plansJournal.js";
/**
 * Cálculos del panel, traducidos de las fórmulas del libro
 * Panel_Financiero (Dic-2026 v5). Las celdas vacías siguen vacías (null).
 * Un pago cuenta para una deuda cuando el nombre coincide, en cualquier
 * sección del mes — igual que el SUMIF de la columna A.
 */

import { doubleCountRisks } from "./validation.js";
import {
  accountsById as mapAccountsById,
  cardPurchasePayoffRisks,
  countsTowardDebtPaid,
  isCardAccount,
  isTransfer,
  ledgerMark,
  transferPayoffRisks,
} from "./ledgerRules.js";

import { earlyPayments, splitEarly } from "./earlyPayments.js";

export { isTransfer, isCardPurchase, isDebtPayoff, ledgerMark } from "./ledgerRules.js";

export const MONTH_ABBR = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

export function monthLabel(year, month) {
  return `${MONTH_ABBR[month - 1]}-${year}`;
}

export function parseMonthLabel(label) {
  if (!label || typeof label !== "string") return null;
  const cleaned = label.replace(/^Hist\s+/, "");
  const [abbr, yearText] = cleaned.split("-");
  const month = MONTH_ABBR.indexOf(abbr) + 1;
  const year = Number(yearText);
  if (!month || !Number.isInteger(year)) return null;
  return { year, month };
}

export function asDate(value) {
  if (!value) return null;
  if (value instanceof Date) return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  const [y, m, d] = String(value).slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

export function isoDate(date) {
  if (!date) return null;
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addMonths(date, count) {
  return new Date(date.getFullYear(), date.getMonth() + count, 1);
}

export function daysBetween(from, to) {
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / 86400000);
}

export function roundHalfAway(value, digits = 0) {
  if (!Number.isFinite(value)) return value;
  const p = 10 ** digits;
  const shifted = value * p;
  const sign = shifted < 0 ? -1 : 1;
  const rounded = Math.floor(Math.abs(shifted) + 0.5 + 1e-8);
  return (sign * rounded) / p;
}

function roundUp(value, digits) {
  const p = 10 ** digits;
  return Math.ceil(value * p - 1e-8) / p;
}

function isBlank(value) {
  return value == null || value === "";
}

function num(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function weekRange(year, month, week) {
  const end = new Date(year, month, 0);
  const startDay = [1, 8, 15, 22][week - 1];
  const from = new Date(year, month - 1, startDay);
  const to = week < 4 ? new Date(year, month - 1, startDay + 6) : end;
  return { from, to };
}

export function weekOf(date, year, month) {
  if (!date || date.getFullYear() !== year || date.getMonth() + 1 !== month) return 0;
  const day = date.getDate();
  if (day <= 7) return 1;
  if (day <= 14) return 2;
  if (day <= 21) return 3;
  return 4;
}

export function controlMessage(txn, month) {
  const name = txn.name || "";
  const amountBlank = isBlank(txn.amount);
  if (!name && amountBlank) return "";
  if (!name) return "Falta nombre";
  if (amountBlank) return "Falta monto";
  if (!txn.date) return "Falta fecha";
  const date = asDate(txn.date);
  const monthStart = new Date(month.year, month.month - 1, 1);
  const monthEnd = new Date(month.year, month.month, 0);
  if (!date || date < monthStart || date > monthEnd) return "Fecha de otro mes";
  const actual = weekOf(date, month.year, month.month);
  if (actual !== txn.week) return `Va en Semana ${actual}`;
  return `Semana ${txn.week}`;
}

/** Meses para liquidar con un pago constante. Fórmula de Deudas col. J. */
export function monthsIfConstantPayment(balance, apr, payment) {
  if (isBlank(balance) || isBlank(payment) || Number(payment) === 0) return null;
  const principal = Number(balance);
  const pay = Number(payment);
  const rate = Number(apr || 0);
  if (principal <= 0) return 0;
  if (rate === 0) return roundUp(principal / pay, 1);
  const monthlyRate = rate / 12;
  if (pay <= principal * monthlyRate) return "pago no cubre interés";
  const months = -Math.log(1 - (principal * monthlyRate) / pay) / Math.log(1 + monthlyRate);
  if (!Number.isFinite(months)) return "revisar pago";
  return months;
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
  const clear = () => ({ overdue: false, daysOverdue: null, monthsOverdue: 0, overdueAmount: null, cycleDue: due });
  const manual = isBlank(overdueMonths) ? null : Math.trunc(Number(overdueMonths));
  // Saldada: no hay atraso que cobrar aunque queden meses apuntados.
  if (!isBlank(balance) && Number(balance) <= 0) return clear();
  if (manual === 0) return clear();
  const paid = num(paidInCycle);
  const min = isBlank(minPayment) ? null : Number(minPayment);
  const cycleOverdue = Boolean(due) && today > due && (min === null || min === 0 ? paid <= 0 : centsOf(paid) < centsOf(min));
  const months = manual != null && manual > 0 ? manual : (cycleOverdue ? 1 : 0);
  if (months < 1) return clear();
  return {
    overdue: true,
    daysOverdue: due && today > due ? daysBetween(due, today) : null,
    monthsOverdue: months,
    overdueAmount: min === null ? null : Math.max(0, centsOf(min)*months-centsOf(paid))/100,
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
 * Assign each ledger payment to at most one same-name bill (exclusive).
 * Same calendar month as the bill due; prefer closest due date, then amount.
 * A payment made days ahead arrives already split by splitEarly(), and its
 * `cycle` ("YYYY-MM") says which month it covers instead of its date.
 * Optional liquidIds: only credit payments that hit banco/efectivo (cash-safe).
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
      if (!t || t.id == null || !t.name || !t.date || isBlank(t.amount) || isTransfer(t)) return false;
      // Debt status / totalPaid path: card purchases are spend, not payoff.
      if (forDebtPaid && byId && !countsTowardDebtPaid(t, byId)) return false;
      return true;
    })
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.id - b.id);

  for (const t of candidates) {
    const paymentKey = t.cycle ? `${t.id}|${t.cycle}` : t.id;
    if (applied.has(paymentKey)) continue;
    const amount = num(t.amount);
    const eligible = (billsByName.get(t.name) || []).filter((bill) => {
      if (typeof opts.acceptPayment === "function" && !opts.acceptPayment(t, bill)) return false;
      if (bill.week != null && t.week != null && Number(t.week) !== Number(bill.week)) return false;
      if ((t.cycle || String(t.date).slice(0, 7)) !== String(bill.date).slice(0, 7)) return false;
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
    if (!eligible.length) continue;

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
    const best = eligible[0];
    applied.add(paymentKey);
    paid.set(best.key, (centsOf(num(paid.get(best.key)))+centsOf(amount))/100);
    if(typeof opts.onApplied==="function")opts.onApplied(t,best);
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
  return { ...Object.fromEntries(Object.entries(totals).map(([key,value])=>[key,value/100])), flow:flow/100, spent:spent/100, hasData };
}

const FLOW_SECTIONS = new Set(["ingreso", "fijo", "variable", "ahorro", "deuda"]);

/**
 * Account balances. Tarjeta stores amount owed:
 * - compra (fijo/variable) increases owed
 * - pago deuda / transfer in decreases owed
 * - transfer out (cash advance) increases owed
 * Liquid kinds use normal cash math; totalLiquid excludes tarjeta.
 *
 * `balance` y `totalLiquid` son lo PREVISTO: incluyen lo ya anotado con fecha
 * futura (Cheque y el Mapa parten de ahí y lo revierten). `balanceToday` y
 * `totalLiquidToday` son lo de hoy: eso es lo que se enseña como disponible.
 */
export function accountEffect(txn, card) {
  const amount = centsOf(num(txn.amount));
  if (isTransfer(txn)) {
    if (txn.transferLeg === "out") return card ? amount : -amount;
    if (txn.transferLeg === "in") return card ? -amount : amount;
    return 0;
  }
  if (txn.section === "ingreso") return amount;
  if (!FLOW_SECTIONS.has(txn.section)) return 0;
  if (card && (txn.section === "fijo" || txn.section === "variable")) return amount;
  return -amount; // en una tarjeta, deuda / ahorro es un abono
}

function buildAccounts(model, txns, todayIso) {
  const accounts = Array.isArray(model.accounts) ? model.accounts : [];
  const txnsByAccount=new Map();
  for(const txn of txns){if(isBlank(txn.amount)||txn.accountId==null)continue;if(!txnsByAccount.has(txn.accountId))txnsByAccount.set(txn.accountId,[]);txnsByAccount.get(txn.accountId).push(txn);}
  const futureKeys = new Set();
  const rows = [...accounts]
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.id - b.id)
    .map((account) => {
      const card = isCardAccount(account);
      let balance = centsOf(num(account.openingBalance));
      let future = 0;
      for (const txn of txnsByAccount.get(account.id)||[]) {
        const effect = accountEffect(txn, card);
        balance += effect;
        // Sin fecha no se puede decir que sea futuro: cuenta hoy.
        if (!txn.date || txn.date <= todayIso) continue;
        future += effect;
        // Una transferencia son dos filas y un solo movimiento.
        if (!card) futureKeys.add(isTransfer(txn) && txn.transferGroupId != null ? `g:${txn.transferGroupId}` : `t:${txn.id}`);
      }
      return {
        id: account.id,
        name: account.name,
        kind: account.kind || "otro",
        openingBalance: account.openingBalance ?? null,
        sortOrder: account.sortOrder,
        balance:balance/100,
        balanceToday:(balance-future)/100,
      };
    });
  const knownAccountIds = new Set(rows.map(row => row.id));
  const withoutAccount = txns.filter((txn) => !isTransfer(txn) && !isBlank(txn.amount) && !knownAccountIds.has(txn.accountId)).length;
  // Líquido = todo excepto tarjeta (la tarjeta es deuda/crédito, no cash).
  const liquidRows = rows.filter((row) => !isCardAccount(row));
  return {
    rows,
    totalLiquid: sumCents(liquidRows, (row) => row.balance),
    totalLiquidToday: sumCents(liquidRows, (row) => row.balanceToday),
    futureCount: futureKeys.size,
    withoutAccount,
  };
}

function buildInvestments(model) {
  const accountRows = [...(Array.isArray(model.investmentAccounts) ? model.investmentAccounts : [])]
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.id - b.id);
  const accountById = new Map(accountRows.map((account) => [account.id, account]));

  const rows = [...(Array.isArray(model.investments) ? model.investments : [])]
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.id - b.id)
    .map((row) => {
      const investmentAccountId = row.investmentAccountId ?? null;
      const account = investmentAccountId != null ? accountById.get(investmentAccountId) : null;
      return {
        id: row.id,
        name: row.name || "",
        assetClass: row.assetClass || "otro",
        currentValue: row.currentValue ?? null,
        costBasis: row.costBasis ?? null,
        notes: row.notes ?? null,
        sortOrder: row.sortOrder,
        investmentAccountId,
        accountName: account?.name || null,
        gain: row.currentValue != null && row.costBasis != null ? num(row.currentValue) - num(row.costBasis) : null,
      };
    });

  const accounts = accountRows.map((account) => {
    const holdings = rows.filter((row) => row.investmentAccountId === account.id);
    return {
      id: account.id,
      name: account.name || "",
      notes: account.notes ?? null,
      sortOrder: account.sortOrder,
      totalValue: holdings.reduce((sum, row) => sum + centsOf(num(row.currentValue)), 0)/100,
      count: holdings.length,
    };
  });

  const portfolioValue = rows.reduce((sum, row) => sum + centsOf(num(row.currentValue)), 0)/100;
  const goalRows = [...(Array.isArray(model.investmentGoals) ? model.investmentGoals : [])]
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.id - b.id)
    .map((goal) => {
      const investmentAccountId = goal.investmentAccountId ?? null;
      const account = investmentAccountId != null ? accountById.get(investmentAccountId) : null;
      // Compare the same cent totals shown for the portfolio and its accounts.
      const scopeCents = investmentAccountId == null
        ? centsOf(portfolioValue)
        : rows.filter((row) => row.investmentAccountId === investmentAccountId)
          .reduce((sum, row) => sum + centsOf(num(row.currentValue)), 0);
      const scopeValue = scopeCents / 100;
      const targetAmount = goal.targetAmount ?? null;
      const targetCents = targetAmount == null ? null : centsOf(targetAmount);
      const progressPct = targetCents != null && targetCents > 0 ? scopeCents / targetCents : null;
      const remaining = targetCents == null ? null : (targetCents - scopeCents) / 100;
      return {
        id: goal.id,
        name: goal.name || "",
        targetAmount,
        targetDate: goal.targetDate ?? null,
        investmentAccountId,
        accountName: account?.name || null,
        notes: goal.notes ?? null,
        sortOrder: goal.sortOrder,
        scopeValue,
        progressPct,
        remaining,
      };
    });

  const totalValue = portfolioValue;
  const totalCost = rows.reduce((sum, row) => sum + centsOf(num(row.costBasis)), 0)/100;
  // Sin costo (o sin valor de hoy) no se sabe si ganó o perdió: no entra en la ganancia.
  const withBoth = rows.filter((row) => row.currentValue != null && row.costBasis != null);
  const gainCost = withBoth.reduce((sum, row) => sum + centsOf(num(row.costBasis)), 0)/100;
  return {
    rows,
    totalValue,
    totalCost: withBoth.length ? totalCost : null,
    totalGain: withBoth.length ? withBoth.reduce((sum, row) => sum + centsOf(num(row.currentValue)) - centsOf(num(row.costBasis)), 0)/100 : null,
    gainCost: withBoth.length ? gainCost : null,
    withoutGain: rows.length - withBoth.length,
    count: rows.length,
    accounts: { rows: accounts, count: accounts.length },
    goals: { rows: goalRows, count: goalRows.length },
  };
}

/** Ahorros: yield buckets on Equity (not liquid cuentas, not ledger section ahorro). */
function buildSavings(model) {
  const rows = [...(Array.isArray(model.savings) ? model.savings : [])]
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.id - b.id)
    .map((row) => {
      const balance = row.balance ?? null;
      const apr = row.apr ?? null;
      const annualYield = balance != null && apr != null ? num(balance) * num(apr) : null;
      return {
        id: row.id,
        name: row.name || "",
        balance,
        apr,
        notes: row.notes ?? null,
        sortOrder: row.sortOrder,
        annualYield,
      };
    });
  const withBalance = rows.filter((row) => !isBlank(row.balance));
  const totalBalance = withBalance.reduce((sum, row) => sum + centsOf(Number(row.balance)), 0)/100;
  const withApr = withBalance.filter((row) => !isBlank(row.apr));
  const totalAnnualYield = withApr.reduce((sum, row) => sum + num(row.annualYield), 0);
  // Solo promedia las cuentas con tasa: no saber la tasa no es ganar 0%.
  const balanceWithApr = sumCents(withApr, (row) => row.balance);
  const weightedApr = balanceWithApr
    ? withApr.reduce((sum, row) => sum + Number(row.balance) * num(row.apr), 0) / balanceWithApr
    : null;
  let bestYield = null;
  for (const row of withApr) {
    if (Number(row.balance) <= 0) continue;
    if (!bestYield || num(row.apr) > num(bestYield.apr)) {
      bestYield = { name: row.name, apr: row.apr, balance: row.balance };
    }
  }
  return {
    rows,
    totalBalance,
    totalAnnualYield: withApr.length ? totalAnnualYield : null,
    weightedApr,
    withoutApr: withBalance.length - withApr.length,
    bestYield,
    count: rows.length,
  };
}

function buildEquity(investments, savings, monthAhorro) {
  const invest = num(investments.totalValue);
  const save = num(savings.totalBalance);
  const productive = invest + save;
  const goals = investments.goals?.rows || [];
  const goalsOnTrack = goals.filter((goal) => goal.progressPct != null && goal.progressPct >= 1).length;
  return {
    productive,
    investments: invest,
    savings: save,
    gain: investments.totalGain,
    estimatedAnnualYield: savings.totalAnnualYield,
    weightedSavingsApr: savings.weightedApr,
    bestYield: savings.bestYield,
    goalsOnTrack,
    goalsCount: goals.length,
    positions: investments.count,
    savingsCount: savings.count,
    monthAhorro: num(monthAhorro),
  };
}

function buildPropFirms(model) {
  const rows = [...(Array.isArray(model.propEvals) ? model.propEvals : [])]
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.id - b.id)
    .map((row) => ({
      id: row.id,
      firmName: row.firmName || "",
      label: row.label ?? null,
      cost: row.cost ?? null,
      purchaseDate: row.purchaseDate ?? null,
      status: row.status || "activa",
      payoutAmount: row.payoutAmount ?? null,
      payoutDate: row.payoutDate ?? null,
      notes: row.notes ?? null,
      sortOrder: row.sortOrder,
    }));
  let spent = 0;
  let payouts = 0;
  let activa = 0;
  let aprobada = 0;
  let pagada = 0;
  let quemada = 0;
  for (const row of rows) {
    spent += centsOf(num(row.cost));
    if (row.status === "pagada") payouts += centsOf(num(row.payoutAmount));
    if (row.status === "activa") activa += 1;
    else if (row.status === "aprobada") aprobada += 1;
    else if (row.status === "pagada") pagada += 1;
    else if (row.status === "quemada") quemada += 1;
  }
  return {
    rows,
    spent: spent / 100,
    payouts: payouts / 100,
    net: (payouts - spent) / 100,
    activa,
    aprobada,
    pagada,
    quemada,
    passed: aprobada + pagada,
    count: rows.length,
  };
}

function buildTransfers(txns, accounts) {
  const byId = new Map((accounts || []).map((account) => [account.id, account.name]));
  const groups = new Map();
  for (const txn of txns) {
    if (!isTransfer(txn) || txn.transferGroupId == null) continue;
    const group = groups.get(txn.transferGroupId) || { groupId: txn.transferGroupId, legs: [] };
    group.legs.push(txn);
    groups.set(txn.transferGroupId, group);
  }
  return [...groups.values()]
    .map((group) => {
      const out = group.legs.find((leg) => leg.transferLeg === "out");
      const inn = group.legs.find((leg) => leg.transferLeg === "in");
      return {
        groupId: group.groupId,
        amount: out?.amount ?? inn?.amount ?? null,
        date: out?.date || inn?.date || null,
        monthId: out?.monthId ?? inn?.monthId ?? null,
        week: out?.week ?? inn?.week ?? null,
        notes: out?.notes || inn?.notes || null,
        fromAccountId: out?.accountId ?? null,
        toAccountId: inn?.accountId ?? null,
        fromName: out?.accountId != null ? byId.get(out.accountId) || "—" : "—",
        toName: inn?.accountId != null ? byId.get(inn.accountId) || "—" : "—",
        outId: out?.id ?? null,
        inId: inn?.id ?? null,
      };
    })
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || b.groupId - a.groupId);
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

/** Comparar en centavos: 0.10 + 0.20 suma 0.30000000000000004 en JavaScript. */
function centsOf(value) {
  return Math.round(Number(value) * 100);
}

/** Suma exacta en centavos. */
/** Lo que se debe de una deuda: null sin saldo anotado; un saldo a favor cuenta como 0. */
function owedBalance(debt) {
  if (!debt || isBlank(debt.currentBalance)) return null;
  return Math.max(0, Number(debt.currentBalance));
}

export function sumCents(items, pick) {
  return items.reduce((sum, item) => sum + centsOf(num(pick(item))), 0) / 100;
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
  return {
    rows: active,
    totalBalance: active.reduce((sum, debt) => sum + centsOf(finite(debt.currentBalance)), 0) / 100,
    totalMin: active.reduce((sum, debt) => sum + Math.max(0, centsOf(finite(debt.minPayment))), 0) / 100,
  };
}

export function budgetStatus(amount, spent) {
  if (isBlank(amount) || Number(amount) === 0) return "";
  if (centsOf(spent) > centsOf(amount)) return "⚠ Te pasaste";
  if (centsOf(spent) >= Math.round(0.9 * centsOf(amount))) return "Cuidado";
  return "OK";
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
  const rates = ordered.map((debt) => {
    const [coefficient, exponent = "0"] = String(Math.max(0, num(debt.apr))).split("e");
    const [whole, fraction = ""] = coefficient.split(".");
    const scale = fraction.length - Number(exponent);
    const numerator = BigInt(whole + fraction) * 10n ** BigInt(Math.max(0, -scale));
    return { numerator, denominator: 12n * 10n ** BigInt(Math.max(0, scale)) };
  });
  const mins = ordered.map((debt) => BigInt(centsOf(Math.max(0, num(debt.minPayment)))));
  const initialBalances = ordered.map((debt) => BigInt(centsOf(debt.currentBalance)));
  const sum = (values) => values.reduce((total, value) => total + value, 0n);
  const budgetCents = sum(mins) + BigInt(centsOf(Math.max(0, num(extra))));
  const months = 360, chartMonths = 120;
  const smaller = (a, b) => a < b ? a : b;
  /** @param {bigint} balance @param {number} index */
  const feeFor = (balance, index) => {
    const { numerator, denominator } = rates[index];
    return (balance * numerator * 2n + denominator) / (2n * denominator);
  };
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
  const choice = (model.settings.monthChoice || "AUTO").trim();
  let active = null;
  if (choice && choice.toUpperCase() !== "AUTO") {
    active = plan.find((month) => month.label === choice) || null;
  }
  if (!active && (!choice || choice.toUpperCase() === "AUTO")) {
    active = plan.find((month) => month.year === today.getFullYear() && month.month === today.getMonth() + 1) || null;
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
  const validDate = (date) => typeof date === "string" && date.length === 10 && isoDate(asDate(date)) === date;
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
  const recordedDebtTxns = txns.filter(txn => debtNames.has(txn.name) && countsTowardDebtPaid(txn, accountIndex));
  const recordedManual = model.manualPayments.filter(payment => debtNames.has(payment.debtName));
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
      accepts: (txn) => countsTowardDebtPaid(txn, accountIndex),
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
    txns,
    monthlyDues.filter((due) => due.name && !due.skip && Number(due.dueDay) >= 1 && dueNameCount.get(due.name) === 1),
    (txn) => monthKeyById.get(txn.monthId) ?? null,
  );
  const paymentTxns = splitEarly(txns, early);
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
  const earlyByName = new Map();
  for (const item of early) {
    if (!earlyByName.has(item.name)) earlyByName.set(item.name, new Map());
    const cycles = earlyByName.get(item.name);
    cycles.set(item.cycle, (cycles.get(item.cycle) || 0) + centsOf(item.amount));
  }
  const paidEarlyFor = (name, date) =>
    (earlyByName.get(name)?.get(isoDate(date).slice(0, 7)) || 0) / 100;
  const debtRows = model.debts.map((debt, index) => {
    const paymentAllocationAmbiguous = ambiguousActual.has(debt.name);
    const recordedAllocationAmbiguous = ambiguousRecorded.has(debt.name);
    const confirmedTxns = actualByDebt.get(debt.id) || [];
    const recorded = recordedByDebt.get(debt.id) || [];
    const actualPaidViaMes = sumCents(confirmedTxns, txn => txn.amount);
    const actualPaidViaManual = sumCents(manualByDebt.get(debt.id) || [], payment => payment.amount);
    const actualPaid = debt.name ? (centsOf(actualPaidViaMes) + centsOf(actualPaidViaManual)) / 100 : null;
    const paidAllTxns = sumNamed(recorded, debt.name, undefined, undefined, debtPaidOpts);
    const paidManual = sumCents(recordedManualByDebt.get(debt.id) || [], payment => payment.amount);
    const totalPaid = debt.name ? (centsOf(paidAllTxns) + centsOf(paidManual)) / 100 : null;
    const paidViaMes = debt.name ? paidAllTxns : 0;
    const paidViaManual = debt.name ? paidManual : 0;
    const doubleCountRisk = Boolean(debt.name) && paidViaMes > 0 && paidViaManual > 0;
    const actualPaymentThisMonth = debt.name && active ? sumCents(confirmedTxns.filter(txn => txn.monthId === active.id), txn => txn.amount) : debt.name ? 0 : null;
    const paymentThisMonth = debt.name && active ? sumCents(recorded.filter(txn => txn.monthId === active.id), txn => txn.amount) : debt.name ? 0 : null;
    const due = debt.name ? nextDue(today, debt.dueDay) : null;
    const dueMonth = due ? months.find((month) => month.year === due.getFullYear() && month.month === due.getMonth() + 1) : null;
    // Placeholder — exclusive same-name allocation runs below.
    const paidInDueMonth = debt.name && due ? (dueMonth ? sumCents(confirmedTxns.filter(txn => txn.monthId === dueMonth.id), txn => txn.amount) : 0) : null;
    const status = debt.name ? paymentStatus(debt.currentBalance, debt.minPayment, paidInDueMonth, Boolean(due)) : "";
    // Lo que se debe: un saldo a favor (negativo) no es deuda ni genera interés.
    const owedNow = owedBalance(debt);
    const monthlyInterest = owedNow == null ? null : owedNow * num(debt.apr) / 12;
    // Plazo e interés con lo pagado este mes; si aún no hay pago, con el mínimo.
    const payoffPayment = num(actualPaymentThisMonth) > 0 ? actualPaymentThisMonth : (isBlank(debt.minPayment) ? null : Number(debt.minPayment));
    const monthsToPayoff = monthsIfConstantPayment(owedNow, debt.apr, payoffPayment);
    let projectedInterest = null;
    if (typeof monthsToPayoff === "number") {
      projectedInterest = num(debt.apr) === 0 ? 0 : num(payoffPayment) * monthsToPayoff - owedNow;
    }
    const incomplete = paymentAllocationAmbiguous || (Boolean(debt.name) && [debt.currentBalance, debt.apr, debt.minPayment, debt.dueDay].some(isBlank));
    const cycle = debt.name ? cycleDue(today, debt.dueDay) : null;
    const cycleMonth = cycle ? months.find(month => month.year === cycle.getFullYear() && month.month === cycle.getMonth() + 1) : null;
    // Conserva la regla previa para el primer pago anticipado; se excluye lo no ejecutado.
    const paidInCycle = debt.name && cycle
      ? (centsOf(sumCents(confirmedTxns.filter(txn => cycleMonth && txn.monthId === cycleMonth.id), txn => txn.amount))
        + centsOf(sumCents((actualEarlyByDebt.get(debt.id) || []).filter(txn => txn.cycle === isoDate(cycle).slice(0, 7)), txn => txn.amount))) / 100
      : 0;
    const overdueInfo = debt.name
      ? debtOverdue({
          today,
          dueDay: debt.dueDay,
          balance: debt.currentBalance,
          minPayment: debt.minPayment,
          paidInCycle,
          overdueMonths: debt.overdueMonths,
        })
      : { overdue: false, daysOverdue: null, monthsOverdue: 0, overdueAmount: null, cycleDue: null };
    let overdueAmount = overdueInfo.overdueAmount;
    if (overdueInfo.overdue && !isBlank(debt.overdueOverride)) {
      overdueAmount = Math.max(0, Number(debt.overdueOverride));
    } else if (overdueInfo.overdue && paymentAllocationAmbiguous) {
      overdueAmount = null;
    }
    return {
      ...debt,
      paymentThisMonth: debt.name ? paymentThisMonth : null,
      actualPaymentThisMonth,
      actualPaid,
      actualPaidViaMes,
      actualPaidViaManual,
      balanceAfter: isBlank(debt.currentBalance) ? null : (centsOf(debt.currentBalance) - centsOf(num(actualPaymentThisMonth))) / 100,
      monthlyInterest,
      monthsToPayoff,
      payoffBasis: monthsToPayoff == null ? null : num(actualPaymentThisMonth) > 0 ? "pago del mes" : "mínimo",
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
      overdueOverride: isBlank(debt.overdueOverride) ? null : Number(debt.overdueOverride),
      overdueMonths: isBlank(debt.overdueMonths) ? null : Math.trunc(Number(debt.overdueMonths)),
      cycleDue: overdueInfo.cycleDue ? isoDate(overdueInfo.cycleDue) : null,
    };
  });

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
  const totalBalance = balances.reduce((sum, debt) => sum + centsOf(owedBalance(debt)), 0)/100;
  const totalMin = sumCents(debtRows, (debt) => debt.minPayment);
  const activeDebt = activeDebtSummary(debtRows);
  // APR ponderado solo con las deudas que tienen tasa: no saber el APR no es pagar 0%.
  const owing = balances.filter((debt) => owedBalance(debt) > 0);
  const owingWithApr = owing.filter((debt) => !isBlank(debt.apr));
  const owedWithApr = sumCents(owingWithApr, (debt) => owedBalance(debt));
  const weightedApr = owedWithApr ? owingWithApr.reduce((sum, debt) => sum + owedBalance(debt) * num(debt.apr), 0) / owedWithApr : null;
  const weightedAprMissing = owing.length - owingWithApr.length;
  const interestMonth = debtRows.reduce((sum, debt) => sum + num(debt.monthlyInterest), 0);
  const totalPaidAll = sumCents(debtRows, (debt) => debt.totalPaid);
  // «Mayor APR»: la primera en avalancha, que ya deja fuera las saldadas.
  const highest = debtRows.find((debt) => debt.avalancheRank === 1 && !isBlank(debt.apr)) || null;
  const smallest = debtRows.find((debt) => debt.snowballRank === 1) || null;
  const inCollection = debtRows.filter((debt) => debt.inCollection === "Sí" || debt.inCollection === "Si");
  const collectionBalance = sumCents(inCollection, (debt) => owedBalance(debt));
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
          status: group === "ingreso" ? incomeStatus(amount, spent) : budgetStatus(amount, spent),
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
  const budgetIncomeActual = budget.ingreso.spent;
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
      incomeActual: groups.ingreso.spent,
      amount: expenseAmount,
      spent: expenseSpent,
    };
  });

  const windowDays = Number(model.settings.windowDays || 30);
  const upcomingForWindow = (days) => {
    const bills = [];
    function schedule(item, source, order, amount) {
      if (!item.name || (!item.nextDue && !item.plan)) return;
      for (let i = 0; i <= (item.plan ? 13 : 0); i++) {
        const month = isoDate(new Date(today.getFullYear(), today.getMonth()+i, 1)).slice(0,7);
        const parts = partsFor(item.plan, month);
        const standard = item.nextDue && (!item.plan || item.nextDue.startsWith(month));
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
          amount: isBlank(amount) ? null : Number(amount), parts,
        });
      }
    }
    debtRows.forEach((d,i) => {
      if (isBlank(d.currentBalance) || Number(d.currentBalance)>0) schedule(d,"deuda",i,d.minPayment);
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
  const horizonRows = (windowDays === 30 ? upcoming : upcomingForWindow(30)).filter(item => item.days <= 15);
  function sumUpcoming(maxDays) {
    return horizonRows
      .filter((item) => item.days <= maxDays && item.status !== "Pagado ✓" && !isBlank(item.amount))
      .reduce((sum, item) => sum + Math.round(item.remaining*100), 0)/100;
  }
  function countUpcoming(maxDays) {
    return horizonRows.filter((item) => item.days <= maxDays && item.status !== "Pagado ✓").length;
  }

  const start = new Date(today.getFullYear(), today.getMonth() + 1, 1);
  const simulator = simulate({
    debts: model.debts,
    strategy: model.settings.strategy === "Bola de nieve" ? "Bola de nieve" : "Avalancha",
    extra: model.settings.extraPayment,
    start,
  });

  // El mes en curso va a medias y los futuros son planes: en promedios, tendencia
  // y estimación solo cuentan meses cerrados. Con la renta pagada el día 2, el mes
  // parecía un desastre; recién cobrado, una bonanza. Sin ninguno cerrado, los
  // promedios enseñan lo que hay.
  // El eje del ajuste es tiempo civil, no posición de las filas. Incluso
  // cuando un mes no existe en el plan, ese intervalo de tiempo transcurrió.
  const monthIndex = month => month.year * 12 + month.month;
  const originIndex = plan.length ? monthIndex(plan[0]) : 0;
  const closedRows = planTotals
    .map(row => ({ ...row, x: monthIndex(row.month) - originIndex + 1 }))
    .filter((row) => row.hasData && new Date(row.month.year, row.month.month, 1) <= today);
  // Sin meses cerrados, no usar los importes previstos de meses futuros
  // (ni los movimientos fechados después de hoy dentro del mes actual).
  // El registro del plan sigue intacto; la base del indicador es distinta.
  const currentRows = plan
    .filter(month => month.year === today.getFullYear() && month.month === today.getMonth() + 1)
    .map(month => ({ month, ...monthTotals((txnsByMonth.get(month.id) || []).filter(txn => actualDate(txn.date)), month.id) }))
    .filter(row => row.hasData);
  const baseRows = closedRows.length ? closedRows : currentRows;
  const average = (key) => (baseRows.length ? baseRows.reduce((sum, row) => sum + centsOf(row[key]), 0) / 100 / baseRows.length : 0);
  const activeStart = active ? new Date(active.year, active.month - 1, 1) : null;
  const ytdRows = activeStart ? planTotals.filter((row) => new Date(row.month.year, row.month.month - 1, 1) <= activeStart) : [];
  const sumRows = (rows, key) => rows.reduce((sum, row) => sum + centsOf(row[key]), 0)/100;
  const trendSlope = slope(closedRows.map((row) => row.x), closedRows.map((row) => row.flow));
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

  const income = activeTotals.ingreso;
  const suggestions = [];
  const activeMoved = num(activeTotals.ingreso) + num(activeTotals.fijo) + num(activeTotals.variable) + num(activeTotals.deuda) + num(activeTotals.ahorro) > 0;
  if (!activeMoved) suggestions.push("Todavía no anotas movimientos este mes. Empieza por tu ingreso para ver cuánto te queda.");
  else if (activeTotals.flow < 0) suggestions.push("Estás gastando más de lo que ganas este mes. Recorta gasto variable o busca ingreso extra esta semana.");
  else if (activeTotals.flow === 0) suggestions.push("Este mes sale exactamente lo que entra. Cualquier gasto extra te deja en negativo.");
  const debtRatio = income ? totalMin / income : 0;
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
  const overIncome = activeTotals.fijo + activeTotals.variable + activeTotals.deuda > income ? 1 : 0;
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
        : `Gastos ${moneyPlain(activeTotals.fijo + activeTotals.variable + activeTotals.deuda)} vs ingreso ${moneyPlain(income)}`,
    },
  ];

  const emergency = model.settings.emergencyFund;
  const avgSpend = average("spent");
  const kpis = {
    savingsRate: income ? activeTotals.ahorro / income : 0,
    debtPayRate: income ? activeTotals.deuda / income : 0,
    minVsAverageIncome: average("ingreso") ? totalMin / average("ingreso") : null,
    debtVsAnnualIncome: average("ingreso") ? totalBalance / (average("ingreso") * 12) : null,
    emergencyFund: isBlank(emergency) ? null : Number(emergency),
    averageSpend: baseRows.length ? avgSpend : 0,
    emergencyMonths: isBlank(emergency) ? null : avgSpend ? Number(emergency) / avgSpend : null,
    elapsed,
    remaining,
    daysInMonth,
    dailySpend: elapsed ? (activeTotals.fijo + activeTotals.variable) / elapsed : 0,
    budgetTotal,
    budgetLeft,
    dailyBudget: remaining <= 0 ? null : budgetTotal === 0 ? null : budgetLeft / remaining,
    dailyFree: remaining <= 0 ? null : activeTotals.flow / remaining,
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

  const groupedTxns = months.map((month) => {
    const rows = [...(txnsByMonth.get(month.id)||[])]
      .sort((a, b) => a.week - b.week || a.sortOrder - b.sortOrder || a.id - b.id)
      .map((txn) => ({
        ...txn,
        control: controlMessage(txn, month),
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
  const savingsBlock=buildSavings(model);
  const propBlock=buildPropFirms(model);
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
      totalMin,
      weightedApr,
      interestMonth,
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
      totalPaid: totalPaidAll,
      actualPaid: sumCents(debtRows, debt => debt.actualPaid),
      actualPaymentThisMonth: sumCents(debtRows, debt => debt.actualPaymentThisMonth),
      unallocatedPaid,
      unallocatedRecordedPaid,
      overdueUnknownCount: overdueRows.filter(debt => debt.overdueAmount == null).length,
      paymentThisMonth: sumCents(debtRows, (debt) => debt.paymentThisMonth),
      highest: highest ? { name: highest.name, apr: highest.apr, months: highest.monthsToPayoff } : null,
      smallest: smallest ? { name: smallest.name, balance: smallest.currentBalance } : null,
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
    },
    // Modo simple: lo planeado nunca suma a los totales del mes (planeado no es pagado).
    plans: buildPlans(unlinkDeletedTxns(model.plans || [], txns.map((txn) => txn.id)), today),
    journal: buildJournal(model.journal || [], today),
    budget,
    budgetTotal,
    budgetSpent,
    budgetUnplanned,
    earlyPayments: early,
    // Reutilizado por Cheque: null denota un homónimo no resoluble.
    debtPaymentAssignments: Object.fromEntries(assignment),
    budgetIncome,
    budgetIncomeActual,
    budgetWeeks,
    upcoming: {
      windowDays,
      rows: upcoming,
      horizonRows,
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
      },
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
    categories: model.categories,
    accounts: accountsBlock,
    transfers: buildTransfers(txns, model.accounts),
    propFirms: propBlock,
    investments: investmentsBlock,
    savings: savingsBlock,
    equity: buildEquity(investmentsBlock,savingsBlock,activeTotals.ahorro),
    balance: (() => {
      const debtTotal = debtRows.reduce((sum, row) => sum + centsOf(num(owedBalance(row))), 0)/100;
      const liquid=accountsBlock.totalLiquid,liquidToday=accountsBlock.totalLiquidToday,invest=investmentsBlock.totalValue,save=savingsBlock.totalBalance;
      return {liquid,liquidToday,investments:invest,savings:save,debts:debtTotal,
        propNet:propBlock.net,netWorth:(centsOf(liquid)+centsOf(invest)+centsOf(save)-centsOf(debtTotal))/100,
        netWorthToday:(centsOf(liquidToday)+centsOf(invest)+centsOf(save)-centsOf(debtTotal))/100,
        withoutAccount:accountsBlock.withoutAccount};
    })(),
  };
}

function moneyPlain(value) {
  const rounded = roundHalfAway(Number(value) || 0, 0);
  const sign = rounded < 0 ? "-" : "";
  return `${sign}$${Math.abs(rounded).toLocaleString("en-US")}`;
}
