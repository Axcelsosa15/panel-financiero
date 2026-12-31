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
const afterPaymentQuality=simulationDataQuality({debts:{rows:[{name:"Pagada hoy",currentBalance:100,owedAfterPayments:0,apr:null,minPayment:null},{name:"Sin saldo",currentBalance:null,owedAfterPayments:0}]}});
assert.deepEqual(afterPaymentQuality.closed,["Pagada hoy"]);
assert.deepEqual(afterPaymentQuality.unknownBalance,["Sin saldo"]);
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
for(const strategy of ["Avalancha","Bola de nieve","Híbrida"])for(const extraPayment of [null,0,125.5,100000000]){
  const preview=previewSimulation(real,{strategy,extraPayment});
  const committed=compute({...model,settings:{...model.settings,strategy,extraPayment}},date);
  assert.deepEqual(preview,committed.simulator,"preview equals saved simulation calculation");
}
// AUD-001: same-book confirmed payment must produce the same projection as
// compute(). A saved $1,000 balance remains evidence, not a projection input
// after $900 have already been recorded.
{
 const paidModel=structuredClone(model);
 const active=paidModel.months.find(m=>m.year===2026&&m.month===12);
 paidModel.settings={...paidModel.settings,monthChoice:active.label,strategy:"Avalancha",extraPayment:0};
 paidModel.debts=[{id:1,name:"Visa QA",currentBalance:1000,apr:.2,minPayment:50,dueDay:20,sortOrder:1}];
 paidModel.txns=[{id:1,monthId:active.id,week:3,section:"deuda",name:"Visa QA",amount:900,date:"2026-12-20",accountId:null,sortOrder:1}];
 const before=JSON.stringify(paidModel);
 const paid={...compute(paidModel,date),settings:paidModel.settings};
 assert.equal(paid.debts.rows[0].currentBalance,1000);
 assert.equal(paid.debts.rows[0].owedAfterPayments,100);
 assert.equal(paid.balance.debts,100);
 assert.equal(paid.simulator.months,3);
 for(const strategy of ["Avalancha","Bola de nieve","Híbrida"])for(const extraPayment of [0,25,50]){
  const preview=previewSimulation(paid,{strategy,extraPayment});
  const saved=compute({...paidModel,settings:{...paidModel.settings,strategy,extraPayment}},date);
  assert.deepEqual(preview,saved.simulator,`same-book post-payment projection ${strategy}/${extraPayment}`);
 }
 const {encabezadoDeudas}=await import("../src/simple/deudasEncabezado.js");
 const {compareDebts,payoffCalendar}=await import("../src/debtScenarios.js");
 const {mesesDelExtra}=await import("../src/pagoExtraPlan.js");
 assert.equal(encabezadoDeudas(paid).meses,3);
 assert.equal(compareDebts(paid.debts.rows,paid.today,100.01).limit,100);
 assert.equal(compareDebts(paid.debts.rows,paid.today,100).options[0].months,0);
 assert.equal(mesesDelExtra(paid,0),3);
 const expected=extraScenarios({...paid,debts:{rows:[{...paid.debts.rows[0],currentBalance:100}]}});
 assert.deepEqual(extraScenarios(paid),expected);
 const a=payoffCalendar(paid.debts.rows,{today:paid.today,strategy:"Avalancha"});
 const b=payoffCalendar([{...paid.debts.rows[0],currentBalance:100}],{today:paid.today,strategy:"Avalancha"});
 assert.deepEqual(a,b);
 assert.equal(JSON.stringify(paidModel),before,"projection never rewrites recorded debt");
 console.log("PASS same-book debt balance: $1000 stored, $900 paid, $100 effective, 3 months in every projection");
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

// P19-7: persistent Híbrida reuses the exact current-snapshot strategy,
// not Avalanche under a different label. The existing two are unchanged.
{
  const { orderDebts } = await import("./finance.js");
  const { normalizeImportModel } = await import("./importModel.js");
  const { clientApi } = await import("../src/clientStore.js");
  const { encabezadoDeudas } = await import("../src/simple/deudasEncabezado.js");
  const { payoffCalendar } = await import("../src/debtScenarios.js");
  const items = [
    {id:1,name:"Chica QA",currentBalance:100.01,apr:.05,minPayment:10.01,sortOrder:1},
    {id:2,name:"Mediana QA",currentBalance:500.03,apr:.10,minPayment:20.03,sortOrder:2},
    {id:3,name:"Cara QA",currentBalance:1000.05,apr:.30,minPayment:40.05,sortOrder:3},
  ];
  const expected = {"Avalancha":[3,2,1],"Bola de nieve":[1,2,3],"Híbrida":[1,3,2]};
  const data=seedToModel(initialData(date));data.debts=items;data.settings.extraPayment=35.07;
  for(const [strategy,order] of Object.entries(expected)){
    const input={...data,settings:{...data.settings,strategy}};
    const computed=compute(input,date);
    const savedState={...computed,settings:input.settings};
    const direct=simulate({debts:items,strategy,extra:35.07,start:new Date(2027,0,1)});
    const calendar=payoffCalendar(items,{strategy,extra:35.07,start:new Date(2027,0,1)});
    assert.deepEqual(orderDebts(items,strategy).map(x=>x.id),order);
    assert.equal(computed.simulator.strategy,strategy);
    assert.deepEqual(computed.simulator,direct);
    assert.deepEqual(calendar.creditors.map(x=>x.id),order);
    const hero=encabezadoDeudas(savedState);
    assert.equal(hero.estrategia,strategy);assert.equal(hero.meses,direct.months);
    assert.equal(hero.opciones.find(x=>x.elegida).interes,direct.interest);
    assert.equal(normalizeImportModel(input).settings.strategy,strategy);
    assert.equal(extraScenarios(savedState)[0].interest,simulate({debts:items,strategy,extra:85.07,start:new Date(2027,0,1)}).interest);
  }
  const ties=items.map(item=>({...item,currentBalance:100.01,apr:.05}));
  for(const strategy of Object.keys(expected))assert.deepEqual(orderDebts(ties,strategy).map(x=>x.id),[1,2,3]);
  const uncertain=encabezadoDeudas({today:"2026-11-22",settings:{strategy:"Híbrida"},debts:{rows:[{...items[0],apr:null},items[1]]}});
  assert.equal(uncertain.estrategia,"Híbrida");assert.equal(uncertain.provisional,true);
  const memory=new Map();
  globalThis.localStorage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,String(v)),removeItem:k=>memory.delete(k)};
  localStorage.setItem("panel-financiero-model-v1",JSON.stringify(data));
  const updated=await clientApi.patchSettings({strategy:"Híbrida"});
  assert.equal(updated.settings.strategy,"Híbrida");assert.equal(updated.simulator.strategy,"Híbrida");
  assert.equal(clientApi.exportModel().settings.strategy,"Híbrida");
  assert.equal(JSON.parse(localStorage.getItem("panel-financiero-model-v1")).settings.strategy,"Híbrida");
  assert.deepEqual(clientApi.exportModel().debts.map(x=>[x.id,x.currentBalance]),items.map(x=>[x.id,x.currentBalance]));
  assert.throws(()=>clientApi.patchSettings({strategy:"No válida"}),/Estrategia no válida/);
  assert.equal(clientApi.exportModel().settings.strategy,"Híbrida");
  delete globalThis.localStorage;
  console.log("PASS Híbrida persistente: orden, centavos, calendario, importación, incertidumbre y guardado sin alterar saldos");
}
