/** Consolidated cash-flow forecast for 30, 60 and 90 days.
 * Read-only: sums liquid cash today, expected paychecks and income plans,
 * dated fixed bills, debt minimums, installments and planned expenses.
 * Does not write the ledger, Cheque settings or planned items. */
import { liquidCashToday, paycheckCashSchedule, paycheckDefaults, planPaycheck } from "./paycheck.js";
import { forecastWindow, projectAccounts, shiftDay, validDate } from "./financialMap.js";
import { isTransfer } from "../server/ledgerRules.js";
import { transferEvidenceLookups } from "./transferEvidence.js";
import { planIdentityEvidence } from "./planIdentityEvidence.js";
import { paycheckCashConfidence } from "./paycheckConfidence.js";
import { nextPaydayReference } from "./paydayReference.js";
import { roundHalfAway } from "../server/finance.js";
import { analyzeStrategicRecovery } from "../server/strategicRecovery.js";
import { recurringForecastExposure } from "./recurringForecast.js";

export const FORECAST_HORIZONS = [30, 60, 90];

const cents = (n) => Math.round(roundHalfAway(Number(n), 2) * 100);
const dollars = (n) => n == null ? null : n / 100;
const pendingPlan = (plan) => !plan?.paid && plan?.paidTxnId == null;
const FLOW_OUT = new Set(["fijo", "variable", "ahorro", "deuda"]);

function parseMoney(value, { allowNegative = false, empty = 0 } = {}) {
  const raw = String(value ?? "").trim();
  if (raw === "") return empty;
  if (!/^-?\d+(\.\d{1,2})?$/.test(raw) || Math.abs(Number(raw)) > 1e9) return null;
  if (!allowNegative && Number(raw) < 0) return null;
  return cents(raw);
}

function addItem(map, date, item) {
  if (!validDate(date) || !(item.amount > 0)) return;
  if (!map.has(date)) map.set(date, []);
  map.get(date).push(item);
}

/** Defaults for the forecast panel: liquid cash, next Friday, saved Cheque amounts. */
export function cashForecastDefaults(state) {
  const stored = state?.settings?.paycheck && typeof state.settings.paycheck === "object" ? state.settings.paycheck : {};
  const defaults = paycheckDefaults(state);
  const text = (key, fallback) => stored[key] != null && stored[key] !== "" ? String(stored[key]) : fallback;
  return {
    cash: defaults.cash || liquidCashToday(state),
    payday: defaults.payday,
    net: text("net", ""),
    weekly: text("weekly", "0"),
    floor: text("floor", "0"),
    essentials: text("essentials", "0"),
    extra: text("extra", "0"),
    hours: "0",
    hourlyNet: text("hourlyNet", "0"),
  };
}

const liquidKind = account => ["banco", "efectivo"].includes(account?.kind);
const normalizeName = name => String(name||"").trim().toLocaleLowerCase("es").normalize("NFD").replace(/\p{Diacritic}/gu, "");
const matchKey = (section,name,date,amount) => JSON.stringify([section,normalizeName(name),date,amount]);

/** Full contractual schedule, not Próximos' display window or remaining
 * balance. Consume each compatible slot once; possible overlaps are disclosed. */
function obligationMatches(slots, today, horizon) {
  const result = new Map();
  for (const slot of slots) {
    for (const [index,part] of (slot.parts || [{date:slot.date, amount:slot.amount}]).entries()) {
      if (!validDate(part.date) || part.date < today || part.date > horizon) continue;
      const key = matchKey(slot.kind,slot.name,part.date,cents(part.amount));
      if(!result.has(key))result.set(key,[]);
      result.get(key).push({key:"slot:"+slot.key+":"+index,name:slot.name});
    }
  }
  return result;
}

