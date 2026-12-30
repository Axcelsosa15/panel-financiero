/** Exact-cent, read-only recovery analysis over the canonical cash forecast.
 * No balances, dates, paychecks or obligations are invented or persisted.
 * Optional levers are explicitly bounded scenarios, never authorized actions.
 */
const MAX_CENTS = Math.floor(Number.MAX_SAFE_INTEGER / 1024);
const own = (value, name) => Object.hasOwn(value, name);

/** @param {unknown} value */
function moneyCents(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || Number(value.toFixed(2)) !== value) return null;
  const n = Math.round(value * 100);
  return Number.isSafeInteger(n) && Math.abs(n) <= MAX_CENTS ? n : null;
}

/** @param {unknown} value */
function civilDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const n = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(n) && new Date(n).toISOString().slice(0, 10) === value ? n : null;
}
const dollars = n => n / 100;
const unavailable = reason => ({ status: "unavailable", reason, readOnly: true });

/** @typedef {{date: string, opening: number, low: number, closing: number, outgoing: number, incoming: number, weekly: number, payday: boolean}} ForecastDay */
/** @typedef {{today: string, days: number, start: number|null, floor: number|null, minimum: number|null, closing: number|null, rows: ForecastDay[], provisional: boolean, invalidScenario?: boolean, cashUnknown?: boolean, warnings?: string[]}} RecoveryForecast */
/** @typedef {{maxWeeklyCut?: number, maxExtraPerPaycheck?: number}} RecoveryLimits */

/** The forecast has a documented conservative ordering: known obligations
 * first, deposit(s) afterward, then weekly budget. Validate that exact
 * contract rather than silently computing an alternate account balance.
 * @param {RecoveryForecast} forecast
 */
function normalize(forecast) {
  if (!forecast || forecast.cashUnknown || forecast.invalidScenario || !Array.isArray(forecast.rows) ||
    forecast.rows.length !== forecast.days || forecast.rows.length < 1 || forecast.rows.length > 90 ||
    typeof forecast.provisional !== "boolean") return null;
  const floor = moneyCents(forecast.floor), start = moneyCents(forecast.start);
  const reportedMinimum = moneyCents(forecast.minimum), reportedClosing = moneyCents(forecast.closing);
  if (floor == null || floor < 0 || start == null || reportedMinimum == null || reportedClosing == null) return null;
  const firstDay = civilDay(forecast.today);
  if (firstDay == null) return null;
  const rows = [];
  let previous = start;
  for (let i = 0; i < forecast.rows.length; i++) {
    const row = forecast.rows[i];
    if (!row || civilDay(row.date) !== firstDay + i * 86400000 || typeof row.payday !== "boolean") return null;
    const opening = moneyCents(row.opening), low = moneyCents(row.low), closing = moneyCents(row.closing);
    const outgoing = moneyCents(row.outgoing), incoming = moneyCents(row.incoming), weekly = moneyCents(row.weekly);
    if (opening == null || low == null || closing == null || outgoing == null || incoming == null || weekly == null ||
      outgoing < 0 || incoming < 0 || weekly < 0) return null;
    // Cheque may reserve essentials/extra before the first row. Such a
    // reservation is already reflected in its opening; never deduct it twice.
    if ((i === 0 ? opening > previous : opening !== previous) ||
      closing !== opening - outgoing + incoming - weekly ||
      low !== Math.min(opening, opening - outgoing, closing)) return null;
    rows.push({ date: row.date, opening, low, closing, outgoing, incoming, weekly, payday: row.payday });
    previous = closing;
  }
  if (reportedMinimum !== Math.min(...rows.map(row => row.low)) || reportedClosing !== previous) return null;
  return { rows, floor };
}

/** Replaying only the delta keeps the authoritative forecast intact. Each
 * virtual improvement happens at its actual stage, never before a same-day
 * bill. A cut affects only the explicitly modeled weekly spending envelope.
 * @param {ReturnType<typeof normalize> & {}} data
 * @param {number} cut
 * @param {number} extra
 */
