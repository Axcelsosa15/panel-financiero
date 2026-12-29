/**
 * Escribe en el hogar lo que la persona aprobó. Todo o nada: si una fila ya no
 * cuadra con el hogar de ahora, `fail` corta antes de que se guarde.
 */
import { asDate, monthLabel, weekOf, compute } from "../../server/finance.js";
import { AMOUNT_MAX, SECTIONS, optionalDate } from "../../server/fieldParsers.js";
import { leerBank } from "../../server/bankTxn.js";
import { resolveExclusions } from "../../server/reconciliationReviews.js";
import { nextIdAbove } from "../../server/plansJournal.js";
import { mensajeFechaLejana, mesCreable } from "../planMonths.js";
import { MAX_FILAS } from "./csv.js";
import { enlazable, mesDe, gruposTransferencias, bloqueoEnlace, cambioDeSaldo, referenciasDudosas, AVISO_REFERENCIA_DUDOSA } from "./clasificar.js";
import { bankBalanceApprovalSignature, bankBalanceReview } from "./review.js";
import { transferEvidenceLookups, transferIdentityKey } from "../transferEvidence.js";

const CAMBIO = "Tu panel cambió mientras revisabas. No se guardó nada: revisa la lista y vuelve a guardar.";

function contador(rows) {
  let siguiente = nextIdAbove(Math.max(0, ...rows.map((row) => Number(row.id) || 0)));
  return () => siguiente++;
}

/**
 * @param {object} model   hogar, se modifica
 * @param {{ accountId: number, requireCurrentCategory?: boolean, bankBalance?: number, bankBalanceApproval?: string, rows: { fecha, centavos, ref, texto, accion, antes? }[] }} body
 *   `antes`: la huella que ya tenía el movimiento que se enlaza, si tenía una.
 * @returns {{ nuevos: number, enlazados: number, transferencias: number, meses: string[] }}
 */
