/**
 * Presupuesto: cálculos puros para la página (sin React), para poder probarlos.
 */

import { money } from "./format.js";
import { sumCents as sumRegistro } from "../server/financePrimitives.js";
import { exactTransferCents, transferEvidenceLookups, transferIdentityKey } from "./transferEvidence.js";
import { validDate } from "./financialMap.js";
import { isTransfer } from "../server/ledgerRules.js";

const EXPENSE_GROUPS = ["fijo", "variable", "ahorro", "deuda"];

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** Suma exacta en centavos: 0.1 + 0.2 da 0.30000000000000004 en JavaScript. */
function sumCents(list, key) {
  return sumRegistro(list, item => item[key]);
}

function blank(value) {
  return value == null || value === "";
}

export function budgetNameUncertain(line) {
  return typeof line?.name !== "string" || !line.name.trim();
}
export function budgetLineDisplay(line) {
  return budgetNameUncertain(line) ? "Categoría por identificar" : line.name;
}
export function planPorConfirmar(line) {
  const amount = line?.monthlyAmount;
  return !blank(amount) && (exactTransferCents(amount) == null || amount < 0);
}

/** A budget line can have exact cents but still have an unsafe edit target.
 * Numeric aliases are grouped for uncertainty only, never for reassignment. */
export function budgetLineEvidence(state) {
  const counts=new Map();
  for(const line of Object.values(state?.budget||{}).flatMap(group=>group?.lines||[])){
    const key=transferIdentityKey(line?.id);counts.set(key,(counts.get(key)||0)+1);
  }
  return line=>!Number.isSafeInteger(line?.id)||line.id<=0||counts.get(transferIdentityKey(line.id))!==1;
}

export function planesPorConfirmar(state, week = null) {
  const ambiguous=budgetLineEvidence(state);
  return Object.values(state?.budget || {}).flatMap(group => group?.lines || [])
    .filter(line => (week == null || Number(line.week) === week) && (planPorConfirmar(line)||ambiguous(line)||budgetNameUncertain(line))).length;
}

/** Known cents are retained; a meaningful row without exact cents
 * cannot establish that the plan was met. Use the same month and stored
 * week as the budget allocation, not a guessed transaction date. */
export function movimientosPorConfirmar(state, week = null) {
  const ledger = state?.ledger?.find(row => row.month.id === state.activeMonth?.id);
  const {duplicateTxn}=transferEvidenceLookups([], (state?.ledger||[]).flatMap(row=>row.transactions||[]));
  return (ledger?.transactions || []).filter(txn =>
    !isTransfer(txn) && (txn.section === "ingreso" || EXPENSE_GROUPS.includes(txn.section))
    && (week == null || Number(txn.week) === week)
    && (txn.name || txn.notes || !blank(txn.amount))
    && (exactTransferCents(txn.amount) == null || txn.amount < 0 || !validDate(txn.date) || duplicateTxn(txn)));
}

/** An unconfirmed named record can be allocated to a line of the same
 * name in another expense group; never certify that line by inference. */
export function lineaRealPorConfirmar(line, rows) {
  return Boolean(line?.name && rows.some(txn => txn.name === line.name
    && (txn.section === "ingreso") === (line.group === "ingreso")
    && (blank(line.week) || Number(line.week) === Number(txn.week))));
}

/**
 * Aviso de lo gastado que ninguna línea cubre, o null. Nombra hasta tres
 * categorías; el total ya está dentro de «Gastado».
 */
export function unplannedNote(unplanned) {
  if (!(num(unplanned?.total) > 0)) return null;
  const rows = unplanned.rows || [];
  const names = rows.slice(0, 3).map((row) => `${row.name || "Sin categoría"} (${money(row.amount)})`);
  if (rows.length > 3) names.push(`y ${rows.length - 3} más`);
  return `Gastaste ${money(unplanned.total)} sin línea en el presupuesto: ${names.join(", ")}. Ya cuenta en el total.`;
}

/**
 * Línea de otro grupo de gasto con el mismo nombre, o null. El gasto se cuenta
 * una vez, pero el plan suma las dos.
 */
export function sameNameElsewhere(lines, { name, group, excludeId } = {}) {
  const target = String(name || "").trim();
  if (!target || !EXPENSE_GROUPS.includes(group)) return null;
  return (lines || []).find((line) => line.id !== excludeId && line.group !== group
    && EXPENSE_GROUPS.includes(line.group) && (line.name || "") === target) || null;
}

