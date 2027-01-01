// Total de Pasivos (bloque 2): usa el saldo tras los pagos ya anotados, la
// misma cifra que el patrimonio desde #713 (decisión de Axcel del 30 de
// diciembre). Antes, «Saldo total» de Pasivos y el héroe sumaban el saldo
// guardado: tras pagar $300, Pasivos decía $3,900 y el patrimonio $3,600.
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { encabezadoDeudas } from "../src/simple/deudasEncabezado.js";

const today = new Date(2026, 11, 20);
const m = structuredClone(seedToModel(initialData(today)));
const month = m.months[0];
m.accounts = [{ id: 1, kind: "banco", name: "Banco QA", openingBalance: 5000, sortOrder: 1 }];
m.debts = [
  { id: 1, name: "Tarjeta", currentBalance: 900, minPayment: 40, apr: 0.29, dueDay: 10, sortOrder: 1 },
  { id: 2, name: "Préstamo", currentBalance: 3000, minPayment: 120, apr: 0.08, dueDay: 12, sortOrder: 2 },
  { id: 3, name: "Saldada", currentBalance: 0, minPayment: 0, apr: 0.2, dueDay: 5, sortOrder: 3 },
];
m.txns = [{ id: 1, monthId: month.id, week: 1, section: "deuda", name: "Préstamo", amount: 300, date: "2026-12-04", accountId: 1, sortOrder: 1 }];
const state = compute(m, today);
const { debts, balance } = state;

assert.equal(debts.rows.find(d => d.name === "Préstamo").owedAfterPayments, 2700);
assert.equal(balance.debts, 3600, "el patrimonio ya resta el pago");
assert.equal(debts.totalBalance, 3600, "«Saldo total» de Pasivos: $900 + $2,700, no el saldo guardado");
assert.equal(debts.activeTotalBalance, 3600);
const heroe = encabezadoDeudas({ ...state, settings: { strategy: "Avalancha" }, today: "2026-12-20" });
assert.equal(heroe.total, 3600, "el héroe de Pasivos dice lo mismo que el patrimonio");

// Si el motor no puede afirmar el saldo tras el pago (sin pagos), queda el guardado.
const sinPagos = structuredClone(m);
sinPagos.txns = [];
assert.equal(compute(sinPagos, today).debts.totalBalance, 3900);

console.log("PASS bloque 2 total de Pasivos: saldo tras el pago, igual que el patrimonio");

// PF-AUDIT-001: debt is a household balance as of today, not an amount
// that comes back when the book changes month. Only a dated statement can
// prove which previous payments are already reflected in the stored balance.
{
 const {stampBalanceAnchor}=await import("../src/debtBalanceAnchor.js");
 const {previewSimulation,simulationDataQuality}=await import("../src/simuladorScenarios.js");
 const d=seedToModel(initialData(new Date(2026,11,1,12)));
 const dec=d.months[0],jan=d.months[1];
 d.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:2000,sortOrder:1}];
 d.debts=[{id:1,name:"Visa QA",currentBalance:1000,minPayment:40,apr:.29,dueDay:15,sortOrder:1}];
 stampBalanceAnchor(d.debts[0],d,"2026-12-01");
 d.txns=[{id:1,creationId:"a".repeat(32),monthId:dec.id,week:3,section:"deuda",name:"Visa QA",amount:900,date:"2026-12-16",accountId:1,sortOrder:1}];
 const snapshot=JSON.stringify(d);
 for(const [date,selected] of [["2026-12-16","AUTO"],["2027-01-05","AUTO"],["2027-01-05",dec.label],["2027-01-05",jan.label]]){
  const model={...d,settings:{...d.settings,monthChoice:selected}},s=compute(model,date);
  assert.equal(s.debts.rows[0].owedAfterPayments,100,"confirmed statement keeps previous payment across civil month OR selected book");
  assert.equal(s.balance.debts,100);assert.equal(encabezadoDeudas(s).total,100);
  assert.equal(s.simulator.months,previewSimulation(s,{strategy:model.settings.strategy??"Avalancha",extraPayment:model.settings.extraPayment??0}).months);
  assert.equal(simulationDataQuality(s).unconfirmedBalance.length,0);
  assert.equal(s.debts.rows[0].currentBalance,1000);
 }
 assert.equal(JSON.stringify(d),snapshot,"projection never rewrites the statement");
 const legacy=structuredClone(d);
 delete legacy.debts[0].balanceAnchorEvidence;
 // Strip only evidence from this fixture; keep raw stored balance and payments.
 for(const field of ["balanceAnchorDate","balanceAnchorTxnId","balanceAnchorPayId","balanceAnchorInterestStart","balanceAnchorObservedTxnIds","balanceAnchorObservedPayIds"])delete legacy.debts[0][field];
 legacy.debts[0]={id:1,name:"Visa QA",currentBalance:1000,minPayment:40,apr:.29,dueDay:15,sortOrder:1};
 legacy.txns.push({id:2,creationId:"b".repeat(32),monthId:jan.id,week:1,section:"deuda",name:"Visa QA",amount:50,date:"2027-01-05",accountId:1,sortOrder:2});
 for(const selected of ["AUTO",dec.label,jan.label]){
  const s=compute({...legacy,settings:{...legacy.settings,monthChoice:selected}},"2027-01-05");
  assert.equal(s.debts.rows[0].owedAfterPayments,950,"ambiguous prior-period amount not subtracted twice; current period does not depend on selected report");
  assert.equal(s.debts.rows[0].balanceProvisional,true);
  assert.deepEqual(simulationDataQuality(s).unconfirmedBalance,["Visa QA"]);
  assert.equal(encabezadoDeudas(s).provisional,true);
 }
 console.log("PASS dated statement across months, selected-book independence, and provisional unanchored balance");
}
