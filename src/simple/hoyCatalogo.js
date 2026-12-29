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
import { movimientosPeriodo } from "./hoyResumen.js";
import { MIN_GASTOS_CON_HORA, enQueSeVa, horaDeGasto } from "./habitos.js";
import { leerLedgerViews, ledgerViewAnchor } from "../../server/ledgerViewsSettings.js";

export const CATALOGO_LINKS = Object.freeze({
  liquidez: { href: "/plan/cheque", label: "Ver en Cheque →", fuente: "Cheque" },
  deuda: { href: "/plan/pasivos", label: "Ver tus deudas →", fuente: "Deudas" },
  colchon: { href: "/metas/resumen", label: "Ver en Metas →", fuente: "Metas" },
  "vence-semana": { href: "/metas", label: "Ver lo que viene →", fuente: "Lo que viene" },
  metas: { href: "/patrimonio/capital", label: "Ver en Capital →", fuente: "Capital" },
  "en-que-se-va": { href: "/plan/movimientos", label: "Ver tus movimientos →", fuente: "Movimientos" },
  "hora-gasto": { href: "/hoy/patrones", label: "Ver tus patrones →", fuente: "Movimientos" },
  "vistas-movimientos": { href: "/plan/movimientos", label: "Ver tus movimientos →", fuente: "Movimientos" },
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
    // Los mismos avisos que Deudas: si falta un saldo, un APR o un mínimo, la
    // fecha sale de un cálculo parcial y no se presenta como segura.
    const lines = [];
    if (h.libre) lines.push(`Libre de deudas${h.provisional ? " (provisional)" : ""}: ${h.libre}`);
    if (h.saldosDesconocidos.length) lines.push(`Sin saldo, no entran: ${h.saldosDesconocidos.join(", ")}`);
    if (h.faltan.length) lines.push(`Sin APR o mínimo, cuentan como 0: ${h.faltan.join(", ")}`);
    return {
      id: "deuda",
      title: "Avance de la deuda",
      value: money(h.total),
      note: partes.join(" · "),
      level: h.provisional ? "warn" : "ok",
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
    if (metas.sharedOpenScope) lines.push("Hay metas que comparten inversiones; revisa los aportes por separado.");
    else {
      if (metas.confirmedMissing > 0) lines.push(`Faltan ${metas.missingUnknown ? "al menos " : ""}${money(metas.confirmedMissing)}`);
      if (metas.weeklyRecommendedTotal > 0) lines.push(`Aparta ${money(metas.weeklyRecommendedTotal)} por semana`);
    }
    if (metas.missingUnknown > 0) lines.push(`${metas.missingUnknown} ${metas.missingUnknown === 1 ? "meta sin saldo confirmado" : "metas sin saldo confirmado"}`);
    return {
      id: "metas",
      title: "Metas",
      value: `${metas.done} de ${metas.count}`,
      note: metas.late ? `${metas.late} ${metas.late === 1 ? "va atrasada" : "van atrasadas"}` : "cumplidas",
      level: metas.late || metas.missingUnknown || metas.sharedOpenScope ? "warn" : "ok",
      lines,
      grafica: graficaMetas(metas),
      ...CATALOGO_LINKS.metas,
    };
  });
}

const vecesTxt = (n) => (n === 1 ? "1 vez" : `${n} veces`);

