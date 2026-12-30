/**
 * Resumen de metas (mapa de pestañas, 18 dic): Metas › Resumen de metas.
 *
 * SOLO MUESTRA Y ENLAZA. Lo que resume vive en su lugar de siempre y ahí se
 * edita: la etapa en Herramientas › Etapas, las metas de inversión en
 * Patrimonio › Capital (repetidas en Balance) y el fondo de emergencia en
 * Presupuesto › Cheque (y como criterio de Etapas). Esta pestaña va en lugar de
 * las pestañas «Metas» y «Fondo de emergencia» que la fase 3 del plan iba a
 * crear, para no tener dos pantallas que digan lo mismo.
 *
 * Hecho para no romperse: cualquier dato que falte, venga vacío o venga roto
 * (texto donde va un número, NaN, Infinity, filas nulas) se trata como «sin
 * datos» y la pestaña se sigue pintando. `server/verify-resumen-metas.js` lo
 * prueba con estados vacíos y con basura.
 */
import { financialStages, reserveInvalid, reserveValue } from "../etapas.js";
import { liquidCashToday } from "../paycheck.js";
import { validDate } from "../financialMap.js";
import { exactTransferCents } from "../transferEvidence.js";
import { AMOUNT_MAX } from "../../server/fieldParsers.js";
import { goalContributionSummary } from "../../server/goalProgress.js";
import { goalPlanRows } from "./goalLinks.js";

/** Rutas del marco a las que lleva cada tarjeta. Una sola fuente para la pestaña y sus pruebas. */
export const RESUMEN_LINKS = Object.freeze({
  etapas: "/metas/etapas",
  capital: "/patrimonio/capital",
  balance: "/patrimonio/balance",
  cheque: "/plan/cheque",
  pasivos: "/plan/pasivos",
  simulador: "/plan/simulador",
});

/** Semanas de gasto que piden las etapas: 1 para Estabilidad, 13 para Protección. */
export const FONDO_SEMANAS = Object.freeze({ primera: 1, completa: 13 });

/** Número finito o null. "" y null son «sin dato», no cero. */
export function finite(raw) {
  if (raw == null || raw === "" || typeof raw === "boolean") return null;
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(n) ? n : null;
}

/** Fracción entre 0 y 1, o null si no se puede saber. */
export function clamp01(raw) {
  const n = finite(raw);
  if (n == null) return null;
  return Math.min(1, Math.max(0, n));
}

function rowsOf(list) {
  if (Array.isArray(list)) return list.filter((row) => row && typeof row === "object");
  if (list && Array.isArray(list.rows)) return list.rows.filter((row) => row && typeof row === "object");
  return [];
}

function text(raw, fallback) {
  return typeof raw === "string" && raw.trim() ? raw.trim() : fallback;
}

function isoDay(raw) {
  return validDate(raw) ? raw : null;
}

/** Efectivo líquido de hoy, o null si no hay cuentas o el dato no sirve. */
function cashToday(state) {
  try {
    return finite(liquidCashToday(state));
  } catch {
    return null;
  }
}

function etapaDe(state) {
  let plan;
  try {
    plan = financialStages(state, cashToday(state));
  } catch {
    return { known: false, name: null, action: null, done: 0, total: 0, complete: 0, stages: 0, missing: [] };
  }
  const stages = Array.isArray(plan?.stages) ? plan.stages : [];
  const current = plan?.current || null;
  const criteria = Array.isArray(current?.criteria) ? current.criteria : [];
  return {
    known: true,
    // Sin etapa en curso = todas cumplidas.
    name: current ? text(current.name, "Etapa sin nombre") : "Crecimiento continuo",
    action: current ? text(current.action, null) : "Mantén los criterios y revisa tus objetivos de vez en cuando.",
    done: criteria.filter((c) => c?.result === "ok").length,
    total: criteria.length,
    complete: finite(plan?.complete) ?? 0,
    stages: stages.length,
    missing: criteria.filter((c) => c && c.result !== "ok").map((c) => ({
      label: text(c.label, "Criterio"),
      status: c.result === "pending" ? "pending" : "unknown",
      detail: text(c.detail, "Sin datos"),
    })),
    weeklySpend: finite(plan?.weeklySpend),
    unverified: finite(plan?.unverified) ?? 0,
    reserveWeeks: finite(plan?.reserveWeeks),
    spendingCents: Number.isSafeInteger(plan?.spendingCents) && plan.spendingCents > 0 ? plan.spendingCents : null,
  };
}