/** Totales de una tabla de líneas: plan, real, diferencia y cuántas no tienen monto. */
export function linesTotals(lines) {
  const list = Array.isArray(lines) ? lines : [];
  const plan = sumCents(list, "monthlyAmount");
  const spent = sumCents(list, "spent");
  const provisional = list.filter(planPorConfirmar).length;
  return {
    count: list.length,
    plan,
    spent,
    difference: Math.round((plan - spent) * 100) / 100,
    used: plan > 0 && !provisional ? spent / plan : null,
    ...(provisional ? { provisional } : {}),
    withoutPlan: list.filter((line) => blank(line.monthlyAmount) || num(line.monthlyAmount) === 0).length,
  };
}

/** Gastos fijos sin día de pago: no salen en Próximos. */
export function missingDueDay(lines) {
  return (Array.isArray(lines) ? lines : []).filter((line) => blank(line.dueDay) || num(line.dueDay) <= 0);
}

/**
 * En la vista de Mes solo se ven las líneas sin semana. Esto cuenta, por
 * semana, las líneas de un grupo que viven en una semana concreta.
 */
export function weeklyLinesOf(groupLines) {
  const out = [];
  for (const week of [1, 2, 3, 4]) {
    const lines = (groupLines || []).filter((line) => Number(line.week) === week);
    if (lines.length) {
      const provisional = lines.filter(planPorConfirmar).length;
      out.push({ week, count: lines.length, plan: sumCents(lines, "monthlyAmount"), ...(provisional ? { provisional } : {}) });
    }
  }
  return out;
}

/** La línea de gasto que más se pasó del plan en el periodo, o null. */
export function biggestOverrun(groups) {
  let worst = null;
  for (const group of EXPENSE_GROUPS) {
    for (const line of groups?.[group]?.lines || []) {
      if (planPorConfirmar(line) || line.difference == null || line.difference >= 0) continue;
      const over = -line.difference;
      if (!worst || over > worst.over) {
        const week = Number(line.week);
        worst = { id: line.id, name: line.name, group, over, ...([1, 2, 3, 4].includes(week) ? { week } : {}) };
      }
    }
  }
  return worst;
}

/** Por qué el ingreso planeado no cubre el gasto planeado, o null si lo cubre. */
export function planShortNote(income, spend) {
  if (num(income) === 0) return num(spend) > 0 ? `Planea tu ingreso: el plan gasta ${money(spend)}` : null;
  const gap = num(income) - num(spend);
  return gap < 0 ? `El plan gasta ${money(-gap)} más de lo que entra` : null;
}

/** "over" si la semana gastó más de lo planeado, "ok" si va dentro, null si no tiene plan. */
export function weekStatus(meta, actualProvisional = false) {
  if (!meta) return null;
  if (actualProvisional || Object.values(meta.groups || {}).some(group => (group?.lines || []).some(planPorConfirmar))) return "provisional";
  if (!(num(meta.amount) > 0)) return null;
  return num(meta.spent) > num(meta.amount) ? "over" : "ok";
}

/** Ingreso real que no está reflejado en las líneas del periodo mostrado. */
export function incomeOutsidePlanNote(actual, assigned, week = null) {
  const outside = (Math.round(num(actual) * 100) - Math.round(num(assigned) * 100)) / 100;
  if (!outside) return null;
  return week == null
    ? `Ingreso sin línea de presupuesto: ${money(outside)}. Ya cuenta en Recibido.`
    : `Ingreso fuera de las líneas de semana ${week}: ${money(outside)}. Ya cuenta en Recibido.`;
}


// La semana real incluye ahorro y deuda, igual que el total de Presupuesto.
// Usamos el ledger ya calculado (sin contar transferencias), no otro filtro
// de fechas ni las líneas asignadas. El margen semanal sigue siendo del plan.
export function weeklySpendNote(state, week, assigned) {
  if (week == null) return null;
  const active = state?.ledger?.find(row => row.month.id === state.activeMonth?.id);
  const actual = active?.weeks?.find(row => row.week === week);
  if (!actual) return null;
  const cents = EXPENSE_GROUPS.reduce((total, group) => total + Math.round(num(actual[group]) * 100), 0);
  const outside = cents - Math.round(num(assigned) * 100);
  return `Gasto real semana ${week}: ${money(cents / 100)}. Fuera de sus límites: ${money(outside / 100)}.`;
}
