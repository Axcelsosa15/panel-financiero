import { reconciliationIndex } from "./reconciliation.js";
import { EMERGENCY_FUND_HREF } from "./emergencyFundRoute.js";
import { roundHalfAway } from "../server/finance.js";
import { reserveValue, reserveInvalid } from "./etapas.js";
import { paycheckAmount } from "../server/paycheckSettings.js";

const cents = amount => Math.round(roundHalfAway(Number(amount),2)*100);
const dayIndex = iso => Date.parse(iso)/86400000;

/** The recorded reserve already has a canonical exact-cent reader in Etapas.
 * Compare without inferring whether the fund is inside liquid accounts. */
export function reserveProtection(state, appliedFloor) {
  const fund=state?.kpis?.emergencyFundProvisional===true||reserveInvalid(state)?null:reserveValue(state);
  if(fund==null||fund<=0)return null;
  let floor;
  try { floor=paycheckAmount(appliedFloor,message=>{throw new Error(message);}); }
  catch { return null; }
  if(floor==null)return null;
  return {fund,floor,review:cents(fund)>cents(floor)};
}

// Reuse the calendar, but remove every deposit, including overtime.
// The reserve is assessed separately because it may already be in checking.
export function emergencyPlan(state, input, plan, weeks) {
  if (plan.error || ![4,8,13,26].includes(weeks)) return null;
  const start = dayIndex(state.today);
  const cash = cents(input.cash) - cents(input.extra);
  const verifiedReserve=reserveValue(state);
  const reserve = reserveInvalid(state)||verifiedReserve==null ? null : cents(verifiedReserve);
  let spent = cents(input.essentials);
  let target = spent;
  let gap = spent > cash ? state.today : null;
  let fundGap = reserve != null && spent > reserve ? state.today : null;
  for (const event of plan.timeline) {
    const cost = event.items.reduce((sum,item)=>sum+cents(item.amount),0) +
      (event.payday ? cents(input.weekly) : 0);
    spent += cost;
    if (dayIndex(event.date)-start < 7*weeks) target += cost;
    if (!gap && spent > cash) gap = event.date;
    if (reserve != null && !fundGap && spent > reserve) fundGap = event.date;
  }
  const days = date => date ? dayIndex(date)-start : 365;
  const minimums = state.debts.rows.filter(row=>row.currentBalance>0)
    .reduce((sum,d)=>sum+cents(d.minPayment || 0),0);
  const income = cents(input.net)*52;
  const missingMin = state.debts.rows.some(d=>d.currentBalance==null || (d.currentBalance>0 && !(d.minPayment>0)));
  return {
    cashDays:days(gap), gap, fundDays:reserve==null ? null : days(fundGap),
    target:target/100, reserve:reserve==null ? null : reserve/100,
    missing:reserve==null ? null : Math.max(0,target-reserve)/100,
    progress:reserve==null || !target ? null : Math.min(1,reserve/target),
    debtRatio:!income || missingMin ? null : minimums*12/income,
    annualMargin:(income-spent)/100,
    noCosts:spent===0
  };
}

export function auditPanel(state) {
  const index = reconciliationIndex(state);
  const { rows, duplicateCount, withoutAccount, withoutDate } = index;
  const duplicates = index.page("duplicate",0,3);
  const entries = [];
  function issue(count,label,href,detail) {
    if (count) entries.push({count,label,href,detail});
  }
  issue((state.reconciliationExclusions || []).filter(e=>e.status !== "active").length,"Exclusiones por resolver","#/detalle#excluidos","La evidencia cambió o hay decisiones incompatibles. Los movimientos vuelven a contar.");
  issue(duplicateCount,"Posibles duplicados","#/detalle#duplicados",duplicates.slice(0,3).map(([a,b])=>a.name+" #"+a.id+" / #"+b.id).join(" · "));
  issue(withoutAccount.length,"Movimientos sin cuenta","#/detalle#sin-cuenta","Asigna o corrige la cuenta y comprueba el saldo inicial.");
  const future = rows.filter(t=>t.date>state.today && t.amount!=null && t.accountId!=null);
  issue(future.length,"Movimientos futuros ya incluidos en saldos","#/cuentas","Usa el saldo conciliado de hoy.");
  issue(withoutDate.length,"Movimientos sin fecha","#/detalle#sin-fecha","No se pueden ubicar en el calendario.");
  const missing = state.debts.rows.filter(d=>d.currentBalance==null || (d.currentBalance>0 && (d.apr==null || !(d.minPayment>0) || !d.dueDay)));
  issue(missing.length,"Pasivos incompletos","#/deudas",missing.map(d=>d.name).join(" · "));
  const fixed = state.budget.fijo.lines.filter(l=>!l.dueDay || !(l.monthlyAmount>0));
  issue(fixed.length,"Gastos fijos sin día o importe","#/presupuesto",fixed.map(l=>l.name).join(" · "));
  const over = ["fijo","variable"].flatMap(k=>state.budget[k].lines)
    .filter(l=>l.monthlyAmount!=null && cents(l.spent)>cents(l.monthlyAmount));
  issue(over.length,"Partidas sobre presupuesto · "+(state.activeMonth?.label || "mes activo"),"#/presupuesto",over.map(l=>l.name).join(" · "));
  if(reserveInvalid(state))issue(1,"Fondo por confirmar",EMERGENCY_FUND_HREF,"Revisa el importe registrado del fondo antes de estimar su cobertura.");
  else issue(reserveValue(state)==null ? 1:0,"Fondo sin registrar",EMERGENCY_FUND_HREF,"Registra el saldo disponible del fondo.");
  return entries;
}

