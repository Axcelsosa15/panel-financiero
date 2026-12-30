// Read-only helpers for Movimientos (Detalle) and its Conciliación block.
const num = v => Number(v) || 0;
const round = n => Math.round(n * 100) / 100;

export const REVIEW_LABELS = { duplicados: "Pares similares", "sin-cuenta": "Sin cuenta", "sin-fecha": "Sin fecha" };

export function reviewGroups(state, findDuplicates) {
  const rows = (state.ledger || []).flatMap(m => (m.transactions || []).map(t => ({ ...t, monthId: m.month.id, monthLabel: m.month.label, monthYear: m.month.year, monthNum: m.month.month })));
  const isTransfer = t => t.section === "transferencia" || t.transferGroupId != null;
  return [
    ["duplicados", REVIEW_LABELS.duplicados, findDuplicates(rows)],
    ["sin-cuenta", REVIEW_LABELS["sin-cuenta"], rows.filter(t => t.amount != null && t.accountId == null && !isTransfer(t)).map(t => [t])],
    ["sin-fecha", REVIEW_LABELS["sin-fecha"], rows.filter(t => t.amount != null && !t.date).map(t => [t])],
  ];
}

export const pendingCount = groups => groups.reduce((sum, g) => sum + g[2].length, 0);

const KEYS = ["ingreso", "fijo", "variable", "ahorro", "deuda", "flow"];
export function trendTotals(rows) {
  const withData = (rows || []).filter(r => r.hasData);
  const total = Object.fromEntries(KEYS.map(k => [k, round(withData.reduce((s, r) => s + num(r[k]), 0))]));
  const months = withData.length;
  const average = Object.fromEntries(KEYS.map(k => [k, months ? round(total[k] / months) : 0]));
  return { total, average, months, negative: withData.filter(r => num(r.flow) < 0).length };
}

/**
 * Promedio de Movimientos con el mismo criterio que Anual (AUD-018): solo
 * meses cerrados y sin movimientos por confirmar, sin el mes en curso. Los
 * meses «con flujo negativo» se cuentan también solo entre los cerrados.
 * @param {any} annual `state.annual`
 * @param {string} today AAAA-MM-DD
 */
export function promedioCerrado(annual, today) {
  const avg = annual?.average || {};
  const [y, m] = String(today || "").split("-").map(Number);
  const current = Number.isInteger(y) && Number.isInteger(m) ? y * 12 + m : null;
  const closed = (annual?.rows || []).filter((row) => current != null && row?.month && row.month.year * 12 + row.month.month < current
    && row.hasData && !(row.evidencePending > 0));
  return {
    months: Number(avg.closed) === Number(avg.months) ? num(avg.months) : 0,
    provisional: Boolean(avg.provisional),
    average: Object.fromEntries(KEYS.map((k) => [k, round(num(avg[k]))])),
    negative: closed.filter((row) => num(row.flow) < 0).length,
  };
}

// Tendencia compacta: los meses sin datos se pliegan tras un botón. En el
// teléfono cada mes vacío era una tarjeta completa de $0 (~340px) y 11 meses
// futuros enterraban el resto de Movimientos (Conciliación a ~5.700px).
// El mes actual y los meses con datos se ven siempre.
export function partirTendencia(rows, activeLabel, mostrarVacios = false) {
  const all = rows || [];
  const visibles = all.filter(r => mostrarVacios || r.hasData || r.label === activeLabel);
  if (!visibles.length) return { visibles: all, ocultos: 0 };
  return { visibles, ocultos: all.length - visibles.length };
}

// Movimientos sin nada que mostrar: ni un mes con datos, ni deuda, ni
// presupuesto. Ahí los paneles son 2.981px de $0 sin explicación (medido a
// 390px); se reemplazan por una tarjeta vacía con la siguiente acción. Con
// cualquier dato (movimiento de otro mes, deuda, límite) vuelve todo.
export function esMovimientosVacio(dash, kpis, trendMonths) {
  const d = dash || {};
  return !trendMonths && !num(d.income) && !num(d.fixed) && !num(d.variable)
    && !num(d.savings) && !num(d.totalBalance) && !num(kpis?.budgetLeft);
}

export function payoffLabel(debts, paymentThisMonth) {
  const rows = debts || [];
  const knownPeriod = m => typeof m === "number" && Number.isFinite(m) && m >= 0;
  // A date for the whole portfolio cannot be inferred from just the known
  // subset. A named balance not confirmed, or an outstanding debt without a
  // finite payoff period, makes the aggregate provisional.
  if (rows.some(d => d.name && (
    d.currentBalance == null || d.currentBalance === "" || !Number.isFinite(Number(d.currentBalance)) ||
    (Number(d.currentBalance) > 0 && !knownPeriod(d.monthsToPayoff))
  ))) return "Por confirmar";
  const months = rows.map(d => d.monthsToPayoff).filter(knownPeriod);
  if (months.length) return Math.max(...months);
  return paymentThisMonth ? "Nunca" : "Sin pagos";
}

// First and last day of a 1-based month, as ISO dates, so a new date stays in its month.
export function monthRange(year, month) {
  const y = Number(year), m = Number(month);
  if (!y || !m) return { min: undefined, max: undefined };
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const pad = n => String(n).padStart(2, "0");
  return { min: `${y}-${pad(m)}-01`, max: `${y}-${pad(m)}-${pad(last)}` };
}
