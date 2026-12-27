import { accountAmount } from "../cuentasStats.js";
import { exactTransferCents } from "../transferEvidence.js";

/** Selected bank links must be one-to-one before a projected balance is meaningful. */
export function reviewProgress(elegidas) {
  const enlaces = new Map();
  const pendientes = new Set();
  for (const { fila, accion } of elegidas) {
    if (fila.grupo === "fuera") continue;
    if (!accion) pendientes.add(fila.ref);
    if (accion?.startsWith("enlazar:")) {
      const refs = enlaces.get(accion) || [];
      refs.push(fila.ref);
      enlaces.set(accion, refs);
    }
  }
  const conflictos = new Set([...enlaces.values()].filter(refs => refs.length > 1).flat());
  return { pendientes, conflictos, porResolver: new Set([...pendientes, ...conflictos]) };
}

/** The recorded ledger delta can be computed with a missing opening balance,
 * but it is not the observed account balance. Never show that nominal sum as
 * confirmed. A bank balance entered by the user can confirm the opening
 * explicitly, including when it coincides with the nominal sum. */
export function bankBalanceReview(account, delta, input) {
  const parsed = accountAmount(String(input ?? "").replace(/−/g, "-"));
  const banco = parsed.error ? null : exactTransferCents(parsed.value);
  const apertura = exactTransferCents(account?.openingBalance);
  const aperturaAusente = Boolean(account) && (account.openingBalance == null || account.openingBalance === "");
  const nominal = exactTransferCents(account?.balanceToday);
  const previsto = nominal != null && Number.isSafeInteger(delta) && Number.isSafeInteger(nominal + delta) ? nominal + delta : null;
  const antes = apertura != null ? nominal : null;
  const despues = antes != null ? previsto : null;
  const diferencia = banco != null && despues != null && Number.isSafeInteger(banco - despues) ? banco - despues : null;
  const ajusteExacto = banco != null && previsto != null && Number.isSafeInteger(banco - previsto);
  const puedeAjustar = ajusteExacto && (aperturaAusente || diferencia != null && diferencia !== 0);
  return { antes, despues, banco, diferencia, aperturaAusente, puedeAjustar, error: parsed.error };
}
