/**
 * Deudas saldadas y plazo por acreedor (revisión de Pasivos, 25 dic):
 *  - Una deuda saldada (saldo anotado en 0 o a favor) no tiene turno en
 *    avalancha ni en bola de nieve, ni sale como «Mayor APR» o «Menor saldo».
 *  - El héroe usa el mínimo de las deudas activas (L2-23), igual que activeTotalMin.
 *  - El plazo y el interés proyectado de cada deuda usan lo pagado este mes;
 *    si aún no hay pago, el mínimo (antes salían en «—»).
 */
import assert from "node:assert/strict";
import { compute, monthsIfConstantPayment } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { encabezadoDeudas } from "../src/simple/deudasEncabezado.js";

const today = new Date(2026, 11, 20);
const base = seedToModel(initialData(today));
const month = base.months[0];
const m = structuredClone(base);
m.accounts = [{ id: 1, kind: "banco", name: "Banco QA", openingBalance: 5000, sortOrder: 1 }];
m.debts = [
  { id: 1, name: "Tarjeta cara", currentBalance: 900, minPayment: 40, apr: 0.29, dueDay: 10, sortOrder: 1 },
  { id: 2, name: "Préstamo", currentBalance: 3000, minPayment: 120, apr: 0.08, dueDay: 12, sortOrder: 2 },
  { id: 3, name: "Saldada cara", currentBalance: 0, minPayment: 50, apr: 0.36, dueDay: 5, sortOrder: 3 },
  { id: 4, name: "A favor", currentBalance: -15, minPayment: 25, apr: 0.2, dueDay: 7, sortOrder: 4 },
  { id: 5, name: "Sin saldo", currentBalance: null, minPayment: 30, apr: 0.5, dueDay: 9, sortOrder: 5 },
];
m.txns = [{ id: 1, monthId: month.id, week: 1, section: "deuda", name: "Préstamo", amount: 300, date: "2026-12-04", accountId: 1, sortOrder: 1 }];
const state = compute(m, today);
const { debts } = state;
const row = (name) => debts.rows.find((d) => d.name === name);

// Turnos: solo las dos que deben.
assert.deepEqual(["Tarjeta cara", "Préstamo", "Saldada cara", "A favor", "Sin saldo"].map((n) => row(n).avalancheRank), [1, 2, null, null, null]);
assert.deepEqual(["Tarjeta cara", "Préstamo", "Saldada cara", "A favor", "Sin saldo"].map((n) => row(n).snowballRank), [1, 2, null, null, null]);
assert.equal(debts.highest.name, "Tarjeta cara", "la saldada al 36% no es la de mayor APR");
assert.equal(debts.smallest.name, "Tarjeta cara", "la de $0 y la de saldo a favor no son «Menor saldo»");

// Mínimos (L2-23): el héroe y activeTotalMin dejan fuera saldadas y sin saldo; totalMin sigue con todas.
assert.equal(debts.activeTotalMin, 40 + 120);
assert.equal(debts.totalMin, 40 + 120 + 50 + 25 + 30);
const heroe = encabezadoDeudas({ ...state, settings: { strategy: "Avalancha" }, today: "2026-12-20" });
assert.equal(heroe.minimo, debts.activeTotalMin, "el héroe y la página dicen el mismo mínimo");

// Plazo (sprint I, AUD-006): desde el saldo tras el pago del mes, con el
// mínimo como cuota recurrente; un abono puntual no se repite cada mes.
assert.equal(row("Tarjeta cara").paymentThisMonth, 0);
assert.equal(row("Tarjeta cara").monthsToPayoff, monthsIfConstantPayment(900, 0.29, 40));
assert.equal(row("Tarjeta cara").payoffBasis, "mínimo");
assert.ok(row("Tarjeta cara").projectedInterest > 0);
assert.equal(row("Préstamo").monthsToPayoff, monthsIfConstantPayment(2700, 0.08, 120));
assert.equal(row("Préstamo").payoffBasis, "mínimo");
assert.equal(row("Préstamo").owedAfterPayments, 2700, "$3,000 menos el pago de $300");
assert.equal(row("Sin saldo").monthsToPayoff, null, "sin saldo no hay plazo");
assert.equal(row("Sin saldo").payoffBasis, null);

// Sin mínimo ni pago: sigue sin plazo, como antes.
const sinMinimo = structuredClone(m);
sinMinimo.debts = [{ id: 9, name: "Sin mínimo", currentBalance: 500, minPayment: null, apr: 0.2, dueDay: 10, sortOrder: 1 }];
sinMinimo.txns = [];
assert.equal(compute(sinMinimo, today).debts.rows[0].monthsToPayoff, null);

console.log("PASS deudas saldadas sin turno; mínimo del héroe = activeTotalMin; plazo con el mínimo cuando no hay pago del mes");

