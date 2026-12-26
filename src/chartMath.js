/**
 * Matemática pura de los gráficos centrales (`LineChart` / `Sparkline` de
 * `src/ui.jsx`): escala de eje Y con pasos limpios, formato compacto de eje,
 * segmentos honestos ante huecos y resumen accesible de cada serie.
 *
 * Vive aparte del componente para poder probarla sin navegador en
 * `server/verify-graficos.js`. No conoce React ni el DOM.
 */
import { money, roundHalfAway } from "./format.js";

/** Igual que `money(value, { digits })`, sin pasar por el objeto de opciones. */
function moneyDigits(value, digits) {
  const rounded = roundHalfAway(value, digits);
  return rounded.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** Pasos «bonitos» permitidos: 1, 2, 2.5, 5 y 10 por década. */
const NICE_STEPS = [1, 2, 2.5, 5, 10];

function stepDecimals(step) {
  for (let d = 0; d <= 6; d++) {
    if (Math.abs(step * 10 ** d - Math.round(step * 10 ** d)) < 1e-9) return d;
  }
  return 6;
}

function nextNiceStep(step) {
  const mag = 10 ** Math.floor(Math.log10(step));
  const norm = step / mag;
  for (const candidate of NICE_STEPS) {
    if (candidate > norm + 1e-9) return candidate * mag;
  }
  return 10 * mag;
}

function prevNiceStep(step) {
  const mag = 10 ** Math.floor(Math.log10(step));
  const norm = step / mag;
  const sorted = [...NICE_STEPS].sort((a, b) => b - a);
  for (const candidate of sorted) {
    if (candidate < norm - 1e-9) return candidate * mag;
  }
  return 0.5 * mag;
}

function ticksFor(min, max, step) {
  const decimals = stepDecimals(step);
  const ticks = [];
  const count = Math.round((max - min) / step);
  for (let i = 0; i <= count; i++) {
    ticks.push(Number((min + i * step).toFixed(decimals)));
  }
  return ticks;
}

/**
 * Escala de eje Y con pasos limpios (P1-3), decimales cuando el rango es
 * pequeño (P1-7) y series constantes centradas con margen simétrico en vez
 * de ancladas a 0 (P1-7). Salvo la serie constante, el rango incluye el 0.
 *
 * @returns {{min:number, max:number, step:number, ticks:number[], decimals:number} | null}
 */
export function niceScale(dataMin, dataMax) {
  if (!Number.isFinite(dataMin) || !Number.isFinite(dataMax)) return null;
  let rawMin;
  let rawMax;
  if (dataMin === dataMax) {
    if (dataMin === 0) {
      rawMin = -1;
      rawMax = 1;
    } else {
      const margin = Math.abs(dataMin) * 0.1;
      rawMin = dataMin - margin;
      rawMax = dataMax + margin;
    }
  } else {
    rawMin = Math.min(0, dataMin);
    rawMax = Math.max(0, dataMax);
  }
  const span = rawMax - rawMin;
  if (!(span > 0)) return null;
  const rough = span / 4;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const norm = rough / mag;
  let step = (NICE_STEPS.find((candidate) => candidate >= norm) ?? 10) * mag;
  let min = 0;
  let max = 0;
  let ticks = [];
  for (let guard = 0; guard < 24; guard++) {
    const decimals = stepDecimals(step);
    min = Number((Math.floor(rawMin / step) * step).toFixed(decimals));
    max = Number((Math.ceil(rawMax / step) * step).toFixed(decimals));
    ticks = ticksFor(min, max, step);
    if (ticks.length > 6) {
      step = nextNiceStep(step);
      continue;
    }
    if (ticks.length < 4) {
      step = prevNiceStep(step);
      continue;
    }
    break;
  }
  return { min, max, step, ticks, decimals: stepDecimals(step) };
}

/** Recorta un factor compacto: 2.50 → «2.5», 4.00 → «4». */
function trimFactor(value) {
  return String(Number(value.toFixed(1)));
}

/**
 * Formato compacto para las etiquetas del eje Y (P0-1): nunca crece sin
 * límite, así la etiqueta siempre cabe en el margen calculado. Los valores
 * con decimales de escala (rangos pequeños, P1-7) van con `money` completo.
 */
export function formatAxisValue(value, decimals = 0) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  if (decimals > 0) return moneyDigits(number, decimals);
  const abs = Math.abs(number);
  if (abs < 10000) return moneyDigits(number, 0);
  const sign = number < 0 ? "-" : "";
  if (abs < 1e6) return `${sign}$${trimFactor(abs / 1e3)} mil`;
  if (abs < 1e9) return `${sign}$${trimFactor(abs / 1e6)} M`;
  if (abs < 1e12) return `${sign}$${trimFactor(abs / 1e9)} mil M`;
  const [mantissa, exponent] = Math.abs(number).toExponential(1).split("e");
  return `${sign}$${mantissa}e${Number(exponent)}`;
}

