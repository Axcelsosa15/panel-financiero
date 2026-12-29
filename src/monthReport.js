/**
 * Arma el reporte de solo lectura de un mes a partir del estado ya calculado.
 * No recalcula el libro: toma totales de Mes, líneas de Presupuesto y el
 * estado de pagos de Pasivos. Si el mes no es el activo, reparte el gasto
 * con la misma función que usa el presupuesto (`assignToBudget`).
 */
import { assignToBudget } from "../server/finance.js";
import { isTransfer } from "../server/ledgerRules.js";
import { num, centsOf } from "../server/financePrimitives.js";
import { importesPendientesHoy, importesProvisionalesHoy } from "./simple/hoyResumen.js";
import { validDate } from "./financialMap.js";
import { actualMonth, payAmbiguous } from "./debtPaymentDisplay.js";
import { money, statusText } from "./format.js";
import { SECTIONS } from "./ledgerSections.js";

const BUDGET_GROUPS = [
  ["ingreso", "Ingresos"],
  ["fijo", "Gastos fijos"],
  ["variable", "Gastos variables"],
  ["ahorro", "Ahorro"],
  ["deuda", "Pago de deuda"],
];

const EXPENSE_GROUPS = ["fijo", "variable", "ahorro", "deuda"];

export function isMonthReportRoute(route) {
  return /^\/mes(?:\/\d+)?\/reporte\/?$/.test(String(route || ""));
}

export function monthReportHref(monthId, inFrame = false) {
  if (monthId == null) return inFrame ? "#/plan/mes" : "#/mes";
  return inFrame ? `#/plan/mes/${monthId}/reporte` : `#/mes/${monthId}/reporte`;
}

export function monthPageHref(monthId, inFrame = false) {
  if (monthId == null) return inFrame ? "#/plan/mes" : "#/mes";
  return inFrame ? `#/plan/mes/${monthId}` : `#/mes/${monthId}`;
}

const knownAmount = value => typeof value === "number" && Number.isFinite(value);
const cents = value => centsOf(num(value));
const reportName = (value, fallback) => typeof value === "string" && value.trim() ? value : fallback;

function fromCents(value) {
  return value / 100;
}

function monthPrefix(month) {
  if (!month?.year || !month?.month) return "";
  return `${month.year}-${String(month.month).padStart(2, "0")}`;
}

function resolveReportMonth(state, route) {
  const all = [...(state?.months?.plan || []), ...(state?.months?.history || [])];
  const parts = String(route || "").split("/").filter(Boolean);
  const explicitMonth = parts.length === 3 && /^\d+$/.test(parts[1]);
  const requested = Number(parts[1]);
  const current = explicitMonth ? all.find(month => month.id === requested) || null : state?.activeMonth || all[0] || null;
  const ledger = (state?.ledger || []).find((item) => item.month?.id === current?.id) || null;
  return { current, ledger };
}

function sectionRows(transactions, sectionId) {
  const totals = new Map();
  for (const txn of transactions || []) {
    if (!txn || isTransfer(txn) || txn.section !== sectionId) continue;
    if (!knownAmount(txn.amount)) continue;
    const name = reportName(txn.name, "Sin categoría");
    const prev = totals.get(name) || { name, amountCents: 0, count: 0 };
    prev.amountCents += cents(txn.amount);
    prev.count += 1;
    totals.set(name, prev);
  }
  return [...totals.values()]
    .sort((a, b) => b.amountCents - a.amountCents || a.name.localeCompare(b.name, "es"))
    .map((row) => ({ name: row.name, amount: fromCents(row.amountCents), count: row.count }));
}

function budgetFromState(state) {
  const groups = BUDGET_GROUPS.map(([id, title]) => {
    const bucket = state?.budget?.[id] || { lines: [], amount: 0, spent: 0, difference: 0 };
    return {
      id,
      title,
      amount: Number(bucket.amount) || 0,
      spent: Number(bucket.spent) || 0,
      difference: bucket.difference == null ? (Number(bucket.amount) || 0) - (Number(bucket.spent) || 0) : Number(bucket.difference),
      lines: (bucket.lines || []).map((line) => ({
        id: line.id,
        name: reportName(line.name, "Sin nombre"),
        week: line.week ?? null,
        amount: knownAmount(line.monthlyAmount) ? line.monthlyAmount : null,
        spent: line.spent,
        difference: knownAmount(line.monthlyAmount) ? line.difference : null,
        status: line.status || "",
      })),
    };
  });
  return {
    source: "presupuesto",
    incomePlanned: Number(state?.budgetIncome) || 0,
    incomeActual: Number(state?.budgetIncomeActual) || 0,
    planned: Number(state?.budgetTotal) || 0,
    spent: Number(state?.budgetSpent) || 0,
    left: state?.kpis?.budgetLeft == null ? (Number(state?.budgetTotal) || 0) - (Number(state?.budgetSpent) || 0) : Number(state.kpis.budgetLeft),
    unplanned: state?.budgetUnplanned || { total: 0, rows: [] },
    unknownAmounts: groups.flatMap(group=>group.lines).filter(line=>line.amount==null).length,
    groups,
  };
}