function bookedIncomeEvents(state, horizon, evidence) {
  const rows = [];
  let unresolved = 0;
  for (const month of state.ledger || []) {
    for (const txn of month.transactions || []) {
      if (txn.section !== "ingreso" || isTransfer(txn)) continue;
      if (!validDate(txn.date) || txn.date <= state.today || txn.date > horizon) continue;
      const account = evidence.accountFor(txn);
      if (account && !liquidKind(account)) continue;
      const amount = parseMoney(txn.amount, { empty: null });
      if (!account || evidence.duplicateTxn(txn) || amount == null) { unresolved++; continue; }
      if (amount <= 0) continue;
      rows.push({ date:txn.date, name:txn.name||"Ingreso registrado", amount, kind:"booked-income", id:txn.id });
    }
  }
  return {rows, unresolved};
}

function planEvents(state, horizon, slots, evidence, includeRecurringCoverage=false) {
  const matches = obligationMatches(slots, state.today, horizon);
  const ambiguous = planIdentityEvidence(state);
  const expenses = [], incomes = [], recurringCoverage=[], matchedPlanCoverage=[];
  const skipped = { overlap:0, undated:0, unknownAmount:0, unknownAccount:0, unknownIdentity:0, overdue:0 };
  for (const plan of state.plans?.pending || []) {
    if (!pendingPlan(plan)) continue;
    if (!validDate(plan.dueDate)) { skipped.undated++; continue; }
    if (plan.dueDate < state.today) { skipped.overdue++; continue; }
    if (plan.dueDate > horizon) continue;
    const amount = parseMoney(plan.amount,{empty:null});
    if (amount == null) { skipped.unknownAmount++; continue; }
    if (amount <= 0) continue;
    const account = evidence.accountFor(plan), validIdentity = !ambiguous(plan);
    if (account && !liquidKind(account)) continue; // never debit bank cash for a card purchase
    if (!account) skipped.unknownAccount++;
    if (!validIdentity) skipped.unknownIdentity++;
    if (plan.section === "ingreso") {
      // Credit only an unambiguous account and plan; explicit confirmation
      // (paidTxnId) moves the same plan into the booked ledger exactly once.
      if (account && validIdentity) incomes.push({date:plan.dueDate,name:plan.name||"Ingreso planeado",amount,kind:"income-plan",id:plan.id});
      continue;
    }
    if (!FLOW_OUT.has(plan.section)) continue;
    const key = matchKey(plan.section,plan.name,plan.dueDate,amount);
    if (validIdentity && matches.get(key)?.length>0) {
      const slot=matches.get(key).shift();
      // Existing normalized-name matching still reserves one slot. Attach
      // exact name/account provenance only for the stricter recurring rule.
      if(includeRecurringCoverage&&typeof plan.name==="string"&&plan.name.trim()===String(slot.name).trim()&&(account||plan.accountId==null))
        matchedPlanCoverage.push({key:slot.key,accountId:account?.id??null,planId:plan.id});
      skipped.overlap++; continue;
    }
    // Reserve outgoing amounts even if their account has not been selected.
    expenses.push({date:plan.dueDate,name:plan.name||plan.category||"Gasto planeado",amount,kind:"expense-plan",id:plan.id});
    // Only independent, identified plans surviving obligationMatches can
    // supply coverage. The matched plan is already represented by its slot.
    if(includeRecurringCoverage&&validIdentity&&(account||plan.accountId==null)&&typeof plan.name==="string"&&plan.name.trim())
      recurringCoverage.push({key:"plan:"+plan.id,source:"plan",section:plan.section,name:plan.name,
        date:plan.dueDate,amount:dollars(amount),accountId:account?.id??null});
  }
  return { expenses,incomes,skipped,recurringCoverage,matchedPlanCoverage };
}

// Both the long cash forecast and read-only views use the same canonical
// source reconciliation. The views do not calculate or expose a new total.
function mergeRecurringPlanCoverage(coverage,plans) {
  coverage.push(...plans.recurringCoverage);
  const slotsByKey=new Map(coverage.filter(row=>row.source==="fixed"||row.source==="debt").map(row=>[row.key,row]));
  for(const match of plans.matchedPlanCoverage){
    const slot=slotsByKey.get(match.key);
    if(!slot)continue;
    // A plan already matched to a slot is not another independent reserve.
    if(match.accountId!=null&&slot.accountId!=null&&match.accountId!==slot.accountId)slot.accountConflict=true;
    else if(match.accountId!=null)slot.accountId=match.accountId;
    slot.matchedPlanId=match.planId;
  }
}

