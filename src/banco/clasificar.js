/**
 * Compara las filas del banco con lo que ya está anotado. Solo propone: nada se
 * guarda hasta que la persona lo aprueba. Lo usan la pantalla y, al guardar,
 * `aplicar.js`, para que las dos miren las mismas reglas.
 */
import { mesCreable } from "../planMonths.js";
import { comercio } from "./csv.js";
import { validDate } from "../financialMap.js";
import { isTransfer } from "../../server/ledgerRules.js";
import { exactTransferCents, transferEvidenceLookups, verifiedTransferPair, transferEvidenceGroups, transferIdentityKey } from "../transferEvidence.js";
import { leerReglas, reglaPara } from "../../server/reglasSettings.js";

export const DIAS_CERCA = 3;
// Ventana para proponer «¿ya lo anotaste?» (PF-AUDIT-085). Muchos bancos
// fechan por día de asiento: un fin de semana o un feriado por medio dan 4 o
// 5 días entre la compra y el extracto. Solo pregunta: nada se enlaza sin que
// la persona lo elija.
export const DIAS_REVISAR = 7;
export const AVISO_REFERENCIA_DUDOSA = "Coincide con una referencia anterior no válida. Revisa el extracto y el movimiento existente antes de volver a importar.";
// Former imports could admit singleton (even nested) arrays by implicit
// string coercion. Keep their raw metadata unchanged. A textual collision
// only blocks a new write: it is never proof of a verified bank identity.
export function referenciasDudosas(txns, cuentaId) {
  const refs = new Set(), counts=new Map(), key=transferIdentityKey(cuentaId);
  for (const txn of txns) {
    if (!txn.bank || key==null || transferIdentityKey(txn.accountId)!==key) continue;
    const raw=txn.bank.ref;
    let ref=raw;
    const seen=new Set();
    while(Array.isArray(ref) && ref.length===1 && !seen.has(ref)){seen.add(ref);ref=ref[0];}
    if(typeof ref!=="string")continue;
    counts.set(ref,(counts.get(ref)||0)+1);
    if(raw!==ref || txn.accountId!==cuentaId || counts.get(ref)>1)refs.add(ref);
  }
  return refs;
}
const EGRESOS = new Set(["fijo", "variable", "ahorro", "deuda"]);
const REEMBOLSO = /\b(refund|return|reversal|reversed|reembolso|devolucion|reverso|merchandise credit)\b/;

/** Centavos con signo de un movimiento, visto desde su cuenta. null si no lleva monto o sentido. */
export function centavosDe(txn) {
  if (txn.amount == null || txn.amount === "") return null;
  const centavos = Math.round(Number(txn.amount) * 100);
  if (isTransfer(txn)) {
    return txn.transferLeg === "out" ? -centavos : txn.transferLeg === "in" ? centavos : null;
  }
  if (txn.section === "ingreso") return centavos;
  return EGRESOS.has(txn.section) ? -centavos : null;
}

const dia = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86400000;

/** Días entre la fila y el movimiento; null si están lejos. Sin fecha cuenta si es del mismo mes. */
function distancia(fila, txn, mes) {
  if (!txn.date) return mes && fila.fecha.startsWith(`${mes.year}-${String(mes.month).padStart(2, "0")}-`) ? DIAS_CERCA : null;
  const dias = Math.abs(dia(fila.fecha) - dia(txn.date));
  return dias <= DIAS_REVISAR ? dias : null;
}

/** El mes al que va una fecha: el del plan; si no hay, el de Historial. */
export function mesDe(months, iso) {
  const [year, month] = iso.split("-").map(Number);
  const suyos = months.filter((row) => row.year === year && row.month === month);
  return suyos.find((row) => row.kind === "plan") || suyos[0] || null;
}

/** ¿Se puede enlazar esta fila con este movimiento? */
export function enlazable(fila, txn, { cuentaId, cuentas, mes }) {
  const firmado = centavosDe(txn);
  // A legacy/orphan leg without direction is possible matching evidence,
  // not an ordinary outflow and never directly linkable.
  const pataDudosa = isTransfer(txn) && firmado == null && exactTransferCents(txn.amount) === Math.abs(fila.centavos);
  if (firmado !== fila.centavos && !pataDudosa) return false;
  if (txn.accountId !== cuentaId && cuentas.has(txn.accountId)) return false;
  // Una pata sin cuenta conocida no se adopta: dejaría la transferencia coja.
  if (isTransfer(txn) && txn.accountId !== cuentaId) return false;
  return distancia(fila, txn, mes) != null;
}

