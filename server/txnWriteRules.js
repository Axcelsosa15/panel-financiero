/**
 * Shared rules for both persistence engines. SQLite and Pages still own
 * transactions/IDs/storage; placement and amount admission have one source.
 */
import { asDate, weekOf } from "./finance.js";
import { SECTIONS, optionalDate, optionalUserAmount, optionalTime } from "./fieldParsers.js";
import { assertDateInMonth } from "./validation.js";

function requireWeek(week, fail) {
  if (![1, 2, 3, 4].includes(week)) fail("Semana no válida");
  return week;
}

/** On creation the validated civil date wins over the open week. */
export function newTxnPlacement(body, month, fail, { transfer = false } = {}) {
  if (!month) fail("Mes no válido");
  if (!transfer && !SECTIONS.has(body.section)) fail("Sección no válida");
  const date = optionalDate(body.date, fail);
  assertDateInMonth(date, month, fail);
  const time = optionalTime(body.time, fail);
  const fromDate = date ? weekOf(asDate(date), month.year, month.month) : null;
  const week = requireWeek(fromDate || Number(body.week), fail);
  return { date, time, week };
}

/** On edit retain explicit week overrides and unchanged historic fields. */
export function editedTxnPlacement(body, previous, month, fail) {
  const date = "date" in body ? optionalDate(body.date, fail) : previous.date;
  if ("date" in body) assertDateInMonth(date, month, fail);
  const fromDate = "date" in body && date && month
    ? weekOf(asDate(date), month.year, month.month) : null;
  const week = requireWeek("week" in body ? Number(body.week) : fromDate || previous.week, fail);
  return { date, week };
}

/** Transfers cannot have blank/zero amounts, even while editing. */
export function positiveTransferAmount(value, fail) {
  const amount = optionalUserAmount(value, fail);
  if (amount == null || amount <= 0) fail("El monto tiene que ser mayor que cero");
  return amount;
}

/** Preserve a genuinely unfinished Mes row, but never erase a recorded amount. */
export function editedTxnAmount(body, previousAmount, fail) {
  if (!("amount" in body)) return previousAmount;
  const amount = optionalUserAmount(body.amount, fail);
  if (amount === 0 || (amount == null && previousAmount != null)) fail("El monto tiene que ser mayor que cero");
  return amount;
}
