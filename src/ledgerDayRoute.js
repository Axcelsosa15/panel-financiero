import { validDate, shiftDay } from "./financialMap.js";

/** Navegar por fecha civil conserva el mes elegido cuando coincide, y solo
 * cambia al mes real ya registrado. Nunca crea un mes ni toca el ledger. */
export function ledgerDayHref(months, current, day, prefix = "#/mes") {
  if (!validDate(day)) return null;
  const year=Number(day.slice(0,4)), month=Number(day.slice(5,7));
  const matches = (months || []).filter(row => row.year === year && row.month === month);
  const chosen = matches.find(row => row.id === current?.id)
    || matches.find(row => row.kind === current?.kind)
    || matches.find(row => row.kind === "plan")
    || matches[0];
  return chosen ? `${prefix}/${chosen.id}/dia/${day}` : null;
}

export function shiftedLedgerDayHref(months, current, day, offset, prefix = "#/mes") {
  return validDate(day) ? ledgerDayHref(months,current,shiftDay(day,offset),prefix) : null;
}
