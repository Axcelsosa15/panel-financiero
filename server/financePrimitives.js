/** Pure civil-date and cent arithmetic shared by financial modules.
 * Keep blank/non-numeric semantics unchanged: this is the existing engine.
 */
export const MONTH_ABBR = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

export function monthLabel(year, month) {
  return `${MONTH_ABBR[month - 1]}-${year}`;
}

export function parseMonthLabel(label) {
  if (!label || typeof label !== "string") return null;
  const cleaned = label.replace(/^Hist\s+/, "");
  const [abbr, yearText] = cleaned.split("-");
  const month = MONTH_ABBR.indexOf(abbr) + 1;
  const year = Number(yearText);
  if (!month || !Number.isInteger(year)) return null;
  return { year, month };
}

export function asDate(value) {
  if (!value) return null;
  if (value instanceof Date) return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  const [y, m, d] = String(value).slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

export function isoDate(date) {
  if (!date) return null;
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addMonths(date, count) {
  return new Date(date.getFullYear(), date.getMonth() + count, 1);
}

export function daysBetween(from, to) {
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / 86400000);
}

export function roundHalfAway(value, digits = 0) {
  if (!Number.isFinite(value)) return value;
  const p = 10 ** digits;
  const shifted = value * p;
  const sign = shifted < 0 ? -1 : 1;
  const rounded = Math.floor(Math.abs(shifted) + 0.5 + 1e-8);
  return (sign * rounded) / p;
}

export function roundUp(value, digits) {
  const p = 10 ** digits;
  return Math.ceil(value * p - 1e-8) / p;
}

export function isBlank(value) {
  return value == null || value === "";
}

export function num(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function weekRange(year, month, week) {
  const end = new Date(year, month, 0);
  const startDay = [1, 8, 15, 22][week - 1];
  const from = new Date(year, month - 1, startDay);
  const to = week < 4 ? new Date(year, month - 1, startDay + 6) : end;
  return { from, to };
}

export function weekOf(date, year, month) {
  if (!date || date.getFullYear() !== year || date.getMonth() + 1 !== month) return 0;
  const day = date.getDate();
  if (day <= 7) return 1;
  if (day <= 14) return 2;
  if (day <= 21) return 3;
  return 4;
}

/** Comparar en centavos: 0.10 + 0.20 suma 0.30000000000000004 en JavaScript. */
export function centsOf(value) {
  return Math.round(Number(value) * 100);
}

/** Suma exacta en centavos. */
export function sumCents(items, pick) {
  return items.reduce((sum, item) => sum + centsOf(num(pick(item))), 0) / 100;
}
