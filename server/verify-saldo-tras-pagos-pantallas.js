// PF-AUDIT-116, 121, 122 y 123 (1 ene 2027). Desde #713 y #792 el total de
// Pasivos, el patrimonio y el Simulador usan lo que se debe tras los pagos ya
// anotados, pero otras cifras seguían con el saldo guardado. Aquí, con el motor
// real: una deuda saldada este mes no es «Mayor APR» ni «Menor saldo», no pide
// su mínimo en Próximos, «En cobranza», Etapas, las filas y «Ya pagado» usan la
// misma cifra que el total.
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { debtProgress, owedNow } from "../src/deudasStats.js";
import { financialStages } from "../src/etapas.js";

const failures = [];
function check(name, fn) {
  try { fn(); console.log(`ok  ${name}`); } catch (error) { failures.push(`${name}: ${error.message}`); }
}
const today = new Date(2026, 11, 29);
const base = seedToModel(initialData(today));
const month = base.months.find((m) => m.year === 2026 && m.month === 12) || base.months[0];
function modelo(debts, pagos, settings = {}) {
  const m = structuredClone(base);
  m.accounts = [{ id: 1, kind: "banco", name: "Banco QA", openingBalance: 5000, sortOrder: 1 }];
  m.debts = debts.map((d, i) => ({ id: i + 1, sortOrder: i + 1, sourceRow: i + 1, dueDay: 28, ...d }));
  m.txns = pagos.map(([name, amount, date], i) => ({ id: i + 1, monthId: month.id, week: 1, section: "deuda", name, amount, date, accountId: 1, sortOrder: i + 1 }));
  m.settings = { ...m.settings, ...settings };
  return m;
}

for (const strategy of ["Avalancha", "Bola de nieve"]) {
  check(`116 ${strategy}: la deuda saldada este mes no es «Mayor APR» ni «Menor saldo»`, () => {
    const m = modelo([
      { name: "Tarjeta A", currentBalance: 1000, originalBalance: 1000, apr: 0.29, minPayment: 40 },
      { name: "Tarjeta B", currentBalance: 3000, originalBalance: 3000, apr: 0.19, minPayment: 90 },
    ], [["Tarjeta A", 1000, "2026-12-05"]], { strategy });
    const { debts, simulator } = compute(m, today);
    assert.equal(debts.totalBalance, 3000);
    assert.equal(debts.highest?.name, "Tarjeta B");
    assert.equal(debts.smallest?.name, "Tarjeta B");
    assert.equal(debts.smallest?.balance, 3000);
    assert.equal(simulator.rows?.[0]?.name, "Tarjeta B");
  });
}

check("116 APR empatado: «Mayor APR» es la que ataca el Simulador", () => {
  const m = modelo([
    { name: "Tarjeta A", currentBalance: 1000, originalBalance: 1000, apr: 0.24, minPayment: 40 },
    { name: "Tarjeta B", currentBalance: 500, originalBalance: 500, apr: 0.24, minPayment: 25 },
  ], [["Tarjeta A", 800, "2026-12-05"]], { strategy: "Avalancha" });
  const { debts, simulator } = compute(m, today);
  assert.equal(debts.highest?.name, simulator.rows?.[0]?.name);
  assert.equal(debts.highest?.name, "Tarjeta A");
  assert.equal(debts.smallest?.name, "Tarjeta A");
  assert.equal(debts.smallest?.balance, 200);
});

check("116 «En cobranza» con lo que se debe tras los pagos", () => {
  const m = modelo([{ name: "Cobranza QA", currentBalance: 1000, originalBalance: 1000, apr: 0.2, minPayment: 50, inCollection: "Sí" }], [["Cobranza QA", 400, "2026-12-05"]]);
  const { debts, balance } = compute(m, today);
  assert.equal(debts.totalBalance, 600);
  assert.equal(debts.collections.balance, 600);
  assert.equal(balance.debts, 600);
});

check("121 una deuda liquidada con un pago anotado no pide su mínimo en Próximos", () => {
  const m = modelo([{ name: "Tienda", currentBalance: 200, originalBalance: 200, apr: 0.3, minPayment: 25 }], [["Tienda", 200, "2026-12-05"]]);
  const { debts, upcoming } = compute(m, today);
  assert.equal(debts.totalBalance, 0);
  const filas = (upcoming.rows || []).filter((row) => row.source === "deuda" && row.name === "Tienda" && row.date > "2026-12-29");
  assert.deepEqual(filas.map((row) => row.date), [], "ninguna cuota futura de Tienda");
});

