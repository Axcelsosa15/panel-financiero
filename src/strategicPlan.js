/** Read-only entry point for planning across Cheque, Presupuesto, Pasivos
 * and Metas. Explicit incremental proposals share the canonical cash
 * forecast; neither a hypothetical reserve nor its allocation is a payment.
 */
import { buildCashForecast } from "./cashForecast.js";
import { allocateStrategicCapacity } from "../server/strategicAllocation.js";

/** @param {Parameters<typeof buildCashForecast>[0]} state
 * @param {Parameters<typeof allocateStrategicCapacity>[1]} requests
 * @param {{days?:30|60|90, allowProvisionalPreview?:boolean}} [options]
 */
export function buildStrategicPlan(state,requests,{days=90,allowProvisionalPreview=false}={}) {
  // No arbitrary alternate cash/paycheck/weekly settings: the plan starts
  // from the same stored-data projection as the ordinary cash forecast.
  const forecast=buildCashForecast(state,{days});
  return allocateStrategicCapacity(forecast,requests,{allowProvisionalPreview});
}