// Saldo a favor (negativo): no resta del saldo total ni del patrimonio, y no da interés negativo.
assert.equal(debts.totalBalance, 900 + 2700, "el saldo a favor no resta del saldo total, que ya va tras el pago de $300 (bloque 2)");
assert.equal(row("A favor").monthlyInterest, 0, "un saldo a favor no genera interés");
assert.equal(row("A favor").monthsToPayoff, 0, "nada que pagar: plazo 0");
assert.equal(row("A favor").projectedInterest, 0);
// Interés y patrimonio sobre lo que se debe tras el pago de $300 del Préstamo (AUD-001/005).
assert.ok(Math.abs(debts.interestMonth - (900 * 0.29 + 2700 * 0.08) / 12) < 1e-9, "interés del mes sin el saldo a favor");
assert.ok(Math.abs(debts.weightedApr - (900 * 0.29 + 3000 * 0.08) / 3900) < 1e-9);
assert.equal(state.balance.debts, 900 + 2700, "el patrimonio resta solo lo que se debe, ya sin el pago anotado");
assert.equal(row("A favor").currentBalance, -15, "el saldo anotado se muestra tal cual");
console.log("PASS saldo a favor cuenta como 0 en totales, interés y patrimonio");

// APR ponderado: una deuda sin APR no cuenta como 0% (no saber la tasa no es pagar 0%).
const sinApr = structuredClone(m);
sinApr.debts = [
  { id: 1, name: "Con APR", currentBalance: 1000, minPayment: 40, apr: 0.24, dueDay: 10, sortOrder: 1 },
  { id: 2, name: "Sin APR", currentBalance: 3000, minPayment: 60, apr: null, dueDay: 12, sortOrder: 2 },
  { id: 3, name: "Cero anotado", currentBalance: 1000, minPayment: 20, apr: 0, dueDay: 14, sortOrder: 3 },
  { id: 4, name: "Saldada sin APR", currentBalance: 0, minPayment: 20, apr: null, dueDay: 14, sortOrder: 4 },
];
const sa = compute(sinApr, today).debts;
assert.ok(Math.abs(sa.weightedApr - 0.12) < 1e-9, `solo promedia las que tienen APR (0% anotado sí cuenta): ${sa.weightedApr}`);
assert.equal(sa.weightedAprMissing, 1, "una deuda con saldo no tiene APR; la saldada no cuenta");
assert.equal(sa.rows[1].monthlyInterest,null,"APR desconocido no da interés cero");
assert.equal(sa.rows[1].monthsToPayoff,null,"sin APR no hay plazo de liquidación confirmado");
assert.equal(sa.rows[1].projectedInterest,null,"sin APR no hay total de interés confirmado");
assert.equal(sa.rows[2].monthlyInterest,0,"APR 0% anotado sí es conocido");
assert.equal(sa.rows[3].monthlyInterest,0,"saldada no genera interés incluso sin APR");
assert.equal(sa.rows[2].projectedInterest,0);
assert.equal(sa.interestMonth,20,"subtotal de tasas conocidas");
assert.equal(sa.interestMonthMissing,1);
assert.equal(compute(sinApr,today).dashboard.interestMonthMissing,1);

const ninguna = structuredClone(m);
ninguna.debts = [{ id: 1, name: "Sin APR", currentBalance: 500, minPayment: 20, apr: null, dueDay: 10, sortOrder: 1 }];
assert.equal(compute(ninguna, today).debts.weightedApr, null, "sin ningún APR no hay promedio");
console.log("PASS APR ponderado sin contar deudas sin APR como 0%");

// El total mensual redondea cada acreedor al centavo igual que el simulador,
// no una segunda fórmula continua que contradiga las cifras de las tarjetas.
const interestCase = structuredClone(m);
interestCase.txns = [];
interestCase.debts = Array.from({length:3},(_,i)=>({id:i+1,name:`QA centavo ${i}`,currentBalance:1,apr:.06,minPayment:1,dueDay:15,sortOrder:i+1}));
const interestState = compute(interestCase, today);
assert.deepEqual(interestState.debts.rows.map(d=>d.monthlyInterest),[.01,.01,.01]);
assert.equal(interestState.debts.interestMonth,.03);
assert.equal(interestState.dashboard.interestMonth,.03);
assert.equal(interestState.simulator.projection[0].interest,.03);

let verified=0;
for(let i=1;i<=40;i++) {
 const data=structuredClone(interestCase);
 data.debts=Array.from({length:1+i%16},(_,j)=>{
  const cents=1+(i*1729+j*139)%100000, rate=(i*613+j*41)%10001;
  return {id:j+1,name:`QA ${j}`,currentBalance:cents/100,apr:rate/10000,minPayment:100,dueDay:20,sortOrder:j+1};
 });
 // Independent integer reference: APR = rate / 10000, fee = cents*rate/120000.
 const expected=data.debts.map(d=>Number((2n*BigInt(Math.round(d.currentBalance*100))*BigInt(Math.round(d.apr*10000))+120000n)/240000n));
 const read=compute(data,today), total=expected.reduce((sum,c)=>sum+c,0)/100;
 assert.deepEqual(read.debts.rows.map(d=>d.monthlyInterest),expected.map(c=>c/100));
 assert.equal(read.debts.interestMonth,total);
 assert.equal(read.dashboard.interestMonth,total);
 assert.equal(read.simulator.projection[0].interest,total);
 verified+=expected.length;
}
console.log(`PASS ${verified} monthly interest fees, per creditor and total agree with the simulation to the cent`);
