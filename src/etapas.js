/** Read-only financial roadmap. Rules are illustrative, not a financial health certification. */
import { validDate } from "./financialMap.js";
import { EMERGENCY_FUND_HREF } from "./emergencyFundRoute.js";
import { FLOW_SECTIONS, isTransfer } from "../server/ledgerRules.js";
import { AMOUNT_MAX } from "../server/fieldParsers.js";
import { exactTransferCents } from "./transferEvidence.js";
import { calidadSaldos, tarjetasPorConciliar } from "./trazaCuentas.js";
const DAY = 86400000;
const dateKey = (time) => new Date(time).toISOString().slice(0, 10);
const moneyValue = (raw, { nonnegative = false, single = false } = {}) => {
  const amount = exactTransferCents(raw);
  if (amount == null || (nonnegative && amount < 0) || (single && Math.abs(amount) > AMOUNT_MAX * 100)) return null;
  return amount / 100;
};
const countValue = raw => Number.isSafeInteger(raw) && raw >= 0 ? raw : null;
const rawReserve = state => Object.hasOwn(state?.settings || {}, "emergencyFund")
  ? state.settings.emergencyFund : state?.kpis?.emergencyFund;
export const reserveValue = state => state?.kpis?.emergencyFundProvisional===true ? null : moneyValue(rawReserve(state),{nonnegative:true,single:true});
export const reserveInvalid = state => state?.kpis?.emergencyFundProvisional===true || (rawReserve(state) != null && rawReserve(state) !== "" && reserveValue(state) == null);
const cents = (n) => exactTransferCents(n);

/**
 * Four fully elapsed Friday–Thursday periods; independent of activeMonth and timezone.
 *
 * Cobro quincenal (AUD-025, decisión de Axcel del 30 de diciembre): cada
 * cheque se reparte en sus dos semanas. Si en las cinco semanas cerradas
 * (las cuatro y la anterior) los ingresos caen en semanas alternas, sin dos
 * seguidas con ingreso ni dos seguidas sin él, la mitad de cada cheque pasa a
 * la semana siguiente y esa semana cuenta con ingreso (`cheque: "quincena"`).
 * Quien cobra cada semana, o salta un cheque, no cambia.
 */
export function closedWeeks(state) {
  if (!validDate(state?.today)) return [];
  const today = Date.parse(state.today + "T00:00:00Z");
  const friday = today - ((new Date(today).getUTCDay() + 2) % 7) * DAY;
  // Index 0 is the week before the four shown: its paycheck covers week 1.
  const periods = Array.from({ length: 5 }, (_, i) => ({
    start: dateKey(friday - (5 - i) * 7 * DAY),
    end: dateKey(friday - ((4 - i) * 7 + 1) * DAY),
    income: 0, out: 0, spent: 0, hasIncome: false, count: 0, unverified: 0,
  }));
  const weeks = periods;
  for (const month of state.ledger || []) {
    for (const txn of month.transactions || []) {
      if (!validDate(txn.date) || isTransfer(txn) || !FLOW_SECTIONS.has(txn.section)) continue;
      const week = weeks.find((w) => txn.date >= w.start && txn.date <= w.end);
      if (!week) continue;
      const amount = cents(txn.amount);
      // The ledger stores nonnegative numeric dollars. Do not turn missing,
      // legacy negative, sub-cent or ambiguous amounts into evidence.
      const income = txn.section === "ingreso";
      if (amount == null || amount < 0 || amount > AMOUNT_MAX * 100 ||
          !Number.isSafeInteger((income ? week.income : week.out) + amount)) {
        week.unverified += 1;
        continue;
      }
      if (income) {
        week.income += amount;
        week.hasIncome ||= amount > 0;
      } else {
        week.out += amount;
        if (txn.section !== "ahorro") week.spent += amount;
      }
      week.count += 1;
    }
  }
  splitBiweekly(periods);
  return periods.slice(1).map(w => ({ ...w, income: w.income / 100, out: w.out / 100,
    spent: w.spent / 100, flow: (w.income - w.out) / 100 }));
}

