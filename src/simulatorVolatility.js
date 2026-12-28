/** Dispersión semanal observada, no probabilidad ni cambio de plan.
 * Usa movimientos efectivos ya reconciliados por compute(), no previsiones.
 * Semanas civiles cerradas lunes-domingo; sin evidencia no equivale a $0.
 */
import { FLOW_SECTIONS, isTransfer } from "../server/ledgerRules.js";
import { AMOUNT_MAX } from "../server/fieldParsers.js";
import { exactTransferCents } from "./transferEvidence.js";
import { shiftDay, validDate } from "./financialMap.js";
import { evaluar } from "./simuladorEscenarios.js";

const WEEKS = 12;
const MIN_SAMPLE = 4;
const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);
const MAX_PLAN_CENTS = 100000000000n; // mismo límite por importe que Cheque
const list = (v) => Array.isArray(v) ? v : [];
function storedCents(value) {
  const rounded = exactTransferCents(value);
  return rounded != null && rounded >= 0 && rounded <= AMOUNT_MAX * 100
    ? BigInt(rounded) : null;
}
function monday(date) {
  return shiftDay(date, -((new Date(date + "T00:00:00Z").getUTCDay() + 6) % 7));
}
function monthKey(month) {
  const year = month?.year, m = month?.month;
  return Number.isInteger(year) && year >= 1000 && year <= 9999 && Number.isInteger(m) && m >= 1 && m <= 12
    ? `${year}-${String(m).padStart(2, "0")}` : null;
}
/** sqrt(numerator / denominator), redondeada al centavo más cercano,
 * sin aproximar la varianza ni sumar decimales binarios. */
function roundedSqrt(numerator, denominator) {
  let low = 0n, high = 1n;
  while (high * high * denominator <= numerator) high *= 2n;
  while (high - low > 1n) {
    const mid = (low + high) / 2n;
    if (mid * mid * denominator <= numerator) low = mid;
    else high = mid;
  }
  return 4n * numerator >= denominator * (2n * low + 1n) ** 2n ? low + 1n : low;
}
const roundRatio = (num, den) => (2n * num + den) / (2n * den);

