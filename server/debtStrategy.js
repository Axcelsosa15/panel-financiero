/** Canonical strategies persisted by the plan. Unknown legacy values retain the existing Avalanche fallback. */
export const DEBT_STRATEGIES = Object.freeze(["Avalancha", "Bola de nieve", "Híbrida"]);
export function normalizeDebtStrategy(value) {
  return DEBT_STRATEGIES.includes(value) ? value : "Avalancha";
}
