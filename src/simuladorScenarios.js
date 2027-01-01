/**
 * «¿Y si pagas más?»: corre el mismo simulador del servidor con el pago extra
 * de hoy más 50, 100 y 200 al mes, para ver cuánto antes terminas y cuánto
 * interés te ahorras. Mismo inicio (el mes que viene) y misma estrategia.
 */
import { asDate, simulate, sumCents } from "../server/finance.js";
import { optionalUserAmount } from "../server/fieldParsers.js";
import { normalizeDebtStrategy } from "../server/debtStrategy.js";
import { monthlyDebtInterest } from "../server/financeSimulator.js";
import { money } from "./format.js";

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

/** Match the server's projection input without overwriting a stored debt or
 * converting an unknown statement balance into a confirmed zero. */
export function projectionDebtRows(rows) {
  return (Array.isArray(rows) ? rows : []).map(row => {
    const stored = row?.currentBalance;
    const effective = row?.owedAfterPayments;
    return row && (typeof stored === "number" || typeof stored === "string" && stored.trim() !== "") && Number.isFinite(Number(stored)) && typeof effective === "number" && Number.isFinite(effective) && effective >= 0
      ? { ...row, currentBalance: effective } : row;
  });
}

/** Misma fecha, deudas y motor que computeState del servidor, sin escrituras. */
export function previewSimulation(state, { strategy, extraPayment }) {
  const today = asDate(state.today) || new Date();
  const start = new Date(today.getFullYear(), today.getMonth() + 1, 1);
  return simulate({ debts: projectionDebtRows(state.debts.rows), strategy, extra: extraPayment, start });
}

/** Compara el extra actual con +$50 y +$100, también si la estrategia es Híbrida. */
/**
 * @param {Array} debts
 * @param {{ strategy?: string, extra?: number, today?: Date | string, start?: Date, steps?: number[] }} [options]
 */
export function extraPayoffCompare(debts, { strategy = "Avalancha", extra = 0, today, start, steps = [50, 100] } = {}) {
  const rows = projectionDebtRows(debts);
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
  const debts = projectionDebtRows(state?.debts?.rows);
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
  const projected=projectionDebtRows(rows);
  const closed=projected.filter(d=>d?.name&&!missing(d.currentBalance)&&Number(d.currentBalance)<=0).map(d=>d.name);
  const active=projected.filter(d=>d?.name&&!missing(d.currentBalance)&&Number(d.currentBalance)>0);
  const unconfirmedBalance=rows.filter(d=>d?.name&&!missing(d.currentBalance)&&d.balanceProvisional===true).map(d=>d.name);
  const noApr=active.filter(d=>missing(d.apr)||Number(d.apr)<0).map(d=>d.name);
  const noMinimum=active.filter(d=>missing(d.minPayment)||Number(d.minPayment)<=0).map(d=>d.name);
  // Mínimo que no cubre el interés del mes: con solo mínimos esa deuda nunca
  // baja, aunque tenga mínimo (PF-AUDIT-056). No cambia el cálculo, solo la razón.
  const minimumBelowInterest=active.filter(d=>!missing(d.minPayment)&&Number(d.minPayment)>0&&!missing(d.apr)&&Number(d.apr)>0)
    .map(d=>({name:d.name,minimum:Number(d.minPayment),interest:monthlyDebtInterest(Number(d.currentBalance),Number(d.apr))}))
    .filter(d=>d.interest!=null&&d.minimum<=d.interest);
  return {unknownBalance,closed,unconfirmedBalance,noApr,noMinimum,minimumBelowInterest,provisional:unknownBalance.length+unconfirmedBalance.length+noApr.length+noMinimum.length>0};
}

function nombres(names) {
  if (names.length <= 1) return names[0] || "";
  return `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}

/** Por qué «Solo mínimo» no termina: falta un mínimo, o un mínimo no cubre su interés. */
export function minimumOnlyReason({ noMinimum = [], minimumBelowInterest = [] } = {}) {
  if (noMinimum.length) return `${nombres(noMinimum)} ${noMinimum.length === 1 ? "no tiene" : "no tienen"} pago mínimo, así que con solo mínimos nunca se paga${noMinimum.length === 1 ? "" : "n"}`;
  if (minimumBelowInterest.length === 1) {
    const [d] = minimumBelowInterest;
    return `El mínimo de ${d.name} (${money(d.minimum)}) no cubre su interés (~${money(d.interest)}): con solo mínimos nunca se paga`;
  }
  if (minimumBelowInterest.length) return `Los mínimos de ${nombres(minimumBelowInterest.map(d => d.name))} no cubren su interés: con solo mínimos nunca se pagan`;
  return "No se puede calcular el interés total";
}

/** Por qué «Ahorro estimado en interés» no compara. */
export function savingsReason({ noMinimum = [], minimumBelowInterest = [] } = {}) {
  if (!noMinimum.length && minimumBelowInterest.length) {
    const lista = nombres(minimumBelowInterest.map(d => d.name));
    return minimumBelowInterest.length === 1
      ? `Sin comparación: el mínimo de ${lista} no cubre su interés`
      : `Sin comparación: los mínimos de ${lista} no cubren su interés`;
  }
  return "Se compara cuando todas las deudas tengan pago mínimo";
}
