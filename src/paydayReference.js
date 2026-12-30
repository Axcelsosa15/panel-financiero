import { shiftDay, validDate } from "./financialMap.js";

/** The suggested weekly payday used by Cheque: strictly the next Friday.
 * A civil date only, never a recorded deposit or a customer's edited plan. */
export function nextPaydayReference(today) {
  if (!validDate(today)) return "";
  const weekday = new Date(today + "T00:00:00Z").getUTCDay();
  return shiftDay(today, (5 - weekday + 7) % 7 || 7);
}
