/** Read-only financial roadmap. Rules are illustrative, not a financial health certification. */
import { validDate } from "./financialMap.js";
import { isTransfer } from "../server/ledgerRules.js";
const DAY = 86400000;
const dateKey = (time) => new Date(time).toISOString().slice(0, 10);
const value = (raw) => raw == null || raw === "" || !Number.isFinite(Number(raw)) ? null : Number(raw);
const cents = (n) => Math.round(n * 100);
const outgoing = new Set(["fijo", "variable", "deuda", "ahorro"]);

/** Four fully elapsed Friday–Thursday periods; independent of activeMonth and timezone. */
export function closedWeeks(state) {
  if (!validDate(state?.today)) return [];
  const today = Date.parse(state.today + "T00:00:00Z");
  const friday = today - ((new Date(today).getUTCDay() + 2) % 7) * DAY;
  const weeks = Array.from({ length: 4 }, (_, i) => ({
    start: dateKey(friday - (4 - i) * 7 * DAY),
    end: dateKey(friday - ((3 - i) * 7 + 1) * DAY),
    income: 0, out: 0, spent: 0, hasIncome: false, count: 0,
  }));
  for (const month of state.ledger || []) {
    for (const txn of month.transactions || []) {
      const amount = value(txn.amount);
      if (amount == null || !validDate(txn.date) || isTransfer(txn)) continue;
      const week = weeks.find((w) => txn.date >= w.start && txn.date <= w.end);
      if (!week) continue;
      if (txn.section === "ingreso") {
        week.income += cents(amount);
        week.hasIncome ||= amount > 0;
      } else if (outgoing.has(txn.section)) {
        week.out += cents(amount);
        if (txn.section !== "ahorro") week.spent += cents(amount);
      } else continue;
      week.count += 1;
    }
  }
  return weeks.map(w => ({ ...w, income: w.income / 100, out: w.out / 100,
    spent: w.spent / 100, flow: (w.income - w.out) / 100 }));
}

