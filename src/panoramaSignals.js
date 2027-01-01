/**
 * Panorama hub KPIs + behavioral-finance signals.
 * Pure reads from compute() state — no store writes, no finance math changes.
 */
import { money, moneyWhole, pct, cuenta } from "./format.js";
import { EMERGENCY_FUND_HREF } from "./emergencyFundRoute.js";
import { actualMonth, payAmbiguous } from "./debtPaymentDisplay.js";
import { liquidCashToday } from "./paycheck.js";
import {simulationDataQuality} from "./simuladorScenarios.js";
import { budgetLineEvidence, budgetNameUncertain, planPorConfirmar, movimientosPorConfirmar } from "./presupuestoStats.js";
import { validDate } from "./financialMap.js";
import { isTransfer } from "../server/ledgerRules.js";
import { AMOUNT_MAX } from "../server/fieldParsers.js";
import { flujoDelMes } from "./simple/flujoDinero.js";

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function clamp01(value) {
  if (value == null || Number.isNaN(value)) return null;
  return Math.max(0, Math.min(1, value));
}

/** Positive-flow streak ending at the latest month with data (annual plan rows). */
export function positiveFlowStreak(annualRows) {
  const rows = (annualRows || []).filter((row) => row?.hasData);
  let streak = 0;
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    if (num(rows[i].flow) > 0) streak += 1;
    else break;
  }
  return streak;
}

const PACE_EXPENSES=new Set(["fijo","variable","ahorro","deuda"]);
/** Same budget entry evidence as the editable budget, with civil-month
 * scope. The recorded arithmetic is preserved; the signal cannot certify it. */
function budgetPaceProvisional(state){
  const lines=[...PACE_EXPENSES].flatMap(group=>Array.isArray(state?.budget?.[group]?.lines)?state.budget[group].lines:[]);
  const ambiguous=budgetLineEvidence(state);
  if(lines.some(line=>planPorConfirmar(line)||budgetNameUncertain(line)||ambiguous(line)||line.monthlyAmount>AMOUNT_MAX))return true;
  const ledger=Array.isArray(state?.ledger)?state.ledger.filter(row=>row?.month):[];
  const active=state?.activeMonth;
  if(!active)return false;
  if(movimientosPorConfirmar({...state,ledger}).some(txn=>PACE_EXPENSES.has(txn.section)))return true;
  if(!Number.isInteger(active.year)||!Number.isInteger(active.month)||active.month<1||active.month>12)return true;
  const key=`${active.year}-${String(active.month).padStart(2,"0")}`;
  for(const bucket of ledger){
    // A historical mirror of a plan is not a second actual ledger.
    if(bucket?.month?.id!==active.id&&bucket?.month?.kind!=="plan")continue;
    for(const txn of Array.isArray(bucket?.transactions)?bucket.transactions:[]){
      if(!txn||isTransfer(txn)||!PACE_EXPENSES.has(txn.section)||(!txn.name&&!txn.notes&&txn.amount==null))continue;
      if(bucket.month.id===active.id && (txn.amount>AMOUNT_MAX || txn.transferLeg!=null || txn.transfer_leg!=null))return true;
      if(bucket.month.id!==active.id && bucket.month.year===active.year && bucket.month.month===active.month)return true;
      if(validDate(txn.date)&&((bucket.month.id===active.id)!==(txn.date.slice(0,7)===key)))return true;
    }
  }
  return false;
}

