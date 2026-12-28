import { validDate, shiftDay } from "./financialMap.js";
import { asDate, weekOf } from "../server/financePrimitives.js";

/** Navegar por fecha civil conserva el mes elegido cuando coincide, y solo
 * cambia al mes real ya registrado. Nunca crea un mes ni toca el ledger. */
function ledgerMonthForDay(months, current, day) {
  if (!validDate(day)) return null;
  const year=Number(day.slice(0,4)), month=Number(day.slice(5,7));
  const matches = (months || []).filter(row => row.year === year && row.month === month);
  const chosen = matches.find(row => row.id === current?.id)
    || matches.find(row => row.kind === current?.kind)
    || matches.find(row => row.kind === "plan")
    || matches[0];
  return chosen || null;
}

export function ledgerDayHref(months, current, day, prefix = "#/mes") {
  const chosen = ledgerMonthForDay(months, current, day);
  return chosen ? `${prefix}/${chosen.id}/dia/${day}` : null;
}

export function shiftedLedgerDayHref(months, current, day, offset, prefix = "#/mes") {
  return validDate(day) ? ledgerDayHref(months,current,shiftDay(day,offset),prefix) : null;
}


// Use the same civil calendar and explicit plan/history preference as Día.
// No jumping across absent months; a later registered month is not adjacent.
export function adjacentLedgerWeek(months, current, range, direction, prefix = "#/mes") {
  if (direction !== -1 && direction !== 1) return null;
  const edge = direction < 0 ? range?.from : range?.to;
  if (!validDate(edge)) return null;
  const day = shiftDay(edge, direction);
  const month = ledgerMonthForDay(months, current, day);
  if (!month) return null;
  const week = weekOf(asDate(day), month.year, month.month);
  return week ? { month, week, href: `${prefix}/${month.id}/semana/${week}` } : null;
}