/** Mutates cents in place: half of each alternate-week paycheck covers the next week. */
function splitBiweekly(periods) {
  const paid = periods.map(w => w.hasIncome && w.unverified === 0);
  if (periods.some(w => w.unverified > 0) || paid.filter(Boolean).length < 2) return;
  for (let i = 1; i < paid.length; i += 1) if (paid[i] === paid[i - 1]) return;
  for (let i = periods.length - 1; i >= 0; i -= 1) {
    if (!paid[i]) continue;
    const half = Math.floor(periods[i].income / 2);
    periods[i].income -= half;
    periods[i].cheque = "propio";
    const next = periods[i + 1];
    if (next) Object.assign(next, { income: next.income + half, hasIncome: true, cheque: "quincena" });
  }
}

const criterion = (label, result, detail, href) => ({ label, result, detail, href });
const check = (known, pass) => known ? (pass ? "ok" : "pending") : "unknown";
const fmt = (n) => n == null ? "Sin datos" : Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(n);
const number = (n) => n == null ? "Sin datos" : n.toFixed(1);
export function financialStages(state, cash = null) {
  const weeks = closedWeeks(state);
  const recorded = weeks.filter(w => w.hasIncome).length;
  const unverified = weeks.reduce((sum, w) => sum + w.unverified, 0);
  const positive = weeks.filter(w => w.hasIncome && w.unverified === 0 && w.flow >= 0).length;
  // PF-AUDIT-053: el déficit se mide en las cuatro semanas juntas. Con cobro
  // semanal, la semana de la renta sale negativa aunque el mes deje sobrante.
  const surplusCents = weeks.reduce((sum, w) => sum + Math.round(w.flow * 100), 0);
  const spendingCents = weeks.reduce((sum, w) => sum + Math.round(w.spent * 100), 0);
  const weeklySpend = recorded === 4 && unverified === 0 && Number.isSafeInteger(spendingCents) && spendingCents > 0 ? spendingCents / 400 : null;
  const amountNote = unverified === 1 ? "1 movimiento con importe por revisar" : unverified + " movimientos con importe por revisar";
  const reserve = reserveValue(state);
  // En centavos enteros (AUD-024): 13 semanas exactas son 13, no 12.9999.
  const reserveCents = weeklySpend != null && reserve != null ? Math.round(reserve * 100) : null;
  const reserveWeeks = reserveCents != null ? reserveCents * 4 / spendingCents : null;
  const covers = (n) => reserveCents != null && reserveCents * 4 >= n * spendingCents;
  // Se muestra truncado a una décima: nunca «13.0» si todavía falta.
  const weeksShown = reserveCents != null ? Math.floor(reserveCents * 40 / spendingCents) / 10 : null;
  const debts = state.debts || {};
  const rows = debts.rows || [];
  // A blank or malformed balance is not evidence of being debt free.
  // Lo que se debe tras los pagos ya anotados, como Pasivos (PF-AUDIT-122).
  const balances = rows.map(d => moneyValue(d?.owedAfterPayments != null && d?.currentBalance != null ? d.owedAfterPayments : d?.currentBalance,{single:true}));
  const debtCents = balances.reduce((sum, amount) => sum + Math.round(Math.max(0, amount ?? 0) * 100), 0);
  const debtKnown = rows.length > 0 && balances.every(amount => amount != null) && Number.isSafeInteger(debtCents);
  const incomplete = rows.filter((d,i) => d?.incomplete && balances[i] !== 0).length;
  const cardsComplete = tarjetasPorConciliar(state).length === 0;
  const debtComplete = debtKnown && incomplete === 0 && cardsComplete;
  const total = debtKnown ? debtCents / 100 : null;
  const overdue = countValue(debts.overdueCount);
  const collections = countValue(debts.collections?.count);
  const plan = moneyValue(state.budgetTotal,{nonnegative:true});
  const due7 = moneyValue(state.upcoming?.sum7,{nonnegative:true});
  const cashRows = Array.isArray(state.accounts?.rows) ? state.accounts.rows.filter(a => ["banco", "efectivo"].includes(a?.kind)) : [];
  const quality = calidadSaldos(state);
  const cashIncomplete = cashRows.some(a => moneyValue(a.openingBalance,{single:true}) == null
    || moneyValue(Object.hasOwn(a,"balanceToday") ? a.balanceToday : a.balance) == null || quality.get(a.id)?.length)
    || new Set(cashRows.map(a => a.id)).size !== cashRows.length || (countValue(state.accounts?.withoutAccount) ?? 0) > 0;
  cash = moneyValue(cash);
  const cashKnown = cash != null && !cashIncomplete;
  const upcomingRows = state.upcoming?.horizonRows ?? state.upcoming?.rows ?? [];
  const dueIncomplete = !Array.isArray(upcomingRows) || upcomingRows.some(row => {
    if (!row || row.status === "Pagado ✓") return false;
    if (!Number.isSafeInteger(row.days)) return true;
    if (row.days > 7) return false;
    const remaining = Object.hasOwn(row,"remaining") ? row.remaining : row.amount;
    return (row.date != null && !validDate(row.date))
      || moneyValue(row.amount,{nonnegative:true,single:true}) == null
      || moneyValue(remaining,{nonnegative:true,single:true}) == null;
  });
  const dueKnown = due7 != null && !dueIncomplete;
  const net = moneyValue(Object.hasOwn(state.balance || {}, "netWorthToday") ? state.balance.netWorthToday : state.balance?.netWorth);
  const invested = moneyValue(state.investments?.totalValue,{nonnegative:true});
  const investmentRows = state.investments?.rows || [];
  const investmentsComplete = investmentRows.every(row => moneyValue(row?.currentValue,{nonnegative:true,single:true}) != null);
  const savingsComplete = (state.savings?.rows || []).every(row => moneyValue(row?.balance,{single:true}) != null);
  const capitalComplete = investmentsComplete && savingsComplete;
  const stageDefinitions = [
    {
      name: "Emergencia", description: "Ordenar obligaciones y proteger el próximo cheque.",
      action: "Revisar pagos y saldo antes del viernes.", href: "#/cheque",
      criteria: [
        criterion("Inventario de pasivos completo", check(debtKnown, debtComplete), !cardsComplete ? "Tarjetas por conciliar con Pasivos" : debtKnown ? (incomplete === 1 ? "1 deuda incompleta" : incomplete + " deudas incompletas") : "Anota el saldo de cada deuda, o deja en $0 las que ya pagaste", "#/deudas"),
        criterion("Presupuesto registrado", check(plan != null && plan > 0, true), fmt(plan), "#/presupuesto"),
        criterion("Sin atrasos registrados", check(debtComplete && overdue != null && !debts.previousCycleUnconfirmedCount, overdue === 0), debts.previousCycleUnconfirmedCount ? "Ciclos anteriores por confirmar en Pasivos" : !debtComplete ? "Completa el inventario para confirmar los atrasos" : overdue == null ? "Sin datos" : overdue === 1 ? "1 atraso" : overdue + " atrasos", "#/deudas"),
        criterion("Saldo para vencimientos de 7 días", check(cashKnown && dueKnown && debtComplete, cash >= due7 && cash >= 0), cashIncomplete ? "Confirma los saldos y concilia movimientos, importes o fechas pendientes" : cash == null ? "Anota tu saldo en Cuentas" : !debtComplete || !dueKnown ? "Vencimientos sin confirmar · revisa pasivos y pagos fijos" : "Tienes " + fmt(cash) + " · vencen " + fmt(due7), "#/cheque"),
      ],
    },
    {
      name: "Estabilidad", description: "Conseguir margen semanal y un primer colchón.",
      action: "Conciliar cada viernes y registrar el fondo.", href: "#/mes",
      criteria: [
        criterion("4 semanas completas con ingreso registrado", check(weeks.length === 4 && (recorded === 4 || unverified === 0), recorded === 4), recorded + " / 4" + (unverified && recorded < 4 ? " · " + amountNote : ""), "#/mes"),
        criterion("4 semanas sin déficit registrado", check(recorded === 4 && unverified === 0, surplusCents >= 0), recorded === 4 && unverified === 0 ? (surplusCents >= 0 ? "Sobrante 4 semanas: " : "Déficit 4 semanas: ") + fmt(Math.abs(surplusCents) / 100) : positive + " / 4" + (unverified ? " · " + amountNote : ""), "#/mes"),
        criterion("Fondo equivalente a 1 semana de gasto", check(reserveWeeks != null, covers(1)), unverified ? amountNote : reserveInvalid(state) ? "Importe del fondo por confirmar" : number(weeksShown) + (reserveWeeks == null ? "" : " / 1 semanas"), unverified ? "#/mes" : EMERGENCY_FUND_HREF),
      ],
    },
    {
      name: "Liberación de deuda", description: "Reducir el principal y cerrar obligaciones.",
      action: "Comparar estrategias y actualizar saldos después de cada pago.", href: "#/simulador",
      criteria: [
        criterion("Sin saldo de deuda registrado", check(debtComplete && cardsComplete, total === 0), cardsComplete ? fmt(total) : "Tarjetas por conciliar con Pasivos", "#/deudas"),
        criterion("Sin cuentas en colección registradas", check(debtComplete && collections != null, collections === 0), collections == null ? "Sin datos" : collections === 1 ? "1 cuenta" : collections + " cuentas", "#/deudas"),
      ],
    },
    {
      name: "Protección", description: "Construir una reserva antes de depender del capital de riesgo.",
      action: "Separar y verificar el fondo de emergencia.", href: EMERGENCY_FUND_HREF,
      criteria: [
        criterion("Fondo equivalente a 13 semanas de gasto", check(reserveWeeks != null, covers(13)), reserveInvalid(state) ? "Importe del fondo por confirmar" : number(weeksShown) + (reserveWeeks == null ? "" : " / 13 semanas"), EMERGENCY_FUND_HREF),
      ],
    },
    {
      name: "Crecimiento", description: "Acumular patrimonio y capital de largo plazo.",
      action: "Revisar patrimonio y objetivos de capital.", href: "#/equity",
      criteria: [
        criterion("Patrimonio neto positivo", check(debtComplete && cashKnown && capitalComplete && cardsComplete && net != null, net > 0), !cardsComplete ? "Patrimonio provisional: tarjetas por conciliar" : capitalComplete ? fmt(net) : "Patrimonio provisional: confirma valoraciones y ahorros", "#/balance"),
        criterion("Capital invertido registrado", check(investmentsComplete && invested != null && investmentRows.length > 0, invested > 0), investmentsComplete ? fmt(invested) : "Valor de inversiones por confirmar", "#/equity"),
      ],
    },
  ];
  const first = stageDefinitions.findIndex(s => s.criteria.some(c => c.result !== "ok"));
  const stages = stageDefinitions.map((s, index) => ({
    ...s, status: first === -1 || index < first ? "complete" : index === first ? "current" : "locked",
    done: s.criteria.filter(c => c.result === "ok").length,
  }));
  return { stages, current: first < 0 ? null : stages[first], complete: stages.filter(s => s.status === "complete").length,
    weeks, recorded, positive, surplus: surplusCents / 100, unverified, weeklySpend, spendingCents: weeklySpend != null ? spendingCents : null, reserve, reserveWeeks, total };
}
