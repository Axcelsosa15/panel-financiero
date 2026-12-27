/** Simulador: escenarios «¿Y si pagas más?» y lectura del pago extra. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { simulate, compute, ledgerFlowTotals, simulatorOrderTotals, sumCents } from "./finance.js";
import { extraScenarios, parseExtra, parseDraftExtra, previewSimulation, simulationDataQuality } from "../src/simuladorScenarios.js";

const debts = [
  { id: 1, name: "Tarjeta", currentBalance: 1000, apr: 0.2, minPayment: 50 },
  { id: 2, name: "Préstamo", currentBalance: 300, apr: 0.1, minPayment: 25 },
];
const state = { today: "2026-12-17", settings: { strategy: "Avalancha", extraPayment: 100 }, debts: { rows: debts } };
const rows = extraScenarios(state);
assert.equal(rows.length, 3);
const direct = simulate({ debts, strategy: "Avalancha", extra: 150, start: new Date(2027, 0, 1) });
assert.equal(rows[0].extra, 150);
assert.equal(rows[0].months, direct.months);
assert.ok(rows[0].monthsSooner >= 0 && rows[2].monthsSooner >= rows[0].monthsSooner, "más extra nunca termina más tarde");
assert.ok(rows[2].interestSaved > rows[0].interestSaved);
assert.deepEqual(extraScenarios({ ...state, debts: { rows: [] } }), []);
assert.equal(parseExtra("$1,250"), "1250");
assert.equal(parseExtra("75,5"), "75.5");
assert.equal(parseExtra(" "), "");
assert.equal(parseExtra("-4"), null);
assert.equal(parseExtra("abc"), null);

const css = readFileSync(new URL("../src/pages/simulador.css", import.meta.url), "utf8");
assert.match(css, /\.simulador-tower \.tower-eyebrow \{[^}]*font-size:\s*0\.8rem/, "la migaja del Simulador debe leerse (0.8rem)");
assert.match(css, /\.simulador-tower \.tower-head a,[\s\S]*?min-height:\s*44px/, "el enlace a Cheque del Simulador debe poder tocarse (44px)");
assert.match(css, /\.simulador-tower \.herramientas-input,[\s\S]*?min-height:\s*44px/, "los campos del Simulador deben poder tocarse (44px)");
assert.match(css, /\.simulador-tower \.pw-jump,[\s\S]*?min-height:\s*44px/, "«Ir a panel» del Simulador debe poder tocarse (44px)");
assert.match(css, /\.simulador-tower button\.ghost,[\s\S]*?min-height:\s*44px/, "los botones del Simulador deben poder tocarse (44px)");
assert.match(css, /\.simulador-tower \.table-wrap th \{[^}]*font-size:\s*0\.8rem/, "los encabezados del Simulador deben leerse (0.8rem)");
assert.match(css, /\.simple \.s-legacy \.simulador-tower \.pw-jump,[\s\S]*?min-height:\s*44px/, "en el modo simple «Ir a panel» del Simulador debe poder tocarse (44px)");
assert.match(css, /\.simple \.s-legacy \.simulador-tower \.table-wrap th,[\s\S]*?font-size:\s*0\.8rem/, "en el modo simple los encabezados del Simulador deben leerse (0.8rem)");
assert.match(css, /\.simulador-tower \.chart \.tick,[\s\S]*?font-size:\s*0\.8rem/, "las marcas de la gráfica del Simulador deben leerse (0.8rem)");
console.log("PASS simulador");

const flags=simulationDataQuality({debts:{rows:[
 {name:"Cero QA",currentBalance:0,apr:null,minPayment:null},
 {name:"Desconocida QA",currentBalance:null},
 {name:"Activa QA",currentBalance:100,apr:0,minPayment:0},
 {name:"APR desconocido QA",currentBalance:200,apr:null,minPayment:20}
]}});
assert.deepEqual(flags.closed,["Cero QA"]);
assert.deepEqual(flags.unknownBalance,["Desconocida QA"]);
assert.deepEqual(flags.noApr,["APR desconocido QA"]);
assert.deepEqual(flags.noMinimum,["Activa QA"]);
assert.equal(flags.provisional,true);
assert.equal(simulationDataQuality({debts:{rows:debts}}).provisional,false);
console.log("PASS simulation presentation: recorded zero balance vs missing, known zero APR, provisional minimum");


const date=new Date(2026,11,22);
const {initialData}=await import("./initial.js");
const {seedToModel}=await import("../src/clientStore.js");
const model=seedToModel(initialData(date));
model.debts=debts;
model.settings={...model.settings,strategy:"Avalancha",extraPayment:25};
const real=compute(model,date);
for(const strategy of ["Avalancha","Bola de nieve"])for(const extraPayment of [null,0,125.5,100000000]){
  const preview=previewSimulation(real,{strategy,extraPayment});
  const committed=compute({...model,settings:{...model.settings,strategy,extraPayment}},date);
  assert.deepEqual(preview,committed.simulator,"preview equals saved simulation calculation");
}
assert.deepEqual(parseDraftExtra("$1,250.05"),{value:1250.05,error:""});
assert.deepEqual(parseDraftExtra(""),{value:null,error:""});
for(const bad of ["100.1234","100000000.01","-1","abc","0x10","1e2","1,2,3","5$2","$","$$25","1.005"]){assert.ok(parseDraftExtra(bad).error,bad);}
console.log("PASS precise scenario projection matches saved engine, including empty, cents and max amount");

// L1-9: independent monthly-cent example: 24% APR, $1,000 principal, $50/min.
const exact = simulate({ debts:[{id:1,name:"Céntimos",currentBalance:1000,apr:.24,minPayment:50}],strategy:"Avalancha",extra:0,start:new Date(2027,0,1) });
assert.equal(exact.interest,289.88);
assert.equal(exact.savings,0);
assert.equal(exact.centPrecisionLimited,false);
assert.equal(exact.projection[0].interest,20);
assert.equal(simulate({debts:[{id:1,name:"Medio centavo",currentBalance:1,apr:.06,minPayment:2}],strategy:"Avalancha",extra:0,start:new Date(2027,0,1)}).interest,.01);
const flowRows=[{section:"ingreso",amount:.8},{section:"fijo",amount:.1},{section:"variable",amount:.7},{section:"transferencia",amount:200},{section:"deuda",amount:10,transferGroupId:1}];
const flow=ledgerFlowTotals(flowRows);
assert.equal(flow.spent,.8);assert.equal(flow.flow,0);assert.equal(flow.deuda,0);
assert.equal(sumCents([.1,.7],x=>x),.8);
assert.deepEqual(simulatorOrderTotals([{balance:.1,minPayment:.1,interest:.1,payoff:1},{balance:.7,minPayment:.7,interest:.7,payoff:2},{balance:1,minPayment:0,interest:100,payoff:null}]),{balance:1.8,min:.8,interest:.8});
const extreme=simulate({debts:[{id:1,name:"No liquidable",currentBalance:100000000,apr:1,minPayment:0}],strategy:"Avalancha",extra:0,start:new Date(2027,0,1)});
assert.equal(extreme.months,null);assert.equal(extreme.centPrecisionLimited,true);assert.ok(Number.isFinite(extreme.interest));
console.log("PASS exact monthly cents, half-cent rounding, daily/weekly flow, transfer exclusion, table total and extreme projection flag");