function budgetLinesOf(state) {
  return BUDGET_GROUPS.flatMap(([group]) =>
    (state?.budget?.[group]?.lines || []).map((line) => ({ ...line, group: line.group || group })),
  );
}

function budgetFromMonth(state, ledger) {
  const lines = budgetLinesOf(state);
  const txns = ledger?.transactions || [];
  const { spentByLine, budgetUnplanned } = assignToBudget(lines, txns);
  const groups = BUDGET_GROUPS.map(([id, title]) => {
    const groupLines = lines
      .filter((line) => line.group === id)
      .map((line) => {
        const spent = (spentByLine.get(line.id) || 0) / 100;
        const amount = knownAmount(line.monthlyAmount) ? line.monthlyAmount : null;
        return {
          id: line.id,
          name: reportName(line.name, "Sin nombre"),
          week: line.week ?? null,
          amount,
          spent,
          difference: amount == null || amount === "" ? null : fromCents(cents(amount) - cents(spent)),
          status: "",
        };
      });
    const amount = fromCents(groupLines.reduce((sum, line) => sum + cents(line.amount), 0));
    const spent = fromCents(groupLines.reduce((sum, line) => sum + cents(line.spent), 0));
    return { id, title, amount, spent, difference: fromCents(cents(amount) - cents(spent)), lines: groupLines };
  });
  const planned = fromCents(EXPENSE_GROUPS.reduce((sum, id) => sum + cents(groups.find((group) => group.id === id)?.amount), 0));
  const spent = fromCents(EXPENSE_GROUPS.reduce((sum, id) => sum + cents(ledger?.[id]), 0));
  const income = groups.find((group) => group.id === "ingreso");
  return {
    source: "mes",
    incomePlanned: income?.amount || 0,
    incomeActual: Number(ledger?.ingreso) || 0,
    planned,
    spent,
    left: fromCents(cents(planned) - cents(spent)),
    unplanned: budgetUnplanned,
    unknownAmounts: groups.flatMap(group=>group.lines).filter(line=>line.amount==null).length,
    groups,
  };
}

function debtStatusLabel(debt) {
  if (debt?.overdue) return "Atrasado";
  if (payAmbiguous(debt)) return "Revisar pagos";
  if (debt?.incomplete) return "Incompleto";
  return statusText(debt?.paymentStatus);
}

function paidInLedger(debt, ledger) {
  const payments = debt?.actualPaymentsByMonth;
  if (!payments || ledger?.month?.id == null) return null;
  return payments[ledger.month.id] ?? 0;
}

function debtsForMonth(state, ledger, isActive) {
  return (state?.debts?.rows || [])
    .filter((debt) => debt?.name)
    .map((debt) => ({
      id: debt.id,
      name: debt.name,
      balance: debt.currentBalance,
      minPayment: debt.minPayment,
      paidThisMonth: isActive ? actualMonth(debt) : paidInLedger(debt, ledger),
      paidTotal: debt.actualPaid ?? debt.totalPaid,
      status: debtStatusLabel(debt),
      paymentStatus: debt.paymentStatus || "",
      overdue: Boolean(debt.overdue),
    }));
}

function pendingForMonth(state, current, ledger) {
  const uncategorized = (ledger?.transactions || [])
    .filter((txn) => txn && !isTransfer(txn) && (txn.section === "variable" || txn.section === "fijo") && txn.amount != null && !String(txn.name || "").trim())
    .map((txn) => ({
      kind: "sin-categoria",
      id: txn.id,
      text: `${txn.section === "fijo" ? "Fijo" : "Variable"} sin categoría`,
      amount: knownAmount(txn.amount) ? txn.amount : null,
      date: txn.date || null,
    }));
  const prefix = monthPrefix(current);
  const plans = (state?.plans?.pending || [])
    .filter((plan) => {
      if (!plan || plan.paid || plan.paidTxnId != null) return false;
      return prefix && validDate(plan.dueDate) && plan.dueDate.startsWith(prefix);
    })
    .map((plan) => ({
      kind: "previsto",
      id: plan.id,
      text: plan.name || "Previsto",
      amount: knownAmount(plan.amount) ? plan.amount : null,
      date: plan.dueDate,
    }));
  return [...uncategorized, ...plans];
}

