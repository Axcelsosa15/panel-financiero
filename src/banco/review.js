import { textoRecortado } from "./csv.js";
import { reglaPara, textoRegla, MAX_REGLAS, TEXTO_MAX } from "../../server/reglasSettings.js";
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

/** A confirmation only applies to these exact partial-statement matches and
 * this account. No raw bank ID, new reference format or persistent approval. */
export function revisionIdentidad(filas, cuentaId, aprobada = null) {
  const coincidencias = filas.filter(fila=>fila.identidadSinConfirmar);
  const firma = JSON.stringify([cuentaId, coincidencias.map(fila=>[fila.ref,fila.linea,fila.fecha,fila.centavos,fila.texto,fila.anterior])]);
  return { coincidencias, firma, pendiente:coincidencias.length>0 && aprobada!==firma };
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


/** Approval is specific to the recorded account, exact expected delta and
 * the selected link evidence. Both UI and the atomic import use these bytes. */
export function bankBalanceApprovalSignature({ cuentaId, account, today, bank, delta, guardables }) {
  return JSON.stringify([cuentaId, account?.openingBalance, account?.balanceToday, today, bank, delta,
    guardables.map(({ fila, accion }) => {
      const enlace = accion.startsWith("enlazar:") ? fila.candidatos.find(t => t.id === Number(accion.slice(8))) : null;
      return [fila.ref, accion, enlace ? [enlace.bank?.ref ?? null, enlace.accountId ?? null,
        enlace.date ?? null, enlace.amount, enlace.section, enlace.transferGroupId ?? null, enlace.transferLeg ?? null] : null];
    })]);
}


/** One optional rule only after three consistent reviewed new expenses, with
 * at least one explicit category choice and confirmation of the batch. Suggested-only defaults, existing rules, conflicting/omitted links,
 * ambiguous debts, and truncated merchant text are never learning evidence. */
export function propuestaReglaDeTanda(elegidas, elecciones, reglas) {
  if (reglas.length >= MAX_REGLAS) return null;
  const grupos = new Map();
  const incompletos = new Set();
  for (const {fila, accion} of elegidas) {
    if (fila.grupo === "fuera" || fila.centavos >= 0) continue;
    const texto = textoRegla(fila.texto || fila.crudo);
    if (!texto || texto.length > TEXTO_MAX) continue;
    if (typeof fila.crudo !== "string" || textoRecortado(fila.crudo)) { incompletos.add(texto); continue; }
    const list = grupos.get(texto) || [];
    list.push({fila,accion});
    grupos.set(texto,list);
  }
  const propuestas = [];
  for (const [texto, list] of grupos) {
    if (incompletos.has(texto)) continue;
    const accion = list[0].accion;
    const [,seccion,...resto] = String(accion || "").split(":");
    const categoria = resto.join(":");
    if (!/^nuevo:(variable|fijo):.+/.test(accion || "") || !categoria ||
        list.some(x=>x.accion!==accion || x.fila.grupo!=="nuevo" || reglaPara(x.fila.texto || x.fila.crudo,x.fila.centavos,reglas))) continue;
    const veces = new Set(list.map(x=>x.fila.ref)).size;
    if (veces >= 3 && list.some(x=>elecciones[x.fila.ref]===accion)) propuestas.push({texto,seccion,categoria,veces});
  }
  return propuestas.sort((a,b)=>b.veces-a.veces || a.texto.localeCompare(b.texto))[0] || null;
}
