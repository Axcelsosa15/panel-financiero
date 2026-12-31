/**
 * Reporte del mes: arma cifras ya calculadas, sin tocar el libro.
 * El mes activo coincide con Mes, Presupuesto y Pasivos. Goldens intactos.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { seedToModel } from "../src/clientStore.js";
import seed from "./seed-data.json" with { type: "json" };
import { actualMonth, payAmbiguous } from "../src/debtPaymentDisplay.js";
import { statusText } from "../src/format.js";
import {
  buildMonthReport,
  isMonthReportRoute,
  monthReportHref,
  monthReportShareText,
} from "../src/monthReport.js";

const today = new Date(2026, 11, 16);
const state = compute(seedToModel(seed), today);
const month = state.activeMonth;
assert.ok(month?.id, "la semilla tiene mes activo");

assert.equal(isMonthReportRoute(`/mes/${month.id}/reporte`), true);
assert.equal(isMonthReportRoute("/mes/reporte"), true);
assert.equal(isMonthReportRoute(`/mes/${month.id}`), false);
assert.equal(isMonthReportRoute(`/mes/${month.id}/semana/1`), false);
assert.equal(monthReportHref(month.id), `#/mes/${month.id}/reporte`);
assert.equal(monthReportHref(month.id, true), `#/plan/mes/${month.id}/reporte`);

const ledger = state.ledger.find((row) => row.month.id === month.id);
const report = buildMonthReport(state, `/mes/${month.id}/reporte`);
assert.equal(report.empty, false);
assert.equal(report.month.id, month.id);
assert.equal(report.summary.ingreso, ledger.ingreso);
assert.equal(report.summary.fijo, ledger.fijo);
assert.equal(report.summary.variable, ledger.variable);
assert.equal(report.summary.ahorro, ledger.ahorro);
assert.equal(report.summary.deuda, ledger.deuda);
assert.equal(report.summary.flow, ledger.flow);
console.log("ok  resumen = totales de Mes");

assert.equal(report.budget.planned, state.budgetTotal);
assert.equal(report.budget.spent, state.budgetSpent);
assert.equal(report.budget.left, state.kpis.budgetLeft);
assert.equal(report.budget.incomePlanned, state.budgetIncome);
assert.equal(report.budget.incomeActual, state.budgetIncomeActual);
for (const group of ["ingreso", "fijo", "variable", "ahorro", "deuda"]) {
  const row = report.budget.groups.find((item) => item.id === group);
  assert.equal(row.amount, state.budget[group].amount, `${group} plan`);
  assert.equal(row.spent, state.budget[group].spent, `${group} real`);
  assert.equal(row.lines.length, state.budget[group].lines.length, `${group} líneas`);
  for (const line of state.budget[group].lines) {
    const shown = row.lines.find((item) => item.id === line.id);
    assert.equal(shown.spent, line.spent, `línea ${line.name}`);
    assert.equal(shown.amount, line.monthlyAmount, `plan ${line.name}`);
  }
}
console.log("ok  presupuesto = Presupuesto del mes activo");

assert.equal(report.debts.length, state.debts.rows.filter((debt) => debt.name).length);
for (const debt of state.debts.rows.filter((row) => row.name)) {
  const shown = report.debts.find((row) => row.id === debt.id);
  assert.equal(shown.paidThisMonth, actualMonth(debt), `pago ${debt.name}`);
  const status = debt.overdue ? "Atrasado" : payAmbiguous(debt) ? "Revisar pagos" : debt.incomplete ? "Incompleto" : statusText(debt.paymentStatus);
  assert.equal(shown.status, status, `estado ${debt.name}`);
}
assert.equal(report.debtsPaidThisMonth, state.debts.actualPaymentThisMonth ?? state.debts.paymentThisMonth);
console.log("ok  deudas = Pasivos");

for (const section of report.sections) {
  assert.equal(section.total, ledger[section.id], `sección ${section.id}`);
  const summed = section.rows.reduce((sum, row) => sum + Math.round(row.amount * 100), 0) / 100;
  assert.equal(Math.round(summed * 100), Math.round(Number(section.total) * 100), `suma ${section.id}`);
}
console.log("ok  tablas por sección cuadran con el mes");

const other = [...state.months.plan, ...state.months.history].find((row) => row.id !== month.id);
if (other) {
  const otherLedger = state.ledger.find((row) => row.month.id === other.id);
  const otherReport = buildMonthReport(state, `/mes/${other.id}/reporte`);
  assert.equal(otherReport.summary.ingreso, otherLedger.ingreso);
  assert.equal(otherReport.summary.flow, otherLedger.flow);
  assert.equal(otherReport.isActive, false);
  console.log("ok  otro mes usa su propio libro");
}

// El dato financiero es el pago que el motor atribuyó, no cualquier fila con el mismo nombre.
const fixture = seedToModel(seed);
const targetDebt = fixture.debts.find(d=>d.name);
const nextMonth = {id:Math.max(...fixture.months.map(m=>m.id))+1,kind:"plan",label:"QA Ene 2027",year:2027,month:1};
fixture.months.push(nextMonth);
const firstId = Math.max(0,...fixture.txns.map(t=>t.id))+1;
fixture.txns.push({id:firstId,monthId:nextMonth.id,week:1,section:"ingreso",name:targetDebt.name,date:"2027-01-02",amount:200,sortOrder:1});
fixture.txns.push({id:firstId+1,monthId:nextMonth.id,week:1,section:"deuda",name:targetDebt.name,date:"2027-01-03",amount:100,sortOrder:2});
const previousMonth = {id:nextMonth.id+1,kind:"history",label:"QA Nov 2026",year:2026,month:11};
fixture.months.push(previousMonth);
fixture.accounts.push({id:987654,name:"Tarjeta QA",kind:"tarjeta",openingBalance:0,sortOrder:1});
fixture.txns.push(
  {id:firstId+2,monthId:previousMonth.id,week:1,section:"deuda",name:targetDebt.name,date:"2026-11-02",amount:14.51,sortOrder:1},
  {id:firstId+3,monthId:previousMonth.id,week:1,section:"ingreso",name:targetDebt.name,date:"2026-11-03",amount:200,sortOrder:2},
  {id:firstId+4,monthId:previousMonth.id,week:1,section:"variable",name:targetDebt.name,date:"2026-11-04",accountId:987654,amount:20,sortOrder:3},
  {id:firstId+5,monthId:previousMonth.id,week:1,section:"variable",name:"Legacy QA",date:"2026-11-05",amount:"91.02",sortOrder:4}
);
fixture.budgetLines.push({id:987654,group:"variable",name:"Legacy QA",monthlyAmount:"31.01",sortOrder:1});
fixture.journal = [{id:1,date:"2026-12-01",note:"Nota anterior"},{id:2,date:"2026-12-16",note:"Nota reciente"},{id:3,date:"2026-11-02",note:"Nota histórica"},{id:4,date:"2026-11-31",note:"Fecha inválida"},{id:5,date:"2026-12-18",note:"Nota futura"}];
const withEntries = compute(fixture,today);
const futureReport = buildMonthReport(withEntries,`/mes/${nextMonth.id}/reporte`);
assert.equal(futureReport.debts.find(d=>d.id===targetDebt.id).paidThisMonth,0);
assert.equal(futureReport.debtsPaidThisMonth,0);
const notesReport = buildMonthReport(withEntries,`/mes/${month.id}/reporte`);
assert.deepEqual(notesReport.notes.filter(n=>n.kind==="cierre").map(n=>n.text),["Nota anterior","Nota reciente"]);
const historyReport = buildMonthReport(withEntries,`/mes/${previousMonth.id}/reporte`);
assert.equal(historyReport.debts.find(d => d.id === targetDebt.id).paidThisMonth,14.51);
assert.deepEqual(historyReport.notes.filter(n=>n.kind==="cierre").map(n=>n.text),["Nota histórica"]);
const variable = historyReport.sections.find(s=>s.id==="variable");
assert.equal(variable.total,20);
assert.equal(variable.rows.reduce((sum,r)=>sum+Math.round(r.amount*100),0),2000,"No convertir importes legados de texto en dinero");
assert.equal(historyReport.budget.groups.find(g=>g.id==="variable").amount,withEntries.budget.variable.amount);
assert.equal(historyReport.budget.groups.find(g=>g.id==="variable").lines.find(l=>l.id===987654).amount,null);
assert.equal(historyReport.unknownMovementAmounts,1);
assert.equal(historyReport.budget.unknownAmounts,1);
assert.equal(buildMonthReport(withEntries,"/mes/999999/reporte").empty,true,"No imprimir el mes activo por un enlace inválido");
console.log("ok  no confunde ingresos ni pagos futuros ni compras con deuda pagada; conserva notas del mes completo y no inventa importes");

// La selección «mes activo» puede apuntar a un mes pasado. El saldo de
// Pasivos todavía es el actual y la advertencia debe conservarse.
const selectedPast=structuredClone(fixture);
selectedPast.months.find(m=>m.id===previousMonth.id).kind="plan";
selectedPast.settings.monthChoice=previousMonth.label;
selectedPast.txns.push(
  {id:firstId+6,monthId:previousMonth.id,week:1,section:"variable",name:"",amount:"81.23",date:"2026-11-06",sortOrder:6},
  {id:firstId+7,monthId:previousMonth.id,week:1,section:"fijo",name:"",amount:.01,date:"2026-11-07",sortOrder:7}
);
const pastState=compute(selectedPast,today);
const pastReport=buildMonthReport(pastState,`/mes/${previousMonth.id}/reporte`);
assert.equal(pastReport.isActive,true);
assert.equal(pastReport.pending.find(p=>p.id===firstId+6).amount,null,"importe de texto pendiente no es dinero");
assert.equal(pastReport.pending.find(p=>p.id===firstId+7).amount,.01,"importe conocido permanece exacto");
assert.equal(pastReport.summary.variable,20);
assert.equal(pastReport.isCurrentMonth,false,"selección activa no vuelve contemporáneo un mes pasado");
assert.equal(report.isCurrentMonth,true);
assert.equal(pastReport.debts.find(d=>d.id===targetDebt.id).balance,pastState.debts.rows.find(d=>d.id===targetDebt.id).currentBalance);
assert.equal(pastReport.debts.find(d=>d.id===targetDebt.id).paidThisMonth,14.51);
console.log("ok  mes pasado seleccionado: saldo actual con aviso y pendientes sin inventar importes");


const share = monthReportShareText(report);
assert.match(share, new RegExp(month.label));
assert.match(share, /Ingreso/);

assert.equal(state.debts.totalPaid, 175);
assert.equal(state.simulator.freeLabel, "Jul-2029");
console.log("ok  goldens $175 (AUD-032: los pagos del Carro en «fijo» ya no cuentan) y Jul-2029");

console.log("PASS month-report");
