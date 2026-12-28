/**
 * Deudas › Pagos fijos: el calendario del mes con todo lo que se paga igual
 * cada mes (mínimos de deudas y fijos con día de pago).
 *
 * Solo lee el estado. Nada de aquí escribe: "Marcar pagado" anota un
 * movimiento por el mismo camino que Hoy › Anotar (deudas con PagarButton,
 * fijos con quickTxnBody), así que no hay un segundo libro de pagos que se
 * pueda desalinear.
 *
 * Reglas:
 *  - Deudas: usan el ciclo que ya calcula finance.js (cycleDue, paidInCycle).
 *    Una deuda saldada (saldo 0) no aparece.
 *  - Fijos: líneas del presupuesto fijo con día de pago. Lo pagado sale del
 *    libro del mes de hoy, sección fijo, mismo nombre, sin transferencias, más
 *    lo pagado por adelantado a fin del mes anterior (paidEarly).
 *  - Una línea fija con el mismo nombre que una deuda no se cuenta dos veces:
 *    se queda la deuda y la línea se avisa como duplicada.
 *  - Lo que no tiene día de pago va aparte, para que no se pierda.
 *  - Basura en el estado (montos raros, fechas malas) nunca rompe ni da NaN.
 */

import { ultimaCuentaPago } from "../debtPayment.js";
import { allocateNamedPayments, asDate, weekOf } from "../../server/finance.js";
import { splitEarly } from "../../server/earlyPayments.js";
import { countsTowardDebtPaid, isTransfer } from "../../server/ledgerRules.js";
import { AMOUNT_MAX } from "../../server/fieldParsers.js";
import { exactTransferCents, transferEvidenceLookups, transferIdentityKey } from "../transferEvidence.js";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function cents(value) {
  return Math.round(num(value) * 100) / 100;
}

function key(name) {
  return String(name || "").trim().toLocaleLowerCase("es");
}

