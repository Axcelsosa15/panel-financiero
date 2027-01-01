import { centsOf } from "./financePrimitives.js";

/** AUD-027: same expense warning threshold for Presupuesto and Topes.
 * Compare recorded cents, never the rounded percentage used to draw a bar.
 * limit - floor(limit/5) is exactly ceil(80% of limit) without overflow from
 * multiplication. No rule for income goals (a separate 90% contract).
 */
export function expenseLimitLevel(limit, spent) {
  const cap = centsOf(limit), used = centsOf(spent);
  if (!Number.isSafeInteger(cap) || cap <= 0 || !Number.isSafeInteger(used)) return null;
  if (used > cap) return "pasado";
  if (used >= cap - Math.floor(cap / 5)) return "apretado";
  return "bien";
}

/** Keep the ordinary rounded display, except where it would imply that an
 * exact cent crossing happened before (80%) or after (100%) it really did. */
export function expenseLimitPercentText(limit, spent) {
  const level = expenseLimitLevel(limit, spent);
  if (!level) return null;
  const rounded = Math.round(centsOf(spent) / centsOf(limit) * 100);
  if (level === "bien" && rounded >= 80) return "<80%";
  if (level === "pasado" && rounded <= 100) return ">100%";
  return `${rounded}%`;
}
