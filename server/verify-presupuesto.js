/** Pruebas de src/presupuestoStats.js (página Presupuesto). */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { linesTotals, missingDueDay, weeklyLinesOf, biggestOverrun, weekStatus, weeklySpendNote, movimientosPorConfirmar, lineaRealPorConfirmar, planesPorConfirmar } from "../src/presupuestoStats.js";

let t = linesTotals([
  { monthlyAmount: 100, spent: 40 },
  { monthlyAmount: "", spent: 10 },
  { monthlyAmount: 0, spent: 0 },
]);
assert.deepEqual(t, { count: 3, plan: 100, spent: 50, difference: 50, used: 0.5, withoutPlan: 2 });
t = linesTotals(null);
assert.equal(t.count, 0);
assert.equal(t.used, null);
const legacyLines=[
  {id:51,name:"Real",monthlyAmount:100.01,spent:5.03,week:1,difference:94.98},
  {id:52,name:"Texto",monthlyAmount:"80.01",spent:5.01,week:1,difference:75},
  {id:53,name:"Subcentavo",monthlyAmount:.005,spent:0,week:1,difference:0.01},
];
const known=linesTotals(legacyLines);
assert.equal(known.plan,100.02,"el pie coincide con el motor, no convierte texto");
assert.equal(known.spent,10.04);assert.equal(known.difference,89.98);
assert.equal(known.provisional,2);assert.equal(known.used,null,"no certificar porcentaje con montos no confirmados");
assert.deepEqual(weeklyLinesOf(legacyLines),[{week:1,count:3,plan:100.02,provisional:2}]);
assert.equal(biggestOverrun({variable:{lines:[{...legacyLines[1],difference:-80}]}}),null);


assert.deepEqual(missingDueDay([{ id: 1, dueDay: 5 }, { id: 2, dueDay: "" }, { id: 3 }, { id: 4, dueDay: 0 }]).map((l) => l.id), [2, 3, 4]);

assert.deepEqual(weeklyLinesOf([
  { week: null, monthlyAmount: 50 },
  { week: 2, monthlyAmount: 20 },
  { week: 2, monthlyAmount: 5 },
  { week: 4, monthlyAmount: "" },
]), [{ week: 2, count: 2, plan: 25 }, { week: 4, count: 1, plan: 0 }]);

assert.deepEqual(biggestOverrun({
  ingreso: { lines: [{ id: 9, name: "Sueldo", difference: -500 }] },
  fijo: { lines: [{ id: 1, name: "Luz", difference: -20 }, { id: 2, name: "Renta", difference: 30 }] },
  variable: { lines: [{ id: 3, name: "Comida", difference: -45 }, { id: 4, name: "Sin plan", difference: null }] },
}), { id: 3, name: "Comida", group: "variable", over: 45 });
assert.equal(biggestOverrun({ fijo: { lines: [{ difference: 0 }] } }), null);
assert.equal(biggestOverrun(undefined), null);
assert.deepEqual(biggestOverrun({ variable: { lines: [{ id: 1, name: "Monthly", difference: -1.01 }, { id: 2, name: "Weekly", week: 2, difference: -70.02 }] } }), { id: 2, name: "Weekly", group: "variable", over: 70.02, week: 2 });

assert.equal(weekStatus({ amount: 100, spent: 120 }), "over");
assert.equal(weekStatus({ amount: 100, spent: 100 }), "ok");
assert.equal(weekStatus({ amount: 0, spent: 10 }), null);
assert.equal(weekStatus(null), null);

