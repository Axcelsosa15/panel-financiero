/**
 * Próximos pagos: upcoming rows expose source ids; create/edit/delete
 * via clientStore (gasto fijo) and debt patches affect the calendar.
 * Loads the golden workbook fixture (not Pages empty first-run).
 */
import "./verify-proximos-detalle.js";
import { clientApi, seedToModel } from "../src/clientStore.js";
import golden from "./seed-data.json" with { type: "json" };

const failures = [];
function check(name, actual, expected) {
  const ok = Object.is(actual, expected)
    || (typeof expected === "number" && typeof actual === "number" && Math.abs(actual - expected) < 1e-6)
    || JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  else console.log(`ok  ${name}`);
}

globalThis.localStorage = {
  store: Object.create(null),
  getItem(key) {
    return Object.prototype.hasOwnProperty.call(this.store, key) ? this.store[key] : null;
  },
  setItem(key, value) {
    this.store[key] = String(value);
  },
  removeItem(key) {
    delete this.store[key];
  },
};

await clientApi.importModel(seedToModel(golden), { replace: true });
const today = new Date();

const baseline = await clientApi.state();
check("seed upcoming rows", baseline.upcoming.rows.length > 0, true);
const first = baseline.upcoming.rows[0];
check("upcoming has id", typeof first.id, "number");
check("upcoming has source", ["deuda", "fijo"].includes(first.source), true);
check("upcoming has dueDay", first.dueDay == null || (first.dueDay >= 1 && first.dueDay <= 31), true);

const beforeCount = baseline.upcoming.rows.length;
const marker = `Pago prueba ${Date.now()}`;

await clientApi.createBudget({
  group: "fijo",
  name: marker,
  dueDay: today.getDate(),
  monthlyAmount: 42.5,
});
const afterCreate = await clientApi.state();
const created = afterCreate.upcoming.rows.find((row) => row.name === marker);
check("create aparece en próximos", Boolean(created), true);
check("create source fijo", created?.source, "fijo");
check("create amount", created?.amount, 42.5);
check("create dueDay", created?.dueDay, today.getDate());
check("create bumped count", afterCreate.upcoming.rows.length >= beforeCount + 1, true);

await clientApi.patchBudget(created.id, { monthlyAmount: 99, dueDay: today.getDate() });
const afterPatch = await clientApi.state();
const patched = afterPatch.upcoming.rows.find((row) => row.id === created.id && row.source === "fijo");
check("patch amount", patched?.amount, 99);

const debtRow = afterPatch.upcoming.rows.find((row) => row.source === "deuda");
if (debtRow) {
  const prevAmount = debtRow.amount;
  await clientApi.patchDebt(debtRow.id, { minPayment: 123.45 });
  const afterDebt = await clientApi.state();
  const updatedDebt = afterDebt.upcoming.rows.find((row) => row.id === debtRow.id && row.source === "deuda");
  check("patch deuda amount", updatedDebt?.amount, 123.45);
  await clientApi.patchDebt(debtRow.id, { minPayment: prevAmount });
}

await clientApi.deleteBudget(created.id);
const afterDelete = await clientApi.state();
check(
  "delete quita de próximos",
  afterDelete.upcoming.rows.some((row) => row.name === marker),
  false,
);

if (failures.length) {
  console.error("\nFAILED proximos entry");
  for (const failure of failures) console.error("  " + failure);
  process.exit(1);
}
console.log("\nPróximos pagos entry checks passed");