/** Budget pace: spent share of plan vs elapsed share of month. */
export function budgetPace(state) {
  const total = num(state.budgetTotal);
  const spent = num(state.budgetSpent);
  const k = state.kpis || {};
  const days = num(k.daysInMonth) || 1;
  const elapsed = Math.max(0, Math.min(days, num(k.elapsed)));
  const timeShare = days ? elapsed / days : 0;
  const spendShare = total > 0 ? spent / total : spent > 0 ? 1 : 0;
  const left = total - spent;
  let level = total <= 0 && spent === 0 ? "neutral" : "ok";
  let status = total > 0
    ? `Quedan ${moneyWhole(left)} · ${pct(spendShare, 0)} usado`
    : spent > 0
      ? `Gastado ${moneyWhole(spent)} · sin plan`
      : "Sin plan de gasto";

  if (total <= 0 && spent > 0) {
    level = "caution";
  } else if (total > 0 && spendShare > timeShare + 0.12) {
    level = "warn";
    status = `Adelantado al ritmo · ${pct(spendShare, 0)} gastado vs ${pct(timeShare, 0)} del mes`;
  } else if (total > 0 && spendShare > 1) {
    level = "warn";
    status = `Sobre plan · ${moneyWhole(spent - total)} de más`;
  } else if (total > 0 && spendShare > timeShare + 0.05) {
    level = "caution";
  }

  const provisional=budgetPaceProvisional(state);
  if(provisional)return {
    id:"plan",label:"Vs plan",value:"—",meta:"Presupuesto por confirmar",level:"caution",
    status:"Revisa límites, fechas, importes e identidades antes de confirmar el ritmo",
    spendShare:null,timeShare,left,provisional:true,href:"#/presupuesto",
  };
  return {
    id: "plan",
    label: "Vs plan",
    value: total > 0 ? moneyWhole(left, true) : moneyWhole(spent, true),
    meta: total > 0 ? (left >= 0 ? "Queda en plan" : "Te pasaste") : "Sin presupuesto",
    level,
    status,
    spendShare,
    timeShare,
    left,
    href: "#/presupuesto",
  };
}

/** Quality flags shared by the two balance signals; calculations stay unchanged. */
const knownNumber = (value) => value != null && value !== "" && Number.isFinite(Number(value));
export function pressureDataIncomplete(state) {
  const upcoming = state?.upcoming;
  const accounts = state?.accounts;
  return !knownNumber(upcoming?.count7) || !knownNumber(upcoming?.sum7) ||
    (!Array.isArray(upcoming?.horizonRows) && knownNumber(upcoming?.windowDays) && Number(upcoming.windowDays) < 7) ||
    num(accounts?.withoutAccount) > 0 ||
    (state?.planConfirmationConflicts || []).some(row => row.pending) ||
    (accounts?.rows || []).some(a => ["banco", "efectivo"].includes(a.kind) &&
      (!knownNumber(a.balance) || (Object.hasOwn(a, "openingBalance") && !knownNumber(a.openingBalance)))) ||
    (upcoming?.horizonRows || upcoming?.rows || []).some(row => row.status !== "Pagado ✓" &&
      (row.contractualLate || !knownNumber(row.days) || (Number(row.days) <= 7 && !knownNumber(row.remaining)))) ||
    (state?.debts?.rows || []).some(d => (d.currentBalance == null || d.currentBalance > 0) &&
      (d.currentBalance == null || !d.nextDue || !(d.minPayment > 0))) ||
    (state?.budget?.fijo?.lines || []).some(line => !line.name || !(line.monthlyAmount > 0) || (!line.nextDue && !line.plan) ||
      // Moved installments may conceal an earlier contractual due date.
      (line.plan && Number(line.dueDay) > 0 && Number(state.today?.slice(8,10)) > Number(line.dueDay) && num(line.spent) < Number(line.monthlyAmount)));
}

/** Pending outflows are not registered obligations, but make the fixed
 * seven-day view provisional. Do not double-deduct them or use the draft
 * payday from Cheque. Overdue dated plans are also pending in this horizon. */
export function pendingPressureRows(state) {
  const today = Date.parse(`${state?.today}T00:00:00Z`);
  if (!Number.isFinite(today)) return [];
  const cutoff = new Date(today + 7 * 86400000).toISOString().slice(0, 10);
  return (Array.isArray(state?.plans?.pending) ? state.plans.pending : []).filter(row => {
    if (!row || row.paid || row.paidTxnId != null || row.section === "ingreso" || typeof row.dueDate !== "string") return false;
    const due = Date.parse(`${row.dueDate}T00:00:00Z`);
    return Number.isFinite(due) && new Date(due).toISOString().slice(0, 10) === row.dueDate && row.dueDate <= cutoff;
  });
}

