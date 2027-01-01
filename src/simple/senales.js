import { propCashEvidence, propDateState } from "../propFirmsStats.js";
/**
 * Conexiones de solo lectura entre pestañas (mapa de pestañas, 18 dic 2026).
 *
 * Cada señal LEE datos que ya tienen dueño (libro, Pasivos, Próximos, Fondeo,
 * Cuentas, Anual) y los resume en otra pestaña. Ninguna escribe, ninguna
 * guarda lo que calcula y ninguna cambia un total: si una falla, se esconde,
 * no descuadra nada. Son las reglas 1 a 5 de «Conexiones entre pestañas» en
 * el mapa.
 *
 * Hecho para no romperse:
 *  - Cada señal corre dentro de `seguro()`: si lanza, devuelve null y la
 *    pestaña se pinta sin ella.
 *  - `normaliza()` revisa la forma de cada señal: textos que son texto, nivel
 *    conocido, números finitos y un enlace que lleva a una pestaña que existe.
 *    Lo que no pasa se quita.
 *  - `server/verify-senales.js` prueba todo con el estado real de finance.js
 *    y con estados vacíos o con basura.
 *
 * Sin React, como debtPayment.js, para que la prueba no tenga que abrir la app.
 */
import {
  avalancheProgress,
  bufferHealth,
  budgetPace,
  habitSignal,
  paydayPressure,
  pressureDataIncomplete,
} from "../panoramaSignals.js";
import { buildLiquidityTimeline } from "../liquidityTimeline.js";
import { fechaCorta } from "../format.js";
import { toSimpleHref } from "./links.js";
import { simpleRoute } from "./routes.js";
import { finite, resumenMetas } from "./metasResumen.js";

export const NIVELES = Object.freeze(["ok", "neutral", "caution", "warn"]);

/** Rutas del marco a las que lleva cada señal nueva. */
export const SENAL_LINKS = Object.freeze({
  pasivos: "/plan/pasivos",
  proximos: "/metas",
  etapas: "/metas/etapas",
  fondeo: "/patrimonio/fondeo",
  balance: "/patrimonio/balance",
  capital: "/patrimonio/capital",
  anual: "/metas/anual",
  cheque: "/plan/cheque",
  presupuesto: "/plan/presupuesto",
});

/**
 * Las señales que ya existían en Panorama se ven en el marco con el nombre que
 * les da el mapa y llevan a la pestaña nueva, no a la vista completa.
 */
const EN_EL_MARCO = Object.freeze({
  plan: { label: "Ritmo del presupuesto", href: `#${SENAL_LINKS.presupuesto}` },
  payday: { label: "Pagos registrados · 7 días", href: `#${SENAL_LINKS.cheque}` },
  avalanche: { label: "Avance en la deuda", href: `#${SENAL_LINKS.pasivos}` },
  buffer: { label: "Colchón" },
});

const PAGADO = "Pagado ✓";

function rowsOf(list) {
  if (Array.isArray(list)) return list.filter((row) => row && typeof row === "object");
  if (list && Array.isArray(list.rows)) return list.rows.filter((row) => row && typeof row === "object");
  return [];
}

function text(raw, fallback = "") {
  return typeof raw === "string" && raw.trim() ? raw.trim() : fallback;
}

function isoDay(raw) {
  return typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
}

function cents(n) {
  return Math.round(n * 100) / 100;
}

function dinero(n) {
  const value = finite(n) ?? 0;
  const sign = value < 0 ? "-" : "";
  return `${sign}$${Math.round(Math.abs(value)).toLocaleString("en-US")}`;
}

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