/** A bank row is settled. Linking must not certify an existing future or
 * incomplete transfer (nor silently round ambiguous legacy amounts). */
export function gruposTransferencias(txns) {
  const grupos = new Map();
  // Use the same connected identity groups as banking traces. An alias or
  // contradictory bridge contaminates every referenced group, not only its
  // immediately adjacent leg.
  for (const legs of transferEvidenceGroups(txns, isTransfer).values()) {
    for (const txn of legs) for (const ref of [txn.transferGroupId, txn.transfer_group_id]) {
      const key = transferIdentityKey(ref);
      if (key != null) grupos.set(key, legs);
    }
  }
  return grupos;
}
export function bloqueoEnlace(txn, { today, cuentas, grupos, lookups, dudosas = new Set() }) {
  if (!Number.isSafeInteger(txn.id) || txn.id <= 0 || lookups.duplicateTxn(txn) ||
      (txn.accountId != null && txn.accountId !== "" && (!Number.isSafeInteger(txn.accountId) || txn.accountId <= 0)) ||
      (cuentas.has(txn.accountId) && !lookups.accountFor(txn)))
    return "Coincide con una identidad de movimiento o cuenta no confirmada. Revisa los registros antes de vincular.";
  if (txn.bank && (typeof txn.bank.ref !== "string" || dudosas.has(txn.bank.ref))) return AVISO_REFERENCIA_DUDOSA;
  if (txn.date && !validDate(txn.date)) return "Coincide con una fecha no válida en el libro. Revisa el registro antes de vincular.";
  if (txn.date && txn.date > today) return "Coincide con un registro futuro. Corrige su fecha en Movimientos si ya se realizó; si es otro movimiento distinto, elige cómo registrarlo.";
  if (isTransfer(txn)) {
    const legs = grupos.get(transferIdentityKey(txn.transferGroupId)) || [];
    if (legs.some(t => t.transfer_group_id != null && t.transfer_group_id !== t.transferGroupId) ||
        !verifiedTransferPair(legs, { ...lookups, validDate }))
      return "Coincide con una transferencia incompleta o incoherente. Revisa sus dos movimientos antes de vincular; si es otro movimiento distinto, elige cómo registrarlo.";
  }
  if (exactTransferCents(txn.amount) == null) return "Coincide con un importe no válido en el libro. Revisa los centavos del registro antes de vincular.";
  return "";
}

/** Comercio y sentido → lo último que se eligió para él. */
function memoria(txns, cuentas, today, cuentaId, lookups) {
  const recuerdos = new Map(), destinos = new Map(), transferencias = new Set(), noTransferenciasPropias = new Set();
  const grupos = gruposTransferencias(txns);
  const byAccount=new Map(), uncertain=new Map();
  // The same fingerprint can legitimately occur on different accounts. Only
  // uncertain evidence within its own account must be excluded from memory.
  for(const txn of txns) {
    const key=transferIdentityKey(txn.accountId),id=Number(key);
    if(!Number.isSafeInteger(id)||id<=0||!txn.bank)continue;
    if(!byAccount.has(key))byAccount.set(key,[]);
    byAccount.get(key).push(txn);
  }
  for(const [key,rows] of byAccount)uncertain.set(key,referenciasDudosas(rows,Number(key)));
  for (const txn of [...txns].sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")) || a.id - b.id)) {
    if (!txn.bank || bloqueoEnlace(txn, { today, cuentas, grupos, lookups, dudosas:uncertain.get(transferIdentityKey(txn.accountId)) })) continue;
    const clave = claveComercio({ texto: txn.bank.text, centavos: centavosDe(txn) });
    if (!clave) continue;
    if (isTransfer(txn)) {
      const otra = grupos.get(transferIdentityKey(txn.transferGroupId)).find((row) => row.id !== txn.id);
      if (otra && cuentas.has(otra.accountId)) {
        transferencias.add(clave);
        if (txn.accountId === cuentaId) {
          const opciones = destinos.get(clave) || new Set();
          opciones.add(`transferencia:${otra.accountId}`);
          destinos.set(clave, opciones);
        }
      }
    } else {
      // A generic descriptor can identify both bank transfers and regular
      // debits/credits. Only conflicting history on this statement account
      // can invalidate its remembered transfer destination.
      if (txn.accountId === cuentaId) noTransferenciasPropias.add(clave);
      if (txn.name) recuerdos.set(clave, `nuevo:${txn.section}:${txn.name}`);
    }
  }
  return { recuerdos, destinos, transferencias, noTransferenciasPropias };
}

