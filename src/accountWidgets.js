import { ambiguousAccountLabels } from "../server/fieldParsers.js";
/** Read-only account widgets. Balances and ledger activity come from compute();
 * only today's banco/efectivo subtotal uses Cheque's authoritative current cash.
 * Older snapshots fall back to reversing dated future entries. Display uncertainty rather than filling gaps. */
import { liquidCashToday } from "./paycheck.js";
import { reconciliationIndex } from "./reconciliation.js";
import { isTransfer } from "../server/reconciliationReviews.js";
import { exactTransferCents, transferEvidenceGroups, transferEvidenceLookups, verifiedTransferPair } from "./transferEvidence.js";
import { roundHalfAway } from "../server/finance.js";

const cashKinds = new Set(["banco", "efectivo"]);
const outKinds = new Set(["fijo", "variable", "ahorro", "deuda"]);
const labels = { efectivo: "Efectivo", banco: "Banco", ahorro: "Ahorro", otro: "Otro", tarjeta: "Tarjetas" };
const known = v => v !== "" && v != null && Number.isFinite(Number(v));
const cents = v => Math.round(roundHalfAway(Number(v), 2) * 100);
const validCentAmount = v => typeof v === "number" && Number.isFinite(v) &&
  Number.isSafeInteger(Math.round(v*100)) && Math.abs(v*100-Math.round(v*100))<=1e-6;
const dollars = n => n / 100;
const validDate = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  Number.isFinite(Date.parse(v+"T00:00:00Z")) && new Date(v+"T00:00:00Z").toISOString().slice(0,10) === v;
function shift(date, days) {
  return validDate(date) ? new Date(Date.parse(date+"T00:00:00Z") + days*86400000).toISOString().slice(0,10) : null;
}
const accountLink = accounts => accounts.length === 1 ? "#/cuentas#cuenta-"+accounts[0].id : "#/cuentas#nueva-cuenta";
const knownOpening = a => known(a.openingBalance) && known(a.balance);
const accountValue = rows => rows.some(a=>known(a.balance)) ? dollars(rows.filter(a=>known(a.balance)).reduce((n,a)=>n+cents(a.balance),0)) : null;
const present = v => v != null && v !== "";
const meaningful = t => Boolean(t.name?.trim?.() || t.date || t.accountId != null || t.notes?.trim?.() || present(t.amount) || isTransfer(t));
const activityCents = v => { const n=exactTransferCents(v); return n!=null&&n>=0?n:null; };
const relevantFlow = t => !isTransfer(t) && (t.section === "ingreso" || outKinds.has(t.section));

