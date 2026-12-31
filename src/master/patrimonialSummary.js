// Presentation only: preserve the existing balance formula and expose its completeness.
import { calidadSaldos, calidadPatrimonioDetalle, tarjetasPorConciliar } from "../trazaCuentas.js";
const known=value=>value!==null&&value!==undefined&&value!==""&&Number.isFinite(Number(value));
export function patrimonialSummary(state = {}){
 const balance=state.balance||{},accounts=state.accounts?.rows||[],debts=state.debts?.rows||[];
 const investments=state.investments?.rows||[],savings=state.savings?.rows||[];
 const cashRows=accounts.filter(a=>a.kind!=="tarjeta");
 const missing=state.debts?.incomplete||0,unassigned=state.accounts?.withoutAccount||0;
 const missingOpening=cashRows.filter(a=>!known(a.openingBalance)).length;
 const saldoCalidad=calidadSaldos(state);
 const precisionInvalid=cashRows.filter(a=>saldoCalidad.get(a.id)?.some(m=>m.includes("precisión"))).length;
 const dateMissing=cashRows.filter(a=>saldoCalidad.get(a.id)?.some(m=>m.includes("sin fecha"))).length;
 const dateInvalid=cashRows.filter(a=>saldoCalidad.get(a.id)?.some(m=>m.includes("fecha inválida"))).length;
 const amountMissing=cashRows.filter(a=>saldoCalidad.get(a.id)?.some(m=>m.includes("sin importe"))).length;
 const transferPending=cashRows.filter(a=>saldoCalidad.get(a.id)?.some(m=>m.includes("transferencia sin conciliar"))).length;
 const saldoProvisional=cashRows.some(a=>saldoCalidad.get(a.id)?.length);
 // Every account reason not already classified above must reach the net
 // summary, including legacy identity aliases and unclassified movements.
 // Avoid treating an arithmetically consistent balance as verified evidence.
 const categorizedReason=/saldo inicial|precisión|sin fecha|fecha inválida|sin importe|transferencia sin conciliar/i;
 const otherEvidence=cashRows.filter(a=>saldoCalidad.get(a.id)?.some(reason=>!categorizedReason.test(reason))).length;
 const missingInvestments=investments.filter(a=>!known(a.currentValue)).length;
 const missingSavings=savings.filter(a=>!known(a.balance)).length;
 const calidadPatrimonio = calidadPatrimonioDetalle(state);
 const errores = rows => rows.filter(text=>/precisión no válida|importe no válido/.test(text)).length;
 const cardBalances=tarjetasPorConciliar(state).length;
 const warnings=[
  [missing,"deudas incompletas","/deudas"],
  [debts.filter(row=>row.balanceProvisional===true).length,"saldos de deuda por confirmar","/deudas"],
  [unassigned,"movimientos sin cuenta","/detalle"],
  [missingOpening,"cuentas sin saldo inicial","/cuentas"],
  [precisionInvalid,"cuentas con importes de precisión no válida","/cuentas"],
  [dateMissing,"cuentas con movimientos sin fecha","/cuentas"],
  [dateInvalid,"cuentas con fechas inválidas","/cuentas"],
  [amountMissing,"cuentas con movimientos sin importe","/cuentas"],
  [transferPending,"cuentas con transferencias sin conciliar","/cuentas"],
  [otherEvidence,"cuentas con evidencia de identidad o clasificación por confirmar","/cuentas"],
  [missingInvestments,"inversiones sin valoración","/equity"],
  [missingSavings,"ahorros sin saldo","/equity"],
  [errores(calidadPatrimonio.capital),"inversiones o ahorros con importes por revisar","/equity"],
  [errores(calidadPatrimonio.deudas),"deudas con importes por revisar","/deudas"],
  [cardBalances,"tarjetas por conciliar con acreedores","/deudas"],
  [(state.planConfirmationConflicts||[]).filter(e=>e.pending).length,"confirmaciones simultáneas por revisar","/detalle#duplicados"],
 // PF-AUDIT-005: el banco ya bajó por lo ahorrado, pero Ahorros todavía no lo tiene.
 [state.savings?.pendingLedger?.count||0,"ahorros anotados que no figuran en Ahorros","/equity#ahorros"],
 ].filter(([n])=>n>0);
 // Account balances computed from a missing opening balance are partial, not a verified zero.
 const hasLiquid=cashRows.some(a=>known(a.openingBalance)||Number(a.balance)!==0);
 const hasInvestments=investments.some(a=>known(a.currentValue));
 const hasSavings=savings.some(a=>known(a.balance));
 const hasDebt=debts.some(a=>known(a.currentBalance));
 const hasAssets=hasLiquid||hasInvestments||hasSavings;
 // Lo de hoy; lo anotado con fecha futura va aparte como «previsto».
 const liquidToday=balance.liquidToday??balance.liquid,netToday=balance.netWorthToday??balance.netWorth;
 const futureCount=state.accounts?.futureCount||0;
 const parts=[
  ["Cuentas sin tarjeta",hasLiquid?liquidToday:null,"var(--pat-theme-positive,#5c9270)"],
  ["Inversiones",hasInvestments?balance.investments:null,"var(--pat-theme-accent,#91adb5)"],
  ["Ahorro registrado",hasSavings?balance.savings:null,"var(--pat-theme-savings,#c4a879)"],
 ];
 return {accounts,debts,cashRows,missing,unassigned,warnings,saldoCalidad,saldoProvisional,net:hasAssets||hasDebt?netToday:null,
  investments:hasInvestments?balance.investments:null,savings:hasSavings?balance.savings:null,
  assets:hasAssets?Number(liquidToday||0)+Number(balance.investments||0)+Number(balance.savings||0):null,
  debt:hasDebt?balance.debts:null,liquid:hasLiquid?liquidToday:null,
  liquidExpected:hasLiquid&&futureCount?balance.liquid:null,futureCount,parts};
}
export function patrimonialHistory(state,period){
 // Include both recorded historical and plan months, ordered by calendar date.
 // If both sources contain the same month, plan totals take precedence; never add
 // both, which would risk double-counting a migrated history.
 const meta=new Map([...(state.months?.history||[]),...(state.months?.plan||[])].map(m=>[m.id,m]));
 const combined=new Map();
 function add(row){
  const month=row.month||meta.get(row.monthId);
  const entry={...row,month};
  const key=month&&known(month.year)&&known(month.month)?month.year+"-"+month.month:row.monthId??row.label;
  combined.set(key,entry);
 }
 for(const r of state.annual?.history||[]){
  if(known(r.flow)&&[r.ingreso,r.spent,r.ahorro].some(v=>Number(v)>0))add(r);
 }
 for(const r of state.annual?.rows||[])if(r.hasData&&known(r.flow))add(r);
 const history=[...combined.values()].sort((a,b)=>((a.month?.year??0)-(b.month?.year??0))||((a.month?.month??0)-(b.month?.month??0)));
 const visible=history.slice(-Number(period));
 return {visible,only:visible.length===1?visible[0]:null};
}