/** Registered obligations over a fixed 7-day horizon, not the actual payday. */
export function paydayPressure(state, { incomplete = false } = {}) {
  const due7 = num(state.upcoming?.sum7);
  const count7 = num(state.upcoming?.count7);
  const cashRaw = liquidCashToday(state);
  const cash = knownNumber(cashRaw) ? num(cashRaw) : null;
  const provisional = incomplete || pressureDataIncomplete(state) || pendingPressureRows(state).length > 0;
  const unknownDue = (state.upcoming?.horizonRows || state.upcoming?.rows || []).filter(row => row.status !== "Pagado ✓" && knownNumber(row.days) && Number(row.days) <= 7 && !knownNumber(row.remaining)).length;
  const coverage = cash == null || cash <= 0
    ? null
    : due7 <= 0
      ? Infinity
      : cash / due7;

  let level = "ok";
  let status = !knownNumber(state.upcoming?.count7) || !knownNumber(state.upcoming?.sum7)
    ? "Sin datos suficientes de pagos en 7 días"
    : count7 === 0
    ? "Sin pagos pendientes registrados en 7 días"
    : unknownDue >= count7
      ? `${cuenta(count7, "pago", "pagos")} · monto por confirmar`
      : `${cuenta(count7, "pago", "pagos")} · ${moneyWhole(due7)}${unknownDue ? " conocidos" : ""}`;

  if (cash == null) {
    level = "caution";
    status += " · Sin saldo líquido registrado";
  } else if (cash < 0 && count7 === 0) {
    level = "warn";
    status = `Saldo líquido negativo · faltan ${moneyWhole(-cash)}`;
  } else if (due7 > cash) {
    level = "warn";
    status = `Faltan ${moneyWhole(due7 - cash)} para cubrir los pagos registrados en 7 días`;
  } else if (count7 > 0 && due7 > cash * 0.7) {
    level = "caution";
    status = `Pagos registrados en 7 días usan ${pct(due7 / cash, 0)} del líquido`;
  } else if (count7 > 0 && !provisional) {
    status = `Pagos registrados en 7 días cubiertos · saldo restante ${moneyWhole(cash - due7)}`;
  }
  if (provisional) {
    if (level === "ok") level = "caution";
    status += " · Datos incompletos";
  }

  return {
    id: "payday",
    label: "Pagos registrados · 7 días",
    value: count7 === 0 || unknownDue >= count7 ? "—" : moneyWhole(due7, true),
    meta: cash == null ? "Sin líquido" : `Líquido ${moneyWhole(cash)}`,
    level,
    status,
    due7,
    cash,
    coverage,
    href: "#/cheque",
  };
}

/** Avalanche progress: paid-down share + focus debt. */
export function avalancheProgress(state) {
  const debts = state.debts || {};
  const original = num(debts.totalOriginal);
  const balance = num(debts.totalBalance);
  const paidDown = Math.max(0, original - balance);
  const rows = Array.isArray(debts.rows) ? debts.rows : [];
  const unknownBalances = rows.filter(row => !knownNumber(row.currentBalance)).length;
  const inventoryKnown = rows.length > 0 && unknownBalances === 0;
  const progress = !inventoryKnown ? null : original > 0 ? clamp01(paidDown / original) : balance <= 0 ? 1 : null;
  // El foco sigue la estrategia guardada (PF-AUDIT-038): con Avalancha es la
  // de mayor APR, como siempre; con Bola de nieve o Híbrida es el primer
  // objetivo del mismo plan que da la fecha de salida de `meta`.
  const strategy = debts.focus?.strategy || "Avalancha";
  const focus = strategy === "Avalancha" ? debts.highest : debts.focus;
  const paidThisMonth = num(actualMonth(debts));

  let level = "ok";
  let status = balance <= 0
    ? "Sin saldo de deuda"
    : progress == null
      ? `Saldo ${moneyWhole(balance)} · sin original`
      : `Bajó ${pct(progress, 0)} del original`;

  if (focus?.name && typeof focus.months === "string" && focus.months.includes("no cubre")) {
    level = "warn";
    status = `${focus.name} · pago no cubre interés`;
  } else if (focus?.name && paidThisMonth <= 0 && balance > 0) {
    level = "caution";
    status = `Foco ${focus.name} · sin pago este mes`;
  } else if (focus?.name && balance > 0) {
    status = progress == null
      ? `Foco ${focus.name} · APR ${pct(focus.apr, 1)}`
      : `${pct(progress, 0)} liquidado · foco ${focus.name}`;
  }

  if (rows.some(payAmbiguous)) {
    if (level === "ok") level = "caution";
    status = `${status} · pagos por asignar`;
  }
  if (!inventoryKnown) {
    if (level === "ok") level = "caution";
    const missing = !rows.length ? "Sin pasivos registrados" : `Saldo provisional · ${cuenta(unknownBalances, "saldo sin registrar", "saldos sin registrar")}`;
    status = level === "warn" ? `${status} · ${missing}` : missing;
  }
  return {
    id: "avalanche",
    label: strategy,
    value: !inventoryKnown ? (rows.length > unknownBalances ? moneyWhole(balance) : "—") : progress == null ? moneyWhole(balance) : pct(progress, 0),
    meta: state.dashboard?.freeLabel && state.dashboard.freeLabel!=="—" ? `${simulationDataQuality(state).provisional?"Provisional":"Estimado"} ${state.dashboard.freeLabel}` : "Meta deuda cero",
    level,
    status,
    progress,
    href: "#/deudas",
  };
}

