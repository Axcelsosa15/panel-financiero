export function roundHalfAway(value, digits = 0) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  const factor = 10 ** digits;
  const sign = number < 0 ? -1 : 1;
  // «|| 0»: un negativo que redondea a cero es 0, no «-$0».
  return (sign * Math.floor(Math.abs(number) * factor + 0.5 + 1e-8)) / factor || 0;
}

// Intl formatting is expensive on long ledgers in mobile browsers. The two
// ordinary USD displays use fixed locale/options; reuse only these formatters.
let usdWhole, usdCents;
/** @returns {Intl.NumberFormatOptions} */
const currencyOptions=places=>({style:"currency",currency:"USD",minimumFractionDigits:places,maximumFractionDigits:places});

export function money(value, { dashZero = false, digits } = {}) {
  if (value == null || value === "" || Number.isNaN(Number(value))) return "—";
  const number = Number(value);
  const autoDigits = Math.abs(number - Math.round(number)) > 0.001 ? 2 : 0;
  const places = digits ?? autoDigits;
  const rounded = roundHalfAway(number, places);
  if (!Number.isFinite(rounded) || (dashZero && rounded === 0)) return "—";
  if (places === 0) return (usdWhole ??= new Intl.NumberFormat("en-US",currencyOptions(0))).format(rounded);
  if (places === 2) return (usdCents ??= new Intl.NumberFormat("en-US",currencyOptions(2))).format(rounded);
  return rounded.toLocaleString("en-US", currencyOptions(places));
}

export function moneyWhole(value, dashZero = false) {
  return money(value, { dashZero, digits: 0 });
}

export function pct(value, digits = 1) {
  if (value == null || Number.isNaN(Number(value))) return "—";
  return `${roundHalfAway(Number(value) * 100, digits).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}%`;
}

export function fecha(iso) {
  if (!iso) return "—";
  const [year, month, day] = String(iso).split("-");
  if (!day) return iso;
  return `${day}/${month}/${year}`;
}

export function fechaCorta(iso) {
  if (!iso) return "";
  const [, month, day] = String(iso).split("-");
  const names = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return `${Number(day)} ${names[Number(month) - 1]}`;
}

export function inputNumber(value) {
  if (value == null || value === "") return "";
  const rounded = roundHalfAway(Number(value), 2);
  return String(rounded);
}

export function aprInput(value) {
  if (value == null || value === "") return "";
  const percent = roundHalfAway(Number(value) * 100, 4);
  return String(percent);
}

/** Cambia «a. m.»/«p. m.» de las fechas del navegador por «AM»/«PM», como el reloj. */
export function amPm(text) {
  return String(text ?? "").replace(/\b([ap])\.[\s\u00a0\u202f]?m\./gi, (_, letter) => `${letter.toUpperCase()}M`);
}

/** "14:05" o "14:05:30" → "2:05 PM" (formato de 12 horas). Devuelve "" si no es una hora. */
export function hora12(value) {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(value ?? ""));
  if (!match) return "";
  const h24 = Number(match[1]);
  if (h24 > 23 || Number(match[2]) > 59) return "";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${match[2]} ${h24 < 12 ? "AM" : "PM"}`;
}

export function hoy(iso) {
  return fecha(iso);
}

/** Visible status without emoji-only cues (API may still store ✓ / ⚠). */
export function statusText(value) {
  if (value == null || value === "") return "—";
  const cleaned = String(value)
    .replace(/⚠\s*/g, "")
    .replace(/\s*✓/g, "")
    .trim();
  return cleaned || "—";
}

export function statusIsWarn(value) {
  const text = String(value || "");
  return text.includes("⚠") || text === "Falta" || text === "Te pasaste";
}

export function statusIsOk(value) {
  const text = String(value || "");
  return text === "OK" || text === "Pagado ✓" || text === "Pagado" || text === "Liquidada";
}

/** "1 pago" / "3 pagos": número con la palabra en singular o plural. */
export function cuenta(n, uno, varios) {
  const value = Number(n) || 0;
  return `${value} ${value === 1 ? uno : varios}`;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const ABREV = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

/** @param {string | undefined | null} label */
function partesMes(label) {
  const [abbr, year] = String(label || "").replace(/^Hist\s+/, "").split("-");
  const index = ABREV.indexOf(abbr);
  return index >= 0 && /^\d{4}$/.test(year || "") ? { index, year } : null;
}

/**
 * «Dic-2026» o «Hist Dic-2025» → «diciembre 2026», como lo escribe una
 * persona. La etiqueta corta sigue siendo la clave del mes; esto es solo
 * para leerla. Lo que no es un mes se queda igual.
 * @param {string | undefined | null} label
 */
export function mesLegible(label) {
  const mes = partesMes(label);
  return mes ? `${MESES[mes.index]} ${mes.year}` : String(label || "");
}

/**
 * «Dic-2026» → «dic 2026», para tablas y listas donde no cabe el nombre entero.
 * @param {string | undefined | null} label
 */
export function mesCorto(label) {
  const mes = partesMes(label);
  return mes ? `${MESES[mes.index].slice(0, 3)} ${mes.year}` : String(label || "");
}
