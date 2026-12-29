// Explain the existing budget total without changing its allocation or
// treating a future/undated booking as spent cash.
import { assignToBudget } from "../server/finance.js";
import { centsOf, num, isBlank } from "../server/financePrimitives.js";
import { isTransfer } from "../server/ledgerRules.js";
import { validDate } from "./financialMap.js";
import { money } from "./format.js";

const GROUPS = ["fijo", "variable", "ahorro", "deuda"];
export function budgetTiming(state, week = null) {
  if (!state?.activeMonth || !validDate(state.today)) return null;
  const ledger = (state.ledger || []).find(row => row.month.id === state.activeMonth.id);
  const parts = [[], [], []];
  for (const row of ledger?.transactions || []) {
    if (isTransfer(row) || !GROUPS.includes(row.section) || isBlank(row.amount)) continue;
    const kind = !validDate(row.date) ? 2 : row.date > state.today ? 1 : 0;
    parts[kind].push(row);
  }
  if (!parts[1].length && !parts[2].length) return null;
  const lines = GROUPS.flatMap(group => state.budget?.[group]?.lines || []);
  const weekly = lines.filter(line => line.week === week);
  const totals = parts.map(rows => {
    if (week == null) return rows.reduce((sum, row) => sum + centsOf(num(row.amount)), 0);
    const { spentByLine } = assignToBudget(lines, rows);
    return weekly.reduce((sum, line) => sum + (spentByLine.get(line.id) || 0), 0);
  });
  const registered = week == null ? state.budgetSpent : (state.budgetWeeks || []).find(row => row.week === week)?.spent;
  if (!totals.every(Number.isSafeInteger) || !Number.isSafeInteger(centsOf(registered)) ||
      totals.reduce((a, b) => a + b, 0) !== centsOf(registered)) return { consistent: false };
  if (!totals[1] && !totals[2]) return null;
  return { consistent: true, dated: totals[0] / 100, future: totals[1] / 100, undated: totals[2] / 100 };
}

export function budgetTimingNote(timing) {
  if (!timing) return null;
  if (!timing.consistent) return "Desglose por fecha por confirmar; el margen registrado no cambia.";
  return `Fechado hasta hoy ${money(timing.dated)} · fecha futura ${money(timing.future)} · sin fecha válida ${money(timing.undated)}. Importes del margen registrado, no saldo bancario.`;
}
