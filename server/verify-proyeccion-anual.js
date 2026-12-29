/**
 * Resumen anual con meses inventados y resultados hechos a mano (TD14 / B15):
 * tasas, acumulado, promedios, tendencia y estimación. Lo principal: el mes en
 * curso va a medias y no puede pasar por un mes completo.
 */
import assert from "node:assert/strict";
import { initialData } from "./initial.js";
import { compute } from "./finance.js";
import { seedToModel } from "../src/clientStore.js";
import { bufferHealth, habitSignal } from "../src/panoramaSignals.js";

/** filas: [índice de mes, sección, monto] */
function anual(hoy, filas, ajustes = {}, omit = []) {
  // Fecha fija: sin ella el plan empieza en el mes en que se corre la prueba.
  const raw = initialData(new Date(2026, 11, 1));
  const planes = raw.months.filter((month) => month.kind === "plan");
  filas.forEach(([indice, section, amount, date], sortOrder) => {
    const month = planes[indice];
    raw.transactions.push({ monthLabel: month.label, week: 1, section, name: "QA", amount, sortOrder,
      date: date === undefined ? `${month.year}-${String(month.month).padStart(2, "0")}-02` : date });
  });
  raw.months = raw.months.filter(month => !omit.includes(planes.indexOf(month)));
  const model = seedToModel(raw);
  Object.assign(model.settings, ajustes);
  const state = compute(model, hoy);
  return { ...state.annual, kpis: state.kpis };
}
const casi = (real, esperado, texto) => assert.ok(real != null && Math.abs(real - esperado) < 0.005, `${texto}: ${real}, esperaba ${esperado}`);
const mes = (indice, ingreso, fijo) => [[indice, "ingreso", ingreso], [indice, "fijo", fijo]];

// Plan de prueba: Dic-2026 (0), Ene-2027 (1), Feb (2), Mar (3), Abr (4)…
{
  // Sobrantes 100, 200 y 300 en meses cerrados: sube 100 al mes.
  const r = anual("2027-03-01", [...mes(0, 1000, 900), ...mes(1, 1000, 800), ...mes(2, 1000, 700)]);
  casi(r.slope, 100, "tendencia");
  assert.equal(r.forecastLabel, "Abr-2027", "se estima el mes que viene, no el que ya empezó");
  casi(r.forecast, 500, "estimado de abril: 300 en febrero y 100 más cada mes");
  casi(r.average.flow, 200, "sobrante promedio");
  assert.deepEqual(r.rows.slice(0, 3).map((row) => row.cumulative), [100, 300, 600], "acumulado");
  assert.deepEqual(r.rows.slice(0, 3).map((row) => row.vsPrevious), [null, 100, 100], "contra el mes anterior");
  assert.equal(r.best, "Feb-2027");
  assert.equal(r.worst, "Dic-2026");
}
{
  // Tasas, y sin ingreso no se inventa un 0 %.
  const r = anual("2027-02-10", [[0, "ingreso", 2000], [0, "ahorro", 300], [0, "deuda", 500], [1, "fijo", 50]]);
  casi(r.rows[0].savingsRate, 0.15, "tasa de ahorro");
  casi(r.rows[0].debtRate, 0.25, "tasa de deuda");
  assert.equal(r.rows[1].savingsRate, null, "sin ingreso no hay tasa");
}
{
  // Cuatro meses iguales (+500) y abril recién empezado: solo la renta.
  const iguales = [0, 1, 2, 3].flatMap((i) => mes(i, 2500, 2000));
  const antes = anual("2027-04-03", iguales, { emergencyFund: 6000 });
  const conRenta = anual("2027-04-03", [...iguales, [4, "fijo", 800]], { emergencyFund: 6000 });
  const conCheque = anual("2027-04-03", [...iguales, [4, "ingreso", 1200]], { emergencyFund: 6000 });
  for (const [nombre, r] of [["sin nada en abril", antes], ["con la renta pagada", conRenta], ["recién cobrado", conCheque]]) {
    casi(r.slope, 0, `${nombre}: la tendencia sigue estable`);
    casi(r.forecast, 500, `${nombre}: mayo se estima con meses completos`);
    assert.equal(r.forecastLabel, "May-2027");
    casi(r.average.ingreso, 2500, `${nombre}: ingreso promedio`);
    casi(r.average.spent, 2000, `${nombre}: gasto promedio`);
    assert.equal(r.average.months, 4, `${nombre}: cuentan 4 meses`);
    casi(r.kpis.emergencyMonths, 3, `${nombre}: 6,000 cubren 3 meses de 2,000`);
  }
  casi(conRenta.ytd.flow, 700, "el año incluye enero–marzo y abril, no diciembre: 3 × 500 − 800");
  casi(conRenta.totals.flow, 1200, "el total de todo el plan conserva diciembre");
}
{
  // Anotar por adelantado un mes futuro no es un dato.
  const r = anual("2027-02-10", [...mes(0, 1000, 900), ...mes(1, 1000, 900), [5, "ingreso", 9000]]);
  casi(r.slope, 0, "un mes futuro no mueve la tendencia");
  casi(r.average.ingreso, 1000, "ni el promedio");
}
{
  // Primer mes: aún no hay ninguno cerrado. Los promedios enseñan lo que hay; no se estima.
  const r = anual("2026-12-20", mes(0, 1000, 600));
  assert.equal(r.forecast, null, "sin 2 meses cerrados no se estima");
  assert.equal(r.slope, null);
  casi(r.average.ingreso, 1000, "el promedio usa el mes en curso si es el único");
  assert.equal(r.average.closed, 0);
}
{
  // Un hueco en medio cuenta como tiempo que pasó: 100 → (nada) → 300 es +100 al mes.
  const r = anual("2027-03-05", [...mes(0, 1000, 900), ...mes(2, 1000, 700)]);
  casi(r.slope, 100, "tendencia con un mes sin datos");
}
{
  // Sin meses cerrados, no confundir el plan futuro con la realidad de hoy.
  const r = anual("2026-12-20", [
    [0, "ingreso", 100.01], [0, "fijo", 20.02],
    [0, "ingreso", 500, "2026-12-25"], [4, "ingreso", 9000],
  ]);
  casi(r.average.ingreso, 100.01, "solo ingresos efectivos del mes en curso");
  casi(r.average.flow, 79.99, "solo flujo efectivo hasta hoy");
  assert.equal(r.average.months, 1);
  assert.equal(r.best, "Dic-2026");
  assert.equal(r.bestFlow, 79.99);
  assert.equal(r.worstFlow, 79.99);
  casi(r.rows[0].ingreso, 600.01, "el registro mensual conserva lo previsto");
  casi(r.totals.ingreso, 9600.01, "el plan completo conserva lo previsto");
}
{
  const r = anual("2026-12-01", [[0, "ingreso", 500, "2026-12-25"], [4, "ingreso", 9000]]);
  assert.equal(r.average.months, 0, "solo futuros: aún no hay base histórica");
  assert.equal(r.best, null);
  assert.equal(r.worst, null);
  assert.equal(r.forecast, null);
}
{
  // A month omitted from the ledger is still time on the calendar.
  const r = anual("2027-03-05", [...mes(0,1000,900), ...mes(2,1000,700)], {}, [1]);
  casi(r.slope,100,"dos meses reales entre diciembre y febrero");
  casi(r.forecast,500,"abril, no dos saltos de una serie comprimida");
  assert.equal(r.forecastLabel,"Abr-2027");
  assert.deepEqual(r.rows.slice(0,2).map(row=>row.label),["Dic-2026","Feb-2027"]);
}