export function accountWidgets(state = {}) {
  const today = validDate(state.today) ? state.today : null;
  const accounts = (Array.isArray(state.accounts?.rows) ? state.accounts.rows : []).filter(Boolean);
  // Use the same canonical account evidence for reconciliation and the
  // detail. Raw rows remain available to detect aliases and warn on balances.
  const accountEvidence=transferEvidenceLookups(accounts,[]);
  const accountIdentityValid=a=>accountEvidence.accountFor({accountId:a.id})===a;
  const invalidAccountIds=accounts.filter(a=>!accountIdentityValid(a));
  const liquid = accounts.filter(a=>cashKinds.has(a.kind));
  const cardRows = accounts.filter(a=>a.kind==="tarjeta");
  const nonCard = accounts.filter(a=>a.kind!=="tarjeta");
  const ledger = (Array.isArray(state.ledger) ? state.ledger : []).filter(m=>m?.month && Array.isArray(m.transactions));
  const planConflicts=(Array.isArray(state.planConfirmationConflicts)?state.planConfirmationConflicts:[]).filter(e=>Array.isArray(e?.ids));
  const findings = reconciliationIndex({...state,ledger,planConfirmationConflicts:planConflicts,accounts:{...state.accounts,rows:accounts.filter(accountIdentityValid)}});
  const rows = findings.rows.filter(t=>meaningful(t));
  const evidence=transferEvidenceLookups(accounts,findings.rows);
  const validAccount=t=>{const a=evidence.accountFor(t);return a&&accountIdentityValid(a)?a:null;};
  const ambiguousTxn=t=>!Number.isSafeInteger(t.id)||t.id<=0||evidence.duplicateTxn(t);
  const duplicateTxnIds=rows.filter(ambiguousTxn);
  const flowRows = rows.filter(relevantFlow);
  const noAccount = flowRows.filter(t=>!validAccount(t));
  const noDate = rows.filter(t=>!validDate(t.date));
  const noAmount = rows.filter(t=>!present(t.amount));
  const missingOpening = accounts.filter(a=>!knownOpening(a));
  // Legacy local models may contain finer-than-cent values even though new
  // writes reject them. Keep registered totals, but never certify them.
  const invalidAmounts = rows.filter(t=>present(t.amount)&&!validCentAmount(t.amount));
  const invalidOpenings = accounts.filter(a=>known(a.openingBalance)&&!validCentAmount(a.openingBalance));
  const unknownTodayBalances = liquid.filter(a=>Object.hasOwn(a,"balanceToday")&&!validCentAmount(a.balanceToday));
  const candidateCount = findings.duplicateCount;
  const candidates = new Set([...findings.duplicateIds,...planConflicts.filter(e=>e.pending).flatMap(e=>e.ids)]);
  const isPossiblyLiquid = t => !validAccount(t) || cashKinds.has(validAccount(t)?.kind);
  const repeatedLabels=ambiguousAccountLabels(accounts);
  const cashReasons = [];
  if(invalidAccountIds.some(a=>cashKinds.has(a.kind)))cashReasons.push("Identidades de cuenta por confirmar");
  if(duplicateTxnIds.some(isPossiblyLiquid))cashReasons.push("Identidades de movimientos por confirmar");
  if(liquid.some(a=>repeatedLabels.has(a.id)))cashReasons.push("Nombres de cuenta repetidos: confirma si son cuentas distintas");
  if (!today) cashReasons.push("Fecha de referencia sin confirmar");
  if (!liquid.length) cashReasons.push("No hay cuentas de banco o efectivo");
  if (liquid.some(a=>!knownOpening(a))) cashReasons.push("Saldo inicial de banco o efectivo sin confirmar");
  if (noAccount.length || Number(state.accounts?.withoutAccount) > 0) cashReasons.push("Movimientos sin cuenta");
  if (noDate.some(isPossiblyLiquid)) cashReasons.push("Movimientos sin fecha");
  if (noAmount.some(isPossiblyLiquid)) cashReasons.push("Movimientos sin monto");
  if (invalidAmounts.some(isPossiblyLiquid) || invalidOpenings.some(a=>cashKinds.has(a.kind))) cashReasons.push("Importes con precisión no válida");
  if (unknownTodayBalances.length) cashReasons.push("Saldo de hoy sin confirmar");
  if (rows.some(t=>candidates.has(t.id)&&isPossiblyLiquid(t))) cashReasons.push("Coincidencias por conciliar");
  // A broken transfer cannot be assumed to leave aggregate cash unchanged.
  const groups=transferEvidenceGroups(rows,isTransfer);
  const incompleteTransfers=[...groups.values()].filter(parts=>!verifiedTransferPair(parts,{...evidence,validDate}));
  if (incompleteTransfers.some(parts=>parts.some(isPossiblyLiquid))) cashReasons.push("Transferencias por revisar");
  const knownLiquid = liquid.filter(a=>known(a.balance));
  // Don't fabricate a value for a missing balance; compute returns numbers,
  // but partial/malformed caller snapshots may omit them.
  const rawCash = today && knownLiquid.length ? liquidCashToday({...state,today,ledger,accounts:{...state.accounts,rows:knownLiquid}}) : "";
  const registeredCash = known(rawCash) ? Number(rawCash) : null;
  const cash = {
    amount:cashReasons.length ? null : registeredCash, registered:registeredCash, count:liquid.length,
    provisional:cashReasons.length>0, reasons:cashReasons,
  };

  // Current sheet balances include all ledger dates; show this as registered,
  // not equivalent to today's cash. Cards remain obligations, not allocation.
  const distributionUncertain = noAccount.length>0 || Number(state.accounts?.withoutAccount)>0 || noAmount.some(t=>!isTransfer(t)) ||
    candidateCount>0 || duplicateTxnIds.length>0 || invalidAccountIds.length>0 || incompleteTransfers.length>0 || invalidAmounts.length>0 || invalidOpenings.length>0 || repeatedLabels.size>0;
  const categories = [...new Set(nonCard.map(a=>a.kind || "otro"))];
  const order = ["efectivo","banco","ahorro","otro"];
  categories.sort((a,b)=>(order.includes(a)?order.indexOf(a):order.length)-(order.includes(b)?order.indexOf(b):order.length) || a.localeCompare(b));
  const registeredTotal = accountValue(nonCard);
  const shareSafe = registeredTotal!=null && registeredTotal>0 && !distributionUncertain && nonCard.every(a=>knownOpening(a)&&Number(a.balance)>=0);
  const distribution = categories.map(kind=>{
    const group = nonCard.filter(a=>(a.kind||"otro")===kind);
    const registered=accountValue(group);
    return {kind,label:labels[kind]||"Otro",count:group.length,registered,
      provisional:distributionUncertain||group.some(a=>!knownOpening(a)),
      percentage:shareSafe&&registered!=null ? registered/registeredTotal*100 : null};
  });
  const cards = {count:cardRows.length,registered:accountValue(cardRows),
    provisional:distributionUncertain||cardRows.some(a=>!knownOpening(a))};

  const from = shift(today,-6);
  const week = today && from ? flowRows.filter(t=>validDate(t.date)&&t.date>=from&&t.date<=today) : [];
  // Same exact, nonnegative and unambiguous evidence as the detailed view.
  const amountKnown=t=>activityCents(t.amount)!=null&&!ambiguousTxn(t);
  const amountRows = week.filter(amountKnown);
  const income = amountRows.filter(t=>t.section==="ingreso").reduce((n,t)=>n+activityCents(t.amount),0);
  const expense = amountRows.filter(t=>outKinds.has(t.section)).reduce((n,t)=>n+activityCents(t.amount),0);
  const unassigned = week.filter(t=>!validAccount(t));
  const unknownAmountCount = week.length-amountRows.length;
  const duplicateCount = week.filter(t=>ambiguousTxn(t)||candidates.has(t.id)).length;
  const undatedFlowCount = flowRows.filter(t=>!validDate(t.date)).length;
  const activity = {from,to:today,income:dollars(income),expense:dollars(expense),net:dollars(income-expense),
    count:week.length,knownCount:amountRows.length,unassignedCount:unassigned.length,
    unassignedAmount:dollars(unassigned.filter(amountKnown).reduce((n,t)=>n+activityCents(t.amount),0)),
    unknownAmountCount,duplicateCount,undatedCount:undatedFlowCount,ambiguousAccountCount:invalidAccountIds.length,
    provisional:!today||invalidAccountIds.length>0||unknownAmountCount>0||duplicateCount>0||unassigned.length>0||undatedFlowCount>0};

  const alerts = [];
  const alert = (id,level,label,detail,count,href) => {if(count>0)alerts.push({id,level,label,detail,count,href});};
  const negative = nonCard.filter(a=>known(a.balance)&&Number(a.balance)<0);
  alert("negative","warn","Cuentas con saldo registrado negativo","Revisa estos saldos y movimientos registrados; pueden incluir operaciones futuras.",negative.length,accountLink(negative));
  alert("opening","caution","Saldos iniciales por confirmar","El saldo registrado no equivale a un saldo confirmado si falta el punto de partida.",missingOpening.length,accountLink(missingOpening));
  const noAccountCount = Math.max(noAccount.length, Number(state.accounts?.withoutAccount)||0);
  alert("unassigned","caution","Movimientos sin cuenta","No se aplican a ningún saldo hasta conciliar su cuenta.",noAccountCount,"#/detalle#sin-cuenta");
  alert("undated","caution","Movimientos sin fecha","No se pueden ubicar con seguridad en los últimos siete días.",noDate.length,"#/detalle#sin-fecha");
  alert("unknownAmount","caution","Movimientos sin monto","Completa los importes para interpretar los totales.",noAmount.length,"#/detalle");
  alert("invalidPrecision","caution","Importes con precisión no válida","Hay valores guardados que no representan centavos exactos. Revisa los originales antes de tomar decisiones.",
    invalidAmounts.length+invalidOpenings.length,invalidAmounts.length?"#/detalle":accountLink(invalidOpenings));
  alert("unknownTodayBalance","caution","Saldos de hoy por confirmar","Falta el saldo calculado de hoy; no se sustituye por el saldo previsto.",
    unknownTodayBalances.length,accountLink(unknownTodayBalances));
  alert("accountNames","caution","Nombres de cuenta repetidos","Revisa si son cuentas distintas y renómbralas. Ambos registros se conservan; no se supone un saldo único.",repeatedLabels.size,accountLink(accounts.filter(a=>repeatedLabels.has(a.id))));
  alert("ambiguousAccountIds","caution","Identidades de cuenta por confirmar","Hay identificadores de cuenta inválidos o repetidos; no se certifican los saldos.",invalidAccountIds.length,"#/cuentas");
  alert("duplicateTxnIds","caution","Identidades de movimientos por confirmar","Hay identificadores de movimiento ausentes, inválidos o repetidos; sus importes no se suman en la actividad semanal.",duplicateTxnIds.length,"#/detalle");
  alert("duplicates","caution","Coincidencias por conciliar","Son candidatos, no duplicados confirmados; ambos cuentan hasta que se resuelva la revisión.",candidateCount,"#/detalle#duplicados");
  alert("transfers","caution","Transferencias por revisar","Verifica cuentas, fecha y ambas entradas de cada transferencia.",incompleteTransfers.length,"#/cuentas#transferencia");
  const futureIncome = today ? flowRows.filter(t=>t.section==="ingreso"&&validDate(t.date)&&t.date>today) : [];
  alert("futureIncome","caution","Entradas con fecha futura","No forman parte del efectivo y banco de hoy; siguen en los saldos registrados de las cuentas.",futureIncome.length,"#/detalle");
  return {today,cash,distribution,cards,activity,alerts};
}