function replay(data, cut, extra) {
  let improvement = 0, minimum = Infinity, minimumDate = "", cumulative = 0;
  let totalCut = 0, totalExtra = 0, firstBelowFloor = null, firstDeficit = null;
  const milestones = [];
  for (const row of data.rows) {
    const saved = Math.min(row.weekly, cut);
    const added = row.payday ? extra : 0;
    const beforeBills = row.opening + improvement;
    const afterBills = beforeBills - row.outgoing;
    const closing = row.closing + improvement + added + saved;
    const low = Math.min(beforeBills, afterBills, closing);
    if (low < minimum) { minimum = low; minimumDate = row.date; }
    if (low < data.floor && firstBelowFloor == null) firstBelowFloor = row.date;
    if (low < 0 && firstDeficit == null) firstDeficit = row.date;
    const needed = Math.max(0, data.floor - low);
    if (needed > cumulative) {
      milestones.push({ date: row.date, additional: dollars(needed - cumulative), cumulative: dollars(needed) });
      cumulative = needed;
    }
    improvement += added + saved;
    totalCut += saved;
    totalExtra += added;
  }
  return {
    minimum: dollars(minimum), minimumDate, closing: dollars(data.rows.at(-1).closing + improvement),
    firstBelowFloor, firstDeficit, requiredUpfront: dollars(cumulative), milestones,
    totalWeeklyCut: dollars(totalCut), totalExtraIncome: dollars(totalExtra),
  };
}

/** Find the least cent amount that satisfies a monotone constraint.
 * Caller must have verified that upper satisfies it. */
function minimumPassing(upper, passes) {
  let lo = 0, hi = upper;
  while (lo < hi) {
    const mid = lo + Math.floor((hi - lo) / 2);
    if (passes(mid)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** @param {RecoveryForecast} forecast @param {RecoveryLimits} [limits] */
export function analyzeStrategicRecovery(forecast, limits = {}) {
  const data = normalize(forecast);
  if (!data) return unavailable("forecast-incomplete-or-inconsistent");
  if (limits == null || typeof limits !== "object" || Array.isArray(limits) ||
    Object.keys(limits).some(key => key !== "maxWeeklyCut" && key !== "maxExtraPerPaycheck")) return unavailable("invalid-scenario-limits");
  const cutLimit = own(limits, "maxWeeklyCut") ? moneyCents(limits.maxWeeklyCut) : 0;
  const extraLimit = own(limits, "maxExtraPerPaycheck") ? moneyCents(limits.maxExtraPerPaycheck) : 0;
  if (cutLimit == null || cutLimit < 0 || extraLimit == null || extraLimit < 0) return unavailable("invalid-scenario-limits");
  const baseline = replay(data, 0, 0);
  const upperCut = Math.min(cutLimit, Math.max(...data.rows.map(row => row.weekly)));
  const upperExtra = data.rows.some(row => row.payday) ? extraLimit : 0;
  let cut = upperCut, extra = upperExtra;
  const maximum = cut || extra ? replay(data, cut, extra) : baseline;
  if (maximum.requiredUpfront === 0) {
    // Lexicographic policy: minimize extra income first, then spending cut.
    // This is an exact optimum for those two bounds and this scenario only.
    extra = minimumPassing(upperExtra, n => replay(data, upperCut, n).requiredUpfront === 0);
    cut = minimumPassing(upperCut, n => replay(data, n, extra).requiredUpfront === 0);
  }
  const scenario = cut || extra ? (cut === upperCut && extra === upperExtra ? maximum : replay(data, cut, extra)) : baseline;
  // An incomplete/provisional forecast cannot establish actual feasibility.
  // The numerical deficit remains useful, marked conditional on inputs.
  return {
    status: forecast.provisional ? "provisional" : baseline.requiredUpfront === 0 ? "covered" : "shortfall",
    confidence: forecast.provisional ? "provisional" : "modeled",
    floor: dollars(data.floor), baseline,
    limits: { maxWeeklyCut: dollars(cutLimit), maxExtraPerPaycheck: dollars(extraLimit) },
    scenario: {
      ...scenario, weeklyCut: dollars(cut), extraPerPaycheck: dollars(extra),
      modeledFloorCovered: scenario.requiredUpfront === 0,
      objective: scenario.requiredUpfront === 0 ? "min-extra-then-cut" : "max-bounded-relief", conditional: true,
    },
    modelOnly: true, readOnly: true,
  };
}