// A plan bucket is not evidence of a recorded date. Keep the ledger totals
// while withdrawing historical claims made from an incomplete month.
{
 const r=anual("2027-02-05",[...mes(0,1000,900),...mes(1,1000,800),
   [0,"ingreso",10000,"2027-04-10"],[1,"ingreso",10000,"2027-01-32"]],{emergencyFund:6000});
 casi(r.totals.ingreso,22000,"the recorded plan remains intact");
 assert.equal(r.average.months,0,"neither incomplete closed month certifies a historical average");
 assert.equal(r.average.provisional,true);
 assert.deepEqual(r.evidence.pendingMonths.map(m=>[m.label,m.count]),[["Dic-2026",1],["Ene-2027",1]]);
 assert.equal(r.forecast,null);assert.equal(r.slope,null);assert.equal(r.best,null);
 assert.equal(r.kpis.emergencyMonths,null);assert.equal(r.kpis.minVsAverageIncome,null);assert.equal(r.kpis.debtVsAnnualIncome,null);
 assert.match(bufferHealth({kpis:r.kpis}).status,/por confirmar/i);
 assert.notEqual(habitSignal({annual:r}).level,"ok","future/uncertain income cannot certify a positive streak");
}
{
 const r=anual("2027-03-05",[...mes(0,1000,900),...mes(1,1000,800),...mes(2,1000,700),
  [1,"variable",12.345,"2027-01-10"],[1,"ingreso",42.01,null],[1,"fijo",-5,"2027-01-10"]],{emergencyFund:6000});
 assert.equal(r.average.months,2);assert.equal(r.average.closed,2);
 casi(r.average.flow,200,"confirmed December and February, without the incomplete month");
 assert.equal(r.average.provisional,true);assert.equal(r.forecast,null);assert.equal(r.slope,null);
 assert.equal(r.evidence.pendingMonths[0].count,3);
 assert.equal(r.kpis.emergencyMonths,null);assert.equal(r.best,"Feb-2027");
 assert.equal(habitSignal({annual:r}).streak,1,"an incomplete January breaks the observed streak");
}
{
 // Current month future date is planned not unknown; a mismatched past date
 // or a missing amount cannot be certified as an actual current-month average.
 const r=anual("2026-12-20",[...mes(0,100,20),[0,"ingreso",500,"2026-12-25"],[0,"fijo",15,"2026-11-03"],[0,"variable",null,"2026-12-10"]]);
 assert.equal(r.average.provisional,true);assert.equal(r.average.months,0);
 assert.equal(r.evidence.pendingMonths[0].count,2);
 casi(r.rows[0].ingreso,600,"future stays in recorded plan");
}
{
 // Future records must not yield a positive actual streak or warnings about the
 // complete observed closed-month cohort.
 const r=anual("2027-01-10",[...mes(0,1000,900),...mes(1,1000,900),...mes(2,1000,900),...mes(3,1000,900)]);
 assert.equal(r.average.provisional,false);assert.equal(r.average.closed,1);
 assert.equal(habitSignal({annual:r}).streak,1);
}


