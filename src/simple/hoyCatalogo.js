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
    return { id: "liquidez", title: "Liquidez 14 días", value: senal.value, note: senal.status, level: senal.level, lines: [], ...CATALOGO_LINKS.liquidez };
  });
}

export function vistaDeuda(state) {
  return seguro("deuda", "Avance de la deuda", () => {
    const h = encabezadoDeudas(state);
    if (h.vacio) return SIN_DATOS("deuda", "Avance de la deuda", h.saldosDesconocidos?.length ? "Faltan saldos por completar en Deudas." : "Sin deudas con saldo.");
    const partes = [`${h.count === 1 ? "1 deuda" : `${h.count} deudas`}`, `mínimo ${money(h.minimo)} al mes`];
    return {
      id: "deuda",
      title: "Avance de la deuda",
      value: money(h.total),
      note: partes.join(" · "),
      level: "ok",
      lines: h.libre ? [`Libre de deudas: ${h.libre}`] : [],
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
      ...CATALOGO_LINKS.metas,
    };
  });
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
