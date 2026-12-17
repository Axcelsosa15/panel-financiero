import { partsFor, applyCredit } from "../server/installments.js";
import {
  allocateNamedPayments,
  asDate,
  cycleDueDate,
  isoDate,
  roundHalfAway,
} from "../server/finance.js";

import { fechaCorta } from "./format.js";

const cents = (n) => Math.round(roundHalfAway(Number(n), 2) * 100);
const dollars = (n) => n / 100;
function offset(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

const FLOW_OUT = new Set(["fijo", "variable", "ahorro", "deuda"]);

/**
 * Suggested liquid cash as of today: reverse future-dated ledger effects on
 * banco/efectivo so the plan does not double-count deposits still ahead.
 */
export function liquidCashToday(state) {
  const liquid = state.accounts.rows.filter((a) => ["efectivo", "banco"].includes(a.kind));
  if (!liquid.length) return "";
  const ids = new Set(liquid.map((a) => a.id));
  let total = liquid.reduce((sum, a) => sum + cents(a.balance), 0);
  for (const month of state.ledger || []) {
    for (const t of month.transactions || []) {
      if (!t.date || t.date <= state.today || t.amount == null || t.accountId == null || !ids.has(t.accountId)) continue;
      const amount = cents(t.amount);
      if (t.section === "transferencia" || t.transferGroupId != null) {
        if (t.transferLeg === "out") total += amount;
        else if (t.transferLeg === "in") total -= amount;
        continue;
      }
      if (t.section === "ingreso") total -= amount;
      else if (FLOW_OUT.has(t.section)) total += amount;
    }
  }
  return String(dollars(total));
}

export function paycheckDefaults(state) {
  const today = asDate(state.today);
  return {
    cash: liquidCashToday(state),
    payday: isoDate(offset(today, (5 - today.getDay() + 7) % 7 || 7)),
    net: "",
    hours: "0",
    hourlyNet: "0",
    essentials: "",
    weekly: "",
    floor: "0",
    extra: "0",
  };
}

function collectPlanTxns(state) {
  const rows = [];
  for (const month of state.ledger || []) {
    if (month.month?.kind !== "plan") continue;
    for (const t of month.transactions || []) rows.push(t);
  }
  return rows;
}

function liquidAccountIds(state) {
  return new Set(
    (state.accounts.rows || []).filter((a) => ["efectivo", "banco"].includes(a.kind)).map((a) => a.id),
  );
}

function sumNamedMonth(txns, name, yyyyMm) {
  let total = 0;
  for (const t of txns) {
    if (!t?.name || t.name !== name || !t.date || t.amount == null) continue;
    if (t.section === "transferencia" || t.transferGroupId != null) continue;
    if (String(t.date).slice(0, 7) !== yyyyMm) continue;
    total += Number(t.amount) || 0;
  }
  return total;
}

// Use the due dates from the finance engine, independent of the Próximos filter.
// Never assume an unrecorded amount is zero without flagging the omission.
function obligations(state) {
  const bills = [];
  const warnings = [];
  const debts = new Set(state.debts.rows.map((d) => d.name));
  const fixed = new Map();
  const today = asDate(state.today);
  const txns = collectPlanTxns(state);

  for (const d of state.debts.rows) {
    if (d.currentBalance != null && d.currentBalance <= 0) continue;
    if (d.currentBalance == null || !d.nextDue || !(d.minPayment > 0)) {
      warnings.push(d.name || "Deuda sin nombre");
      continue;
    }
    if (d.plan && partsFor(d.plan, state.today.slice(0,7))) {
      const day = d.dueDay || 1;
      bills.push({ key: "deuda:" + d.id, name: d.name, day, week: d.week,
        date: state.today, amount: cents(d.minPayment), kind: "deuda", plan: d.plan });
      continue;
    }
    if (d.overdue && (d.overdueAmount == null || d.overdueAmount > 0)) {
      const overdueAmt = d.overdueAmount == null ? d.minPayment : d.overdueAmount;
      if (overdueAmt > 0) {
        const atraso = d.monthsOverdue > 1
          ? `${d.name} lleva ${d.monthsOverdue} meses atrasado`
          : `${d.name} venció el ${d.cycleDue ? fechaCorta(d.cycleDue) : "ciclo actual"}`;
        warnings.push(`${atraso}; inclúyelo en Gastos hasta cobrar`);
        bills.push({
          key: `debt-od:${d.id}`,
          name: d.name,
          date: state.today,
          day: d.dueDay,
          amount: cents(overdueAmt),
          kind: "deuda",
          once: true,
        });
      }
    }
    bills.push({
      key: `debt:${d.id}`,
      name: d.name, plan: d.plan,
      date: d.nextDue,
      day: d.dueDay,
      amount: cents(d.minPayment),
      kind: "deuda",
    });
  }

  for (const line of state.budget.fijo.lines) {
    if (debts.has(line.name)) {
      warnings.push(line.name + " (también en Pasivos, se excluye el fijo)");
      continue;
    }
    if (line.plan && partsFor(line.plan, state.today.slice(0,7))) {
      const day = line.dueDay || 1;
      bills.push({ key: "fijo:" + line.id, name: line.name, day, week: line.week,
        date: state.today, amount: cents(line.monthlyAmount), kind: "fijo", plan: line.plan });
      continue;
    }
    if (!(line.monthlyAmount > 0) || !line.name) {
      warnings.push(line.name || "Gasto sin nombre");
      continue;
    }

    const cycle = cycleDueDate(today, line.dueDay);
    if (cycle && today > cycle) {
      const yyyyMm = isoDate(cycle).slice(0, 7);
      const paidCycle = sumNamedMonth(txns, line.name, yyyyMm);
      const remaining = Math.max(0, Number(line.monthlyAmount) - paidCycle);
      if (remaining > 0) {
        warnings.push(
          `${line.name} venció el ${fechaCorta(isoDate(cycle))}; inclúyelo en Gastos hasta cobrar`,
        );
        bills.push({
          key: `fijo-od:${line.id || line.name}:${yyyyMm}`,
          name: line.name,
          date: state.today,
          day: line.dueDay,
          week: line.week,
          amount: cents(remaining),
          kind: "fijo",
          once: true,
        });
      }
    }

    if (!line.nextDue) {
      warnings.push(line.name || "Gasto sin nombre");
      continue;
    }

    const key = JSON.stringify([line.name, line.nextDue, line.dueDay, line.week ?? null]);
    if (fixed.has(key)) {
      fixed.get(key).amount += cents(line.monthlyAmount);
      const dup = line.name + " (posible duplicado en presupuesto)";
      if (!warnings.includes(dup)) warnings.push(dup);
      continue;
    }
    fixed.set(key, {
      key: `fijo:${line.id ?? key}`,
      name: line.name, plan: line.plan,
      date: line.nextDue,
      day: line.dueDay,
      week: line.week,
      amount: cents(line.monthlyAmount),
      kind: "fijo",
    });
  }

  bills.push(...fixed.values());

  const liquidIds = liquidAccountIds(state);
  let futureLiquid = 0;
  let futureIncome = 0;
  for (const t of txns) {
    if (!t.date || t.date <= state.today || t.amount == null || !liquidIds.has(t.accountId)) continue;
    futureLiquid += 1;
    if (t.section === "ingreso") futureIncome += 1;
  }
  if (futureLiquid) {
    warnings.push("Hay movimientos futuros en banco/efectivo; el efectivo sugerido es a hoy");
  }
  if (futureIncome) {
    warnings.push("Hay ingresos futuros en el libro; no los vuelvas a sumar en el cheque neto si ya están registrados");
  }

  return { bills, warnings, txns, liquidIds };
}

function expandBillSlots(bills) {
  const slots = [];
  for (const bill of bills) {
    if (bill.once) {
      slots.push({
        key: bill.key,
        name: bill.name,
        date: bill.date,
        day: bill.day,
        week: bill.week,
        amount: dollars(bill.amount),
        cents: bill.amount,
        kind: bill.kind || "fijo",
        once: true,
      });
      continue;
    }
    const start = asDate(bill.date);
    const day = Number(bill.day);
    for (let i = 0; i <= 12; i++) {
      const month = start.getMonth() + i;
      const due = new Date(
        start.getFullYear(),
        month,
        Math.min(day, new Date(start.getFullYear(), month + 1, 0).getDate()),
      );
      const date = isoDate(due);
      slots.push({
        key: `${bill.key}|${date}`, parts: partsFor(bill.plan,date.slice(0,7)),
        name: bill.name,
        date,
        day: bill.day,
        week: bill.week,
        amount: dollars(bill.amount),
        cents: bill.amount,
        kind: bill.kind || "fijo",
      });
    }
  }
  return slots;
}

export function planPaycheck(state, input) {
  const today = asDate(state.today);
  const payday = asDate(input.payday);
  const { bills, warnings, txns, liquidIds } = obligations(state);
  if (!payday || isoDate(payday) !== input.payday || payday <= today || payday > offset(today, 7)) {
    return { error: "Elige el próximo cobro entre mañana y los próximos 7 días.", warnings };
  }
  const amounts = {};
  for (const key of ["cash", "net", "essentials", "weekly", "floor", "extra", "hours", "hourlyNet"]) {
    const raw = String(input[key] ?? "").trim();
    if (!/^-?\d+(\.\d{1,2})?$/.test(raw) || Math.abs(Number(raw)) > 1e9 || (key !== "cash" && Number(raw) < 0)) {
      return { error: "Completa los importes en dólares, con hasta dos decimales. Usa 0 si no aplica.", warnings };
    }
    amounts[key] = cents(raw);
  }
  const { cash, net, essentials, weekly, floor, extra } = amounts;
  if (amounts.hours > 16800 || (amounts.hours > 0 && !amounts.hourlyNet)) {
    return { error: "Revisa las horas extra y el importe neto por hora.", warnings };
  }

  const slots = expandBillSlots(bills);
  const paidMap = allocateNamedPayments(slots, txns, {
    liquidIds,
    onSkippedNoAccount(skipped) {
      const names = [...new Set(skipped.map((t) => t.name).filter(Boolean))];
      for (const name of names) {
        const msg = `${name}: pago sin cuenta líquida; el vencimiento sigue reservado`;
        if (!warnings.includes(msg)) warnings.push(msg);
      }
      if (!names.length) {
        const msg = "Hay pagos sin cuenta líquida; no reducen el saldo sugerido";
        if (!warnings.includes(msg)) warnings.push(msg);
      }
    },
  });

  const overtime = Math.round((amounts.hours * amounts.hourlyNet) / 100);
  const events = new Map();
  for (const slot of slots) {
    const paid = cents(paidMap.get(slot.key) || 0);
    const parts = slot.parts || [{ date: slot.date, amount: slot.amount }];
    for (const part of applyCredit(parts, dollars(paid))) {
      const date = part.date < state.today ? state.today : part.date;
      if (!part.remaining) continue;
      if (!events.has(date)) events.set(date, []);
      events.get(date).push({ name: slot.name, amount: cents(part.remaining) });
    }
  }

  let balance = cash - essentials - extra;
  let lowest = balance;
  let firstGap = balance < floor ? state.today : null;
  let next = input.payday;
  let due = 0;
  const timeline = [];
  const horizons = [];
  function check(date) {
    lowest = Math.min(lowest, balance);
    if (!firstGap && balance < floor) firstGap = date;
  }
  for (let i = 0; i < 365; i++) {
    const day = offset(today, i);
    const date = isoDate(day);
    const items = events.get(date) || [];
    const cost = items.reduce((sum, row) => sum + row.amount, 0);
    balance -= cost;
    check(date);
    // Reserve bills on payday before the deposit clears.
    if (date <= input.payday) due += cost;
    const paydayNow = date === next;
    const deposit = paydayNow ? net + (date === input.payday ? overtime : 0) : 0;
    if (paydayNow) {
      balance += deposit - weekly;
      next = isoDate(offset(day, 7));
      check(date);
    }
    if (cost || paydayNow) {
      timeline.push({
        date,
        items: items.map((t) => ({ ...t, amount: dollars(t.amount) })),
        payday: paydayNow,
        deposit: dollars(deposit),
        balance: dollars(balance),
      });
    }
    if ([7, 30, 90, 365].includes(i + 1)) {
      horizons.push({ days: i + 1, balance: dollars(balance), low: dollars(lowest), gap: firstGap });
    }
  }
  const free = cash - essentials - extra - due - floor;
  return {
    overtime: dollars(overtime),
    nextDeposit: dollars(net + overtime),
    due: dollars(due),
    available: dollars(Math.max(0, free)),
    shortfall: dollars(Math.max(0, -free)),
    margin30: dollars(horizons[1].low - floor),
    timeline,
    horizons,
    warnings,
  };
}
