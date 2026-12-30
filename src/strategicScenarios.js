/** Read-only sensitivity comparison over one computed household snapshot.
 * The existing canonical forecast owns all scheduling and liquidity math.
 * Variants may change explicit spending/next deposit assumptions or delay
 * the next deposit only; never replace actual cash, floor or obligations.
 */
import { buildCashForecast } from "./cashForecast.js";
import { analyzeStrategicRecovery } from "../server/strategicRecovery.js";
import { validDate } from "./financialMap.js";

const own = (o, k) => Object.hasOwn(o, k);
const unavailable = reason => ({ status: "unavailable", reason, modelOnly: true, readOnly: true });
const fields = new Set(["id", "label", "weekly", "nextNet", "nextPaydayDelayDays", "maxWeeklyCut", "maxExtraPerPaycheck"]);

/** @param {unknown} value */
function explicitMoney(value) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const raw = String(value).trim();
  if (raw.length > 24 || !/^\d+(\.\d{1,2})?$/.test(raw) || !Number.isFinite(Number(raw)) || Number(raw) > 1e9) return null;
  const [whole, fraction = ""] = raw.split(".");
  const amount = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  return Number(amount) / 100;
}

const cents = n => Math.round(n * 100);
const delta = (a, b) => (cents(a) - cents(b)) / 100;

/**
 * @typedef {{id:string,label?:string,weekly?:string|number,nextNet?:string|number,nextPaydayDelayDays?:number,maxWeeklyCut?:string|number,maxExtraPerPaycheck?:string|number}} RecoveryVariant
 * @typedef {{days?:number,variants:RecoveryVariant[]}} ComparisonOptions
 */

/** @param {Parameters<typeof buildCashForecast>[0]} state @param {ComparisonOptions} options */
export function compareRecoveryScenarios(state, options) {
  if (!state || !validDate(state.today) || !Array.isArray(state.accounts?.rows) || !Array.isArray(state.ledger) || !Array.isArray(state.debts?.rows) || !Array.isArray(state.budget?.fijo?.lines))
    return unavailable("invalid-household-snapshot");
  if (!options || typeof options !== "object" || Array.isArray(options) ||
      Object.keys(options).some(k => k !== "days" && k !== "variants")) return unavailable("invalid-comparison");
  const days = options.days == null && !own(options,"days") ? 30 : options.days;
  const variants = options.variants;
  if (!Number.isInteger(days) || days < 1 || days > 90 || !Array.isArray(variants) || !variants.length || variants.length > 12)
    return unavailable("invalid-comparison");
  const ids = new Set(["baseline"]);
  for (const variant of variants) {
    if (!variant || typeof variant !== "object" || Array.isArray(variant) ||
        typeof variant.id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(variant.id) || ids.has(variant.id))
      return unavailable("invalid-or-duplicate-variant-id");
    ids.add(variant.id);
  }
  const base = buildCashForecast(state, { days });
  if (base.recovery.status === "unavailable") return unavailable("baseline-incomplete");
  const reference = base.recovery.baseline;
  const baseline = { id:"baseline", confidence:base.recovery.confidence, timing:base.payday,
    weekly:base.weekly, nextNet:base.nextNet, floor:base.floor, result:reference, warnings:base.warnings };
  const outcomes = variants.map(variant => {
    const invalid = reason => ({id:variant.id,status:"unavailable",reason,conditional:true});
    if (Object.keys(variant).some(k=>!fields.has(k)) ||
        (own(variant,"label") && (typeof variant.label !== "string" || !variant.label.trim() || variant.label.length>120)))
      return invalid("invalid-variant");
    const assumptions = {};
    for (const k of ["weekly","nextNet","maxWeeklyCut","maxExtraPerPaycheck"]) {
      if (!own(variant,k)) continue;
      const amount = explicitMoney(variant[k]);
      if (amount == null) return invalid("invalid-amount");
      assumptions[k] = amount;
    }
    if (own(variant,"nextPaydayDelayDays")) {
      if (!Number.isInteger(variant.nextPaydayDelayDays) || variant.nextPaydayDelayDays<0 || variant.nextPaydayDelayDays>6)
        return invalid("invalid-delay");
      assumptions.nextPaydayDelayDays = variant.nextPaydayDelayDays;
    }
    if (!Object.keys(assumptions).length) return invalid("missing-explicit-assumption");
    const config = {days};
    for (const k of ["weekly","nextNet","nextPaydayDelayDays"]) if (own(assumptions,k)) config[k] = assumptions[k];
    const forecast = buildCashForecast(state, config);
    const bounds = {};
    for (const k of ["maxWeeklyCut","maxExtraPerPaycheck"]) if (own(assumptions,k)) bounds[k]=assumptions[k];
    const recovery = analyzeStrategicRecovery(forecast,bounds);
    if (recovery.status === "unavailable") return invalid(recovery.reason);
    const projected = recovery.scenario;
    const confidence = base.recovery.confidence === "provisional" || recovery.confidence === "provisional" ? "provisional" : "modeled";
    return {id:variant.id,label:variant.label||variant.id,conditional:true,status:confidence,
      assumptions,timing:forecast.timingScenario||null,effectiveWeekly:forecast.weekly,effectiveNextNet:forecast.nextNet,
      beforeBoundedRelief:recovery.baseline,result:projected,
      differenceFromBaseline:{requiredUpfrontReduction:delta(reference.requiredUpfront,projected.requiredUpfront),
        minimumImprovement:delta(projected.minimum,reference.minimum),closingImprovement:delta(projected.closing,reference.closing)},
      warnings:forecast.warnings};
  });
  // Do not call a partial/provisional comparison the best solution. For a
  // complete modeled comparison retain all ties, including doing nothing;
  // capital required is one explicit criterion, not a financial recommendation.
  const modeled = outcomes.flatMap(x=>x.status === "modeled" && "result" in x ? [{id:x.id,required:x.result.requiredUpfront}] : []);
  const complete = baseline.confidence === "modeled" && modeled.length === outcomes.length;
  let lowestCapitalRequired = null;
  if (complete) {
    const candidates = [{id:"baseline",required:reference.requiredUpfront}, ...modeled];
    const amount = Math.min(...candidates.map(x=>x.required));
    lowestCapitalRequired = {amount,ids:candidates.filter(x=>x.required===amount).map(x=>x.id),criterion:"modeled-required-upfront"};
  }
  return {status:complete?"modeled":"provisional",today:base.today,horizon:base.horizon,days,
    baseline,variants:outcomes,lowestCapitalRequired,conditional:true,modelOnly:true,readOnly:true};
}
