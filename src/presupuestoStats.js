/**
 * Presupuesto: cálculos puros para la página (sin React), para poder probarlos.
 */

const EXPENSE_GROUPS = ["fijo", "variable", "ahorro", "deuda"];

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function blank(value) {
  return value == null || value === "";
}

/** Totales de una tabla de líneas: plan, real, diferencia y cuántas no tienen monto. */
export function linesTotals(lines) {
  const list = Array.isArray(lines) ? lines : [];
  const plan = list.reduce((sum, line) => sum + num(line.monthlyAmount), 0);
  const spent = list.reduce((sum, line) => sum + num(line.spent), 0);
  return {
    count: list.length,
    plan,
    spent,
    difference: plan - spent,
    used: plan > 0 ? spent / plan : null,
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
    if (lines.length) out.push({ week, count: lines.length, plan: lines.reduce((s, l) => s + num(l.monthlyAmount), 0) });
  }
  return out;
}

/** La línea de gasto que más se pasó del plan en el periodo, o null. */
export function biggestOverrun(groups) {
  let worst = null;
  for (const group of EXPENSE_GROUPS) {
    for (const line of groups?.[group]?.lines || []) {
      if (line.difference == null || line.difference >= 0) continue;
      const over = -line.difference;
      if (!worst || over > worst.over) worst = { id: line.id, name: line.name, group, over };
    }
  }
  return worst;
}

/** "over" si la semana gastó más de lo planeado, "ok" si va dentro, null si no tiene plan. */
export function weekStatus(meta) {
  if (!meta || !(num(meta.amount) > 0)) return null;
  return num(meta.spent) > num(meta.amount) ? "over" : "ok";
}