export function vistaEnQueSeVa(state) {
  return seguro("en-que-se-va", "En qué se va el mes", () => {
    const r = enQueSeVa(movimientosPeriodo(state, "mes"));
    if (!r) return SIN_DATOS("en-que-se-va", "En qué se va el mes", "Aún no anotas gastos este mes.");
    const [primero] = r.items;
    const lines = [];
    if (r.masVeces.veces > 1 && r.masVeces.label !== primero.label) lines.push(`Lo que más repites: ${r.masVeces.label}, ${vecesTxt(r.masVeces.veces)} (${money(r.masVeces.monto)})`);
    if (r.resto) lines.push(`y ${r.resto === 1 ? "1 categoría más" : `${r.resto} categorías más`}`);
    return {
      id: "en-que-se-va",
      title: "En qué se va el mes",
      value: money(r.total),
      note: `${vecesTxt(r.veces)} este mes · lo más grande: ${primero.label}`,
      level: "ok",
      lines,
      grafica: {
        type: "reparto",
        aria: "Tus categorías con más gasto del mes",
        items: r.items.map((item, index) => ({ label: item.label, share: item.share, detalle: `${money(item.monto)} · ${vecesTxt(item.veces)}`, top: index === 0 })),
      },
      ...CATALOGO_LINKS["en-que-se-va"],
    };
  });
}

export function vistaHoraGasto(state) {
  return seguro("hora-gasto", "A qué hora gastas", () => {
    const r = horaDeGasto(movimientosPeriodo(state, "mes"));
    if (!r) return SIN_DATOS("hora-gasto", "A qué hora gastas", "Aún no anotas gastos variables este mes.");
    if (!r.top) return SIN_DATOS("hora-gasto", "A qué hora gastas", "Tus gastos de este mes no tienen hora anotada.");
    if (!r.alcanza) {
      return SIN_DATOS("hora-gasto", "A qué hora gastas", r.veces < MIN_GASTOS_CON_HORA
        ? `Aún es pronto para saberlo: llevas ${r.veces} de ${MIN_GASTOS_CON_HORA} gastos variables con hora este mes.`
        : `No alcanza para saberlo: solo ${r.veces} de ${r.veces + r.sinHora} gastos variables tienen hora.`);
    }
    const lines = r.sinHora ? [`${vecesTxt(r.sinHora)} sin hora, no entran`] : [];
    const mayor = Math.max(...r.bloques.map((b) => b.veces), 1);
    return {
      id: "hora-gasto",
      title: "A qué hora gastas",
      value: r.top.label,
      note: `${r.top.veces} de ${r.veces} gastos variables · ${money(r.top.monto)} (${r.top.rango})`,
      level: "ok",
      lines,
      grafica: {
        type: "reparto",
        aria: "Tus gastos variables del mes por momento del día",
        items: r.bloques.map((b) => ({ label: b.label, share: b.veces / mayor, detalle: `${vecesTxt(b.veces)} · ${money(b.monto)}`, top: b.id === r.top.id })),
      },
      ...CATALOGO_LINKS["hora-gasto"],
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

export function vistaVistasMovimientos(state) {
  return seguro("vistas-movimientos", "Vistas de movimientos", () => {
    const views = leerLedgerViews(state?.settings?.ledgerViews) || [];
    if (!views.length) return SIN_DATOS("vistas-movimientos", "Vistas de movimientos", "Guarda un filtro en Movimientos para abrirlo desde aquí.");
    const lines = views.slice(0, 4).map((view) => view.name);
    if (views.length > 4) lines.push(`y ${views.length - 4} más`);
    return {
      id: "vistas-movimientos",
      title: "Vistas de movimientos",
      value: views.length === 1 ? "1 vista" : `${views.length} vistas`,
      note: views[0].name,
      level: "ok",
      lines,
      ...CATALOGO_LINKS["vistas-movimientos"],
      href: `/plan/movimientos#${ledgerViewAnchor(views[0].id)}`,
    };
  });
}

const VISTAS = {
  liquidez: vistaLiquidez,
  deuda: vistaDeuda,
  colchon: vistaColchon,
  "vence-semana": vistaVenceSemana,
  metas: vistaMetas,
  "en-que-se-va": vistaEnQueSeVa,
  "hora-gasto": vistaHoraGasto,
  "vistas-movimientos": vistaVistasMovimientos,
};

/** La vista de una tarjeta del catálogo, o null si el id no es del catálogo. */
export function vistaCatalogo(id, state) {
  const fn = VISTAS[id];
  return fn ? fn(state) : null;
}