// A duplicated civil-month bucket cannot double-weight a historical average,
// even when each row has a perfectly valid date. Keep both plan rows intact.
{
 const raw=initialData(new Date(2026,11,1)),model=seedToModel(raw);
 const dec=model.months.find(m=>m.year===2026&&m.month===12&&m.kind==="plan");
 const duplicate={...dec,id:99999,label:"Dic duplicado QA",sortOrder:99999};
 model.months.push(duplicate);
 model.txns=[
  {id:1,monthId:dec.id,section:"ingreso",name:"QA",amount:100.01,date:"2026-12-03",week:1},
  {id:2,monthId:duplicate.id,section:"ingreso",name:"QA",amount:200.02,date:"2026-12-04",week:1},
 ];
 const r=compute(model,"2027-01-10").annual;
 assert.equal(r.average.months,0);assert.equal(r.average.provisional,true);
 assert.equal(r.evidence.pendingMonths.length,2);casi(r.totals.ingreso,300.03,"two original buckets remain");
 const empty=structuredClone(model);empty.txns.pop();
 const clean=compute(empty,"2027-01-10").annual;
 assert.equal(clean.average.months,1);assert.equal(clean.average.provisional,false);
 casi(clean.average.ingreso,100.01,"empty bucket does not contaminate known evidence");
 assert.equal(clean.observedStreak,1);
}
{
 const r=anual("2027-01-05",[...mes(0,100,50),[0,"variable",0.0000001,"2026-12-04"]]);
 assert.equal(r.average.provisional,true,"strictly positive sub-cent is not real zero");
}


// Daily expenditure is observed spending, not a future plan or an
// unknown recorded date. Keep the original monthly totals.
{
 const rows=[[0,"variable",50.01,"2026-12-05"],[0,"fijo",500.05,"2026-12-25"]];
 const r=anual("2026-12-10",rows);casi(r.kpis.dailySpend,5.001,"actual spend through day ten");
 casi(r.rows[0].spent,550.06,"registered plan not rewritten");assert.equal(r.kpis.dailySpendProvisional,false);
 const bad=anual("2026-12-10",[...rows,[0,"variable",100.07,"2026-12-32"]]);
 assert.equal(bad.kpis.dailySpend,null);assert.equal(bad.kpis.dailySpendProvisional,true);
 casi(bad.rows[0].spent,650.13,"uncertain record remains in plan");
 const income=anual("2026-12-10",[...rows,[0,"ingreso",100,null]]);
 casi(income.kpis.dailySpend,5.001,"unknown income alone does not change expense evidence");
 const onlyFuture=anual("2026-12-10",[[0,"fijo",500.05,"2026-12-25"]]);
 assert.equal(onlyFuture.kpis.dailySpend,null);assert.equal(onlyFuture.kpis.dailySpendProvisional,false);
 const knownZero=anual("2026-12-10",[[0,"ingreso",100,"2026-12-05"]]);assert.equal(knownZero.kpis.dailySpend,0);
 const past=anual("2027-01-05",[[0,"variable",31.00,"2026-12-05"]],{monthChoice:"Dic-2026"});casi(past.kpis.dailySpend,1,"closed month uses its own 31 days");
 const future=anual("2026-12-10",[[1,"variable",100,"2027-01-05"]],{monthChoice:"Ene-2027"});assert.equal(future.kpis.dailySpend,null);
}

console.log("PASS proyección anual: solo meses cerrados, con resultados hechos a mano");

{
  const r = anual("2027-01-05", [...mes(0,100.01,1), ...mes(1,200.02,2), ...mes(2,300.03,3)]);
  assert.equal(r.ytd.ingreso,200.02,"YTD excludes December and future February");
  assert.equal(r.ytd.flow,198.02,"YTD exact cents in selected year");
  assert.equal(r.totals.ingreso,600.06,"all-year lifetime plan preserved separately");
}