/** Exact recurring provenance for existing read-only views, without running
 * the cash simulation/recovery scenarios or editing any source row. */
export function recurringReadExposure(state,days=90){
  if(!validDate(state?.today)||!Array.isArray(state.recurring)||!state.recurring.some(r=>r?.kind==="recurring"&&r.active!==false&&r.active!==0))
    return {rows:[],issues:[],excluded:[],reserveCents:0,provisional:false,readOnly:true};
  const span=Math.min(367,Math.max(1,Number.isFinite(Number(days))?Math.round(Number(days)):90));
  const horizon=shiftDay(state.today,span-1);
  const schedule=paycheckCashSchedule(state,{replayIndependentIncome:true,includeRecurringCoverage:true});
  const evidence=transferEvidenceLookups(state.accounts?.rows||[],(state.ledger||[]).flatMap(month=>month.transactions||[]));
  const plans=planEvents(state,horizon,schedule.slots,evidence,true);
  const coverage=[...(schedule.recurringCoverage||[])];
  mergeRecurringPlanCoverage(coverage,plans);
  return recurringForecastExposure(state,span,coverage.filter(row=>!row.accountConflict));
}

function paydaySeries(start, horizon) {
  const dates = [];
  if (!validDate(start)) return dates;
  let date = start;
  while (date <= horizon) {
    dates.push(date);
    date = shiftDay(date, 7);
  }
  return dates;
}

function snapshotHorizon(rows, days, floorCents) {
  const slice = rows.slice(0, days);
  if (!slice.length || slice[0].lowCents == null) return { days, low: null, lowDate: null, closing: null, firstBelowFloor: null, firstDeficit: null };
  let low = slice[0].lowCents, lowDate = slice[0].date, firstBelowFloor = null, firstDeficit = null;
  for (const row of slice) {
    if (row.lowCents < low) { low = row.lowCents; lowDate = row.date; }
    if (firstBelowFloor == null && row.lowCents < floorCents) firstBelowFloor = row.date;
    if (firstDeficit == null && row.lowCents < 0) firstDeficit = row.date;
  }
  return {
    days,
    low: dollars(low),
    lowDate,
    closing: dollars(slice.at(-1).closeCents),
    firstBelowFloor,
    firstDeficit,
  };
}

/** Replay Cheque until the next payday so the overlapping window stays identical. */
export function forecastUntilPayday(state, input) {
  const plan = planPaycheck(state, input);
  if (plan.error) return { error: plan.error, warnings: plan.warnings || [] };
  const forecast = buildCashForecast(state, {
    days: 7,
    matchPaycheck: true,
    includePlans: false,
    paycheckInput: input,
    weekly: input.weekly,
  });
  return {
    planLow: plan.horizons[0].low,
    forecastLow: forecast.minimum,
    payday: input.payday,
    match: plan.horizons[0].low === forecast.minimum,
    plan,
    forecast,
  };
}