/**
 * Parte una serie en segmentos de puntos consecutivos con dato (P1-4).
 * Cada punto conserva su índice original: un hueco (NaN, null, texto)
 * interrumpe el trazo y NO corre los puntos siguientes a la izquierda.
 *
 * @returns {Array<Array<{index:number, value:number}>>}
 */
export function sparkSegments(values) {
  const segments = [];
  let current = null;
  (values || []).forEach((raw, index) => {
    const value = raw == null || raw === "" ? NaN : Number(raw);
    if (Number.isFinite(value)) {
      if (!current) {
        current = [];
        segments.push(current);
      }
      current.push({ index, value });
    } else {
      current = null;
    }
  });
  return segments;
}

/**
 * Resumen textual de una serie para el `<desc>` accesible (P1-8):
 * primero, último, mínimo y máximo con su período.
 */
export function describeSeries(name, values, labels) {
  const points = [];
  (values || []).forEach((raw, index) => {
    const value = raw == null || raw === "" ? NaN : Number(raw);
    if (Number.isFinite(value)) points.push({ index, value });
  });
  if (!points.length) return `${name}: sin datos.`;
  const at = (point) => {
    const period = labels?.[point.index];
    return period != null && period !== "" ? `${period}: ${money(point.value)}` : `punto ${point.index + 1}: ${money(point.value)}`;
  };
  const first = points[0];
  const last = points[points.length - 1];
  const min = points.reduce((best, point) => (point.value < best.value ? point : best), points[0]);
  const max = points.reduce((best, point) => (point.value > best.value ? point : best), points[0]);
  return `${name}: primero ${at(first)}; último ${at(last)}; mínimo ${at(min)}; máximo ${at(max)}.`;
}

/** `<desc>` completo de un gráfico con varias series (P1-8). */
export function chartDescription(series, labels) {
  return (series || []).map((item) => describeSeries(item.name, item.values, labels)).join(" ");
}

/** `<desc>` de una Sparkline, sin nombres de período (P1-8). */
export function sparkDescription(values) {
  const points = [];
  (values || []).forEach((raw, index) => {
    const value = raw == null || raw === "" ? NaN : Number(raw);
    if (Number.isFinite(value)) points.push({ index, value });
  });
  if (!points.length) return "Sin datos.";
  const gaps = (values || []).length - points.length;
  const min = points.reduce((best, point) => (point.value < best.value ? point : best), points[0]);
  const max = points.reduce((best, point) => (point.value > best.value ? point : best), points[0]);
  const base = `Primero: ${money(points[0].value)}; último: ${money(points[points.length - 1].value)}; mínimo: ${money(min.value)}; máximo: ${money(max.value)}.`;
  return gaps > 0 ? `${base} Sin dato en ${gaps} ${gaps === 1 ? "posición" : "posiciones"}.` : base;
}