function fondoDe(state, etapa) {
  const reserve = reserveValue(state);
  const weeks = etapa.known ? etapa.reserveWeeks : null;
  const weeklySpend = etapa.known ? etapa.weeklySpend : null;
  // Meta y avance en centavos enteros (AUD-024): 4 semanas de gasto en
  // `spendingCents`, así que 13 semanas son ceil(13 · gasto / 4) centavos.
  const spendingCents = etapa.known ? etapa.spendingCents : null;
  const targetCents = spendingCents != null ? Math.ceil(FONDO_SEMANAS.completa * spendingCents / 4) : null;
  const reserveCents = reserve != null ? Math.round(reserve * 100) : null;
  const target = targetCents != null ? targetCents / 100 : weeklySpend != null && weeklySpend > 0 ? weeklySpend * FONDO_SEMANAS.completa : null;
  const exact = targetCents != null && reserveCents != null;
  return {
    reserve,
    reserveInvalid: reserveInvalid(state),
    weeks: weeks != null && weeks >= 0 ? weeks : null,
    weeklySpend,
    unverified: etapa.unverified ?? 0,
    target,
    missing: exact ? Math.max(0, targetCents - reserveCents) / 100 : target != null && reserve != null ? Math.max(0, target - reserve) : null,
    progress: exact ? clamp01(reserveCents / targetCents) : target != null && reserve != null ? clamp01(reserve / target) : null,
    // Días de gasto que cubre el fondo (fase 3): las mismas semanas de Etapas, en días enteros.
    days: weeks != null && weeks >= 0 ? (spendingCents != null && reserveCents != null ? Math.floor(reserveCents * 28 / spendingCents) : Math.floor(weeks * 7)) : null,
    firstStep: weeks != null ? (spendingCents != null && reserveCents != null ? reserveCents * 4 >= FONDO_SEMANAS.primera * spendingCents : weeks >= FONDO_SEMANAS.primera) : null,
  };
}