{
  const { default: assert } = await import("node:assert/strict");
  const { validatePlan, partsFor, applyCredit } = await import("./installments.js");
  const { compute } = await import("./finance.js");
  const { initialData } = await import("./initial.js");
  const { seedToModel } = await import("../src/clientStore.js");
  const { planPaycheck, paycheckDefaults } = await import("../src/paycheck.js");
  const today = new Date(2026,11,17);
  const fixture = seedToModel(initialData(today));
  const parts = [{date:"2026-12-31",amount:50},{date:"2026-12-16",amount:50.01}];
  const plan = validatePlan({repeat:true,parts},100.01);
  assert.throws(()=>validatePlan({parts},99));
  assert.throws(()=>validatePlan({parts:[{date:"2026-02-29",amount:1}]},1));
  assert.throws(()=>validatePlan({parts:[parts[0],{date:"2027-01-01",amount:50.01}]},100.01));
  assert.equal(partsFor(plan,"2027-02")[1].date,"2027-02-28");
  assert.equal(partsFor({...plan,repeat:false},"2027-01"),null);
  assert.deepEqual(applyCredit(plan.parts,60).map(p=>p.remaining),[0,40.01]);
  fixture.settings.windowDays=15;
  fixture.budgetLines=[{id:1,group:"fijo",name:"Renta",monthlyAmount:100.01,dueDay:31,plan}];
  fixture.accounts=[{id:1,kind:"banco",name:"Banco",openingBalance:300}];
  fixture.txns=[{id:1,monthId:fixture.months[0].id,date:"2026-12-16",name:"Renta",section:"fijo",accountId:1,amount:25,week:3}];
  const state=compute(fixture,today);
  assert.equal(state.upcoming.sumAll,75.01);
  assert.equal(state.upcoming.sum7,25.01);
  assert.equal(state.upcoming.rows.length,2);
  const flow=planPaycheck(state,{...paycheckDefaults(state),payday:"2026-12-18",net:"500",essentials:"0",weekly:"0",floor:"0"});
  assert.equal(flow.due,25.01);
  fixture.debts=[{id:2,name:"Renta",currentBalance:500,minPayment:100.01,dueDay:31,plan}];
  fixture.txns[0].section="deuda";
  assert.equal(compute(fixture,today).upcoming.sumAll,75.01);
  console.log("PASS cuotas, fechas, abonos y reserva semanal");
}

