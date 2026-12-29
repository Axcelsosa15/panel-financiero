/**
 * Calendario puro de Suscripciones (USD). Contrato, no libro mayor:
 * únicamente proyecta ocurrencias. No crea movimientos, reservas, fijos,
 * borradores ni estado persistente. Fechas civiles, importes en minor units.
 *
 * La identidad del ciclo depende del ancla y frecuencia fijas del contrato,
 * nunca del precio, pausa o rango de consulta. Cambios de frecuencia y
 * reprogramación de una cuota requieren una capa explícita posterior.
 */
import { AMOUNT_MAX } from "./fieldParsers.js";
import { validDate, shiftDay, shiftMonth } from "../src/financialMap.js";

const DAY = 86_400_000;
const MAX_DAYS = 3660;
const MAX_TERMS = 240;
const MAX_PAUSES = 240;
const ID = /^[a-f0-9]{32}$/;
const unitMax = { week:52, month:12, year:10 };
const unitsPerYear = { week:52, month:12, year:1 };
const date = value => validDate(value) && value >= "1900-01-01" && value <= "9998-12-31";
const dayIndex = value => Date.parse(value+"T00:00:00Z")/DAY;
const monthIndex = value => Number(value.slice(0,4))*12+Number(value.slice(5,7))-1;
const minor = value => value === null || Number.isSafeInteger(value) && value >= 0 && value <= AMOUNT_MAX*100;
const error = reason => ({ ok:false, reason, occurrences:[], knownDueCents:null, potentialTrialCents:null });

/** Validate without normalizing invalid dates, amounts or identities to defaults. */
export function subscriptionScheduleError(contract) {
  if (!contract || typeof contract !== "object" || Array.isArray(contract)
      || typeof contract.creationId !== "string" || !ID.test(contract.creationId)) return "identidad-invalida";
  if (contract.currency !== "USD") return "moneda-no-compatible";
  if (!date(contract.anchorDate)) return "ancla-invalida";
  if (!Object.hasOwn(unitMax,contract.intervalUnit) || !Number.isSafeInteger(contract.intervalCount)
      || contract.intervalCount < 1 || contract.intervalCount > unitMax[contract.intervalUnit]) return "frecuencia-invalida";
  // Last-day policy is explicit and cannot silently roll February into March.
  if (contract.calendarPolicy !== "last-day") return "politica-calendario-invalida";
  if (contract.cancelAt != null && (!date(contract.cancelAt) || contract.cancelAt < contract.anchorDate)) return "cancelacion-invalida";
  if (contract.trialUntil != null && (!date(contract.trialUntil) || contract.trialUntil < contract.anchorDate)) return "prueba-invalida";
  if (!Array.isArray(contract.terms) || contract.terms.length > MAX_TERMS) return "terminos-invalidos";
  let previousTerm="";
  for (const term of contract.terms) {
    if (!term || !date(term.effectiveFrom) || term.effectiveFrom <= previousTerm || !minor(term.amountMinor)) return "terminos-invalidos";
    previousTerm=term.effectiveFrom;
  }
  if (!Array.isArray(contract.pauses) || contract.pauses.length > MAX_PAUSES) return "pausas-invalidas";
  let previousEnd="";
  for (const pause of contract.pauses) {
    if (!pause || !date(pause.from) || pause.from < previousEnd || (pause.until !== null && (!date(pause.until) || pause.until <= pause.from))) return "pausas-invalidas";
    previousEnd=pause.until ?? "9999-01-01";
  }
  return null;
}

function amountAt(contract, on) {
  // Last effective price, with explicit missing/unknown distinct from zero.
  let term=null;
  for (const item of contract.terms) {
    if (item.effectiveFrom > on) break;
    term=item;
  }
  return { amountMinor:term?.amountMinor ?? null, effectiveFrom:term?.effectiveFrom ?? null };
}

function suppressed(contract, on) {
  return (contract.cancelAt != null && on >= contract.cancelAt)
    || contract.pauses.some(pause=>on>=pause.from&&(pause.until===null||on<pause.until));
}