const criterion = (label, result, detail, href) => ({ label, result, detail, href });
const check = (known, pass) => known ? (pass ? "ok" : "pending") : "unknown";
const fmt = (n) => n == null ? "Sin datos" : Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(n);
const number = (n) => n == null ? "Sin datos" : n.toFixed(1);
export function financialStages(state, cash = null) {
  const weeks = closedWeeks(state);
  const recorded = weeks.filter(w => w.hasIncome).length;
  const positive = weeks.filter(w => w.hasIncome && w.flow >= 0).length;
  const spending = weeks.reduce((sum, w) => sum + w.spent, 0);
  const weeklySpend = recorded === 4 && spending > 0 ? spending / 4 : null;
  const reserve = value(state.kpis?.emergencyFund);
  const reserveWeeks = weeklySpend != null && reserve != null ? reserve / weeklySpend : null;
  const debts = state.debts || {};
  const rows = debts.rows || [];
  // An empty household or a blank balance is not evidence of being debt free.
  const debtKnown = rows.length > 0 && rows.every(d => value(d.currentBalance) != null);
  const incomplete = rows.filter(d => d.incomplete && value(d.currentBalance) !== 0).length;
  const debtComplete = debtKnown && incomplete === 0;
  const total = debtKnown ? rows.reduce((sum, d) => sum + Math.max(0, value(d.currentBalance)), 0) : null;
  const overdue = value(debts.overdueCount);
  const collections = value(debts.collections?.count);
  const plan = value(state.budgetTotal);
  const due7 = value(state.upcoming?.sum7);
  const cashRows = Array.isArray(state.accounts?.rows) ? state.accounts.rows.filter(a => ["banco", "efectivo"].includes(a?.kind)) : [];
  const cashIncomplete = cashRows.some(a => value(a.openingBalance) == null) || (value(state.accounts?.withoutAccount) ?? 0) > 0;
  const cashKnown = cash != null && !cashIncomplete;
  const upcomingRows = state.upcoming?.horizonRows ?? state.upcoming?.rows ?? [];
  const dueIncomplete = Array.isArray(upcomingRows) && upcomingRows.some(row =>
    row && row.days != null && row.days <= 7 && row.status !== "Pagado ✓" && value(row.amount) == null);
  const dueKnown = due7 != null && !dueIncomplete;
  const net = value(state.balance?.netWorthToday ?? state.balance?.netWorth);
  const invested = value(state.investments?.totalValue);
  const stageDefinitions = [
    {
      name: "Emergencia", description: "Ordenar obligaciones y proteger el próximo cheque.",
      action: "Revisar pagos y saldo antes del viernes.", href: "#/cheque",
      criteria: [
        criterion("Inventario de pasivos completo", check(debtKnown, debtComplete), debtKnown ? (incomplete === 1 ? "1 deuda incompleta" : incomplete + " deudas incompletas") : "Anota el saldo de cada deuda, o deja en $0 las que ya pagaste", "#/deudas"),
        criterion("Presupuesto registrado", check(plan != null && plan > 0, true), fmt(plan), "#/presupuesto"),
        criterion("Sin atrasos registrados", check(debtComplete && overdue != null, overdue === 0), !debtComplete ? "Completa el inventario para confirmar los atrasos" : overdue == null ? "Sin datos" : overdue === 1 ? "1 atraso" : overdue + " atrasos", "#/deudas"),
        criterion("Saldo para vencimientos de 7 días", check(cashKnown && dueKnown && debtComplete, cash >= due7 && cash >= 0), cashIncomplete ? "Completa saldos iniciales y concilia movimientos sin cuenta" : cash == null ? "Anota tu saldo en Cuentas" : !debtComplete || !dueKnown ? "Vencimientos sin confirmar · revisa pasivos y pagos fijos" : "Tienes " + fmt(cash) + " · vencen " + fmt(due7), "#/cheque"),
      ],
    },
    {
      name: "Estabilidad", description: "Conseguir margen semanal y un primer colchón.",
      action: "Conciliar cada viernes y registrar el fondo.", href: "#/mes",
      criteria: [
        criterion("4 semanas completas con ingreso registrado", check(weeks.length === 4, recorded === 4), recorded + " / 4", "#/mes"),
        criterion("4 semanas sin déficit registrado", check(recorded === 4, positive === 4), positive + " / 4", "#/mes"),
        criterion("Fondo equivalente a 1 semana de gasto", check(reserveWeeks != null, reserveWeeks >= 1), number(reserveWeeks) + (reserveWeeks == null ? "" : " / 1 semanas"), "#/detalle"),
      ],
    },
    {
      name: "Liberación de deuda", description: "Reducir el principal y cerrar obligaciones.",
      action: "Comparar estrategias y actualizar saldos después de cada pago.", href: "#/simulador",
      criteria: [
        criterion("Sin saldo de deuda registrado", check(debtComplete, total === 0), fmt(total), "#/deudas"),
        criterion("Sin cuentas en colección registradas", check(debtComplete && collections != null, collections === 0), collections == null ? "Sin datos" : collections === 1 ? "1 cuenta" : collections + " cuentas", "#/deudas"),
      ],
    },
    {
      name: "Protección", description: "Construir una reserva antes de depender del capital de riesgo.",
      action: "Separar y verificar el fondo de emergencia.", href: "#/equity#ahorros",
      criteria: [
        criterion("Fondo equivalente a 13 semanas de gasto", check(reserveWeeks != null, reserveWeeks >= 13), number(reserveWeeks) + (reserveWeeks == null ? "" : " / 13 semanas"), "#/detalle"),
      ],
    },
    {
      name: "Crecimiento", description: "Acumular patrimonio y capital de largo plazo.",
      action: "Revisar patrimonio y objetivos de capital.", href: "#/equity",
      criteria: [
        criterion("Patrimonio neto positivo", check(debtComplete && cashKnown && net != null, net > 0), fmt(net), "#/balance"),
        criterion("Capital invertido registrado", check(invested != null && (state.investments?.rows || []).length > 0, invested > 0), fmt(invested), "#/equity"),
      ],
    },
  ];
  const first = stageDefinitions.findIndex(s => s.criteria.some(c => c.result !== "ok"));
  const stages = stageDefinitions.map((s, index) => ({
    ...s, status: first === -1 || index < first ? "complete" : index === first ? "current" : "locked",
    done: s.criteria.filter(c => c.result === "ok").length,
  }));
  return { stages, current: first < 0 ? null : stages[first], complete: stages.filter(s => s.status === "complete").length,
    weeks, recorded, positive, weeklySpend, reserve, reserveWeeks, total };
}
