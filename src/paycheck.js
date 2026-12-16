import { asDate, isoDate, roundHalfAway } from "../server/finance.js";

const cents = (n) => Math.round(roundHalfAway(Number(n), 2) * 100);
const dollars = (n) => n / 100;
function offset(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function dayDistance(a, b) {
  return Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;
}

const FLOW_OUT = new Set(["fijo", "variable", "ahorro", "deuda"]);

/**
 * Suggested liquid cash as of today: reverse future-dated ledger effects on
 * banco/efectivo so the plan does not double-count bills still on the calendar.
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

/**
 * Assign ledger payments to fixed bills by due-date proximity (and amount),
 * not “first same name wins”. Non-fijo rows can still credit a bill when
 * name + amount + date align (avoids future double-count when section differs).
 */
function assignFixedPayments(bills, txns, warnings) {
  const applied = new Set();
  const candidates = txns
    .filter((t) => t.id != null && t.name && t.date && t.amount != null)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || (a.id - b.id));

  for (const t of candidates) {
    if (applied.has(t.id)) continue;
    const amount = cents(t.amount || 0);
    const eligible = bills.filter((bill) => {
      if (bill.name !== t.name) return false;
      if (bill.week != null && t.week !== bill.week) return false;
      // Keep payments in the same calendar month as the bill's next due.
      if (String(t.date).slice(0, 7) !== String(bill.date).slice(0, 7)) return false;
      if (t.section === "fijo") return true;
      // Cross-section credit only when name + amount + near due date match.
      return amount === bill.amount && dayDistance(t.date, bill.date) <= 3;
    });
    if (!eligible.length) continue;
    eligible.sort((a, b) => {
      const byDate = dayDistance(t.date, a.date) - dayDistance(t.date, b.date);
      if (byDate) return byDate;
      return Math.abs(a.amount - amount) - Math.abs(b.amount - amount);
    });
    const best = eligible[0];
    applied.add(t.id);
    best.paid += amount;
  }

  // Same txn claimed by proximity only once; flag leftover same-name fijo rows.
  for (const t of candidates) {
    if (applied.has(t.id) || t.section !== "fijo") continue;
    if (bills.some((b) => b.name === t.name)) {
      if (!warnings.includes(t.name)) warnings.push(t.name);
    }
  }
}

// Use the due dates from the finance engine, independent of the Próximos filter.
// Never assume an unrecorded amount is zero without flagging the omission.
function obligations(state) {
  const bills = [];
  const warnings = [];
  const debts = new Set(state.debts.rows.map((d) => d.name));
  const fixed = new Map();

  for (const d of state.debts.rows) {
    if (d.currentBalance != null && d.currentBalance <= 0) continue;
    if (d.currentBalance == null || !d.nextDue || !(d.minPayment > 0)) {
      warnings.push(d.name || "Deuda sin nombre");
      continue;
    }
    bills.push({
      name: d.name,
      date: d.nextDue,
      day: d.dueDay,
      amount: cents(d.minPayment),
      paid: cents(d.paidInDueMonth || 0),
    });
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
    const key = JSON.stringify([line.name, line.nextDue, line.dueDay, line.week ?? null]);
    if (fixed.has(key)) {
      fixed.get(key).amount += cents(line.monthlyAmount);
      const dup = line.name + " (posible duplicado en presupuesto)";
      if (!warnings.includes(dup)) warnings.push(dup);
      continue;
    }
    fixed.set(key, {
      name: line.name,
      date: line.nextDue,
      day: line.dueDay,
      week: line.week,
      amount: cents(line.monthlyAmount),
      paid: 0,
    });
  }

  const fixedBills = [...fixed.values()].sort((a, b) => a.date.localeCompare(b.date));
  assignFixedPayments(fixedBills, collectPlanTxns(state), warnings);
  bills.push(...fixedBills);

  const liquidIds = new Set(
    (state.accounts.rows || []).filter((a) => ["efectivo", "banco"].includes(a.kind)).map((a) => a.id),
  );
  let futureLiquid = 0;
  for (const t of collectPlanTxns(state)) {
    if (!t.date || t.date <= state.today || t.amount == null || !liquidIds.has(t.accountId)) continue;
    futureLiquid += 1;
  }
  if (futureLiquid) {
    warnings.push("Hay movimientos futuros en banco/efectivo; el efectivo sugerido es a hoy");
  }

  return { bills, warnings };
}

export function planPaycheck(state, input) {
  const today = asDate(state.today);
  const payday = asDate(input.payday);
  const { bills, warnings } = obligations(state);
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
  const overtime = Math.round((amounts.hours * amounts.hourlyNet) / 100);
  const events = new Map();
  for (const bill of bills) {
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
      const cost = Math.max(0, bill.amount - (i === 0 ? bill.paid : 0));
      if (!cost) continue;
      if (!events.has(date)) events.set(date, []);
      events.get(date).push({ name: bill.name, amount: cost });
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