function civilAt(contract, cycle) {
  return contract.intervalUnit === "week"
    ? shiftDay(contract.anchorDate, cycle*contract.intervalCount*7)
    : shiftMonth(contract.anchorDate, cycle*contract.intervalCount*(contract.intervalUnit==="year"?12:1));
}

/** First candidate near the requested range; never walk from the original year. */
function firstCycle(contract, from) {
  const distance=contract.intervalUnit==="week"
    ? (dayIndex(from)-dayIndex(contract.anchorDate))/7
    : (monthIndex(from)-monthIndex(contract.anchorDate))/(contract.intervalUnit==="year"?12:1);
  return Math.max(0, Math.floor(distance/contract.intervalCount));
}

/** [from,to), at most ten years. No real obligation is certified by a trial.
 * @param {any} contract
 * @param {{from?:string,to?:string}} [window]
 */
export function subscriptionForecast(contract, {from,to} = {}) {
  const invalid=subscriptionScheduleError(contract);
  if (invalid) return error(invalid);
  if (!date(from)||!date(to)||from>=to||dayIndex(to)-dayIndex(from)>MAX_DAYS) return error("ventana-invalida");
  if (to<=contract.anchorDate || (contract.cancelAt != null && from>=contract.cancelAt)) {
    return {ok:true,occurrences:[],knownDueCents:0,potentialTrialCents:0,unknownDue:0,unknownTrial:0,provisional:false};
  }
  let cycle=firstCycle(contract,from), knownDueCents=0, potentialTrialCents=0, unknownDue=0, unknownTrial=0;
  const occurrences=[];
  // At most ceil(3660 / 7)+2 loops, monthly/yearly fewer; no unbounded history.
  for (;;) {
    const on=civilAt(contract,cycle);
    if (!date(on)||on>=to||(contract.cancelAt != null&&on>=contract.cancelAt)) break;
    if (on>=from&&!suppressed(contract,on)) {
      const trial=contract.trialUntil!=null&&on<contract.trialUntil;
      const price=amountAt(contract,on);
      const occurrence={key:`${contract.creationId}:${cycle}`,cycle,date:on,
        amountMinor:price.amountMinor,termsEffectiveFrom:price.effectiveFrom,
        kind:trial?"trial-potential":"scheduled"};
      occurrences.push(occurrence);
      if (trial) {
        if (price.amountMinor===null) unknownTrial++; else potentialTrialCents+=price.amountMinor;
      } else {
        if (price.amountMinor===null) unknownDue++; else knownDueCents+=price.amountMinor;
      }
    }
    cycle++;
  }
  return {ok:true,occurrences,knownDueCents,potentialTrialCents,unknownDue,unknownTrial,
    provisional:unknownDue>0||unknownTrial>0};
}

/** Each reference is independently rounded from its rational annualized rate.
 * 52/26 weeks are conventional; real calendar forecast may contain 53/27.
 * Never use a future reference as verified spending or as today's cash. */
export function subscriptionReference(contract, asOf) {
  const invalid=subscriptionScheduleError(contract);
  if (invalid||!date(asOf)) return {ok:false,reason:invalid||"fecha-invalida"};
  if (asOf<contract.anchorDate||suppressed(contract,asOf)) return {ok:true,kind:"inactive",annualCents:null,monthlyCents:null,weeklyCents:null};
  const {amountMinor,effectiveFrom}=amountAt(contract,asOf);
  const kind=contract.trialUntil!=null&&asOf<contract.trialUntil?"trial-potential":"reference";
  if (amountMinor===null) return {ok:true,kind,termsEffectiveFrom:effectiveFrom,annualCents:null,monthlyCents:null,weeklyCents:null};
  const numerator=BigInt(amountMinor)*BigInt(unitsPerYear[contract.intervalUnit]);
  const denominator=BigInt(contract.intervalCount);
  const rounded=divider=>{
    const den=denominator*BigInt(divider);
    return Number((2n*numerator+den)/(2n*den));
  };
  return {ok:true,kind,termsEffectiveFrom:effectiveFrom,annualCents:rounded(1),monthlyCents:rounded(12),weeklyCents:rounded(52)};
}
