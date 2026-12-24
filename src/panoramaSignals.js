/**
 * Panorama hub KPIs + behavioral-finance signals.
 * Pure reads from compute() state — no store writes, no finance math changes.
 */
import { moneyWhole, pct, cuenta } from "./format.js";
import { liquidCashToday } from "./paycheck.js";
import {simulationDataQuality} from "./simuladorScenarios.js";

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
  let level = "ok";
  let status = total > 0
    ? `Quedan ${moneyWhole(left)} · ${pct(spendShare, 0)} del plan`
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

/** 7-day obligations vs liquid cash (payday pressure). */
export function paydayPressure(state) {
  const due7 = num(state.upcoming?.sum7);
  const count7 = num(state.upcoming?.count7);
  const cashRaw = liquidCashToday(state);
  const cash = cashRaw === "" ? null : num(cashRaw);
  const coverage = cash == null || cash <= 0
    ? null
    : due7 <= 0
      ? Infinity
      : cash / due7;

  let level = "ok";
  let status = count7 === 0
    ? "Nada urgente en 7 días"
    : `${cuenta(count7, "pago", "pagos")} · ${moneyWhole(due7)}`;

  if (count7 > 0 && cash == null) {
    level = "caution";
    status = `${count7} en 7d · sin saldo líquido registrado`;
  } else if (count7 > 0 && cash != null && due7 > cash) {
    level = "warn";
    status = `Faltan ${moneyWhole(due7 - cash)} hasta cubrir 7d`;
  } else if (count7 > 0 && cash != null && due7 > cash * 0.7) {
    level = "caution";
    status = `7d usa ${pct(due7 / cash, 0)} del líquido`;
  } else if (count7 > 0 && cash != null) {
    status = `7d cubiertos · sobra ${moneyWhole(cash - due7)}`;
  }

  return {
    id: "payday",
    label: "Hasta cobro",
    value: count7 === 0 ? "—" : moneyWhole(due7, true),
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
  const progress = original > 0 ? clamp01(paidDown / original) : balance <= 0 ? 1 : null;
  const highest = debts.highest;
  const paidThisMonth = num(debts.paymentThisMonth);

  let level = "ok";
  let status = balance <= 0
    ? "Sin saldo de deuda"
    : progress == null
      ? `Saldo ${moneyWhole(balance)} · sin original`
      : `Bajó ${pct(progress, 0)} del original`;

  if (highest?.name && typeof highest.months === "string" && highest.months.includes("no cubre")) {
    level = "warn";
    status = `${highest.name} · pago no cubre interés`;
  } else if (highest?.name && paidThisMonth <= 0 && balance > 0) {
    level = "caution";
    status = `Foco ${highest.name} · sin pago este mes`;
  } else if (highest?.name && balance > 0) {
    status = progress == null
      ? `Foco ${highest.name} · APR ${pct(highest.apr, 1)}`
      : `${pct(progress, 0)} liquidado · foco ${highest.name}`;
  }

  return {
    id: "avalanche",
    label: "Avalancha",
    value: progress == null ? moneyWhole(balance) : pct(progress, 0),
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
    href: "#/detalle",
  };
}

/** Habit streak or overspend alert from annual + budget lines. */
export function habitSignal(state) {
  const overBudget = ["fijo", "variable"]
    .flatMap((key) => state.budget?.[key]?.lines || [])
    .filter((line) => line.status === "⚠ Te pasaste");
  const streak = positiveFlowStreak(state.annual?.rows);
  const negative = num(state.annual?.negative);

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
    level: "ok",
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
  // Si todavía queda dinero, ir adelantado al ritmo no sale en rojo y se
  // dice por qué; el rojo queda para cuando ya te pasaste.
  const planRapido = plan.left >= 0 && plan.spendShare > 0 && (plan.level === "warn" || plan.level === "caution");

  return [
    {
      id: "flow",
      label: "Flujo neto",
      value: moneyWhole(dash.flow, true),
      meta: num(dash.flow) >= 0 ? "Sobra" : "Falta",
      level: num(dash.flow) >= 0 ? "ok" : "warn",
    },
    {
      id: "plan",
      label: "Vs plan",
      value: plan.value,
      meta: planRapido
        ? `Queda, pero vas rápido: ${pct(plan.spendShare, 0)} gastado, ${pct(plan.timeShare, 0)} del mes`
        : plan.meta,
      level: planRapido ? "caution" : plan.level,
    },
    {
      id: "libre",
      label: provisional?"Plazo provisional":"Libre estimado",
      value: dash.freeLabel || "—",
      meta: `Deuda registrada ${moneyWhole(dash.totalBalance)}`,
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
      rank: signal.level === "warn" ? 0 : signal.level === "caution" ? 1 : 2,
      order: index,
    }))
    .sort((a, b) => a.rank - b.rank || a.order - b.order);

  // Keep composition sparse: at most 4 insight rows on the hub.
  return ranked.slice(0, 4).map(({ rank, order, ...signal }) => signal);
}

export function signalTone(level) {
  if (level === "warn") return "traffic-warn";
  if (level === "caution") return "traffic-warning";
  return "traffic-ok";
}

export function opsTone(level) {
  if (level === "warn") return "ops-warn";
  if (level === "caution") return "ops-caution";
  if (level === "ok") return "ops-good";
  return "";
}
