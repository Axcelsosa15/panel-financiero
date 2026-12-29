/** Shared finite-horizon allocation for incremental debt, goal, purchase or
 * other cash proposals. The existing cash forecast is authoritative; nothing
 * is written, paid, transferred or counted as a funded goal here. */
import { analyzeStrategicRecovery } from "./strategicRecovery.js";

const MAX_REQUESTS = 240;
const MAX_CENTS = Math.floor(Number.MAX_SAFE_INTEGER / 1024);
const KINDS = new Set(["debt-extra", "goal-reserve", "purchase", "other"]);
const dollars = n => n / 100;

/** @param {unknown} value */
function exactCents(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || Number(value.toFixed(2)) !== value) return null;
  const n = Math.round(value * 100);
  return Number.isSafeInteger(n) && Math.abs(n) <= MAX_CENTS ? n : null;
}
const unavailable = reason => ({ status:"unavailable",reason,readOnly:true,allocations:[] });

/** @typedef {{id:string, kind:"debt-extra"|"goal-reserve"|"purchase"|"other", date:string, amount:number, priority:number, incremental:true, allowPartial:boolean}} CashRequest */
/** @typedef {Parameters<typeof analyzeStrategicRecovery>[0]} Forecast */

/** Every hypothetical outflow is conservatively treated as occurring before
 * all other events of its date and lowers every subsequent balance. The
 * available amount is the minimum remaining headroom through the selected
 * horizon, not today's balance or a closing-only measure. Explicit priority
 * is descending, then earliest dates, then stable ID. No implicit resource.
 * @param {Forecast} forecast
 * @param {CashRequest[]} requests
 * @param {{allowProvisionalPreview?:boolean}} [options]
 */
export function allocateStrategicCapacity(forecast, requests, options = {}) {
  const diagnosis = analyzeStrategicRecovery(forecast);
  if (!("baseline" in diagnosis)) return unavailable(diagnosis.reason);
  if (!Array.isArray(requests) || requests.length > MAX_REQUESTS ||
    options == null || typeof options !== "object" || Array.isArray(options) ||
    Object.keys(options).some(key=>key!=="allowProvisionalPreview") ||
    (Object.hasOwn(options,"allowProvisionalPreview") && typeof options.allowProvisionalPreview !== "boolean"))
    return unavailable("invalid-request-list");
  const floor = exactCents(forecast.floor);
  const dateIndex = new Map(forecast.rows.map((row,i)=>[row.date,i]));
  const seen = new Set();
  const normalized = [];
  for (const request of requests) {
    const amount = exactCents(request?.amount);
    if (!request || typeof request.id !== "string" || !request.id.trim() || request.id!==request.id.trim() ||
      request.id.length>80 || seen.has(request.id) || !KINDS.has(request.kind) ||
      !dateIndex.has(request.date) || amount==null || amount<=0 ||
      !Number.isSafeInteger(request.priority) || request.priority<0 || request.priority>100 ||
      request.incremental!==true || typeof request.allowPartial!=="boolean") return unavailable("invalid-or-duplicate-request");
    seen.add(request.id);
    normalized.push({id:request.id,kind:request.kind,date:request.date,
      amount,priority:request.priority,allowPartial:request.allowPartial,index:dateIndex.get(request.date)});
  }
  normalized.sort((a,b)=>b.priority-a.priority||a.date.localeCompare(b.date)||(a.id<b.id?-1:a.id>b.id?1:0));
  const headroom=forecast.rows.map(row=>exactCents(row.low)-floor);
  const remaining=[...headroom];
  const provisional=diagnosis.status==="provisional";
  const blocked=diagnosis.baseline.requiredUpfront>0?"baseline-below-floor":
    provisional&&!options.allowProvisionalPreview?"forecast-provisional":null;
  const allocations=[];
  let allocatedTotal=0;
  for(const request of normalized) {
    const available=Math.max(0,Math.min(...remaining.slice(request.index)));
    const allocated=blocked?0:request.amount<=available?request.amount:
      request.allowPartial?available:0;
    // Each accepted cent can reduce the available capacity only once.
    if(allocated) {
      for(let i=request.index;i<remaining.length;i++) remaining[i]-=allocated;
      allocatedTotal+=allocated;
    }
    const reason=blocked||(allocated===request.amount?"fully-modeled":allocated>0?"partial-modeled":"insufficient-headroom");
    allocations.push({id:request.id,kind:request.kind,date:request.date,priority:request.priority,
      requested:dollars(request.amount),allocated:dollars(allocated),unallocated:dollars(request.amount-allocated),
      availableBefore:dollars(available),reason});
  }
  let suffix=Infinity;
  const capacity=remaining.map((_,i)=>remaining.length-1-i).map(i=>{
    suffix=Math.min(suffix,remaining[i]);
    return {date:forecast.rows[i].date,headroom:dollars(remaining[i]),
      additionalCapacity:blocked?0:dollars(Math.max(0,suffix))};
  }).reverse();
  return {
    status:blocked?"blocked":provisional?"provisional":"modeled",
    reason:blocked,provisional,readOnly:true,modelOnly:true,
    policy:"priority-then-date-then-id",floor:diagnosis.floor,
    baseline:diagnosis.baseline,horizon:forecast.rows.at(-1).date,
    allocations,allocatedTotal:dollars(allocatedTotal),capacity,
    projectedMinimum:dollars(Math.min(...remaining)+floor),
    projectedClosing:dollars(exactCents(forecast.closing)-allocatedTotal),
  };
}