/** Días enteros de `from` a `to` (AAAA-MM-DD), contados en UTC para que el horario de verano no mueva nada. */
export function diasEntre(from, to) {
  if (!isoDay(from) || !isoDay(to)) return null;
  const days = (Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000;
  return Number.isFinite(days) ? days : null;
}

/**
 * Cuánto apartar cada semana para llegar a la fecha (fase 3). Null cuando no
 * aplica: meta cumplida, sin fecha, fecha ya pasada o sin monto que falte.
 * La semana en curso cuenta, así que el día de la fecha todavía es 1 semana.
 */
export function apartarPorSemana(remaining, date, today) {
  const falta = finite(remaining);
  if (falta == null || falta <= 0) return { weeksLeft: null, weekly: null };
  const days = diasEntre(today, date);
  if (days == null || days < 0) return { weeksLeft: null, weekly: null };
  const weeksLeft = Math.max(1, Math.ceil(days / 7));
  return { weeksLeft, weekly: falta / weeksLeft };
}

/**
 * Calendario de aportes en centavos. El promedio teórico anterior se conserva
 * para lectores existentes; la recomendación de dinero usa este plan.
 * Las primeras extraWeeks aportan un centavo adicional sobre baseCents.
 * Una aportación fija de recommendedCents no deja un centavo descubierto.
 */
export function apartarPorSemanaCentavos(remaining, date, today) {
  const falta = finite(remaining);
  if (falta == null || falta <= 0) return null;
  const scaled = falta * 100, cents = Math.round(scaled);
  // Importes fraccionarios de legado no dan un plan ejecutable. Los residuos
  // de la aritmética binaria al representar centavos sí se toleran.
  if (!Number.isSafeInteger(cents) || cents <= 0 || Math.abs(scaled - cents) > 1e-6) return null;
  const days = diasEntre(today, date);
  if (days == null || days < 0) return null;
  const weeksLeft = Math.max(1, Math.ceil(days / 7));
  const whole = BigInt(cents), weeks = BigInt(weeksLeft);
  const base = whole / weeks, extra = whole % weeks;
  const recommended = base + (extra > 0n ? 1n : 0n);
  return {weeksLeft, targetCents:cents, baseCents:Number(base), extraWeeks:Number(extra),
    recommendedCents:Number(recommended), surplusCents:Number(recommended * weeks - whole)};
}

/** A stored investment valuation must be exact at the cent, not merely a
 * finite Number. Old fractional-cent values may have been rounded by the
 * aggregate; that rounding is not evidence that a goal is funded. */
function holdingCents(value) {
  const cents = exactTransferCents(value);
  return cents != null && cents >= 0 && cents <= AMOUNT_MAX * 100 ? cents : null;
}
function goalMetricCents(value, max = Number.MAX_SAFE_INTEGER) {
  // Existing summary callers also pass numeric text; reject arrays/objects.
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
  const cents = exactTransferCents(finite(value));
  return cents != null && cents >= 0 && cents <= max ? cents : null;
}

function metaDe(row, index, today, holdings,state) {
  const targetCents = goalMetricCents(row.targetAmount, AMOUNT_MAX * 100);
  const currentCents = goalMetricCents(row.scopeValue);
  const target = targetCents == null ? null : targetCents / 100;
  const current = currentCents == null ? null : currentCents / 100;
  const targetInvalid = row.targetAmount != null && row.targetAmount !== "" && targetCents == null;
  const scopeIncomplete = (row.scopeValue != null && row.scopeValue !== "" && currentCents == null)
    || holdings.some((holding) =>
      (row.investmentAccountId == null || String(holding.investmentAccountId) === String(row.investmentAccountId))
        && holdingCents(holding.currentValue) == null);
  const provisional = targetInvalid || scopeIncomplete;
  // Derive the progress and pending cents from the same verified inputs. In
  // particular, never export a provisional 100% bar to the Hoy widget.
  const progress = !provisional && targetCents > 0 && currentCents != null ? clamp01(currentCents / targetCents) : null;
  const remaining = !provisional && targetCents != null && currentCents != null ? (targetCents - currentCents) / 100 : null;
  const date = isoDay(row.targetDate);
  const left = remaining == null ? null : Math.max(0, remaining);
  const done = !provisional && remaining != null && remaining <= 0;
  const paused = row.paused === true;
  const pauseUnknown = Object.hasOwn(row,"paused") && typeof row.paused !== "boolean";
  const inactive = paused || pauseUnknown;
  const plan = done || provisional || inactive ? { weeksLeft: null, weekly: null } : apartarPorSemana(left, date, today);
  const weeklyPlan = done || provisional || inactive ? null : apartarPorSemanaCentavos(left, date, today);
  const history = goalContributionSummary(row,today,left,inactive||done||provisional||current==null);
  const linkedPlans=goalPlanRows(state,row.id),linkedUpcoming=goalPlanRows(state,row.id,true);
  return {
    id: row.id ?? `meta-${index}`,
    name: text(row.name, "Meta sin nombre"),
    investmentAccountId: row.investmentAccountId ?? null,
    current,
    target,
    targetInvalid,
    progress,
    remaining: left,
    done,
    paused,pauseUnknown,history,linkedPlans,linkedUpcoming,
    scopeIncomplete,
    date,
    weeksLeft: plan.weeksLeft,
    weekly: plan.weekly,
    weeklyPlan,
    weeklyRecommended: weeklyPlan == null ? null : weeklyPlan.recommendedCents / 100,
    late: Boolean(date && isoDay(today) && date < today && left != null && !done && !inactive),
  };
}

/** Hoy en hora local, como AAAA-MM-DD. */
export function isoToday(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** A goal values a scope, not a separate money envelope. A whole-portfolio
 * scope shares holdings with every account scope; repeated account goals also
 * refer to the same holdings. Do not present their raw sum as funding needed. */
function sharesFundingScope(goals) {
  if (goals.length < 2) return false;
  const accounts = new Set();
  for (const goal of goals) {
    if (goal.investmentAccountId == null) return true;
    const id = String(goal.investmentAccountId);
    if (accounts.has(id)) return true;
    accounts.add(id);
  }
  return false;
}

/** Metas con las reglas de Metas (pausa, provisional, cumplida). La meta principal del widget sale de aquí. */
export function metasDe(state, today) {
  const rows = rowsOf(state?.investments?.goals);
  const holdings = rowsOf(state?.investments?.rows);
  const goals = rows.map((row, index) => metaDe(row, index, today, holdings,state));
  // Primero las que tienen fecha (la más cercana arriba), luego las cumplidas al final.
  goals.sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    if (a.date && b.date) return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
    if (a.date !== b.date) return a.date ? -1 : 1;
    return 0;
  });
  const totalTarget = goals.reduce((sum, g) => sum + (g.target ?? 0), 0);
  const totalMissing = goals.reduce((sum, g) => sum + (g.remaining ?? 0), 0);
  const weeklyTotal = goals.reduce((sum, g) => sum + (g.weekly ?? 0), 0);
  const weeklyRecommendedCents = goals.reduce((sum, g) => sum + BigInt(g.weeklyPlan?.recommendedCents ?? 0), 0n);
  const weeklyRecommendedTotal = weeklyRecommendedCents <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(weeklyRecommendedCents) / 100 : null;
  return {
    rows: goals,
    count: goals.length,
    sharedScope: sharesFundingScope(goals),
    sharedOpenScope: sharesFundingScope(goals.filter(g => !g.done || g.scopeIncomplete)),
    done: goals.filter((g) => g.done && !g.scopeIncomplete).length,
    late: goals.filter((g) => g.late).length,
    pausedCount:goals.filter(g=>g.paused).length,
    totalTarget,
    totalMissing,
    confirmedMissing: goals.reduce((sum, g) => sum + (g.scopeIncomplete ? 0 : g.remaining ?? 0), 0),
    missingUnknown: goals.filter((g) => g.scopeIncomplete || (!g.done && g.remaining == null)).length,
    targetUnknown: goals.filter((g) => g.target == null).length,
    // Suma de lo que hay que apartar por semana en las metas con fecha por delante.
    weeklyTotal,
    weeklyRecommendedTotal,
    sinFecha: goals.filter((g) => !g.done && !g.date && (g.remaining ?? 0) > 0).length,
  };
}

function deudaDe(state) {
  const rows = rowsOf(state?.debts);
  const known = rows.length > 0 && rows.every((row) => finite(row.currentBalance) != null);
  const total = known ? rows.reduce((sum, row) => sum + Math.max(0, finite(row.currentBalance)), 0) : null;
  return { count: rows.filter((row) => (finite(row.currentBalance) ?? 0) > 0).length, total, known };
}

/**
 * Todo lo que pinta la pestaña, ya limpio. Nunca lanza.
 * @param {object} state  el mismo estado que reciben las demás pestañas
 * @param {string} [today] AAAA-MM-DD; por defecto, hoy en hora local
 */
export function resumenMetas(state, today = isoToday()) {
  const safe = state && typeof state === "object" ? state : {};
  const etapa = etapaDe(safe);
  return {
    etapa,
    fondo: fondoDe(safe, etapa),
    metas: metasDe(safe, isoDay(today)),
    deuda: deudaDe(safe),
    links: RESUMEN_LINKS,
  };
}