function notesForMonth(state, current, ledger) {
  const notes = [];
  for (const txn of ledger?.transactions || []) {
    const text = String(txn?.notes || "").trim();
    if (!text) continue;
    notes.push({
      kind: "movimiento",
      id: txn.id,
      date: txn.date || null,
      title: reportName(txn.name, "Movimiento"),
      text,
    });
  }
  const prefix = monthPrefix(current);
  const journalDays = [...(state?.journal?.reportNotes || state?.journal?.week || [])];
  if (state?.journal?.today) journalDays.push(state.journal.today);
  const seen = new Set();
  for (const day of journalDays) {
    const text = String(day?.note || "").trim();
    if (!text || !validDate(day?.date) || seen.has(day.date)) continue;
    if (prefix && !String(day.date).startsWith(prefix)) continue;
    seen.add(day.date);
    notes.push({ kind: "cierre", id: day.date, date: day.date, title: "Cierre del día", text });
  }
  return notes;
}

/**
 * @param {object} state  estado ya calculado por compute()
 * @param {string} route  hash sin #, p. ej. "/mes/3/reporte"
 */
export function buildMonthReport(state, route) {
  const { current, ledger } = resolveReportMonth(state, route);
  if (!current || !ledger) {
    return {
      empty: true,
      title: "Reporte del mes",
      month: current,
      summary: null,
      sections: [],
      budget: null,
      debts: [],
      pending: [],
      notes: [],
    };
  }
  const isActive = state?.activeMonth?.id === current.id;
  const summary = {
    ingreso: Number(ledger.ingreso) || 0,
    fijo: Number(ledger.fijo) || 0,
    variable: Number(ledger.variable) || 0,
    ahorro: Number(ledger.ahorro) || 0,
    deuda: Number(ledger.deuda) || 0,
    spent: Number(ledger.spent) || 0,
    flow: Number(ledger.flow) || 0,
  };
  const sections = SECTIONS.map((section) => ({
    id: section.id,
    title: section.title,
    total: summary[section.id] ?? 0,
    rows: sectionRows(ledger.transactions, section.id),
  }));
  const debts = debtsForMonth(state, ledger, isActive);
  return {
    empty: false,
    title: `Reporte de ${current.label}`,
    month: current,
    isActive,
    // The selected active book month can differ from the calendar month.
    // Debt balances/statuses always describe today's state.
    isCurrentMonth: validDate(state?.today) && monthPrefix(current) === state.today.slice(0,7),
    summary,
    unknownMovementAmounts: importesPendientesHoy(ledger.transactions),
    provisionalMovementAmounts: importesProvisionalesHoy(ledger.transactions),
    sections,
    budget: isActive ? budgetFromState(state) : budgetFromMonth(state, ledger),
    debts,
    debtsPaidThisMonth: isActive
      ? (state?.debts?.actualPaymentThisMonth ?? state?.debts?.paymentThisMonth ?? summary.deuda)
      : debts.some(debt=>debt.paidThisMonth == null) ? null : fromCents(debts.reduce((sum,debt)=>sum+cents(debt.paidThisMonth),0)),
    pending: pendingForMonth(state, current, ledger),
    notes: notesForMonth(state, current, ledger),
  };
}

export function monthReportShareText(report) {
  if (!report || report.empty || !report.summary) return "Reporte del mes";
  const s = report.summary;
  const lines = [
    report.title,
    `Ingreso ${money(s.ingreso)} · Fijos ${money(s.fijo)} · Variables ${money(s.variable)}`,
    `Ahorro ${money(s.ahorro)} · Deuda ${money(s.deuda)} · Sobrante ${money(s.flow)}`,
  ];
  if (report.budget) {
    lines.push(`Presupuesto ${money(report.budget.planned)} · Gastado ${money(report.budget.spent)}`);
  }
  if (report.debts?.length) {
    lines.push(`Deudas: ${report.debts.map((debt) => `${debt.name} ${debt.status}`).join(" · ")}`);
  }
  return lines.join("\n");
}