export function buildCashForecast(state, options = {}) {
  const requested = Number(options.days);
  const days = FORECAST_HORIZONS.includes(requested) ? requested : Math.min(90, Math.max(1, Number.isFinite(requested) ? Math.round(requested) : 90));
  const matchPaycheck = options.matchPaycheck === true;
  const simDays = matchPaycheck ? days : Math.max(days, 90);
  const window = forecastWindow(state.today, simDays);
  const defaults = cashForecastDefaults(state);
  const input = matchPaycheck ? { ...defaults, ...options.paycheckInput } : defaults;
  const weeklyCents = parseMoney(options.weekly ?? input.weekly, { empty: 0 });
  const floorCents = parseMoney(options.floor ?? input.floor, { empty: 0 });
  const netValue = parseMoney(input.net, { empty: 0 });
  const netCents = netValue ?? 0;
  // The next deposit may be smaller after an advance already in bank cash.
  // Only an explicit local override changes the next cycle; later cycles retain the saved net.
  const remainingRaw = matchPaycheck ? null : options.nextNet;
  const remaining = remainingRaw == null || String(remainingRaw).trim() === "" ? netValue : parseMoney(remainingRaw,{empty:null});
  const essentialsCents = matchPaycheck ? (parseMoney(input.essentials, { empty: 0 }) ?? 0) : 0;
  const extraCents = matchPaycheck ? (parseMoney(input.extra, { empty: 0 }) ?? 0) : 0;
  const overtime = matchPaycheck ? Math.round(((parseMoney(input.hours, { empty: 0 }) ?? 0) * (parseMoney(input.hourlyNet, { empty: 0 }) ?? 0)) / 100) : 0;
  const projection = projectAccounts(state, window.to);
  const liquid = projection.accounts.filter(liquidKind);
  const hasUnknownCash = liquid.length === 0 || liquid.some(a=>a.current == null);
  const cashRaw = matchPaycheck ? input.cash : (options.cash ?? (hasUnknownCash ? "" : liquidCashToday(state, { requireConfirmed: true })));
  const cashCents = parseMoney(cashRaw, { allowNegative: true, empty: null });
  const payday = validDate(input.payday) ? input.payday : nextPaydayReference(state.today);
  // Explicit, bounded sensitivity: delay only the next deposit, never the
  // scheduled expenses or subsequent weekly deposits. Keep Cheque's exact
  // matching mode separate, because its original contract has no delay.
  const delayProvided = Object.hasOwn(options, "nextPaydayDelayDays");
  const rawDelay = delayProvided ? options.nextPaydayDelayDays : 0;
  const invalidDelay = !Number.isInteger(rawDelay) || rawDelay < 0 || rawDelay > 6 ||
    (rawDelay > 0 && (matchPaycheck || !(remaining > 0)));
  const delayDays = invalidDelay ? 0 : rawDelay;
  const modeledPayday = shiftDay(payday, delayDays);
  const includePlans = options.includePlans !== false && !matchPaycheck;
  const warnings = [];
  // Cheque retains its exact existing replay contract. Long forecast only:
  // existing canonical reservations, optional additional recurring exposure.
  const includeRecurringCoverage=!matchPaycheck&&Array.isArray(state.recurring)&&state.recurring.some(r=>r?.kind==="recurring"&&r.active!==false&&r.active!==0);
  const schedule = paycheckCashSchedule(state,{replayIndependentIncome:!matchPaycheck,pagadoHoy:extraCents,includeRecurringCoverage});
  let recurringExposure=null;
  warnings.push(...schedule.warnings);

  const confidence = paycheckCashConfidence(state);
  const invalidAmounts = weeklyCents == null || floorCents == null || netValue == null || remaining == null;
  const invalidScenario = invalidAmounts || invalidDelay;
  let provisional = !matchPaycheck && (confidence.provisional || confidence.projectionProvisional);
  if (cashCents == null) warnings.push("Saldo líquido sin confirmar; el pronóstico queda provisional.");
  if (invalidAmounts) warnings.push("Revisa los importes del escenario: deben ser números de 0 o más, con hasta dos decimales.");
  if (invalidDelay) warnings.push("El retraso debe ser de 0 a 6 días y solo se aplica al próximo cobro modelado con saldo pendiente, fuera del cálculo exacto de Cheque.");
  if (provisional) warnings.push("Pronóstico provisional: "+[...confidence.reasons,...confidence.projectionReasons].join(" · "));
  if (schedule.omittedBills.length) {
    warnings.push(`Obligaciones sin calendarizar: ${[...new Set(schedule.omittedBills)].join(", ")}. No se reservan; confirma sus importes y vencimientos.`);
    provisional = true;
  }
  if (schedule.unverifiedTransferCount > 0) provisional = true;

  const outflows = new Map();
  const inflows = new Map();
  for (const [date, items] of schedule.events) {
    if (date < state.today || date > window.to) continue;
    for (const item of items) addItem(outflows, date, { name: item.name, amount: item.amount, kind: item.ref?.tipo || "obligacion" });
  }

  const scheduledPaydayDates = new Set(netCents > 0 || remaining > 0 || matchPaycheck ? paydaySeries(payday, window.to) : []);
  const paydayDates = new Set(scheduledPaydayDates);
  if (delayDays && paydayDates.delete(payday) && modeledPayday <= window.to) paydayDates.add(modeledPayday);
  if (!matchPaycheck) {
    const allRows=(state.ledger||[]).flatMap(month=>month.transactions||[]);
    const evidence=transferEvidenceLookups(state.accounts?.rows||[],allRows);
    const recurringCoverage=includeRecurringCoverage?[...(schedule.recurringCoverage||[])]:[];
    if (includePlans) {
      const plans = planEvents(state,window.to,schedule.slots,evidence,includeRecurringCoverage);
      for (const row of plans.expenses) addItem(outflows,row.date,row);
      for (const row of plans.incomes) addItem(inflows,row.date,row);
      if(includeRecurringCoverage)mergeRecurringPlanCoverage(recurringCoverage,plans);
      if (plans.skipped.overlap) {
        warnings.push(`${plans.skipped.overlap} posibles coincidencias de gastos con vencimientos; se reserva una vez cada coincidencia. Revisa si son gastos distintos.`);
        provisional=true;
      }
      const incomplete=plans.skipped.undated+plans.skipped.unknownAmount+plans.skipped.unknownAccount+plans.skipped.unknownIdentity+plans.skipped.overdue;
      if (incomplete) { warnings.push("Hay previstos sin fecha, importe o cuenta inequívoca, vencidos o por confirmar; revisa la cobertura."); provisional=true; }
    }
    if(includeRecurringCoverage){
      recurringExposure=recurringForecastExposure(state,simDays,recurringCoverage.filter(row=>!row.accountConflict));
      for(const row of recurringExposure.rows){
        if(row.reserveCents>0)addItem(outflows,row.date,{name:row.name,amount:row.reserveCents,kind:"recurring",id:row.key,status:row.status});
      }
      if(recurringExposure.provisional)provisional=true;
      if(recurringExposure.reserveCents>0)warnings.push("Recurrentes por confirmar: se reservan las salidas con cuenta líquida conocida.");
      const overlaps=recurringExposure.issues.filter(issue=>issue.reason==="possible-overlap").length;
      if(recurringCoverage.some(row=>row.accountConflict&&row.date>=state.today&&row.date<=window.to))
        warnings.push("Coincidencias con cuentas distintas: los recurrentes no se dan por cubiertos.");
      if(overlaps)warnings.push(overlaps+" coincidencias recurrentes: se reserva una vez cada una. Revisa si son gastos distintos.");
      if(recurringExposure.issues.some(issue=>issue.reason!=="possible-overlap"))warnings.push("Recurrentes con cuenta, importe o identidad por revisar; cobertura provisional.");
      if(recurringExposure.excluded.some(row=>row.reason==="non-liquid"))warnings.push("Recurrentes de cuenta no líquida: sin débito inmediato de banco o efectivo.");
    }
    const booked=bookedIncomeEvents(state,window.to,evidence);
    for (const row of booked.rows) addItem(inflows,row.date,row);
    if (booked.unresolved) { warnings.push("Hay ingresos registrados sin identidad, cuenta o importe inequívoco; no se acreditan."); provisional=true; }
    // A date does not identify payroll. Independent refunds or deposits can
    // coincide with payday. Preserve them and disclose possible overlap until
    // the user explicitly states the remaining next deposit.
    if ([...inflows.keys()].some(date=>paydayDates.has(date) && (date!==modeledPayday || remainingRaw==null || String(remainingRaw).trim()===""))) {
      warnings.push("Hay ingresos previstos o registrados en días de cobro. Se conservan por separado; comprueba que no correspondan al mismo cheque.");
      provisional=true;
    }
    // Transfers have explicit pair evidence, not payroll identity. Add after
    // the independent-income overlap check so a transfer on payday never
    // gets mistaken for a duplicate paycheck.
    for (const transfer of schedule.incomingTransfers) {
      if (transfer.date >= state.today && transfer.date <= window.to)
        addItem(inflows,transfer.date,{name:"Transferencia registrada",amount:transfer.amount,kind:"verified-transfer",ref:transfer.ref});
    }
  }

  const weeklyDates = new Set();
  if ((weeklyCents || 0) > 0) {
    if (scheduledPaydayDates.size) for (const date of scheduledPaydayDates) weeklyDates.add(date);
    else {
      for (let i = 7; i < simDays; i += 7) weeklyDates.add(shiftDay(state.today, i));
    }
  }

  const rows = [];
  let balance = invalidScenario ? null : cashCents;
  let lowest = balance;
  let untilPayday = null;

  if (balance != null) {
    balance -= essentialsCents + extraCents;
    lowest = Math.min(lowest, balance);
  }

  for (let i = 0; i < simDays; i++) {
    const date = shiftDay(state.today, i);
    const dayOut = outflows.get(date) || [];
    const dayIn = inflows.get(date) || [];
    const outgoing = dayOut.reduce((sum, item) => sum + item.amount, 0);
    const incomingPlans = dayIn.reduce((sum, item) => sum + item.amount, 0);
    const paydayNow = paydayDates.has(date);
    const deposit = paydayNow ? (date === modeledPayday ? (remaining ?? 0) + overtime : netCents) : 0;
    const weekly = weeklyDates.has(date) ? (weeklyCents || 0) : 0;
    const opening = balance;
    let low = balance;
    if (balance != null) {
      balance -= outgoing;
      low = Math.min(low, balance);
      balance += incomingPlans;
      balance += deposit;
      balance -= weekly;
      low = Math.min(low, balance);
      if (low < lowest) lowest = low;
    }
    rows.push({
      date,
      opening: dollars(opening),
      closing: dollars(balance),
      low: dollars(low),
      lowCents: low,
      closeCents: balance,
      outgoing: dollars(outgoing),
      incoming: dollars(incomingPlans + deposit),
      weekly: dollars(weekly),
      payday: paydayNow,
      items: [
        ...dayOut.map((item) => ({ ...item, amount: dollars(item.amount), flow: "out" })),
        ...dayIn.map((item) => ({ ...item, amount: dollars(item.amount), flow: "in" })),
        ...(deposit ? [{ name: "Cobro", amount: dollars(deposit), kind: "paycheck", flow: "in" }] : []),
        ...(weekly ? [{ name: "Gasto semanal", amount: dollars(weekly), kind: "weekly", flow: "out" }] : []),
      ],
    });
    if (date === modeledPayday && balance != null) {
      untilPayday = { date, low: dollars(lowest), close: dollars(balance) };
    }
  }

  const viewRows = rows.slice(0, days);
  const horizons = FORECAST_HORIZONS.map((span) => snapshotHorizon(rows, Math.min(span, rows.length), floorCents));
  const selected = snapshotHorizon(viewRows, viewRows.length, floorCents);
  const forecast = {
    today: state.today,
    horizon: shiftDay(state.today, days - 1),
    days,
    start: dollars(cashCents),
    cashUnknown: cashCents == null,
    provisional: provisional || cashCents == null || invalidScenario,
    invalidScenario,
    nextNet: dollars(remaining),
    floor: dollars(floorCents),
    weekly: dollars(weeklyCents || 0),
    net: dollars(netCents),
    payday: modeledPayday,
    ...(delayProvided ? { timingScenario: { scheduledNextPayday: payday, modeledNextPayday: invalidDelay ? null : modeledPayday, delayDays: invalidDelay ? null : delayDays, conditional: true } } : {}),
    minimum: selected.low,
    minimumDate: selected.lowDate,
    closing: selected.closing,
    firstBelowFloor: selected.firstBelowFloor,
    firstDeficit: selected.firstDeficit,
    belowFloor: selected.low != null && selected.low < dollars(floorCents),
    untilPayday,
    horizons,
    rows: viewRows.map((row) => ({
      date: row.date, opening: row.opening, closing: row.closing, low: row.low,
      outgoing: row.outgoing, incoming: row.incoming, weekly: row.weekly, payday: row.payday, items: row.items,
    })),
    warnings,
    readOnly: true,
    projectedLiquid: projection.currentLiquid,
    ...(recurringExposure?{recurringExposure}:{}),
  };
  return { ...forecast, recovery: analyzeStrategicRecovery(forecast) };
}