/** Ruta del marco sin «?» ni «#», o null si no lleva a ninguna pestaña. */
export function rutaValida(href) {
  if (typeof href !== "string" || !href.startsWith("#/")) return null;
  const path = href.slice(1).split(/[?#]/)[0];
  try {
    return simpleRoute(path) ? href : null;
  } catch {
    return null;
  }
}

/** Corre una señal; si lanza o no devuelve nada, null. */
export function seguro(fn, state) {
  try {
    const out = fn(state);
    return out && typeof out === "object" ? out : null;
  } catch {
    return null;
  }
}

/**
 * Deja solo lo que la pestaña sabe pintar. Devuelve null si la señal no sirve.
 * Los enlaces del panel completo («#/deudas») se pasan al marco («#/plan/pasivos»).
 */
export function normaliza(signal) {
  if (!signal || typeof signal !== "object") return null;
  const id = text(signal.id);
  const label = text(signal.label);
  const status = text(signal.status);
  if (!id || !label || !status) return null;
  const level = NIVELES.includes(signal.level) ? signal.level : "neutral";
  const value = text(signal.value, "—");
  let href = null;
  if (typeof signal.href === "string") {
    const mapped = signal.href.startsWith("#/") ? toSimpleHref(signal.href) : signal.href;
    href = rutaValida(mapped);
  }
  const links = (Array.isArray(signal.links) ? signal.links : [])
    .map((link) => ({ label: text(link?.label), href: rutaValida(link?.href) }))
    .filter((link) => link.label && link.href);
  const items = (Array.isArray(signal.items) ? signal.items : [])
    .map((item) => ({ label: text(item?.label), value: text(item?.value) }))
    .filter((item) => item.label);
  return { id, label, value, status, level, href, links, items };
}

// --- Señales nuevas ---------------------------------------------------------

/** Pasivos con pagos atrasados hoy. Lee las filas de deudas, no las cambia. */
export function deudaAtrasada(state) {
  const inventory = rowsOf(state?.debts);
  const incomplete = !inventory.length || inventory.some(row =>
    finite(row.currentBalance) == null || (finite(row.currentBalance) > 0 && (row.incomplete || typeof row.overdue !== "boolean")));
  const rows = inventory.filter((row) => row.overdue === true);
  const items = rows.map((row) => {
    const amount = finite(row.overdueAmount);
    const months = finite(row.monthsOverdue) ?? 0;
    const days = finite(row.daysOverdue);
    const when = months >= 1 ? plural(Math.round(months), "mes", "meses") : days != null ? plural(Math.round(days), "día", "días") : "atrasada";
    return {
      name: text(row.name, "Deuda"),
      amount,
      label: text(row.name, "Deuda"),
      value: amount == null ? when : `${dinero(amount)} · ${when}`,
    };
  });
  const total = cents(items.reduce((sum, item) => sum + (item.amount ?? 0), 0));
  const count = items.length;
  const unknown = items.filter(item => item.amount == null).length;
  return {
    id: "atraso",
    label: "Deuda atrasada",
    value: count > unknown ? dinero(total) : "—",
    status: count
      ? `${plural(count, "deuda atrasada", "deudas atrasadas")}${total > 0 ? ` · ${dinero(total)} ${unknown ? "conocidos; subtotal" : "registrados para ponerte al día"}` : ""}${unknown ? " · importes por confirmar" : ""}`
      : incomplete ? "Atrasos sin confirmar · completa el inventario" : "Ninguna deuda atrasada registrada",
    level: count ? "warn" : incomplete ? "caution" : "ok",
    href: `#${SENAL_LINKS.pasivos}`,
    count,
    total,
    items: items.map(({ label, value }) => ({ label, value })),
  };
}

/** Pagos de Próximos y gastos fijos que vencen de hoy a 7 días y siguen sin pagar. */
export function venceSemana(state) {
  const rows = rowsOf(state?.upcoming?.horizonRows || state?.upcoming).filter((row) => {
    const days = finite(row.days);
    if (days == null || days < 0 || days > 7) return false;
    if (row.status === PAGADO) return false;
    const remaining = finite(row.remaining);
    return remaining == null || remaining > 0;
  });
  rows.sort((a, b) => finite(a.days) - finite(b.days) || String(a.name || "").localeCompare(String(b.name || "")));
  const total = cents(rows.reduce((sum, row) => sum + (finite(row.remaining) ?? 0), 0));
  const unknown = rows.filter((row) => finite(row.remaining) == null).length;
  const count = rows.length;
  const provisional = pressureDataIncomplete(state) || unknown > 0;
  const items = rows.slice(0, 4).map((row) => {
    const days = finite(row.days);
    const when = days === 0 ? "hoy" : days === 1 ? "mañana" : `en ${days} días`;
    const remaining = finite(row.remaining);
    return { label: text(row.name, "Pago"), value: remaining == null ? `${when} · sin monto` : `${dinero(remaining)} · ${when}` };
  });
  return {
    id: "semana",
    label: "Vence en próximos 7 días",
    value: count > unknown ? dinero(total) : "—",
    status: count
      ? `${plural(count, "pago", "pagos")} en 7 días${unknown ? ` · ${plural(unknown, "sin monto", "sin monto")}` : ""}${provisional ? " · Datos incompletos" : ""}`
      : `Sin vencimientos registrados en los próximos 7 días${provisional ? " · Datos incompletos" : ""}`,
    level: provisional || rows.some((row) => finite(row.days) <= 1) ? "caution" : "ok",
    href: `#${SENAL_LINKS.proximos}`,
    count,
    total,
    items,
  };
}

/** Etapa del plan en la que estás, desde Etapas (lo mismo que Resumen de metas). */
export function etapaActual(state) {
  const { etapa } = resumenMetas(state, isoDay(state?.today) || undefined);
  if (!etapa?.known || !etapa.name) return null;
  const done = finite(etapa.done) ?? 0;
  const total = finite(etapa.total) ?? 0;
  return {
    id: "etapa",
    label: "Etapa actual",
    value: etapa.name,
    status: total > 0 ? `${done} de ${total} criterios listos` : etapa.action || "Mira qué falta en Etapas",
    level: total > 0 ? "neutral" : "ok",
    href: `#${SENAL_LINKS.etapas}`,
  };
}

/** Racha de meses seguidos con flujo positivo, desde Anual. */
export function rachaFlujo(state) {
  const annual = state?.annual;
  // Anual already proves consecutive closed calendar months. Its raw plan
  // rows may include future dates, missing months or uncertain evidence.
  const streak = Number.isSafeInteger(annual?.observedStreak) && annual.observedStreak > 0 ? annual.observedStreak : 0;
  const provisional = annual?.average?.provisional === true;
  const closed = Number.isSafeInteger(annual?.average?.closed) && annual.average.closed > 0;
  return {
    id: "racha",
    label: "Racha de flujo",
    value: !provisional && streak ? plural(streak, "mes", "meses") : "—",
    status: provisional ? "Historial por confirmar · revisa fechas e importes en Anual"
      : streak >= 2 ? `${streak} meses cerrados consecutivos con flujo positivo`
      : streak === 1 ? "En el último mes cerrado te sobró dinero"
      : closed ? "Aún no hay racha confirmada de flujo positivo" : "Sin historial de flujo cerrado registrado",
    level: provisional ? "caution" : streak > 0 ? "ok" : "neutral",
    href: `#${SENAL_LINKS.anual}`,
  };
}

/** Ingreso de trading que sí cuenta: solo evaluaciones «pagada» de Fondeo. */
export function pagosFondeo(state) {
  const rows = rowsOf(state?.propFirms).filter((row) => row.status === "pagada");
  const { payouts: total, missingPayouts: unknown, payoutDates, payoutsKnown } = propCashEvidence(rows,state?.today);
  return {
    id: "fondeo",
    label: "Pagos de fondeo",
    value: rows.length && payoutsKnown ? dinero(total) : "—",
    status: rows.length ? `${plural(rows.length, "pago registrado", "pagos registrados")} como «Pagada»${unknown ? " · importes por confirmar" : ""}${payoutDates ? " · fechas por confirmar" : ""}` : "Sin pagos cobrados registrados",
    level: unknown || payoutDates ? "caution" : total > 0 ? "ok" : "neutral",
    href: `#${SENAL_LINKS.fondeo}`,
    total,
    links: [
      { label: "Balance", href: `#${SENAL_LINKS.balance}` },
      { label: "Capital", href: `#${SENAL_LINKS.capital}` },
      { label: "Anual", href: `#${SENAL_LINKS.anual}` },
    ],
  };
}

function normName(raw) {
  return String(raw || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

function dayGap(a, b) {
  const da = Date.parse(`${a}T00:00:00Z`);
  const db = Date.parse(`${b}T00:00:00Z`);
  return Number.isFinite(da) && Number.isFinite(db) ? Math.abs(da - db) / 86400000 : Infinity;
}

const PALABRAS_FONDEO = ["eval", "fondeo", "prop", "challenge", "funded", "reset"];

/**
 * Movimientos del libro que parecen ser la misma cuota de una evaluación:
 * mismo monto (al centavo), a 3 días o menos de la compra y con el nombre de la
 * firma o una palabra de fondeo. Es un aviso: nunca se suma ni se resta nada.
 */
export function cuotasEnLibro(state, evalRow) {
  const cost = finite(evalRow?.cost);
  const date = isoDay(evalRow?.purchaseDate);
  if (cost == null || cost <= 0 || !date) return [];
  const firm = normName(evalRow.firmName);
  return rowsOf(state?.ledger)
    .flatMap((month) => rowsOf(month.transactions))
    .filter((txn) => txn.section !== "ingreso" && txn.transferGroupId == null)
    .filter((txn) => {
      const amount = finite(txn.amount);
      if (amount == null || Math.abs(amount - cost) >= 0.005) return false;
      const day = isoDay(txn.date);
      if (!day || dayGap(day, date) > 3) return false;
      const words = normName(`${txn.name || ""} ${txn.notes || ""} ${txn.concept || ""}`);
      if (!words) return false;
      return (firm && words.includes(firm)) || PALABRAS_FONDEO.some((word) => words.includes(word));
    });
}

/**
 * Lo que se fue en evaluaciones de Fondeo este mes (por fecha de compra).
 * Solo informa: no toca el presupuesto. Si la cuota también está anotada en el
 * libro, lo dice, porque sumar las dos sería contarla dos veces.
 */
export function costoEvaluaciones(state) {
  const today = isoDay(state?.today);
  if (!today) return null;
  const month = today.slice(0, 7);
  const rows = rowsOf(state?.propFirms).filter((row) => isoDay(row.purchaseDate)?.slice(0, 7) === month);
  const { spent: total, missingCosts: unknown, costDates, spentKnown } = propCashEvidence(rows,today);
  const settled = rows.filter(row => ["today","past"].includes(propDateState(row.purchaseDate,today)));
  const enLibro = settled.filter(row => cuotasEnLibro(state, row).length > 0);
  const count = rows.length;
  let status = count ? `${plural(count, "evaluación registrada", "evaluaciones registradas")} este mes` : "No compraste evaluaciones este mes";
  if (enLibro.length) {
    status += enLibro.length === settled.length
      ? settled.length===count ? " · ya están en el libro, no las sumes otra vez" : " · las compras confirmadas están en el libro, no las sumes otra vez"
      : ` · ${enLibro.length} ya en el libro, no las sumes otra vez`;
  } else if (settled.length) {
    status += settled.length===count ? " · no están en el libro, así que el presupuesto no las ve" : " · las compras confirmadas no están en el libro, así que el presupuesto no las ve";
  }
  return {
    id: "evaluaciones",
    label: "Costo de evaluaciones",
    value: count && spentKnown ? dinero(total) : "—",
    status: status + (unknown ? " · costos por confirmar" : "")+(costDates?" · fechas por confirmar":""),
    level: unknown || costDates || (count && !enLibro.length) ? "caution" : "ok",
    href: `#${SENAL_LINKS.fondeo}`,
    count,
    total,
    enLibro: enLibro.length,
  };
}

/** Projection from the Mapa financiero, not the spendable balance of Cheque. */
export function liquidez14(state, { incomplete = false, floor = state?.settings?.paycheck?.floor } = {}) {
  if (!isoDay(state?.today)) return null;
  const projectionState = state?.upcoming?.horizonRows ? { ...state, upcoming: { ...state.upcoming, rows: state.upcoming.horizonRows } } : state;
  const line = buildLiquidityTimeline(projectionState, 14);
  // Sin cuentas no hay saldo de partida: mejor no decir nada que decir «$0».
  if (!Array.isArray(line?.accounts) || line.accounts.length === 0) return null;
  const minimum = finite(line?.minimum);
  if (minimum == null) return {
    id: "liquidez", label: "Mapa financiero · cuentas en 14 días", value: "—",
    status: "Saldo inicial sin confirmar · Proyección parcial; revisa las cuentas antes de decidir cuánto gastar" +
      (line.firstAccountDeficit ? " · Cuenta en riesgo: " + line.firstAccountDeficit.accounts.map(a => a.name).join(", ") : ""),
    level: line.firstAccountDeficit ? "warn" : "caution", href: "#/patrimonio/mapa-financiero", minimum: null,
  };
  const excluded = line.excluded || {};
  const provisional = line.provisional || incomplete || pressureDataIncomplete(state) ||
    rowsOf(state.accounts).some(a => a.kind !== "tarjeta" && (finite(a.balance) == null || (Object.hasOwn(a, "openingBalance") && finite(a.openingBalance) == null))) ||
    ["unassigned", "unknownAmount", "undated", "overdue", "due", "dueUnknown", "incompleteTransfer"].some(key => Number(excluded[key]) > 0);
  const belowFloor = finite(floor) != null && minimum < Number(floor);
  const day = minimum < 0 ? isoDay(line?.firstDeficit) || isoDay(line?.minimumDate) : isoDay(line?.minimumDate);
  // PF-AUDIT-042: si el punto es hoy se dice «hoy». Con la fecha, el mismo
  // aviso cambiaba de texto a medianoche y perdía «Ocultar 24 h» y «Leído».
  const esHoy = day && day === state.today;
  let status = minimum < 0
    ? (esHoy ? "Te quedas en negativo hoy si no entra dinero" : `Te quedarías en negativo${day ? ` el ${fechaCorta(day)}` : ""} si no entra dinero antes`)
    : `Mínimo proyectado: ${dinero(minimum)}${esHoy ? " hoy" : day ? ` el ${fechaCorta(day)}` : ""}`;
  if (provisional) status += " · Proyección parcial de cuentas (vencimientos o datos pendientes)";
  if (belowFloor && minimum >= 0) status += " · Bajo el mínimo protegido de Cheque";
  return {
    id: "liquidez",
    label: "Mapa financiero · cuentas en 14 días",
    value: dinero(minimum),
    status,
    level: minimum < 0 ? "warn" : provisional || belowFloor ? "caution" : "ok",
    href: "#/patrimonio/mapa-financiero",
    minimum,
  };
}

// --- Por pestaña -------------------------------------------------------------

function junta(state, fns) {
  return fns
    .map((fn) => seguro(fn, state))
    .map((signal) => (signal && EN_EL_MARCO[signal.id] ? { ...signal, ...EN_EL_MARCO[signal.id] } : signal))
    .map(normaliza)
    .filter(Boolean);
}

/** Hoy › Resumen: ritmo, presión antes del cobro, deuda atrasada, esta semana y etapa. */
export function senalesHoy(state) {
  return junta(state, [budgetPace, paydayPressure, deudaAtrasada, venceSemana, etapaActual]);
}

/** Metas › Resumen de metas: avance en la deuda, colchón, racha y fondeo. */
export function senalesMetas(state) {
  return junta(state, [avalancheProgress, bufferHealth, rachaFlujo, pagosFondeo]);
}

/** Presupuesto › Cheque: presión antes del cobro y liquidez de 14 días. */
export function senalesCheque(state, quality = {}) {
  // The seven-day registered-payments signal is shared with Hoy and the
  // notice center. Only the local liquidity estimate depends on draft quality.
  return junta(state, [paydayPressure, s => liquidez14(s, quality)]);
}

/**
 * Hoy › Patrones: el hábito de Panorama (partidas sobre plan o racha), la racha
 * de flujo positivo y, si compraste evaluaciones este mes, lo que costaron.
 */
export function senalesPatrones(state) {
  const costo = seguro(costoEvaluaciones, state);
  const fns = [habitSignal, rachaFlujo];
  if (costo && costo.count > 0) fns.push(costoEvaluaciones);
  return junta(state, fns);
}

/** Presupuesto › Presupuesto: lo que se va en evaluaciones, solo si compraste alguna este mes. */
export function senalesPresupuesto(state) {
  const costo = seguro(costoEvaluaciones, state);
  return costo && costo.count > 0 ? junta(state, [costoEvaluaciones]) : [];
}