{
  const { default: assert } = await import("node:assert/strict");
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../src/pages/proximos.css", import.meta.url), "utf8");
  assert.match(css, /\.proximos-tower \.proximos-link \{[^}]*min-height:\s*44px/, "los enlaces de Próximos deben poder tocarse (44px)");
  assert.match(css, /\.proximos-tower \.pf-tools button\.ghost,[\s\S]*?min-height:\s*44px/, "los botones de Próximos deben poder tocarse (44px)");
  assert.match(css, /\.proximos-tower details\.pay-box > summary \{[^}]*min-height:\s*44px/, "«Solo esta cuota» debe poder tocarse (44px)");
  assert.match(css, /\.proximos-tower \.pw-jump,[\s\S]*?min-height:\s*44px/, "«Ir a panel» en Próximos debe poder tocarse (44px)");
  assert.match(css, /\.proximos-tower \.tower-eyebrow \{[^}]*font-size:\s*0\.8rem/, "la migaja de Próximos debe leerse (0.8rem)");
  assert.match(css, /\.proximos-tower \.table-wrap th \{[^}]*font-size:\s*0\.8rem/, "los encabezados de Próximos deben leerse (0.8rem)");
  assert.match(css, /\.simple \.s-legacy \.proximos-tower \.table-wrap th,[\s\S]*?font-size:\s*0\.8rem/, "en el modo simple los encabezados de Próximos deben leerse (0.8rem)");
  const page = readFileSync(new URL("../src/pages/Proximos.jsx", import.meta.url), "utf8");
  assert.ok(page.indexOf('id="calendar"') < page.indexOf('id="create"'), "el calendario de Próximos debe ir delante de Programar pagos por defecto");
  assert.doesNotMatch(css, /\.proximos-tower \.pw-panel\[data-panel="(?:metrics|calendar|create)"\] \{ order:/, "el orden personalizado de paneles no debe pisarse con CSS");
  assert.match(css, /\.s-proximos \.s-small,[\s\S]*?min-height:\s*44px/, "Editar y Pagado de Próximos en modo simple deben poder tocarse (44px)");
  assert.match(css, /\.s-proximos \.s-pill,[\s\S]*?font-size:\s*0\.8rem/, "las pastillas de Próximos en modo simple deben leerse (0.8rem)");
  console.log("PASS proximos toques y letra");
}

{
  const {default: assert}=await import("node:assert/strict");
  const {pagosFijos,pagoFijoTxn}=await import("../src/simple/pagosFijos.js");
  const state={today:"2026-12-20",debts:{rows:[]},budget:{fijo:{lines:[
    {id:1,name:"Seguro",monthlyAmount:100.01,dueDay:5},
    {id:2,name:"Seguro",monthlyAmount:90.02,dueDay:25},
    {id:3,name:"Internet",monthlyAmount:80.03,dueDay:23},
    {id:4,name:"Teléfono",monthlyAmount:30.01,dueDay:22},
    {id:5,name:"Curso",monthlyAmount:50.01,dueDay:2},
    {id:6,name:"Agua",monthlyAmount:20.02,dueDay:28},
  ]}},ledger:[
    {month:{id:1,kind:"plan",year:2026,month:12},transactions:[
      {id:1,name:"seguro",section:"fijo",amount:100.01,date:"2026-12-05"},
      {id:2,name:"Seguro",section:"fijo",amount:90.02,date:"2026-12-24",transfer_group_id:2},
      {id:3,name:"Internet",section:"fijo",amount:80.03,date:"2026-12-24"},
      {id:4,name:"Teléfono",section:"fijo",amount:"30.01",date:"2026-12-19"},
      {id:5,name:"Agua",section:"fijo",amount:20.02,date:"2026-12-00"},
    ]},
    {month:{id:2,kind:"plan",year:2026,month:11},transactions:[
      {id:6,name:"Curso",section:"fijo",amount:50.01,date:"2026-11-29"}
    ]},
    {month:{id:3,kind:"real",year:2026,month:12},transactions:[
      {id:7,name:"Seguro",section:"fijo",amount:90.02,date:"2026-12-18"}
    ]},
  ],earlyPayments:[{txnId:6,name:"Curso",from:"2026-11",cycle:"2026-12",amount:50.01}]};
  const before=JSON.stringify(state);
  const data=pagosFijos(state), byId=new Map(data.items.map(x=>[x.id,x]));
  assert.equal(byId.get(1).pagado,100.01);
  assert.equal(byId.get(1).estado,"pagado");
  assert.equal(byId.get(2).pagado,0,"otro vencimiento, histórico y transferencias no pagan esta cuota");
  assert.equal(byId.get(2).falta,90.02);
  assert.equal(byId.get(2).requiereDetalle,false,"pago hoy va a la segunda cuota cercana");
  assert.equal(pagoFijoTxn(byId.get(2),state.today,state).amount,90.02);
  const earlier={...state,today:"2026-12-06"};
  const laterBill=pagosFijos(earlier).items.find(x=>x.id===2);
  assert.equal(laterBill.requiereDetalle,true,"pago de una cuota lejana caería en la cuota ya cubierta");
  assert.equal(pagoFijoTxn(laterBill,earlier.today,earlier),null);
  assert.equal(byId.get(3).pagado,0,"un movimiento futuro no confirma pago");
  assert.equal(byId.get(3).programado,80.03);
  assert.equal(byId.get(3).estado,"programado");
  assert.equal(pagoFijoTxn(byId.get(3),state.today,state),null,"no volver a guardar movimiento programado");
  for(const id of [4,6]){
    assert.equal(byId.get(id).estado,"revisar","evidencia insuficiente");
    assert.equal(pagoFijoTxn(byId.get(id),state.today,state),null,"revisar antes de repetir pago");
  }
  assert.equal(byId.get(5).pagado,50.01,"adelanto anterior válido cuenta una vez");
  assert.equal(data.pagado,150.02);
  assert.equal(JSON.stringify(state),before);
  const copy=structuredClone(state);
  copy.ledger[0].transactions.push({id:8,name:"Curso",section:"fijo",amount:50.01,date:"2026-12-30"});
  copy.earlyPayments.push({txnId:8,name:"Curso",from:"2026-12",cycle:"2027-01",amount:50.01});
  assert.equal(pagosFijos(copy).items.find(x=>x.id===5).pagado,50.01,"adelanto próximo mes no aumenta el pago del mes actual");
  const first={today:"2026-12-30",debts:{rows:[]},budget:{fijo:{lines:[
    {id:1,name:"Renta",monthlyAmount:50.01,dueDay:2}
  ]}},ledger:[{month:{id:1,kind:"plan",year:2026,month:12},transactions:[
    {id:1,name:"Renta",section:"fijo",amount:50.01,date:"2026-12-29"}
  ]}],earlyPayments:[{txnId:1,name:"Renta",from:"2026-12",cycle:"2027-01",amount:50.01,first:true}]};
  const firstResult=pagosFijos(first);
  assert.deepEqual([firstResult.items[0].fecha,firstResult.items[0].estado,firstResult.items[0].pagado,firstResult.vencidos],
    ["2027-01-02","pagado",50.01,0],"el primer adelanto abre su ciclo real, no inventa diciembre");
  assert.equal(firstResult.primerosAdelantos,1);
  const next=pagosFijos({...first,today:"2027-01-03"});
  assert.deepEqual([next.items[0].fecha,next.items[0].estado,next.items[0].pagado,next.primerosAdelantos],
    ["2027-01-02","pagado",50.01,0],"al cambiar el mes no se duplica el abono");
  const after=pagosFijos({...first,today:"2027-02-03"});
  assert.deepEqual([after.items[0].fecha,after.items[0].estado,after.items[0].pagado],["2027-02-02","vencido",0]);
  const planned=pagosFijos({...first,today:"2026-12-28"}).items[0];
  assert.deepEqual([planned.estado,planned.pagado,planned.programado],["programado",0,50.01]);
  assert.equal(pagoFijoTxn(planned,"2026-12-28",first),null);
  const partial=structuredClone(first);
  partial.ledger[0].transactions[0].amount=30.01;partial.earlyPayments[0].amount=30.01;
  const part=pagosFijos(partial).items[0];
  assert.deepEqual([part.fecha,part.estado,part.pagado,part.falta,part.requiereDetalle],["2027-01-02","parcial",30.01,20,true]);
  assert.equal(pagoFijoTxn(part,partial.today,partial),null,"no asignar complemento al mes equivocado");
  const hasCurrent=structuredClone(first);
  hasCurrent.ledger[0].transactions.push({id:2,name:"Renta",section:"fijo",amount:10,date:"2026-12-02"});
  assert.deepEqual([pagosFijos(hasCurrent).items[0].fecha,pagosFijos(hasCurrent).items[0].pagado],["2026-12-02",10]);
  const ambiguousLine=structuredClone(first);
  ambiguousLine.budget.fijo.lines.push({...ambiguousLine.budget.fijo.lines[0],id:"01",name:"Otra obligación",monthlyAmount:10.01});
  assert.ok(pagosFijos(ambiguousLine).items.every(x=>x.estado==="revisar"&&pagoFijoTxn(x,ambiguousLine.today,ambiguousLine)==null),"numeric alias must not certify any fixed occurrence");
  const ambiguousAdvance=structuredClone(first);
  ambiguousAdvance.earlyPayments[0].txnId="01";
  const alias=pagosFijos(ambiguousAdvance).items[0];
  assert.equal(alias.estado,"revisar","legacy advance alias cannot be silently reattributed to December");
  assert.equal(pagoFijoTxn(alias,ambiguousAdvance.today,ambiguousAdvance),null);
  const tooLarge=structuredClone(first);
  tooLarge.budget.fijo.lines[0].monthlyAmount=100000001;
  assert.equal(pagosFijos(tooLarge).items[0].estado,"revisar","legacy amount above maximum is not certified");
  const malformedDue=structuredClone(first);
  malformedDue.budget.fijo.lines[0].dueDay=2.5;
  assert.equal(pagosFijos(malformedDue).sinDia.length,1,"fractional due day is not truncated to a different deadline");
  const weekBill={today:"2026-12-18",debts:{rows:[]},budget:{fijo:{lines:[{id:1,name:"Seguro semana 1",monthlyAmount:80,dueDay:5,week:1}]}},ledger:[]};
  const wrongWeek=pagosFijos(weekBill).items[0];
  assert.equal(wrongWeek.requiereDetalle,true,"single-name bill scoped to week 1 cannot be covered by a week 3 quick payment");
  assert.equal(pagoFijoTxn(wrongWeek,weekBill.today,weekBill),null,"do not offer another debit that would not settle the bill");
  const sameWeek={...weekBill,today:"2026-12-05"};
  const payable=pagosFijos(sameWeek).items[0];
  assert.equal(payable.requiereDetalle,false);assert.equal(pagoFijoTxn(payable,sameWeek.today,sameWeek).amount,80);
  console.log("PASS calendario fijo: no duplica cuotas, fecha/importe incierto, previsto y adelanto");
}
