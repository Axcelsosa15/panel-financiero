/**
 * Tarjetas del catálogo de Hoy («Agregar widget»). Cada una lee lo que ya
 * calcula su pestaña (Cheque, Deudas, Metas, Lo que viene, Capital) y lo
 * resume en una tarjeta. No guarda ni cambia nada: el número se cambia en su
 * pestaña, por eso cada tarjeta trae su enlace.
 *
 * Si un cálculo falla con datos raros, la tarjeta dice «Sin datos» en vez de
 * romper Hoy entero.
 */
import { liquidez14 } from "./senales.js";
import { buildLiquidityTimeline } from "../liquidityTimeline.js";
import { debtProgress } from "../deudasStats.js";
import { encabezadoDeudas } from "./deudasEncabezado.js";
import { resumenMetas } from "./metasResumen.js";
import { money, shortDate, upcomingBills } from "./simpleModel.js";

export const CATALOGO_LINKS = Object.freeze({
  liquidez: { href: "/plan/cheque", label: "Ver en Cheque →", fuente: "Cheque" },
  deuda: { href: "/plan/pasivos", label: "Ver tus deudas →", fuente: "Deudas" },
  colchon: { href: "/metas/resumen", label: "Ver en Metas →", fuente: "Metas" },
  "vence-semana": { href: "/metas", label: "Ver lo que viene →", fuente: "Lo que viene" },
  metas: { href: "/patrimonio/capital", label: "Ver en Capital →", fuente: "Capital" },
});

const SIN_DATOS = (id, title, note) => ({ id, title, value: null, note, level: "ok", lines: [], ...CATALOGO_LINKS[id] });

function seguro(id, title, fn) {
  try {
    return fn();
  } catch {
    return SIN_DATOS(id, title, "No se pudo leer con los datos de hoy.");
  }
}

export function vistaLiquidez(state) {
  return seguro("liquidez", "Liquidez 14 días", () => {
    const senal = liquidez14(state);
    if (!senal) return SIN_DATOS("liquidez", "Liquidez 14 días", "Agrega tus cuentas para ver tu saldo de las próximas dos semanas.");
    return { id: "liquidez", title: "Liquidez 14 días", value: senal.value, note: senal.status, level: senal.level, lines: [], grafica: graficaLiquidez(state), ...CATALOGO_LINKS.liquidez };
  });
}

export function vistaDeuda(state) {
  return seguro("deuda", "Avance de la deuda", () => {
    const h = encabezadoDeudas(state);
    if (h.vacio) return SIN_DATOS("deuda", "Avance de la deuda", h.saldosDesconocidos?.length ? "Faltan saldos por completar en Deudas." : "Sin deudas con saldo.");
    const partes = [`${h.count === 1 ? "1 deuda" : `${h.count} deudas`}`, `mínimo ${money(h.minimo)} al mes`];
    // Igual que el encabezado de Deudas: si faltan datos, el plazo es provisional y se dice qué falta.
    const desconocidos = h.saldosDesconocidos || [];
    const faltan = h.faltan || [];
    const provisional = Boolean(h.provisional || desconocidos.length || faltan.length);
    const lines = [];
    if (h.libre) lines.push(provisional ? `Libre de deudas (provisional): ${h.libre}` : `Libre de deudas: ${h.libre}`);
    if (desconocidos.length) lines.push(`No incluye saldos sin anotar: ${desconocidos.join(", ")}`);
    if (faltan.length) lines.push(`Sin APR o mínimo (cuentan como 0): ${faltan.join(", ")}`);
    return {
      id: "deuda",
      title: "Avance de la deuda",
      value: money(h.total),
      note: partes.join(" · "),
      level: provisional ? "warn" : "ok",
      lines,
      grafica: graficaDeuda(state),
      ...CATALOGO_LINKS.deuda,
    };
  });
}

export function vistaColchon(state) {
  return seguro("colchon", "Colchón de emergencia", () => {
    const { fondo } = resumenMetas(state, state?.today);
    if (fondo.reserve == null) return SIN_DATOS("colchon", "Colchón de emergencia", "Todavía no anotas cuánto tienes de fondo.");
    const note = fondo.days == null
      ? "Faltan semanas de gasto anotadas para medir cuánto cubre."
      : `Cubre ${fondo.days} ${fondo.days === 1 ? "día" : "días"} de gasto`;
    const lines = fondo.missing != null && fondo.missing > 0 ? [`Para 13 semanas faltan ${money(fondo.missing)}`] : [];
    return {
      id: "colchon",
      title: "Colchón de emergencia",
      value: money(fondo.reserve),
      note,
      level: fondo.firstStep === false ? "warn" : "ok",
      lines,
      progress: fondo.progress,
      ...CATALOGO_LINKS.colchon,
    };
  });
}