check("121 una deuda con saldo sigue pidiendo su mínimo", () => {
  const m = modelo([{ name: "Tienda", currentBalance: 500, originalBalance: 500, apr: 0.3, minPayment: 25 }], [["Tienda", 200, "2026-12-05"]]);
  const { upcoming } = compute(m, today);
  assert.ok((upcoming.rows || []).some((row) => row.source === "deuda" && row.name === "Tienda" && row.date > "2026-12-29"));
});

check("122 Etapas: sin deuda tras el pago, la misma cifra que Pasivos", () => {
  const m = modelo([{ name: "Tienda", currentBalance: 200, originalBalance: 200, apr: 0.3, minPayment: 25 }], [["Tienda", 200, "2026-12-05"]]);
  const state = { ...compute(m, today), settings: m.settings };
  assert.equal(state.debts.totalBalance, 0);
  const etapas = financialStages(state);
  assert.equal(etapas.total, 0);
});

check("123 filas, total y «Ya pagado» con la misma cifra", () => {
  const m = modelo([
    { name: "Tarjeta", currentBalance: 900, originalBalance: 1000, apr: 0.25, minPayment: 30 },
    { name: "Préstamo", currentBalance: 3000, originalBalance: 4000, apr: 0.08, minPayment: 120 },
  ], [["Préstamo", 300, "2026-12-05"]]);
  const { debts } = compute(m, today);
  const filas = debts.rows.map((row) => Number(owedNow(row)));
  assert.deepEqual(filas, [900, 2700], "cada fila muestra lo que se debe tras los pagos");
  assert.equal(filas.reduce((a, b) => a + b, 0), debts.totalBalance, "las filas suman el total");
  const avance = debtProgress(debts.rows);
  assert.equal(avance.paid, 5000 - debts.totalBalance, "«Ya pagado» cuadra con el total");
});

// AUD-118: the balance owed after the recorded payment is the upper bound of
// calculated arrears. A payment already credited to months cannot be counted
// twice, either by subtracting it twice or asking for more than remains.
for(const marked of [false,true]){
  check(`118 pago ${marked?"marcado":"manual"}: $400 - $300, solo $100 atrasados`,()=>{
    const m=modelo([{name:"Tarjeta QA",currentBalance:400,originalBalance:400,apr:.18,minPayment:150,
      overdueMonths:marked?2:4,...(marked?{overdueApplied:[{key:"i:1|2026-12-05",amount:300}]}:{})}], [["Tarjeta QA",300,"2026-12-05"]]);
    const row=compute(m,today).debts.rows[0];
    assert.equal(row.owedAfterPayments,100);
    assert.equal(row.overdueAmount,100);
  });
}
check("118 conserva atraso explícito sin inventarlo cuando el saldo se desconoce",()=>{
  const m=modelo([{name:"Tarjeta QA",currentBalance:null,apr:.18,minPayment:150,overdueMonths:2}],[]);
  const row=compute(m,today).debts.rows[0];assert.equal(row.overdueAmount,300);
});
check("118 saldo efectivo cero elimina atraso automático",()=>{
  const m=modelo([{name:"Tarjeta QA",currentBalance:300,originalBalance:300,apr:.18,minPayment:150,overdueMonths:2,
    overdueApplied:[{key:"i:1|2026-12-05",amount:300}]}],[["Tarjeta QA",300,"2026-12-05"]]);
  const row=compute(m,today).debts.rows[0];assert.equal(row.owedAfterPayments,0);assert.equal(row.overdue,false);assert.equal(row.overdueAmount,null);
});
check("118 monto manual confirmado conserva su precedencia",()=>{
  const m=modelo([{name:"Tarjeta QA",currentBalance:400,originalBalance:400,apr:.18,minPayment:150,overdueMonths:2,
    overdueOverride:175,overdueApplied:[{key:"i:1|2026-12-05",amount:300}]}],[["Tarjeta QA",300,"2026-12-05"]]);
  const row=compute(m,today).debts.rows[0];assert.equal(row.owedAfterPayments,100);assert.equal(row.overdueAmount,175);
});
if (failures.length) { console.error(failures.join("\n")); process.exit(1); }
console.log("PASS una sola cifra de lo que se debe en rangos, Próximos, cobranza, Etapas y Pasivos (PF-AUDIT-116, 121, 122, 123)");