/** Emergency / buffer health in months of average spend. */
export function bufferHealth(state) {
  const months = state.kpis?.emergencyMonths;
  const fund = state.kpis?.emergencyFund;
  let level = "ok";
  let status = "Fondo sin registrar";
  let value = "—";

  if (fund == null) {
    level = "caution";
    status = "Registra el colchón en Movimientos";
  } else if (state.kpis?.averageProvisional) {
    level = "caution";
    value = moneyWhole(fund);
    status = "Gasto medio por confirmar · revisa el historial";
  } else if (state.kpis?.averageFromCurrentMonth) {
    level = "caution";
    value = moneyWhole(fund);
    status = "Se calcula al cerrar el primer mes";
  } else if (months == null) {
    level = "caution";
    value = moneyWhole(fund);
    status = `Fondo ${moneyWhole(fund)} · sin gasto medio`;
  } else {
    value = `${Math.round(months * 10) / 10} mes`;
    if (months < 1) {
      level = "warn";
      status = `Colchón corto · ${Math.round(months * 10) / 10} mes de gasto`;
    } else if (months < 3) {
      level = "caution";
      status = `${Math.round(months * 10) / 10} mes · meta típica 3+`;
    } else {
      status = `${Math.round(months * 10) / 10} meses de gasto medio`;
    }
  }

  return {
    id: "buffer",
    label: "Colchón",
    value,
    meta: fund == null ? "Sin fondo" : moneyWhole(fund),
    level,
    status,
    months: months == null ? null : Number(months),
    href: EMERGENCY_FUND_HREF,
  };
}

/** Habit streak or overspend alert from annual + budget lines. */
export function habitSignal(state) {
  const overBudget = ["fijo", "variable"]
    .flatMap((key) => state.budget?.[key]?.lines || [])
    .filter((line) => line.status === "⚠ Te pasaste");
  const streak = Number.isInteger(state.annual?.observedStreak) ? state.annual.observedStreak : positiveFlowStreak(state.annual?.rows);
  const negative = num(state.annual?.negative);

  if (overBudget.length > 0 && budgetPaceProvisional(state)) {
    return {id:"habit",label:"Hábito",value:"—",meta:"Presupuesto por confirmar",level:"caution",
      status:"Revisa límites y movimientos antes de confirmar partidas sobre plan",streak,href:"#/presupuesto"};
  }
  if (overBudget.length > 0) {
    const first = overBudget[0].name || "partida";
    return {
      id: "habit",
      label: "Hábito",
      value: String(overBudget.length),
      meta: "Sobre plan",
      level: "warn",
      status: overBudget.length === 1
        ? `Alerta · ${first} se pasó del plan`
        : `Alerta · ${overBudget.length} partidas sobre plan`,
      streak,
      href: "#/presupuesto",
    };
  }

  if (state.annual?.average?.provisional) {
    return {id:"habit",label:"Hábito",value:"—",meta:"Historial por confirmar",level:"caution",
      status:"Revisa fechas e importes antes de certificar la racha",streak,href:"#/anual"};
  }
  if (streak >= 2) {
    return {
      id: "habit",
      label: "Hábito",
      value: `${streak} mes`,
      meta: "Flujo +",
      level: "ok",
      status: `Racha · ${streak} meses con flujo positivo`,
      streak,
      href: "#/anual",
    };
  }

  if (negative > 0) {
    return {
      id: "habit",
      label: "Hábito",
      value: String(negative),
      meta: "Meses −",
      level: "caution",
      status: `${cuenta(negative, "mes", "meses")} con flujo negativo en el plan`,
      streak,
      href: "#/anual",
    };
  }

  return {
    id: "habit",
    label: "Hábito",
    value: streak > 0 ? `${streak} mes` : "—",
    meta: streak > 0 ? "Flujo +" : "Sin racha",
    level: streak > 0 ? "ok" : "neutral",
    status: streak > 0
      ? `1 mes positivo · sigue el ritmo`
      : "Sin datos suficientes para una racha",
    streak,
    href: "#/anual",
  };
}