export function vistaVenceSemana(state) {
  return seguro("vence-semana", "Vence esta semana", () => {
    const rows = upcomingBills(state, 7);
    if (!rows.length) return SIN_DATOS("vence-semana", "Vence esta semana", "Nada en los próximos 7 días.");
    const total = rows.reduce((sum, row) => sum + row.amount, 0);
    const lines = rows.slice(0, 4).map((row) => `${row.name}: ${money(row.amount)} · ${row.overdue ? `venció el ${shortDate(row.date)}` : row.days === 0 ? "hoy" : shortDate(row.date)}`);
    if (rows.length > 4) lines.push(`y ${rows.length - 4} más`);
    return {
      id: "vence-semana",
      title: "Vence esta semana",
      value: money(total),
      note: `${rows.length === 1 ? "1 pago" : `${rows.length} pagos`} en 7 días`,
      level: rows.some((row) => row.overdue) ? "warn" : "ok",
      lines,
      ...CATALOGO_LINKS["vence-semana"],
    };
  });
}

export function vistaMetas(state) {
  return seguro("metas", "Metas", () => {
    const { metas } = resumenMetas(state, state?.today);
    if (!metas.count) return SIN_DATOS("metas", "Metas", "Todavía no tienes metas; se crean en Capital.");
    const lines = [];
    if (metas.totalMissing > 0) lines.push(`Faltan ${money(metas.totalMissing)}`);
    if (metas.weeklyTotal > 0) lines.push(`Aparta ${money(metas.weeklyTotal)} por semana`);
    return {
      id: "metas",
      title: "Metas",
      value: `${metas.done} de ${metas.count}`,
      note: metas.late ? `${metas.late} ${metas.late === 1 ? "va atrasada" : "van atrasadas"}` : "cumplidas",
      level: metas.late ? "warn" : "ok",
      lines,
      grafica: graficaMetas(metas),
      ...CATALOGO_LINKS.metas,
    };
  });
}

const num = (value) => (typeof value === "number" && Number.isFinite(value) ? value : null);

/**
 * Gráficas de las tarjetas: solo los números que ya calcula cada pestaña, en
 * una forma fácil de pintar. null si no hay datos suficientes para dibujar.
 */

/** Saldo al cierre de cada uno de los 14 días (la línea) y el punto más bajo del día. */
export function graficaLiquidez(state) {
  try {
    const line = buildLiquidityTimeline(state, 14);
    // Sin cuentas no hay saldo de partida: mejor no dibujar que dibujar un $0 (igual que liquidez14).
    if (!Array.isArray(line?.accounts) || line.accounts.length === 0) return null;
    const puntos = (line?.rows || [])
      .map((row) => ({ date: row.date, value: num(row.closing), low: num(row.minimum) }))
      .filter((row) => row.date && row.value != null);
    if (puntos.length < 2) return null;
    const lows = puntos.map((p) => (p.low == null ? p.value : Math.min(p.low, p.value)));
    const minimo = Math.min(...lows);
    const iMin = lows.indexOf(minimo);
    return { type: "linea", puntos, minimo, fechaMinimo: puntos[iMin].date, inicio: puntos[0].value, fin: puntos.at(-1).value };
  } catch {
    return null;
  }
}

/** Cuánto llevas pagado de lo que debías al principio (solo deudas con saldo original). */
export function graficaDeuda(state) {
  try {
    const p = debtProgress(state?.debts?.rows);
    if (!p.counted || p.share == null) return null;
    return { type: "progreso", share: p.share, pagado: p.paid, original: p.original };
  } catch {
    return null;
  }
}

/** Avance de hasta 3 metas, las más cercanas primero (como en Resumen de metas). */
export function graficaMetas(metas) {
  const items = (metas?.rows || [])
    .filter((goal) => num(goal.progress) != null)
    .slice(0, 3)
    .map((goal) => ({ label: goal.name, share: Math.max(0, Math.min(1, goal.progress)), done: Boolean(goal.done), late: Boolean(goal.late) }));
  return items.length ? { type: "barras", items } : null;
}

const VISTAS = {
  liquidez: vistaLiquidez,
  deuda: vistaDeuda,
  colchon: vistaColchon,
  "vence-semana": vistaVenceSemana,
  metas: vistaMetas,
};

/** La vista de una tarjeta del catálogo, o null si el id no es del catálogo. */
export function vistaCatalogo(id, state) {
  const fn = VISTAS[id];
  return fn ? fn(state) : null;
}
