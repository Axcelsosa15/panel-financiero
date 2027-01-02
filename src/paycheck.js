import { nextPaydayReference } from "./paydayReference.js";
import { ambiguousAccountLabels } from "../server/fieldParsers.js";
import { splitEarly } from "../server/earlyPayments.js";
import { partsFor, applyCredit, planContractIssue } from "../server/installments.js";
import {
  allocateNamedPayments,
  asDate,
  cycleDueDate,
  isoDate,
  roundHalfAway,
} from "../server/finance.js";

import { isTransfer } from "../server/ledgerRules.js";
import { monthlyDebtInterest } from "../server/financeSimulator.js";
import { exactTransferCents, transferEvidenceGroups, transferEvidenceLookups, verifiedTransferPair } from "./transferEvidence.js";
import { validDate } from "./financialMap.js";
import { fechaCorta } from "./format.js";
import { withoutAppliedPortion } from "./overdueApplied.js";
import { eventosDelExtra } from "./pagoExtraPlan.js";

const cents = (n) => Math.round(roundHalfAway(Number(n), 2) * 100);
const dollars = (n) => n / 100;
function offset(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

const FLOW_OUT = new Set(["fijo", "variable", "ahorro", "deuda"]);

/**
 * Suggested liquid cash as of today: reverse future-dated ledger effects on
 * banco/efectivo so the plan does not double-count deposits still ahead.
 */
export function liquidCashToday(state, { requireConfirmed = false } = {}) {
  const liquid = state.accounts.rows.filter((a) => ["efectivo", "banco"].includes(a.kind));
  if (!liquid.length) return "";
  if(requireConfirmed){
    const repeated=ambiguousAccountLabels(state.accounts.rows);
    if(liquid.some(a=>repeated.has(a.id)))return "";
  }
  // compute() already supplies today's amount using the effective ledger.
  // Do not reverse future entries a second time using an independent rounding
  // rule (a legacy fractional-cent transaction could otherwise shift cash).
  // Only older snapshots without balanceToday require ledger reversal.
  const ids = new Set();
  const knownBalance = value => (typeof value === "number" || (typeof value === "string" && value.trim() !== "")) &&
    Number.isFinite(Number(value));
  let total = 0;
  // If no cash account has a confirmed starting value, compute()'s numeric
  // base of zero is not a cash suggestion. Mixed accounts retain the
  // existing partial estimate with the explicit warnings in obligations().
  // Older snapshots lacking the field retain their balance fallback.
  if (requireConfirmed && !liquid.some(account => !Object.hasOwn(account, "openingBalance") || knownBalance(account.openingBalance))) return "";
  for (const account of liquid) {
    const computed = Object.hasOwn(account, "balanceToday");
    const balance = computed ? account.balanceToday : account.balance;
    if (!knownBalance(balance)) return "";
    total += cents(balance);
    if (!computed) ids.add(account.id);
  }
  if (!ids.size) return String(dollars(total));
  for (const month of state.ledger || []) {
    for (const t of month.transactions || []) {
      if (!t.date || t.date <= state.today || t.amount == null || t.accountId == null || !ids.has(t.accountId)) continue;
      const amount = cents(t.amount);
      if (t.section === "transferencia" || t.transferGroupId != null) {
        if (t.transferLeg === "out") total += amount;
        else if (t.transferLeg === "in") total -= amount;
        continue;
      }
      if (t.section === "ingreso") total -= amount;
      else if (FLOW_OUT.has(t.section)) total += amount;
    }
  }
  return String(dollars(total));
}

export function paycheckDefaults(state) {
  return {
    cash: liquidCashToday(state, { requireConfirmed: true }),
    payday: nextPaydayReference(state.today),
    net: "",
    hours: "0",
    hourlyNet: "0",
    essentials: "",
    weekly: "",
    floor: "0",
    extra: "0",
  };
}

function collectProjectionTxns(state) {
  const rows = [];
  for (const month of state.ledger || []) {
    for (const t of month.transactions || []) {
      // Historical records do not settle current obligations. But a future
      // dated movement affects liquidCashToday regardless of its ledger month,
      // so it must participate in matching and replay to reserve cash once.
      if (month.month?.kind === "plan" || (t.date && t.date > state.today)) rows.push(t);
    }
  }
  return rows;
}

function liquidAccountIds(state) {
  return new Set(
    (state.accounts.rows || []).filter((a) => ["efectivo", "banco"].includes(a.kind)).map((a) => a.id),
  );
}

// Use the due dates from the finance engine, independent of the Próximos filter.
// Never assume an unrecorded amount is zero without flagging the omission.
function obligations(state) {
  const bills = [];
  const warnings = [];
  // Structured omission evidence for the forecast; do not interpret generic
  // informational warnings as incomplete coverage.
  const omittedBills = [];
  const simultaneous=(state.planConfirmationConflicts||[]).filter(e=>e.pending).length;
  if(simultaneous)warnings.push(`${simultaneous} confirmaciones simultáneas por revisar en Movimientos; ambos registros cuentan hasta decidir.`);
  const debts = new Set(state.debts.rows.map((d) => d.name));
  const fixed = new Map();
  const seenFixed = new Set();
  const today = asDate(state.today);
  const txns = collectProjectionTxns(state);
  const liquidIds = liquidAccountIds(state);
  const repeatedLabels=ambiguousAccountLabels(state.accounts.rows||[]);
  if((state.accounts.rows||[]).some(a=>liquidIds.has(a.id)&&repeatedLabels.has(a.id)))
    warnings.push("Nombres de cuenta repetidos: confirma si son cuentas distintas antes de confiar en el margen.");

  // Reserve/forecast uses registered figures, never certifies a malformed
  // transfer merely because both raw amounts match.
  const allRows=(state.ledger||[]).flatMap(month=>(month.transactions||[]).filter(Boolean));
  const evidence=transferEvidenceLookups(state.accounts.rows||[],allRows);
  const verifiedTransfers=new Set();let affected=0;
  for(const legs of transferEvidenceGroups(allRows,isTransfer).values()){
    const pair=verifiedTransferPair(legs,{...evidence,validDate});
    if(pair)verifiedTransfers.add(pair.out.transferGroupId);
    else if(legs.some(t=>!evidence.accountFor(t)||liquidIds.has(t.accountId)))affected++;
  }
  if(affected)warnings.push(`${affected} ${affected===1?"transferencia":"transferencias"} por revisar; las salidas positivas del libro se reservan sin acreditar entradas sin verificar.`);

  // The configured template and its cycle overrides are not evidence of a
  // different contractual minimum. Surface fallback in the existing warnings.
  function reviewPlan(item,total) {
    if (!item.plan) return;
    if (planContractIssue(item.plan,total)) {
      warnings.push(`${item.name || "Obligación"}: el plan de cuotas no conserva el total contractual. Se usa el importe contractual si está confirmado; revisa sus cuotas.`);
      return;
    }
    for (let i=0;i<=12;i++) {
      const cycle=isoDate(new Date(today.getFullYear(),today.getMonth()+i,1)).slice(0,7);
      if (item.plan.cycles?.[cycle]==null) continue;
      const parts=partsFor(item.plan,cycle,total);
      if (!parts || parts.some(part=>part.adjustmentFallback)) {
        warnings.push(`${item.name || "Obligación"}: un ajuste guardado no conserva su ciclo o importe. Se usa la serie contractual; revisa sus cuotas.`);
        break;
      }
    }
  }
  for (const d of state.debts.rows) {
    if (d.currentBalance != null && d.currentBalance <= 0) continue;
    reviewPlan(d,d.minPayment);
    if (d.currentBalance == null || !d.nextDue || !(d.minPayment > 0)) {
      const name = d.name || "Deuda sin nombre";
      warnings.push(name);
      omittedBills.push(name);
      continue;
    }
    if (d.overdue && (d.overdueAmount == null || d.overdueAmount > 0)) {
      // The debt engine's overdueAmount is already net of recorded payments.
      // Use gross contractual arrears for this slot, or explicit remaining
      // override with only future payments eligible; never deduct past credit twice.
      const manualRemainder=d.overdueOverride!=null;
      // With a valid installment plan, this month's installments already
      // reserve the current cycle. When that cycle is past due it is counted
      // in monthsOverdue too, so only the earlier months are arrears here.
      const planCovers=Boolean(d.plan&&partsFor(d.plan,state.today.slice(0,7),d.minPayment));
      const currentCycleCounted=Boolean(d.cycleDue)&&state.today>d.cycleDue;
      const arrearsMonths=Math.max(1,d.monthsOverdue||1)-(planCovers&&currentCycleCounted?1:0);
      // Gross arrears never exceed what is still owed (stored balance).
      const grossArrears=Math.min(d.minPayment*arrearsMonths,Math.max(0,Number(d.currentBalance)));
      const overdueAmt=manualRemainder?d.overdueOverride:grossArrears;
      if(overdueAmt>0) {
        const atraso=d.monthsOverdue>1?`${d.name} lleva ${d.monthsOverdue} meses atrasado`:`${d.name} venció el ${d.cycleDue?fechaCorta(d.cycleDue):"ciclo actual"}`;
        bills.push({key:`debt-od:${d.id}`,name:d.name,date:d.cycleDue&&d.cycleDue<=state.today?d.cycleDue:state.today,
          eventDate:state.today,day:d.dueDay,amount:cents(overdueAmt),kind:"deuda",once:true,overdueWarning:atraso,
          creditAfter:manualRemainder?state.today:null,ref:{tipo:"deuda",id:d.id,atraso:true}});
      }
    }
    // A valid installment plan replaces the cycle's minimum, never the
    // arrears: those are evaluated above for both kinds of debt (PF-AUDIT-011).
    if (d.plan && partsFor(d.plan, state.today.slice(0,7),d.minPayment)) {
      const day = d.dueDay || 1;
      bills.push({ key: "deuda:" + d.id, name: d.name, day, week: d.week,
        date: state.today, amount: cents(d.minPayment), kind: "deuda", plan: d.plan, ref: { tipo: "deuda", id: d.id } });
      continue;
    }
    // The recurring minimum stops once the stored balance (plus its monthly
    // interest, when the APR is known) is covered; what the arrears slot
    // already reserves is part of that same balance.
    const reservedArrears=d.overdue&&d.overdueOverride==null?Math.min(cents(d.minPayment)*Math.max(1,d.monthsOverdue||1),cents(Math.max(0,Number(d.currentBalance)))):0;
    bills.push({
      key: `debt:${d.id}`,
      name: d.name, plan: d.plan,
      date: d.nextDue,
      day: d.dueDay,
      amount: cents(d.minPayment),
      kind: "deuda",
      capCents: Math.max(0, cents(Math.max(0, Number(d.currentBalance))) - reservedArrears),
      apr: typeof d.apr === "number" && Number.isFinite(d.apr) && d.apr >= 0 ? d.apr : null,
      ref: { tipo: "deuda", id: d.id },
    });
  }

  // A malformed or missing civil date must not release an obligation. Its
  // ledger balance is still recorded, but we cannot establish payment timing
  // or a contractual advance from it.
  const validDatedIds = new Set(allRows.filter(t=>validDate(t.date)).map(t=>t.id));
  const early = (state.earlyPayments || []).filter(item=>validDatedIds.has(item.txnId));
  const invalidLiquidDates = txns.filter(t=>liquidIds.has(t.accountId) && !isTransfer(t) &&
    (FLOW_OUT.has(t.section)||t.section==="ingreso") && t.amount!=null && String(t.amount).trim()!=="" && !validDate(t.date)).length;
  if(invalidLiquidDates) warnings.push(`${invalidLiquidDates} ${invalidLiquidDates===1?"movimiento":"movimientos"} de banco/efectivo sin fecha válida; no se usan como prueba de pago ni como entradas futuras confirmadas. Revisa el saldo antes de gastar.`);
  for (const line of state.budget.fijo.lines) {
    if (debts.has(line.name)) {
      warnings.push(line.name + " (también en Pasivos, se excluye el fijo)");
      continue;
    }
    reviewPlan(line,line.monthlyAmount);
    if (line.plan && partsFor(line.plan, state.today.slice(0,7),line.monthlyAmount)) {
      const day = line.dueDay || 1;
      bills.push({ key: "fijo:" + line.id, name: line.name, day, week: line.week,
        date: state.today, amount: cents(line.monthlyAmount), kind: "fijo", plan: line.plan, ref: { tipo: "fijo", id: line.id } });
      continue;
    }
    if (!(line.monthlyAmount > 0) || !line.name) {
      const name = line.name || "Gasto sin nombre";
      warnings.push(name);
      // A confirmed zero does not hide an unknown payment. An empty/invalid
      // amount, or a positive amount without identity, does.
      if (line.monthlyAmount !== 0) omittedBills.push(name);
      continue;
    }

    const cycle = cycleDueDate(today, line.dueDay);
    const yyyyMm=cycle?isoDate(cycle).slice(0,7):null;
    // Su primer pago conocido ya fue al vencimiento que sigue: este mes no tiene registro.
    const untracked=early.some((item)=>item.first&&item.name===line.name&&item.from===yyyyMm);
    if (cycle && today > cycle && !untracked) {
      // Reserve the original gross fixed bill, then allocate named credits
      // once across all slots so same-name and partial payments remain exclusive.
      bills.push({key:`fijo-od:${line.id||line.name}:${yyyyMm}`,name:line.name,date:isoDate(cycle),
        eventDate:state.today,day:line.dueDay,week:line.week,amount:cents(line.monthlyAmount),kind:"fijo",once:true,
        overdueWarning:`${line.name} venció el ${fechaCorta(isoDate(cycle))}`,ref:{tipo:"fijo",id:line.id,atraso:true}});
    }

    if (!line.nextDue) {
      const name = line.name || "Gasto sin nombre";
      warnings.push(name);
      omittedBills.push(name);
      continue;
    }

    const key = JSON.stringify([line.name, line.nextDue, line.dueDay, line.week ?? null]);
    if (seenFixed.has(key)) {
      const dup = line.name + " (posible duplicado en presupuesto)";
      if (!warnings.includes(dup)) warnings.push(dup);
    }
    seenFixed.add(key);
    // Ordinary same-name/date lines can retain their cash pool, but merging
    // a line with its own installment series into that pool discards one
    // plan's scheduled parts once they begin. Keep each series and its trace.
    if (!line.plan && fixed.has(key)) {
      fixed.get(key).amount += cents(line.monthlyAmount);
      continue;
    }
    const bill = {
      key: `fijo:${line.id ?? key}`,
      name: line.name, plan: line.plan,
      date: line.nextDue,
      day: line.dueDay,
      week: line.week,
      amount: cents(line.monthlyAmount),
      kind: "fijo",
      ref: { tipo: "fijo", id: line.id },
    };
    if (line.plan) bills.push(bill);
    else fixed.set(key, bill);
  }

  bills.push(...fixed.values());

  let futureLiquid = 0;
  let futureIncome = 0;
  for (const t of txns) {
    if (!validDate(t.date) || t.date <= state.today || t.amount == null || !liquidIds.has(t.accountId)) continue;
    futureLiquid += 1;
    if (t.section === "ingreso") futureIncome += 1;
  }
  if (futureLiquid) {
    warnings.push("Hay movimientos futuros en banco/efectivo; el efectivo sugerido es a hoy y las salidas registradas se reservan en sus fechas.");
  }
  if (futureIncome) {
    warnings.push("Hay ingresos futuros en el libro; se usa el cheque neto indicado en el escenario, sin contar esos ingresos otra vez.");
  }

  for(const account of state.accounts.rows||[])if(liquidIds.has(account.id)&&account.openingBalance==null)warnings.push(`${account.name}: falta saldo inicial; confirma el efectivo disponible a hoy`);
  return { bills, warnings, txns, liquidIds, verifiedTransfers, early, omittedBills, unverifiedTransferCount: affected };
}

function expandBillSlots(bills) {
  const slots = [];
  for (const bill of bills) {
    if (bill.once) {
      slots.push({
        key: bill.key,
        name: bill.name,
        date: bill.date,
        day: bill.day,
        week: bill.week,
        amount: dollars(bill.amount),
        cents: bill.amount,
        kind: bill.kind || "fijo",
        once: true,
        eventDate:bill.eventDate,overdueWarning:bill.overdueWarning,creditAfter:bill.creditAfter,
        ref: bill.ref,
      });
      continue;
    }
    const start = asDate(bill.date);
    const day = Number(bill.day);
    let remaining = bill.capCents ?? null;
    for (let i = 0; i <= 12; i++) {
      if (remaining != null && remaining <= 0) break;
      const month = start.getMonth() + i;
      const due = new Date(
        start.getFullYear(),
        month,
        Math.min(day, new Date(start.getFullYear(), month + 1, 0).getDate()),
      );
      const date = isoDate(due);
      let slotCents = bill.amount;
      if (remaining != null) {
        const interest = bill.apr == null ? 0 : Math.round((monthlyDebtInterest(remaining / 100, bill.apr) || 0) * 100);
        slotCents = Math.min(bill.amount, remaining + interest);
        remaining = remaining + interest - slotCents;
      }
      slots.push({
        key: `${bill.key}|${date}`, parts: partsFor(bill.plan,date.slice(0,7),dollars(slotCents)),
        name: bill.name,
        date,
        day: bill.day,
        week: bill.week,
        amount: dollars(slotCents),
        cents: slotCents,
        kind: bill.kind || "fijo",
        ref: bill.ref,
      });
    }
  }
  return slots;
}

/** Estrés de liquidez por cuenta, no una proyección bancaria garantizada.
 * Solo salidas futuras registradas con cuenta líquida explícita, incluidos
 * débitos de transferencia. No inventa destino para el cheque, no acredita
 * entradas futuras ni vuelve a restar pagos en el margen agregado.
 */
export function accountLiquidityUntilPayday(state, txns, payday) {
  const validCents = value => {
    if (!(typeof value === "number" || (typeof value === "string" && value.trim() !== ""))) return null;
    const scaled = Number(value) * 100, rounded = Math.round(scaled);
    return Number.isSafeInteger(rounded) && Math.abs(scaled - rounded) <= 1e-5 ? rounded : null;
  };
  const accounts = new Map((state.accounts.rows || []).filter(a => ["banco", "efectivo"].includes(a.kind)).map(a => [a.id, a]));
  const byAccount = new Map();
  for (const txn of txns) {
    const date = txn.date;
    if (!accounts.has(txn.accountId) || typeof date !== "string" || date <= state.today || date > payday) continue;
    const civil = asDate(date);
    if (!civil || isoDate(civil) !== date) continue;
    const transfer = txn.section === "transferencia" || txn.transferGroupId != null;
    if (transfer ? txn.transferLeg !== "out" : !FLOW_OUT.has(txn.section)) continue;
    const amount = validCents(txn.amount);
    const entry = byAccount.get(txn.accountId) || { debits: [], unknown: 0 };
    if (amount == null || amount < 0) entry.unknown++;
    else if (amount > 0) entry.debits.push({ date, amount, txnId: txn.id });
    byAccount.set(txn.accountId, entry);
  }
  const risks = [], unknownAccounts = [];
  for (const [id, { debits, unknown }] of byAccount) {
    const account = accounts.get(id);
    if (!debits.length && !unknown) continue;
    // The finance engine may show a numerical balanceToday even if the
    // opening balance was never entered; that is not a confirmed balance.
    const current = validCents(account.openingBalance) == null ? null : validCents(account.balanceToday);
    if (current == null || unknown) unknownAccounts.push({ accountId: id, name: account.name, unknownDebits: unknown, balanceKnown: current != null });
    if (current == null || !debits.length) continue;
    let balance = current, firstShortfallDate = null;
    const sorted = [...debits].sort((a, b) => a.date.localeCompare(b.date));
    for (const debit of sorted) {
      balance -= debit.amount;
      if (balance < 0 && firstShortfallDate == null) firstShortfallDate = debit.date;
    }
    if (firstShortfallDate) risks.push({ accountId: id, name: account.name, balanceToday: dollars(current),
      recordedDebits: dollars(current - balance), shortfall: dollars(-balance), firstShortfallDate,
      provisional: unknown > 0, txnIds: sorted.map(t => t.txnId) });
  }
  return { risks, unknownAccounts, includesFutureInflows: false };
}

/** Remaining dated outflows after matching recorded payments: fixed bills,
 * debt minimums, installments, future liquid ledger exits and the debt plan's
 * monthly extra payment (`settings.extraPayment`, day 1 of each month while
 * debt remains). Same rules as Cheque. Does not add the net paycheck, weekly
 * reserve or essentials. `pagadoHoy` (cents, Cheque's «Pago extra hoy") covers
 * the next plan extra up to its amount so it is not subtracted twice;
 * `planExtra` ({ extra, meses }) replaces the saved plan for a Simulador scenario.
 * @param {any} state
 * @param {{ replayIndependentIncome?: boolean, planExtra?: { extra?: number, meses?: number|null }, pagadoHoy?: number, includeRecurringCoverage?: boolean }} [options] */
export function paycheckCashSchedule(state, { replayIndependentIncome = false, planExtra, pagadoHoy = 0, includeRecurringCoverage = false } = {}) {
  const { bills, warnings, txns, liquidIds, verifiedTransfers, early, omittedBills, unverifiedTransferCount } = obligations(state);
  if (replayIndependentIncome) {
    // The long-range forecast replays independent booked income. Cheque keeps
    // its existing scenario semantics.
    const old = warnings.indexOf("Hay ingresos futuros en el libro; se usa el cheque neto indicado en el escenario, sin contar esos ingresos otra vez.");
    if (old >= 0) warnings.splice(old, 1);
  }
  // Aviso de deuda sin acreedor inequívoco: depende solo del estado, no del
  // cobro ni de los importes, así que se calcula antes de validar el escenario
  // para que el error de cobro no lo tape. No cambia ningún número del plan.
  for (const debt of state.debts.rows) {
    if (debt.overdueProvisional) {
      const warning = `${debt.name}: atraso por confirmar; revisa los meses y pagos en Pasivos`;
      if (!warnings.includes(warning)) warnings.push(warning);
    }
    if (debt.recordedAllocationAmbiguous || debt.paymentAllocationAmbiguous) {
      const warning = `${debt.name}: hay pagos sin acreedor inequívoco; se mantiene la reserva hasta revisar`;
      if (!warnings.includes(warning)) warnings.push(warning);
    }
  }
  const slots = expandBillSlots(bills);
  const credited=new Map();
  const assignments=state.debtPaymentAssignments;
  const matchesDebt = (txn, slot) => slot.kind !== "deuda" || !assignments || assignments[txn.id] === slot.ref?.id;
  // PF-AUDIT-106: lo que ya bajó meses de atraso no se abona otra vez.
  const paidMap = allocateNamedPayments(slots, withoutAppliedPortion(splitEarly(txns.filter(t => validDate(t.date)), early), state.debts?.rows), {
    liquidIds,
    poolFixedCycle: true,
    acceptPayment:(txn,slot)=>FLOW_OUT.has(txn.section)&&matchesDebt(txn,slot)&&(!slot.creditAfter||txn.date>slot.creditAfter),
    onApplied(txn,slot){if(!credited.has(slot.key))credited.set(slot.key,[]);credited.get(slot.key).push(txn);},
    onSkippedNoAccount(skipped) {
      const names = [...new Set(skipped.map((t) => t.name).filter(Boolean))];
      for (const name of names) {
        const msg = `${name}: pago sin cuenta líquida; el vencimiento sigue reservado`;
        if (!warnings.includes(msg)) warnings.push(msg);
      }
      if (!names.length) {
        const msg = "Hay pagos sin cuenta líquida; no reducen el saldo sugerido";
        if (!warnings.includes(msg)) warnings.push(msg);
      }
    },
  });

  const events = new Map();
  const creditedFuture=new Map();
  // Optional provenance for long-range recurring exposure. This is not
  // another reservation: it describes the same allocated contractual parts
  // and independent remainders already used by the cash schedule.
  const recurringCoverage=includeRecurringCoverage?[]:null;
  const creditedAll=includeRecurringCoverage?new Map():null;
  const coverageEvidence=includeRecurringCoverage?transferEvidenceLookups(state.accounts?.rows||[],(state.ledger||[]).flatMap(month=>month.transactions||[])):null;
  // `ref` dice de dónde sale cada salida (deuda, fijo, movimiento o
  // transferencia) para que Para gastar pueda enseñarla. No entra en ninguna suma.
  const addOutflow=(date,name,amount,ref)=>{
    if(!(amount>0))return;
    if(!events.has(date))events.set(date,[]);
    events.get(date).push(ref?{name,amount,ref}:{name,amount});
  };
  for (const slot of slots) {
    const paid = cents(paidMap.get(slot.key) || 0);
    const parts = slot.parts || [{ date: slot.date, amount: slot.amount }];
    // Future matched payments fund the original obligation, but must not make
    // cash look free before its earlier due date. Credit each part in the same
    // chronological order as applyCredit; amounts beyond the bill remain at
    // the actual recorded date.
    const remainingParts=parts.map(part=>({...part,remaining:cents(part.amount),...(includeRecurringCoverage?{creditedAccounts:[]}: {})}));
    for(const txn of credited.get(slot.key)||[]){
      let left=cents(txn.amount);
      for(const part of remainingParts){
        const used=Math.min(left,part.remaining);
        if(used<=0)continue;
        part.remaining-=used;left-=used;
        if(recurringCoverage){
          creditedAll.set(txn.id,(creditedAll.get(txn.id)||0)+used);
          const account=coverageEvidence.accountFor(txn);
          // Only fully covered parts whose registered payments identify one
          // exact account can assert account compatibility for an overlap.
          part.creditedAccounts.push(account&&!coverageEvidence.duplicateTxn(txn)&&exactTransferCents(txn.amount)!=null?account.id:null);
        }
        if(txn.date>state.today){
          let reserve=slot.eventDate||part.date;
          if(reserve<state.today)reserve=state.today;
          if(txn.date<reserve)reserve=txn.date;
          addOutflow(reserve,"Registrado · "+(txn.name||slot.name),used,{tipo:"movimiento",id:txn.id,monthId:txn.monthId,date:txn.date,de:slot.ref});
          creditedFuture.set(txn.id,(creditedFuture.get(txn.id)||0)+used);
        }
      }
    }
    if(recurringCoverage){
      for(const [index,part] of remainingParts.entries()){
        const accounts=part.creditedAccounts;
        const accountId=part.remaining===0&&accounts.length&&accounts[0]!=null&&accounts.every(id=>id===accounts[0])?accounts[0]:null;
        recurringCoverage.push({key:"slot:"+slot.key+":"+index,source:slot.kind==="deuda"?"debt":"fixed",
          section:slot.kind,name:slot.name,date:part.date,amount:part.amount,accountId});
      }
    }
    for (const part of applyCredit(parts, dollars(paid))) {
      const date = slot.eventDate || (part.date < state.today ? state.today : part.date);
      if (!part.remaining) continue;
      if (!events.has(date)) events.set(date, []);
      events.get(date).push(slot.ref ? { name: slot.name, amount: cents(part.remaining), ref: { ...slot.ref, date: part.date } } : { name: slot.name, amount: cents(part.remaining) });
      if(slot.overdueWarning){const message=slot.overdueWarning+"; ya reservado, no lo repitas en Gastos por registrar";if(!warnings.includes(message))warnings.push(message);}
    }
  }

  // El pago extra del plan de deudas: el Simulador ya cuenta con ese dinero
  // para la fecha de salida, así que Cheque y el pronóstico lo apartan.
  // Un pago a deudas ya anotado con fecha futura cuenta primero contra los
  // mínimos; lo que sobra es el extra de ese mes y no se aparta otra vez.
  const pagadoPorMes = new Map();
  for (const t of txns) {
    if (!validDate(t.date) || t.date <= state.today || t.amount == null || !liquidIds.has(t.accountId)) continue;
    if (t.section !== "deuda" || t.transferGroupId != null) continue;
    const sobra = Math.max(0, cents(t.amount) - (creditedFuture.get(t.id) || 0));
    if (sobra > 0) pagadoPorMes.set(t.date.slice(0, 7), (pagadoPorMes.get(t.date.slice(0, 7)) || 0) + sobra);
  }
  for (const row of eventosDelExtra(state, { ...(planExtra || {}), pagadoHoy, pagadoPorMes })) {
    if (row.date < state.today) continue;
    addOutflow(row.date, row.name, row.amount, { tipo: "extraDeuda" });
  }

  // liquidCashToday removes future ledger effects to compute actual cash as
  // of today. Reapply future *outflows* on their dates. Matching payments have
  // already reduced obligation slots above, so they are represented once.
  // Income is not replayed: the user's recurring net paycheck is authoritative.
  const futureTransfers=new Map();
  for(const t of txns){
    if(!validDate(t.date)||t.date<=state.today||t.amount==null||!liquidIds.has(t.accountId))continue;
    if(t.section==="transferencia"||t.transferGroupId!=null){
      if(!verifiedTransfers.has(t.transferGroupId)){
        // Do not credit an ambiguous inbound leg against a known outgoing
        // debit. Keep each positive, dated outgoing row as provisional
        // exposure; no amount or counterparty is inferred.
        const amount=exactTransferCents(t.amount);
        if(t.transferLeg==="out"&&validDate(t.date)&&amount>0)
          addOutflow(t.date,"Transferencia por revisar",amount,{tipo:"movimiento",id:t.id,monthId:t.monthId,date:t.date,transferPending:true});
        continue;
      }
      const key=`${t.transferGroupId??t.id}|${t.date}`;
      const old=futureTransfers.get(key)||{date:t.date,amount:0,ref:{tipo:"transferencia",id:t.transferGroupId??t.id,monthId:t.monthId,txnId:t.id}};
      old.amount+=t.transferLeg==="out"?exactTransferCents(t.amount):t.transferLeg==="in"?-exactTransferCents(t.amount):0;
      futureTransfers.set(key,old);
    }else if(FLOW_OUT.has(t.section))addOutflow(t.date,"Registrado · "+(t.name||"Salida"),Math.max(0,cents(t.amount)-(creditedFuture.get(t.id)||0)),{tipo:"movimiento",id:t.id,monthId:t.monthId,date:t.date});
  }
  if(recurringCoverage){
    // Today's booked movement is in the starting cash, later ones in the
    // replay above. Credit assigned to a contractual part must not also
    // represent an independent canonical exposure.
    for(const txn of txns){
      if(!validDate(txn.date)||txn.date<state.today||isTransfer(txn)||!FLOW_OUT.has(txn.section)||
         coverageEvidence.duplicateTxn(txn)||!coverageEvidence.accountFor(txn)||!liquidIds.has(txn.accountId))continue;
      const exact=exactTransferCents(txn.amount);
      const remaining=exact==null?null:exact-(creditedAll.get(txn.id)||0);
      if(remaining>0)recurringCoverage.push({key:"booked:"+txn.id,source:"booked",section:txn.section,
        name:txn.name,date:txn.date,amount:dollars(remaining),accountId:txn.accountId});
    }
  }
  const incomingTransfers = [];
  for (const transfer of futureTransfers.values()) {
    if (transfer.amount > 0) addOutflow(transfer.date,"Transferencia registrada",transfer.amount,transfer.ref);
    // This signed total uses only bank/cash legs of an already verified
    // pair. Two liquid legs cancel; a non-liquid source (including a card
    // advance) increases liquid cash exactly once. Cheque keeps excluding
    // future income by design; only the separate long-range forecast replays it.
    else if (transfer.amount < 0) incomingTransfers.push({...transfer,amount:-transfer.amount});
  }
  return { bills, warnings, txns, liquidIds, verifiedTransfers, early, events, slots, omittedBills, unverifiedTransferCount, incomingTransfers, ...(recurringCoverage?{recurringCoverage}:{}) };
}

function cloneCashEvents(events) {
  return new Map([...events].map(([date, items]) => [date, items.map((item) => ({ ...item, ref: item.ref ? { ...item.ref } : item.ref }))]));
}

function paycheckScenarioWarnings(state) {
  const { warnings } = obligations(state);
  for (const debt of state.debts.rows) {
    if (debt.overdueProvisional) {
      const warning = `${debt.name}: atraso por confirmar; revisa los meses y pagos en Pasivos`;
      if (!warnings.includes(warning)) warnings.push(warning);
    }
    if (debt.recordedAllocationAmbiguous || debt.paymentAllocationAmbiguous) {
      const warning = `${debt.name}: hay pagos sin acreedor inequívoco; se mantiene la reserva hasta revisar`;
      if (!warnings.includes(warning)) warnings.push(warning);
    }
  }
  return warnings;
}

export function planPaycheck(state, input) {
  const today = asDate(state.today);
  const payday = asDate(input.payday);
  if (!payday || isoDate(payday) !== input.payday || payday <= today || payday > offset(today, 7)) {
    return { error: "Elige el próximo cobro entre mañana y los próximos 7 días.", warnings: paycheckScenarioWarnings(state) };
  }
  const amounts = {};
  for (const key of ["cash", "net", "essentials", "weekly", "floor", "extra", "hours", "hourlyNet"]) {
    const raw = String(input[key] ?? "").trim();
    if (!/^-?\d+(\.\d{1,2})?$/.test(raw) || Math.abs(Number(raw)) > 1e9 || (key !== "cash" && Number(raw) < 0)) {
      return { error: "Completa los importes en dólares, con hasta dos decimales. Usa 0 si no aplica.", warnings: paycheckScenarioWarnings(state) };
    }
    amounts[key] = cents(raw);
  }
  const { cash, net, essentials, weekly, floor, extra } = amounts;
  if (amounts.hours > 16800 || (amounts.hours > 0 && !amounts.hourlyNet)) {
    return { error: "Revisa las horas extra y el importe neto por hora.", warnings: paycheckScenarioWarnings(state) };
  }

  const planExtra = input.planExtra && typeof input.planExtra === "object"
    ? { extra: Math.max(0, Number(input.planExtra.extra) || 0), meses: input.planExtra.meses === null || Number.isInteger(input.planExtra.meses) ? input.planExtra.meses : undefined }
    : undefined;
  const schedule = paycheckCashSchedule(state, { planExtra, pagadoHoy: extra });
  const { warnings, txns } = schedule;
  const overtime = Math.round((amounts.hours * amounts.hourlyNet) / 100);
  const events = cloneCashEvents(schedule.events);
  const addOutflow=(date,name,amount,ref)=>{
    if(!(amount>0))return;
    if(!events.has(date))events.set(date,[]);
    events.get(date).push(ref?{name,amount,ref}:{name,amount});
  };
  // Lo que prueba un escenario del Simulador. Solo existe si quien llama lo
  // pasa; nunca se guarda: salidas y entradas con fecha, y semanas sin cobrar.
  const deEscenario=rows=>(Array.isArray(rows)?rows:[]).filter(row=>typeof row?.date==="string"&&row.date>=state.today&&/^\d+(\.\d{1,2})?$/.test(String(row.amount??"").trim()));
  for(const row of deEscenario(input.extraOutflows))addOutflow(row.date,row.name||"Salida del escenario",cents(row.amount),{tipo:"escenario"});
  const entradas=new Map();
  for(const row of deEscenario(input.extraInflows))entradas.set(row.date,(entradas.get(row.date)||0)+cents(row.amount));
  const sinCobro=(Array.isArray(input.sinCobro)?input.sinCobro:[]).filter(row=>typeof row?.desde==="string"&&typeof row?.hasta==="string");

  let balance = cash - essentials - extra;
  let lowest = balance;
  let firstGap = null;
  let gapDetail = null;
  // Capture the stage that first crosses the floor, not the later minimum or
  // the closing balance after that day's deposit. This is a cash-pool scenario
  // (not a guarantee for any individual bank account).
  function captureGap(date, stage, before, items) {
    if (firstGap || balance >= floor) return;
    firstGap = date;
    gapDetail = {
      date, stage, before: dollars(before), balance: dollars(balance),
      shortfall: dollars(floor - balance),
      items: items.filter(item => item.amount > 0).map(item => ({ name: item.name, amount: dollars(item.amount) })),
    };
  }
  captureGap(state.today, "initial", cash, cash < floor ? [] : [
    { name: "Gastos por registrar", amount: essentials }, { name: "Pago extra hoy", amount: extra },
  ]);
  let next = input.payday;
  let due = 0;
  const timeline = [];
  const horizons = [];
  function check(date, stage, before, items) {
    lowest = Math.min(lowest, balance);
    captureGap(date, stage, before, items);
  }
  for (let i = 0; i < 365; i++) {
    const day = offset(today, i);
    const date = isoDate(day);
    const items = events.get(date) || [];
    const cost = items.reduce((sum, row) => sum + row.amount, 0);
    const beforeCost = balance;
    balance -= cost;
    check(date, "payments", beforeCost, items);
    // Reserve bills on payday before the deposit clears.
    if (date <= input.payday) due += cost;
    // Una entrada llega como el cheque: después de reservar lo que vence ese día.
    const entrada = entradas.get(date) || 0;
    balance += entrada;
    const paydayNow = date === next;
    const deposit = paydayNow && !sinCobro.some((row) => date >= row.desde && date <= row.hasta) ? net + (date === input.payday ? overtime : 0) : 0;
    if (paydayNow) {
      const beforeWeekly = balance + deposit;
      balance += deposit - weekly;
      next = isoDate(offset(day, 7));
      check(date, "weekly", beforeWeekly, [{ name: "Reserva semanal", amount: weekly }]);
    }
    if (cost || paydayNow || entrada) {
      timeline.push({
        date,
        items: items.map((t) => ({ ...t, amount: dollars(t.amount) })),
        payday: paydayNow,
        deposit: dollars(deposit),
        ...(entrada ? { entrada: dollars(entrada) } : {}),
        balance: dollars(balance),
      });
    }
    if ([7, 30, 90, 365].includes(i + 1)) {
      horizons.push({ days: i + 1, balance: dollars(balance), low: dollars(lowest), gap: firstGap, gapDetail });
    }
  }
  const free = cash - essentials - extra - due - floor;
  const accountLiquidity = accountLiquidityUntilPayday(state, txns, input.payday);
  for (const risk of accountLiquidity.risks) {
    warnings.push(`${risk.name || "Cuenta sin nombre"}: faltan ${risk.shortfall.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 })} para las salidas registradas antes de cobrar (primer faltante ${fechaCorta(risk.firstShortfallDate)}), si no entra dinero antes. El margen total no garantiza el saldo de esa cuenta.`);
  }
  for (const account of accountLiquidity.unknownAccounts) {
    warnings.push(`${account.name || "Cuenta sin nombre"}: no se puede confirmar la cobertura de sus salidas registradas; revisa el saldo y los importes.`);
  }
  // Manual previstos are not confirmed ledger rows, and may describe the
  // same fixed bill, recorded movement or essential expense already reserved.
  // Do not silently match or double deduct them. Show the separate exposure
  // and a conditional margin if they are additional obligations.
  const pending = (state.plans?.pending || []).filter(row => !row.paid && row.paidTxnId == null && row.section !== "ingreso");
  const dated = pending.filter(row => typeof row.dueDate === "string" && asDate(row.dueDate) && isoDate(asDate(row.dueDate)) === row.dueDate);
  const beforePayday = dated.filter(row => row.dueDate <= input.payday);
  const known = row => typeof row.amount === "number" && Number.isFinite(row.amount) && row.amount >= 0;
  const knownCents = beforePayday.reduce((sum,row) => sum + (known(row) ? cents(row.amount) : 0), 0);
  const pendingPlans = {
    count: beforePayday.length, knownAmount: dollars(knownCents),
    unknownAmountCount: beforePayday.filter(row => !known(row)).length,
    undatedCount: pending.length - dated.length,
    conditionalMargin: dollars(free - knownCents),
  };
  if (pendingPlans.count) warnings.push("Hay previstos pendientes hasta el cobro que no están incluidos por separado. Revisa si ya los reservaste o si son adicionales.");
  if (pendingPlans.undatedCount) warnings.push(`${pendingPlans.undatedCount} ${pendingPlans.undatedCount === 1 ? "previsto pendiente sin fecha válida" : "previstos pendientes sin fecha válida"}; no se puede saber si vence antes de cobrar.`);

  return {
    overtime: dollars(overtime),
    nextDeposit: dollars(net + overtime),
    due: dollars(due),
    pendingPlans,
    accountLiquidity,
    available: dollars(Math.max(0, free)),
    shortfall: dollars(Math.max(0, -free)),
    margin30: dollars(cents(horizons[1].low) - floor),
    timeline,
    horizons,
    warnings,
  };
}