// Toques y letra de Presupuesto: semanas, avisos, campos y texto de la torre.
const css = readFileSync(new URL("../src/pages/presupuesto.css", import.meta.url), "utf8");
const simpleCss = readFileSync(new URL("../src/simple/presupuesto.css", import.meta.url), "utf8");
assert.match(css, /\.presupuesto-tower \.tower-eyebrow \{ font-size: \.8rem/, "la migaja de Presupuesto debe leerse (0.8rem)");
assert.match(css, /\.presupuesto-tower \.ledger-week-link,[\s\S]*?min-height:\s*44px/, "las semanas de Presupuesto deben poder tocarse (44px)");
assert.match(css, /\.presupuesto-tower \.traffic-chip \{[\s\S]*?min-height:\s*44px/, "los chips del semáforo de Presupuesto deben poder tocarse (44px)");
assert.match(css, /\.presupuesto-tower \.budget-notes a,[\s\S]*?min-height:\s*44px/, "los avisos de Presupuesto deben poder tocarse (44px)");
assert.match(css, /\.presupuesto-tower \.budget-lines th,[\s\S]*?font-size: \.8rem/, "los encabezados de Presupuesto deben leerse (0.8rem)");
assert.match(css, /\.presupuesto-tower \.edit,[\s\S]*?min-height:\s*44px/, "los campos de Presupuesto deben poder tocarse (44px)");
assert.match(css, /\.presupuesto-tower button\.danger,[\s\S]*?min-height:\s*44px/, "Quitar, Agregar y Dividir deben poder tocarse (44px)");
assert.match(simpleCss, /\.s-budget-simple \.s-hint a,[\s\S]*?min-height:\s*44px/, "«Límites por semana» debe poder tocarse (44px)");
assert.match(simpleCss, /\.s-budget-simple \.s-icon \{[\s\S]*?width:\s*44px/, "quitar una línea en Editar límites debe poder tocarse (44px)");
assert.match(simpleCss, /\.s-budget-full \.s-eyebrow \{[\s\S]*?font-size:\s*0\.8rem/, "la migaja de Límites por semana debe leerse (0.8rem)");
assert.match(simpleCss, /\.s-budget-full \.s-budget-weeks \.s-seg a \{[\s\S]*?min-height:\s*44px/, "las semanas de Límites por semana deben poder tocarse (44px)");
assert.match(simpleCss, /\.s-budget-full \.s-budget-table th,[\s\S]*?font-size:\s*0\.8rem/, "los encabezados de Límites por semana deben leerse (0.8rem)");

const ledgerState = {activeMonth:{id:2},ledger:[
  {month:{id:1},weeks:[{week:1,variable:999}]},
  {month:{id:2},weeks:[{week:1,fijo:3.03,variable:25.03,ahorro:0.01,deuda:0,ingreso:300.01}]},
]};
assert.equal(weeklySpendNote(ledgerState,1,20.01),"Gasto real semana 1: $28.07. Fuera de sus límites: $8.06.");
assert.equal(weeklySpendNote(ledgerState,1,28.07),"Gasto real semana 1: $28.07. Fuera de sus límites: $0.");
assert.equal(weeklySpendNote(ledgerState,2,0),null);
assert.equal(weeklySpendNote(ledgerState,null,0),null);
const uncertainState={activeMonth:{id:2},ledger:[
 {month:{id:1},transactions:[{id:99,section:"variable",name:"Otro mes",amount:null,week:1}]},
 {month:{id:2},transactions:[
  {id:1,section:"variable",name:"Comida",amount:null,week:1},
  {id:2,section:"variable",name:"",amount:null,week:1},
  {id:3,section:"variable",name:"Transfer",amount:"2",week:1,transfer_group_id:4},
  {id:4,section:"ingreso",name:"Cheque",amount:"200",week:2},
  {id:5,section:"variable",name:"Comida",amount:0,week:1,date:"2026-12-02"},
  {id:6,section:"variable",name:"Legado",amount:.005,week:2},
 ]}
]};
const unknown=movimientosPorConfirmar(uncertainState);
assert.deepEqual(unknown.map(t=>t.id),[1,4,6]);
assert.deepEqual(movimientosPorConfirmar(uncertainState,1).map(t=>t.id),[1]);
assert.equal(lineaRealPorConfirmar({group:"fijo",name:"Comida",week:1},unknown),true);
assert.equal(lineaRealPorConfirmar({group:"variable",name:"Comida",week:2},unknown),false);
assert.equal(lineaRealPorConfirmar({group:"ingreso",name:"Comida",week:1},unknown),false);
assert.equal(weekStatus({amount:100,spent:120},true),"provisional");
assert.equal(weekStatus({amount:100,spent:120,groups:{variable:{lines:[{monthlyAmount:"80"}]}}}),"provisional");
console.log("PASS presupuesto");

// Same-cent calculations are still provisional when row identity or date
// cannot be verified. Other months and unrelated weeks keep their scope.
const op="000000000000000000000000000000a1";
const evidence={activeMonth:{id:2},ledger:[
 {month:{id:1},transactions:[{id:99,creationId:op,section:"variable",name:"Duplicado anterior",amount:0.01,week:1,date:"2026-11-02"}]},
 {month:{id:2},transactions:[
  {id:10,creationId:op,section:"variable",name:"Comida",amount:.01,week:1,date:"2026-12-02"},
  {id:11,section:"variable",name:"Comida",amount:.01,week:1,date:"2026-12-32"},
  {id:12,section:"variable",name:"Gas",amount:.01,week:2,date:"2026-12-09"},
  {id:13,section:"variable",name:"Gas",amount:.01,week:2,date:"2026-12-09",creationId:"000000000000000000000000000000a2"},
 ]}
]};
assert.deepEqual(movimientosPorConfirmar(evidence).map(t=>t.id),[10,11]);
assert.deepEqual(movimientosPorConfirmar(evidence,2),[]);

const linesAmbiguous={budget:{fijo:{lines:[{id:1,name:"Renta",monthlyAmount:100.01,week:1}]},variable:{lines:[{id:"01",name:"Comida",monthlyAmount:20.02,week:2},{id:2,name:"Gas",monthlyAmount:30.03,week:3}]}}};
assert.equal(planesPorConfirmar(linesAmbiguous),2,"both alias identities must be provisional");
assert.equal(planesPorConfirmar(linesAmbiguous,1),1);
assert.equal(planesPorConfirmar(linesAmbiguous,2),1);
assert.equal(planesPorConfirmar(linesAmbiguous,3),0);

assert.equal(planesPorConfirmar({budget:{variable:{lines:[{id:4,name:null,monthlyAmount:20.02,week:3}]}}},3),1,"a nameless line is provisional independently of identity");
