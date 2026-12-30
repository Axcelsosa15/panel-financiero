/**
 * «¿Y si pagas más?»: corre el mismo simulador del servidor con el pago extra
 * de hoy más 50, 100 y 200 al mes, para ver cuánto antes terminas y cuánto
 * interés te ahorras. Mismo inicio (el mes que viene) y misma estrategia.
 */
import { asDate, simulate, sumCents } from "../server/finance.js";
import { optionalUserAmount } from "../server/fieldParsers.js";
import { normalizeDebtStrategy } from "../server/debtStrategy.js";

export const EXTRA_STEPS = [50, 100, 200];

/** Keep the input notation consistent with the rest of the Panel. */
export function parseExtra(text) {
  const { value, error } = parseDraftExtra(text);
  return error ? null : value == null ? "" : String(value);
}

/** El borrador sigue la misma validación monetaria que ambos almacenes. */
export function parseDraftExtra(text) {
  try {
    if (text != null && typeof text !== "string" && typeof text !== "number") {
      throw new Error("Número no válido.");
    }
    let input = String(text ?? "").trim();
    // Allow a pasted currency prefix, never strip stray currency signs.
    if (input.startsWith("$")) {
      input = input.slice(1).trim();
      if (!input) throw new Error("Escribe un importe después de $.");
    }
    return { value: optionalUserAmount(input, message => { throw new Error(message); }), error: "" };
  } catch (error) {
    return { value: null, error: error.message };
  }
}

/** Misma fecha, deudas y motor que computeState del servidor, sin escrituras. */
export function previewSimulation(state, { strategy, extraPayment }) {
  const today = asDate(state.today) || new Date();
  const start = new Date(today.getFullYear(), today.getMonth() + 1, 1);
  return simulate({ debts: state.debts.rows, strategy, extra: extraPayment, start });
}

/** Compara el extra actual con +$50 y +$100, también si la estrategia es Híbrida. */
/**
 * @param {Array} debts
 * @param {{ strategy?: string, extra?: number, today?: Date | string, start?: Date, steps?: number[] }} [options]
 */
export function extraPayoffCompare(debts, { strategy = "Avalancha", extra = 0, today, start, steps = [50, 100] } = {}) {
  const rows = Array.isArray(debts) ? debts : [];
  if (!rows.some((debt) => Number(debt.currentBalance) > 0)) return [];
  const begin = start || (() => {
    const date = asDate(today) || new Date();
    return new Date(date.getFullYear(), date.getMonth() + 1, 1);
  })();
  const base = Number(extra) || 0;
  const now = simulate({ debts: rows, strategy, extra: base, start: begin });
  return [0, ...steps].map((step) => {
    const next = step === 0 ? base : sumCents([base, step], (value) => value);
    const run = step === 0 ? now : simulate({ debts: rows, strategy, extra: next, start: begin });
    return {
      step,
      extra: next,
      months: run.months,
      freeLabel: run.freeLabel,
      interest: run.months == null ? null : run.interest,
      monthsSooner: step === 0 ? 0 : run.months != null && now.months != null ? now.months - run.months : null,
      interestSaved: step === 0 ? 0 : run.months != null && now.months != null ? sumCents([now.interest, -run.interest], (value) => value) : null,
    };
  });
}

export function extraScenarios(state, steps = EXTRA_STEPS) {
  const debts = state?.debts?.rows || [];
  if (!debts.some((debt) => Number(debt.currentBalance) > 0)) return [];
  const today = asDate(state.today) || new Date();
  const start = new Date(today.getFullYear(), today.getMonth() + 1, 1);
  const strategy = normalizeDebtStrategy(state.settings?.strategy);
  const base = Number(state.settings?.extraPayment) || 0;
  const now = simulate({ debts, strategy, extra: base, start });
  return steps.map((step) => {
    const extra = sumCents([base, step], value => value);
    const run = simulate({ debts, strategy, extra, start });
    return {
      step,
      extra,
      months: run.months,
      freeLabel: run.freeLabel,
      interest: run.months == null ? null : run.interest,
      monthsSooner: run.months != null && now.months != null ? now.months - run.months : null,
      interestSaved: run.months != null && now.months != null ? sumCents([now.interest, -run.interest], value => value) : null,
    };
  });
}

/** Keep calculation unchanged; distinguish missing input from a recorded zero. */
export function simulationDataQuality(state = {}) {
  const rows=Array.isArray(state?.debts?.rows)?state.debts.rows:[];
  const missing=value=>value==null||value===""||!Number.isFinite(Number(value));
  const unknownBalance=rows.filter(d=>d?.name&&missing(d.currentBalance)).map(d=>d.name);
  const closed=rows.filter(d=>d?.name&&!missing(d.currentBalance)&&Number(d.currentBalance)<=0).map(d=>d.name);
  const active=rows.filter(d=>d?.name&&!missing(d.currentBalance)&&Number(d.currentBalance)>0);
  const noApr=active.filter(d=>missing(d.apr)||Number(d.apr)<0).map(d=>d.name);
  const noMinimum=active.filter(d=>missing(d.minPayment)||Number(d.minPayment)<=0).map(d=>d.name);
  return {unknownBalance,closed,noApr,noMinimum,provisional:unknownBalance.length+noApr.length+noMinimum.length>0};
}