function validDay(iso) {
  if (typeof iso !== "string" || !DAY.test(iso)) return false;
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

function pad(n) {
  return String(n).padStart(2, "0");
}

/** Día `dueDay` del mes de `today`, recortado al último día (31 → 28 en febrero). */
export function fechaDelMes(today, dueDay) {
  const day = dueDay;
  if (!validDay(today) || !Number.isInteger(day) || day < 1 || day > 31) return null;
  const [y, m] = today.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return `${y}-${pad(m)}-${pad(Math.min(day, last))}`;
}

function diasEntre(from, to) {
  const [ay, am, ad] = from.split("-").map(Number);
  const [by, bm, bd] = to.split("-").map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

function estado({ monto, pagado, fecha, today }) {
  if (monto > 0 && pagado >= monto - 0.005) return "pagado";
  if (pagado > 0) return "parcial";
  if (!fecha) return "pendiente";
  if (fecha < today) return "vencido";
  if (fecha === today) return "hoy";
  return "pendiente";
}

/** Exclusive allocation of actual and scheduled fixed payments. Calendar
 * records must come from a plan, carry unique identity/exact cents, and land
 * in their recorded cycle (except an explicit early-payment allocation).
 * The shared allocator consumes a payment only once across repeated bills.
 */
function creditosFijos(state,today,bills) {
  const cycle=today.slice(0,7);
  const ledger=Array.isArray(state?.ledger)?state.ledger:[];
  const all=ledger.flatMap(row=>Array.isArray(row?.transactions)?row.transactions:[]);
  const {duplicateTxn}=transferEvidenceLookups([],all);
  const names=new Set(bills.map(b=>b.name));
  const early=Array.isArray(state?.earlyPayments)?state.earlyPayments:[];
  const earlyById=new Map();
  for(const payment of early){
    if(!payment || typeof payment!=="object")continue;
    const id=transferIdentityKey(payment.txnId);
    if(id==null)continue;
    const matches=earlyById.get(id)||[];
    matches.push(payment);earlyById.set(id,matches);
  }
  const candidates=[],uncertain=new Set(),validEarly=[],firstAdvance=new Map();
  for(const row of ledger){
    if(row?.month?.kind!=="plan")continue;
    const month=`${row.month.year}-${pad(row.month.month)}`;
    for(const txn of Array.isArray(row.transactions)?row.transactions:[]){
      const name=key(txn?.name);
      if(txn?.section!=="fijo"||isTransfer(txn)||txn.transferLeg!=null||!names.has(name))continue;
      const allocations=earlyById.get(transferIdentityKey(txn.id))||[];
      const dated=validDay(txn.date), recordedMonth=dated?txn.date.slice(0,7):null;
      if(month!==cycle&&recordedMonth!==cycle&&!allocations.some(p=>p.cycle===cycle))continue;
      const amount=exactTransferCents(txn.amount);
      if(!dated||recordedMonth!==month||!(amount>0)||amount>AMOUNT_MAX*100||!Number.isSafeInteger(txn.id)||txn.id<=0||duplicateTxn(txn)){
        uncertain.add(name);continue;
      }
      if(allocations.length){
        const p=allocations[0], amountAhead=exactTransferCents(p.amount);
        const nextMonth=new Date(Number(month.slice(0,4)),Number(month.slice(5,7)),1);
        const nextCycle=`${nextMonth.getFullYear()}-${pad(nextMonth.getMonth()+1)}`;
        if(allocations.length!==1||p.txnId!==txn.id||key(p.name)!==name||p.from!==month||p.cycle!==nextCycle||!(amountAhead>0)||amountAhead>amount){
          uncertain.add(name);continue;
        }
        validEarly.push(p);
        // Only the engine's first full advance starts a new known cycle.
        // There is no separate prior obligation to invent before this first
        // evidence. A later advance, partial split or ambiguous payment never
        // suppresses the recorded cycle.
        if(p.first===true&&p.from===cycle&&amountAhead===amount)firstAdvance.set(name,p.cycle);
      }
      candidates.push({...txn,name});
    }
  }
  const payments=splitEarly(candidates,validEarly);
  return {uncertain,payments,firstAdvance};
}

function asignarCreditos(bills,payments,today) {
  const confirmed=new Map(),scheduled=new Map();
  allocateNamedPayments(bills,payments,{poolFixedCycle:true,onApplied:(txn,bill)=>{
    const map=txn.date<=today?confirmed:scheduled;
    map.set(bill.key,(map.get(bill.key)||0)+exactTransferCents(txn.amount));
  }});
  return {confirmed,scheduled};
}

/** A quick payment is recorded by name and civil date, not by bill id.
 * With repeated names, make sure the very transaction this action would
 * record lands exclusively on the selected occurrence. Otherwise the
 * button could leave it open and invite another identical debit.
 */
function aplicaAlFijo(bill,falta,today,bills,payments) {
  const same=bills.filter(b=>b.name===bill.name);
  const history=payments.filter(t=>t.name===bill.name);
  let id=0;
  for(const t of history)if(Number.isSafeInteger(t.id)&&t.id>id)id=t.id;
  if(!Number.isSafeInteger(id+1))return false;
  const [y,m]=today.split("-").map(Number);
  const simulated={id:id+1,name:bill.name,date:today,week:weekOf(asDate(today),y,m)||1,section:"fijo",amount:falta};
  let applied=0,other=0;
  allocateNamedPayments(same,[...history,simulated],{poolFixedCycle:true,onApplied:(txn,target)=>{
    if(txn.id!==simulated.id)return;
    if(target.key===bill.key)applied+=exactTransferCents(txn.amount);
    else other+=exactTransferCents(txn.amount);
  }});
  return other===0&&applied===exactTransferCents(falta);
}

function activaDeuda(row) {
  const balance = row?.currentBalance;
  if (balance == null || balance === "") return true;
  return num(balance) > 0;
}

/**
 * @param {object} state  el estado que ya calcula finance.js
 * @param {string} [today]  "YYYY-MM-DD"; por defecto state.today
 */
export function pagosFijos(state, today = state?.today) {
  const hoy = validDay(today) ? today : null;
  const vacio = { today: hoy, items: [], sinDia: [], duplicados: [], total: 0, pagado: 0, falta: 0, vencidos: 0, hoyCount: 0, porConfirmar:0, programados:0, primerosAdelantos:0 };
  if (!hoy) return vacio;

  const items = [];
  const sinDia = [];
  const duplicados = [];
  const deudas = new Set();
  const ledger=Array.isArray(state?.ledger)?state.ledger:[];
  const all=ledger.flatMap(row=>row.transactions||[]);
  const accounts=state?.accounts?.rows||[];
  const evidence=transferEvidenceLookups(accounts,all);
  const {duplicateTxn}=evidence;
  // Only confirmed card identities exclude purchases from payoff evidence.
  // An aliased account cannot prove that a questionable debit was a purchase.
  const debtPaymentAccounts=new Map(accounts.filter(a=>evidence.accountFor({accountId:a.id})===a).map(a=>[a.id,a]));
  const debtRows=state?.debts?.rows||[];
  const debtCounts=new Map();
  for(const row of debtRows){const id=transferIdentityKey(row?.id);debtCounts.set(id,(debtCounts.get(id)||0)+1);}
  // Index once, even with a large multi-month ledger. A payment with an
  // uncertain identity near the current due may have been the advance.
  const uncertainByName=new Map();
  for(const block of ledger){
    const recorded=block.month?.year&&block.month?.month?`${block.month.year}-${pad(block.month.month)}`:null;
    for(const t of block.transactions||[]){
      if(!t?.name||t.transferLeg!=null||!["fijo","variable","ahorro","deuda"].includes(t.section)||!countsTowardDebtPaid(t,debtPaymentAccounts))continue;
      const dated=validDay(t.date),amount=exactTransferCents(t.amount);
      if(dated&&!duplicateTxn(t)&&amount!=null&&amount>=0&&amount<=AMOUNT_MAX*100)continue;
      const name=key(t.name),list=uncertainByName.get(name)||[];
      list.push({date:dated?t.date:null,recorded});uncertainByName.set(name,list);
    }
  }
  const uncertainDebtPayment=(name,fecha)=>{
    const [y,m]=fecha.slice(0,7).split("-").map(Number);
    const previous=new Date(y,m-2,1),prior=`${previous.getFullYear()}-${pad(previous.getMonth()+1)}`;
    const current=fecha.slice(0,7);
    return (uncertainByName.get(key(name))||[]).some(t=>t.date
      ?t.date.slice(0,7)===current||(t.date.slice(0,7)===prior&&diasEntre(t.date,fecha)>=0&&diasEntre(t.date,fecha)<=7)
      :t.recorded==null||t.recorded===current||t.recorded===prior);
  };

  for (const row of debtRows) {
    const name = String(row?.name || "").trim();
    if (!name || !activaDeuda(row)) continue;
    deudas.add(key(name));
    const monto = cents(row.minPayment);
    if (!(num(row.dueDay) >= 1)) {
      sinDia.push({ tipo: "deuda", id: row.id, nombre: name, monto });
      continue;
    }
    const fecha = validDay(row.cycleDue) ? row.cycleDue : fechaDelMes(hoy, row.dueDay);
    const revisar=Boolean(row.paymentAllocationAmbiguous)||!Number.isSafeInteger(row.id)||row.id<=0||debtCounts.get(transferIdentityKey(row.id))!==1
      || (fecha&&uncertainDebtPayment(name,fecha));
    const pagado = revisar?0:cents(row.paidInCycle);
    items.push({
      key: `deuda:${row.id}`,
      tipo: "deuda",
      id: row.id,
      nombre: name,
      fecha,
      monto,
      pagado,
      falta: cents(Math.max(0, monto - pagado)),
      estado: revisar?"revisar":estado({ monto, pagado, fecha, today: hoy }),
      dias: fecha ? diasEntre(hoy, fecha) : null,
    });
  }

  const fijos=[];
  const fixedLines=Array.isArray(state?.budget?.fijo?.lines)?state.budget.fijo.lines:[];
  const idCounts=new Map();
  for(const line of fixedLines)idCounts.set(transferIdentityKey(line?.id),(idCounts.get(transferIdentityKey(line?.id))||0)+1);
  for (const line of fixedLines) {
    const name = String(line?.name || "").trim();
    if (!name) continue;
    const centsAmount=exactTransferCents(line.monthlyAmount);
    const montoIncierto=centsAmount==null||centsAmount<0||centsAmount>AMOUNT_MAX*100;
    const monto=montoIncierto?0:centsAmount/100;
    if (deudas.has(key(name))) {
      duplicados.push({ id: line.id, nombre: name, monto });
      continue;
    }
    const fecha = fechaDelMes(hoy, line.dueDay);
    if (!fecha) {
      sinDia.push({ tipo: "fijo", id: line.id, nombre: name, monto });
      continue;
    }
    const identity=Number.isSafeInteger(line.id)&&line.id>0&&idCounts.get(transferIdentityKey(line.id))===1;
    fijos.push({line,name,fecha,monto,montoIncierto,identity,adelantoPrimerCiclo:false});
  }
  const bills=fijos.filter(f=>f.identity&&!f.montoIncierto&&f.monto>0)
    .map(({line,name,fecha,monto})=>({key:`fijo:${line.id}`,kind:"fijo",name:key(name),date:fecha,amount:monto,week:line.week}));
  const {uncertain,payments,firstAdvance}=creditosFijos(state,hoy,bills);
  for(const f of fijos)if(f.montoIncierto||!f.identity)uncertain.add(key(f.name));
  let {confirmed,scheduled}=asignarCreditos(bills,payments,hoy);
  let shifted=false;
  for(const f of fijos){
    const name=key(f.name),id=`fijo:${f.line.id}`,bill=bills.find(b=>b.key===id);
    // Before the first known advance, the engine doesn't infer an old
    // obligation (same contract as Próximos). Display the actual following
    // due date rather than crediting the same cent to both cycles.
    if(!bill||!firstAdvance.has(name)||uncertain.has(name)||fijos.filter(row=>key(row.name)===name).length!==1
      ||(confirmed.get(id)||0)>0||(scheduled.get(id)||0)>0)continue;
    const nextDate=fechaDelMes(firstAdvance.get(name)+"-01",f.line.dueDay);
    if(!nextDate)continue;
    f.fecha=nextDate;f.adelantoPrimerCiclo=true;bill.date=nextDate;shifted=true;
  }
  if(shifted)({confirmed,scheduled}=asignarCreditos(bills,payments,hoy));
  for(const {line,name,fecha,monto,montoIncierto,identity,adelantoPrimerCiclo=false} of fijos){
    const id=`fijo:${line.id}`;
    const pagado=(confirmed.get(id)||0)/100;
    const programado=(scheduled.get(id)||0)/100;
    const falta=cents(Math.max(0,monto-pagado));
    const revisar=montoIncierto||!identity||uncertain.has(key(name));
    const bill=bills.find(b=>b.key===id);
    const requiereDetalle=!revisar&&falta>0&&programado===0&&bill&&(adelantoPrimerCiclo||!aplicaAlFijo(bill,falta,hoy,bills,payments));
    items.push({
      key:id,tipo:"fijo",id:line.id,nombre:name,fecha,monto,montoIncierto,
      pagado,programado,falta,adelantoPrimerCiclo,requiereDetalle:Boolean(requiereDetalle),
      estado:revisar?"revisar":programado>0&&falta>0?"programado":estado({monto,pagado,fecha,today:hoy}),
      dias:diasEntre(hoy,fecha),
    });
  }

  const orden = { vencido: 0, revisar:1, hoy: 2, parcial: 3, programado:4, pendiente: 5, pagado: 6 };
  items.sort((a, b) => (orden[a.estado] - orden[b.estado])
    || String(a.fecha || "9999").localeCompare(String(b.fecha || "9999"))
    || a.nombre.localeCompare(b.nombre, "es"));

  const total = cents(items.reduce((sum, item) => sum + item.monto, 0));
  const pagado = cents(items.reduce((sum, item) => sum + Math.min(item.pagado, item.monto || item.pagado), 0));
  return {
    today: hoy,
    items,
    sinDia,
    duplicados,
    total,
    pagado,
    falta: cents(items.reduce((sum, item) => sum + item.falta, 0)),
    vencidos: items.filter((item) => item.estado === "vencido").length,
    hoyCount: items.filter((item) => item.estado === "hoy").length,
    porConfirmar: items.filter(item=>item.estado==="revisar").length,
    programados: items.filter(item=>item.estado==="programado").length,
    primerosAdelantos: items.filter(item=>item.adelantoPrimerCiclo).length,
  };
}

/**
 * Datos para anotar el pago de un fijo por el camino de Anotar: lo que falta,
 * con fecha de hoy, en la categoría fija del mismo nombre.
 * Devuelve null si ya está pagado o no hay monto.
 */
export function pagoFijoTxn(item, today, state = null) {
  if (!item || item.tipo !== "fijo" || item.requiereDetalle || ["revisar","programado"].includes(item.estado)) return null;
  const amount = cents(item.falta);
  if (!(amount > 0) || !validDay(today)) return null;
  const accountId = ultimaCuentaPago(state, item.nombre, "fijo", today);
  return {
    ...(accountId == null ? {} : { account: { accountId: String(accountId), newAccount: null } }),
    amount,
    category: { group: "fijo", name: item.nombre },
    notes: "Pago fijo",
    date: today,
    time: null,
    method: null,
    direction: "fijo",
  };
}

export const ESTADO_LABEL = {
  vencido: "Vencido",
  revisar: "Por confirmar",
  programado: "Previsto",
  hoy: "Hoy",
  parcial: "Parcial",
  pendiente: "Pendiente",
  pagado: "Pagado",
};