/**
 * Hub KPI strip cells (≤4 → ops-strip-compact). Glance numbers only.
 */
export function panoramaKpis(state) {
  const dash = state.dashboard || {};
  const plan = budgetPace(state);
  const buffer = bufferHealth(state);
  const provisional=simulationDataQuality(state).provisional;
  const evidencia = state.activeMonth && Array.isArray(state.ledger) ? flujoDelMes(state) : null;
  const flowProvisional=Boolean(evidencia?.incompleto);
  const moved = [dash.income, dash.expenses, dash.savings].some(n=>num(n)!==0) || Boolean(evidencia&&!evidencia.vacio);
  const flowAmountKnown=moved&&(!flowProvisional||evidencia.movimientos.some(m=>m.centavos!=null));
  const planKnown=!plan.provisional&&num(state.budgetTotal)>0;
  // Si todavía queda dinero, ir adelantado al ritmo no sale en rojo y se
  // dice por qué; el rojo queda para cuando ya te pasaste.
  const planRapido = !plan.provisional && plan.left >= 0 && plan.spendShare > 0 && (plan.level === "warn" || plan.level === "caution");

  return [
    {
      id: "flow",
      label: "Flujo neto",
      value: flowAmountKnown ? money(dash.flow) : "—",
      meta: flowProvisional?"Resultado registrado por confirmar":!moved ? "Sin movimientos registrados" : num(dash.flow) > 0 ? "Sobra" : num(dash.flow) < 0 ? "Falta" : "Equilibrio",
      level: flowProvisional?"caution":!moved || num(dash.flow) === 0 ? "neutral" : num(dash.flow) > 0 ? "ok" : "warn",
      provisional:flowProvisional,
    },
    {
      id: "plan",
      label: "Vs plan",
      value: planKnown?money(plan.left):!plan.provisional&&num(state.budgetSpent)>0?money(state.budgetSpent):"—",
      positiveRemaining:planKnown&&plan.left>0,
      meta: planRapido
        ? `Queda, pero vas rápido: ${pct(plan.spendShare, 0)} gastado, ${pct(plan.timeShare, 0)} del mes`
        : !plan.provisional&&!planKnown&&num(state.budgetSpent)>0 ? "Gastado · sin presupuesto" : plan.meta,
      level: planRapido ? "caution" : plan.level,
    },
    {
      id: "libre",
      label: provisional?"Plazo provisional":"Libre estimado",
      value: dash.freeLabel || "—",
      meta: `Deuda registrada ${money(dash.totalBalance)}`,
      level: provisional||!dash.freeLabel||dash.freeLabel==="—"?"caution":"ok",
      valueSm: true,
    },
    {
      id: "buffer",
      label: "Colchón",
      value: buffer.value,
      meta: buffer.meta,
      level: buffer.level,
    },
  ];
}

/**
 * Sparse behavioral insights for the hub (3–5). Highest-signal first.
 */
export function panoramaSignals(state) {
  const plan = budgetPace(state);
  const payday = paydayPressure(state);
  const avalanche = avalancheProgress(state);
  const buffer = bufferHealth(state);
  const habit = habitSignal(state);

  const ranked = [plan, payday, avalanche, buffer, habit]
    .map((signal, index) => ({
      ...signal,
      rank: signal.level === "warn" ? 0 : signal.level === "caution" ? 1 : signal.level === "ok" ? 2 : 3,
      order: index,
    }))
    .sort((a, b) => a.rank - b.rank || a.order - b.order);

  // Keep composition sparse: at most 4 insight rows on the hub.
  return ranked.slice(0, 4).map(({ rank, order, ...signal }) => signal);
}

export function signalTone(level) {
  if (level === "warn") return "traffic-warn";
  if (level === "caution") return "traffic-warning";
  return level === "ok" ? "traffic-ok" : "";
}

export function opsTone(level) {
  if (level === "warn") return "ops-warn";
  if (level === "caution") return "ops-caution";
  if (level === "ok") return "ops-good";
  return "";
}