export function weeklySpendDeviation(state) {
  const today = state?.today;
  const unknown = { status: "insufficient", n: 0, from: null, to: null, weeks: [], meanCents: null, sigmaCents: null, sigma2Cents: null, invalidRows: 0, invalidWeeks: 0, duplicateRows: 0, unobservedWeeks: WEEKS, provisional: true };
  if (!validDate(today)) return unknown;
  const end = monday(today), from = shiftDay(end, -7 * WEEKS), to = shiftDay(end, -1);
  const ledger = list(state.ledger);
  const months = new Set(ledger.map(r => monthKey(r.month)).filter(Boolean));
  const buckets = new Map(Array.from({length: WEEKS}, (_, i) => {
    const start = shiftDay(from, i * 7), last = shiftDay(start, 6);
    const covered = months.has(start.slice(0, 7)) && months.has(last.slice(0, 7));
    return [start, {start, end: last, covered, observed: false, bad: false, cents: 0n}];
  }));
  let invalidRows = 0, duplicateRows = 0;
  const seen = new Map();
  for (const record of ledger) {
    const key = monthKey(record.month);
    for (const txn of list(record.transactions)) {
      if (!txn || isTransfer(txn) || !FLOW_SECTIONS.has(txn.section)) continue;
      if (!validDate(txn.date)) {
        if (txn.section === "variable" && (!key || (key >= from.slice(0,7) && key <= to.slice(0,7)))) invalidRows++;
        continue;
      }
      if (txn.date < from || txn.date > to) continue;
      const week = buckets.get(monday(txn.date));
      if (!week) continue;
      // A legacy string alias of a numeric identity is ambiguous too.
      // Do not let either observed week become trustworthy when a reference
      // appears more than once.
      const id = (typeof txn.id === "number" || typeof txn.id === "string") ? String(txn.id) : null;
      if (id != null && seen.has(id)) {
        duplicateRows++;
        week.bad = true;
        seen.get(id).bad = true;
        continue;
      }
      if (id != null) seen.set(id, week);
      if (!Number.isSafeInteger(txn.id) || txn.id <= 0) {
        invalidRows++;
        week.bad = true;
        continue;
      }
      const amount = storedCents(txn.amount);
      if (amount == null) {
        if (txn.section === "variable") { invalidRows++; week.bad = true; }
        continue;
      }
      week.observed = true;
      if (txn.section === "variable") week.cents += amount;
    }
  }
  /** @type {bigint[]} */
  const values = [];
  const weeks = [...buckets.values()].map(w => {
    const status = w.bad || w.cents > MAX_SAFE ? "invalid" : w.covered && w.observed ? "observed" : "unobserved";
    if (status === "observed") values.push(w.cents);
    return {start:w.start, end:w.end, status, cents: status === "observed" ? Number(w.cents) : null};
  });
  const n = values.length, invalidWeeks = weeks.filter(w => w.status === "invalid").length;
  const unobservedWeeks = WEEKS - n - invalidWeeks;
  const sum = values.reduce((s, v) => s + v, 0n), count = BigInt(n);
  const mean = n ? roundRatio(sum, count) : null;
  // n*sum(x²) - sum(x)² / n(n-1), varianza muestral.
  const numerator = count * values.reduce((s, v) => s + v * v, 0n) - sum * sum;
  const sigma = n >= MIN_SAMPLE ? roundedSqrt(numerator, count * (count - 1n)) : null;
  // Redondear 2σ desde la varianza original, no multiplicar un σ ya redondeado.
  const sigma2 = n >= MIN_SAMPLE ? roundedSqrt(4n * numerator, count * (count - 1n)) : null;
  const safe = sigma != null && sigma <= MAX_SAFE && sigma2 != null && sigma2 <= MAX_SAFE && mean != null && mean <= MAX_SAFE;
  return {...unknown, status: safe ? "ready" : "insufficient", n, from, to, weeks, invalidRows, invalidWeeks, duplicateRows, unobservedWeeks,
    meanCents: mean != null && mean <= MAX_SAFE ? Number(mean) : null, sigmaCents: safe ? Number(sigma) : null, sigma2Cents: safe ? Number(sigma2) : null,
    provisional: unobservedWeeks > 0 || invalidWeeks > 0 || invalidRows > 0 || duplicateRows > 0 || list(state.reconciliationConflictKeys).length > 0};
}

/** Mantén entradas, deudas y reservas iguales; cambia SOLO el gasto semanal
 * configurado en Cheque por -1σ, plan, +1σ y +2σ para prueba de sensibilidad.
 * No representa intervalos de confianza ni una probabilidad de quedarse corto.
 */
export function volatilityScenarios(state, cheque, sample = weeklySpendDeviation(state)) {
  if (sample.status !== "ready" || !Number.isSafeInteger(sample.sigmaCents) || sample.sigmaCents < 0 || !Number.isSafeInteger(sample.sigma2Cents) || sample.sigma2Cents < 0) return {status:"insufficient",sample,scenarios:[]};
  const raw = String(cheque?.weekly ?? "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(raw) || Number(raw) > 1e9) return {status:"missing-plan",sample,scenarios:[]};
  const base = BigInt(Math.round(Number(raw) * 100));
  const sigma = BigInt(sample.sigmaCents);
  const offsets = [-1,0,1,2];
  const amounts = [base-sigma, base, base+sigma, base+BigInt(sample.sigma2Cents)].map(c => c < 0n ? 0n : c);
  if (amounts.some(c => c > MAX_PLAN_CENTS)) return {status:"out-of-range",sample,scenarios:[]};
  const scenarios = [];
  for (let i=0; i<offsets.length; i++) {
    const weekly = Number(amounts[i]), result = evaluar(state,{...cheque,weekly:(weekly/100).toFixed(2)});
    if (result.error || result.problema || result.faltan?.length || !result.curva) return {status:"missing-plan",sample,scenarios:[]};
    scenarios.push({sigmaMultiple:offsets[i], weeklyCents:weekly, deltaCents:weekly-Number(base),
      low:result.bajo, lowDate:result.fechaBajo, shortfallDate:result.falta, shortfall:result.cuanto, line:result.linea});
  }
  return {status:"ready",sample,scenarios};
}