/** Clave para aplicar la misma elección a otras filas del mismo comercio. "" si no hay texto. */
export function claveComercio({ texto, centavos }) {
  const nombre = comercio(texto);
  return nombre && centavos ? `${centavos < 0 ? "-" : "+"}${nombre}` : "";
}

/**
 * @param {{ filas: object[], cuentaId: number, state: object, desde?: string, opciones: Set<string> }} datos
 *   `opciones` son las acciones que ofrece la pantalla: una categoría borrada no se propone.
 * @returns {object[]} cada fila con `grupo`, `motivo`, `candidatos` (movimientos) y `sugerida` (acción)
 *
 * Acciones: "" (falta elegir), "omitir", "enlazar:ID", "nuevo:SECCIÓN:CATEGORÍA", "transferencia:CUENTA".
 */
export function clasificar({ filas, cuentaId, state, desde = "", opciones }) {
  const months = state.ledger.map((row) => row.month);
  const mesPorId = new Map(months.map((month) => [month.id, month]));
  const txns = state.ledger.flatMap((row) => row.transactions);
  const cuentas = new Set(state.accounts.rows.map((row) => row.id));
  const grupos = gruposTransferencias(txns);
  const lookups = transferEvidenceLookups(state.accounts.rows, txns);
  const { recuerdos, destinos, transferencias, noTransferenciasPropias } = memoria(txns, cuentas, state.today, cuentaId, lookups);
  const reglas = leerReglas(/** @type {any} */ (state).settings?.reglas);
  const excluidos = (state.reconciliationExclusions || []).filter(e=>e.status==="active" && e.exclude).map(e=>e.exclude);
  const dudosas = referenciasDudosas([...txns,...excluidos],cuentaId);
  const enCuenta = new Map();
  const enOtra = new Map();
  for (const txn of txns) {
    if (!txn.bank) continue;
    if (txn.accountId === cuentaId) enCuenta.set(txn.bank.ref, txn);
    else enOtra.set(txn.bank.ref, txn);
  }
  // Excluido como duplicado: no sale en el libro, pero ya se importó.
  for (const { status, exclude } of state.reconciliationExclusions || []) {
    if (status === "active" && exclude?.bank && exclude.accountId === cuentaId) enCuenta.set(exclude.bank.ref, exclude);
  }
  const enArchivo = new Set(filas.map((fila) => fila.ref));
  const fechas = filas.map((fila) => fila.fecha).sort();
  // Importado antes, su fila ya no está y el archivo cubre su fecha, extremos
  // incluidos (AUD-058): el banco la reescribió. Un falso positivo cuesta un
  // toque en «revisar»; uno negativo, un gasto duplicado.
  const reescritos = new Set(txns.filter((txn) => txn.bank && txn.accountId === cuentaId && !enArchivo.has(txn.bank.ref)
    && txn.date >= fechas[0] && txn.date <= fechas.at(-1)).map((txn) => txn.id));

  const salida = filas.map((fila) => {
    const fuera = (motivo) => ({ ...fila, grupo: "fuera", motivo, candidatos: [], sugerida: "omitir" });
    if (dudosas.has(fila.ref)) return {...fuera(AVISO_REFERENCIA_DUDOSA), referenciaDudosa:true};
    if (enCuenta.has(fila.ref)) {
      // An exported operation ID does not exist in a legacy b1 reference.
      // In two partial extracts the same date/amount/text can be distinct
      // operations. Keep it outside the write set, but require confirmation
      // rather than silently declaring the bank identity proven.
      if (fila.identidadDeclarada && fila.fecha <= state.today && (!desde || fila.fecha >= desde)) {
        const prior = enCuenta.get(fila.ref);
        return {...fuera("coincide con una huella anterior; identidad no confirmada"), identidadSinConfirmar:true,
          anterior:{id:prior?.id ?? null, date:prior?.date ?? null, amount:prior?.amount ?? null, name:prior?.name ?? null, accountId:prior?.accountId ?? null, section:prior?.section ?? null}};
      }
      return fuera("ya importado");
    }
    if (fila.fecha > state.today) return fuera("con fecha futura");
    if (desde && fila.fecha < desde) return fuera("antes de la fecha elegida");
    if (!mesDe(months, fila.fecha) && !mesCreable(state.today, fila.fecha)) return fuera("de hace más de un año");
    const similares = txns.filter((txn) => (!txn.bank || reescritos.has(txn.id)) && enlazable(fila, txn, { cuentaId, cuentas, mes: mesPorId.get(txn.monthId) }));
    const evaluados = similares.map(txn => ({ txn, bloqueo: bloqueoEnlace(txn, { today: state.today, cuentas, grupos, lookups, dudosas }) }));
    const bloqueos = [...new Set(evaluados.map(x => x.bloqueo).filter(Boolean))];
    const candidatos = evaluados.filter(x => !x.bloqueo).map(({ txn }) => ({ txn, dias: distancia(fila, txn, mesPorId.get(txn.monthId)) }))
      .sort((a, b) => a.dias - b.dias || a.txn.id - b.txn.id);
    return { ...fila, grupo: bloqueos.length ? "revisar" : "", motivo: bloqueos.join(" "), candidatos, sugerida: "" };
  });

  // A unique amount/date/account match is not merchant identity. Require an
  // explicit decision for every candidate, even a same-day $0.01 pair.
  // Only an identical persisted bank fingerprint can skip a row automatically.
  for (const fila of salida) {
    if (!fila.grupo) {
      const clave = claveComercio(fila);
      const propios = destinos.get(clave);
      const recuerdo = recuerdos.get(clave);
      if (enOtra.has(fila.ref)) Object.assign(fila, { grupo: "revisar", motivo: "Ya está importado en otra cuenta" });
      else if (fila.candidatos.some(({ txn }) => reescritos.has(txn.id))) Object.assign(fila, { grupo: "revisar", motivo: "Se parece a uno ya importado; el banco pudo cambiar el texto" });
      else if (fila.candidatos.length > 1) Object.assign(fila, { grupo: "revisar", motivo: "Hay más de un movimiento parecido; confirma cuál es o guárdalo como nuevo" });
      else if (fila.candidatos.length === 1) Object.assign(fila, { grupo: "revisar", motivo: "Coinciden importe y fecha cercana, no necesariamente la compra. Confirma si es el mismo movimiento." });
      else if (fila.centavos > 0 && REEMBOLSO.test(comercio(fila.crudo))) Object.assign(fila, { grupo: "revisar", motivo: "Parece un reembolso. Aquí no se puede restar de un gasto" });
      else {
        // Una regla escrita por la persona manda sobre la última elección guardada.
        const leida = /** @type {any} */ (fila);
        const regla = reglaPara(leida.texto || leida.crudo, leida.centavos, reglas);
        const porRegla = regla && `nuevo:${regla.seccion}:${regla.categoria}`;
        if (porRegla && opciones.has(porRegla)) Object.assign(fila, { grupo: "nuevo", sugerida: porRegla, regla: regla.texto, motivo: `Regla: «${regla.texto}»` });
        else if (transferencias.has(clave)) {
          // The same generic bank description can connect unrelated accounts.
          // Learn destinations only from this account and never pick among
          // multiple prior counterparties (even if one was more recent).
          const destino = propios?.size === 1 ? [...propios][0] : null;
          if (propios?.size && noTransferenciasPropias.has(clave)) Object.assign(fila, { grupo: "revisar", motivo: "Esta cuenta tiene gastos o ingresos y transferencias con el mismo texto. Elige cómo registrarlo." });
          else if (destino && opciones.has(destino)) Object.assign(fila, { grupo: "nuevo", sugerida: destino });
          else Object.assign(fila, { grupo: "revisar", motivo: "Se parece a una transferencia, pero su otra cuenta no está confirmada. Elige cómo registrarla." });
        } else Object.assign(fila, { grupo: "nuevo", sugerida: opciones.has(recuerdo) ? recuerdo : `nuevo:${fila.centavos < 0 ? "variable" : "ingreso"}:` });
      }
    }
    fila.candidatos = fila.candidatos.map(({ txn }) => txn);
  }
  return salida;
}

/** Cuánto cambia el saldo de hoy de la cuenta con lo elegido, en centavos. */
export function cambioDeSaldo(elegidas, { cuentaId, today }) {
  let total = 0;
  for (const { fila, accion } of elegidas) {
    if (accion === "omitir" || !accion) continue;
    if (accion.startsWith("enlazar:")) {
      const txn = fila.candidatos.find((row) => row.id === Number(accion.slice(8)));
      if (!txn || txn.accountId === cuentaId || txn.date > today) continue;
    }
    total += fila.centavos;
  }
  return total;
}