export function aplicarImportacion(model, body, { today, fail }) {
  const cuenta = model.accounts.find((row) => row.id === Number(body.accountId));
  const lookups = transferEvidenceLookups(model.accounts, model.txns);
  if (!cuenta || !Number.isSafeInteger(cuenta.id) || cuenta.id <= 0 || lookups.accountFor({accountId:cuenta.id}) !== cuenta) fail("Elige una cuenta del archivo con identidad confirmada");
  if (cuenta.kind === "tarjeta") fail("Por ahora no se importan archivos de tarjetas");
  const rows = Array.isArray(body.rows) ? body.rows : [];
  if (!rows.length) fail("No hay movimientos que guardar");
  if (rows.length > MAX_FILAS) fail("Son demasiados movimientos para un solo guardado");

  // Previous builds could retain non-text fingerprints. A raw collision is
  // not proof of identity, and a new import must not repeat or overwrite it.
  const dudosas = referenciasDudosas(model.txns, cuenta.id);
  for (const row of rows) {
    if (typeof row?.ref !== "string") fail("Una fila del archivo no es válida. No se guardó nada.");
    if (dudosas.has(row.ref)) fail(AVISO_REFERENCIA_DUDOSA);
  }
  const cuentas = new Set(model.accounts.map((row) => row.id));
  const refs = new Set(model.txns.filter((txn) => txn.bank && txn.accountId === cuenta.id).map((txn) => txn.bank.ref));
  const porId = new Map(model.txns.map((txn) => [txn.id, txn]));
  // New clients supply the preview signature whenever an opening balance is
  // being adjusted. Recheck inside the atomic mutation, before any row is
  // altered. Legacy callers without this field keep their existing contract.
  if (body.bankBalanceApproval != null) {
    if (typeof body.bankBalanceApproval !== "string" || body.bankBalance == null) fail(CAMBIO);
    const account = compute(model,asDate(today)).accounts.rows.find(row=>row.id===cuenta.id);
    const guardables = rows.map(row=>({
      accion:typeof row?.accion==="string"?row.accion:"",
      fila:{ref:row?.ref,centavos:row?.centavos,candidatos:model.txns}
    }));
    const delta = cambioDeSaldo(guardables,{cuentaId:cuenta.id,today});
    const review = bankBalanceReview(account,delta,body.bankBalance);
    const current = bankBalanceApprovalSignature({cuentaId:cuenta.id,account,today,bank:review.banco,delta,guardables});
    if (!review.puedeAjustar || current!==body.bankBalanceApproval) fail(CAMBIO);
  }
  const { excludedIds } = resolveExclusions(model);
  const grupos = gruposTransferencias(model.txns);
  const enlazados = new Set();
  const nuevoId = contador(model.txns);
  const nuevoMes = contador(model.months);
  // Reserve both schemas and every numeric-looking legacy alias. Never
  // create a fresh group that reuses an orphaned reference.
  let maxGroup=0;
  for(const txn of model.txns)for(const ref of [txn.transferGroupId,txn.transfer_group_id]){
    const id=Number(transferIdentityKey(ref));
    if(Number.isSafeInteger(id)&&id>maxGroup)maxGroup=id;
  }
  let grupo=nextIdAbove(maxGroup);
  const orden = new Map();
  const hecho = { nuevos: 0, enlazados: 0, transferencias: 0, meses: [] };

  const mesPara = (fecha) => {
    const existe = mesDe(model.months, fecha);
    if (existe) return existe;
    if (!mesCreable(today, fecha)) fail(mensajeFechaLejana(fecha));
    const [year, month] = fecha.split("-").map(Number);
    const mes = { id: nuevoMes(), label: monthLabel(year, month), year, month, kind: "plan", sortOrder: year * 100 + month };
    model.months.push(mes);
    hecho.meses.push(mes.label);
    return mes;
  };
  const agregar = (mes, fecha, campos) => {
    const week = weekOf(asDate(fecha), mes.year, mes.month) || 1;
    const clave = `${mes.id}|${week}|${campos.section}`;
    if (!orden.has(clave)) {
      orden.set(clave, Math.max(0, ...model.txns.filter((txn) => txn.monthId === mes.id && txn.week === week && txn.section === campos.section).map((txn) => txn.sortOrder || 0)));
    }
    orden.set(clave, orden.get(clave) + 1);
    model.txns.push({
      id: nuevoId(), monthId: mes.id, week, name: null, date: fecha, time: null, mood: null, notes: null, paid: null, method: null,
      sortOrder: orden.get(clave), transferGroupId: null, transferLeg: null, ...campos,
    });
  };

  for (const row of rows) {
    const fecha = optionalDate(row.fecha, fail);
    const bank = leerBank({ ref: row.ref, text: row.texto });
    if (!fecha || !bank || !Number.isInteger(row.centavos) || !row.centavos || Math.abs(row.centavos) > AMOUNT_MAX * 100) fail("Una fila del archivo no es válida. No se guardó nada.");
    if (fecha > today) fail("Una fila tiene fecha futura. No se guardó nada.");
    if (refs.has(bank.ref)) fail(CAMBIO);
    refs.add(bank.ref);
    const amount = Math.abs(row.centavos) / 100;
    const notes = bank.text || null;
    const [tipo, valor, ...resto] = String(row.accion || "").split(":");

    if (tipo === "enlazar") {
      const txn = porId.get(Number(valor));
      const mes = txn && model.months.find((item) => item.id === txn.monthId);
      if (!txn || excludedIds.has(txn.id) || enlazados.has(txn.id) || (txn.bank?.ref ?? null) !== (row.antes ?? null) || !enlazable({ fecha, centavos: row.centavos }, txn, { cuentaId: cuenta.id, cuentas, mes })) fail(CAMBIO);
      const bloqueo = bloqueoEnlace(txn, { today, cuentas, grupos, lookups, dudosas });
      if (bloqueo) fail(bloqueo);
      enlazados.add(txn.id);
      // Las notas no se tocan: son parte de la evidencia de un duplicado ya excluido.
      txn.bank = bank;
      txn.accountId = cuenta.id;
      if (!txn.date) { txn.date = fecha; txn.week = weekOf(asDate(fecha), mes.year, mes.month) || txn.week; }
      hecho.enlazados += 1;
    } else if (tipo === "nuevo") {
      if (!SECTIONS.has(valor) || (valor === "ingreso") !== (row.centavos > 0)) fail("Esa categoría no va con el sentido del movimiento");
      const nombre = resto.join(":").trim();
      if (body.requireCurrentCategory === true && nombre) {
        const existe = valor === "deuda"
          ? (model.debts || []).some(item => item.name === nombre)
          : (model.categories || []).some(item => item.group === valor && item.name === nombre);
        if (!existe) fail(CAMBIO);
      }
      agregar(mesPara(fecha), fecha, { section: valor, name: nombre || null, amount, notes, paid: 1, accountId: cuenta.id, bank });
      hecho.nuevos += 1;
    } else if (tipo === "transferencia") {
      const otra = model.accounts.find((item) => item.id === Number(valor));
      if (!otra || otra.id === cuenta.id || !Number.isSafeInteger(otra.id) || otra.id <= 0 || lookups.accountFor({accountId:otra.id}) !== otra) fail("Elige la otra cuenta de la transferencia con identidad confirmada");
      if(!Number.isSafeInteger(grupo)||grupo<=maxGroup)fail("No se puede reservar una identidad segura para la transferencia.");
      const [de, a] = row.centavos < 0 ? [cuenta, otra] : [otra, cuenta];
      const mes = mesPara(fecha);
      const comun = { section: "transferencia", amount, notes, transferGroupId: grupo };
      const suya = (pata) => (pata.id === cuenta.id ? { bank } : {});
      agregar(mes, fecha, { ...comun, name: `→ ${a.name}`, accountId: de.id, transferLeg: "out", ...suya(de) });
      agregar(mes, fecha, { ...comun, name: `← ${de.name}`, accountId: a.id, transferLeg: "in", ...suya(a) });
      grupo += 1;
      hecho.transferencias += 1;
    } else fail("Falta decidir qué hacer con un movimiento");
  }
  return hecho;
}
