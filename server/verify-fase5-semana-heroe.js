/**
 * PF-AUDIT-031: el ajuste «Semana: Lunes a domingo» cambia la cifra de la
 * semana en el héroe de Hoy, la misma que usa Gasto rápido. Con «Próximos
 * 7 días» la cifra no cambia.
 * Caso de la auditoría: límite variable $1,500, jueves 17 dic 2026, gastos
 * lun $200, mar $100, mié $100 y hoy $20.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { semanaRitmo, veredictoGasto, avisoSemanaWidget, guardarPrefsControl, cargarPrefsControl } from "../src/simple/controlDiario.js";
import { ritmoSnapshotDeEstado } from "../src/ritmoSnapshot.js";
import { presupuestoRitmo, ritmoDisponible } from "../src/simple/hoyResumen.js";

const txns = [
  { id: 1, section: "variable", name: "Comida", amount: 200, date: "2026-12-14" },
  { id: 2, section: "variable", name: "Comida", amount: 100, date: "2026-12-15" },
  { id: 3, section: "variable", name: "Comida", amount: 100, date: "2026-12-16" },
  { id: 4, section: "variable", name: "Comida", amount: 20, date: "2026-12-17" },
];
const state = {
  today: "2026-12-17", budgetTotal: 1500, budget: {},
  ledger: [{ month: { kind: "plan", year: 2026, month: 12 }, fijo: 0, deuda: 0, ahorro: 0, variable: 420, transactions: txns }],
  investments: { goals: { rows: [] } },
};

const lunes = semanaRitmo(state, { semana: "lunes-domingo" });
const rapido = veredictoGasto(state, 0, { semana: "lunes-domingo" });
assert.equal(lunes.modo, "lunes-domingo");
assert.equal(lunes.dias, 4, "de jueves a domingo");
assert.equal(lunes.gastado, 420);
assert.equal(lunes.etiqueta, "Presupuesto de la semana (lun–dom)");
const barra = rapido.barras.find(b => b.id === "semana");
assert.equal(barra.etiqueta, "Semana (lun–dom)");
assert.equal(Math.round((lunes.presupuesto - lunes.gastado) * 100), Math.round(rapido.quedaSemana * 100), "Hoy y Gasto rápido dicen la misma semana");
assert.equal(rapido.quedaSemana, 273.33, "queda de la semana, como en la auditoría");

// Con «Próximos 7 días», la cifra es la de siempre.
const datos = ritmoDisponible(state);
const siete = semanaRitmo(state, { semana: "proximos7" });
const antes = presupuestoRitmo({ budget: datos.budget, left: datos.left }, 15, datos.gastadoHoy);
assert.equal(siete.presupuesto, antes.porSemana);
assert.equal(siete.etiqueta, "Presupuesto por semana");
assert.notEqual(lunes.presupuesto, siete.presupuesto, "el ajuste cambia la cifra");

const hoy = readFileSync(new URL("../src/simple/Hoy.jsx", import.meta.url), "utf8");
assert.match(hoy, /semanaRitmo\(state, prefsControl\)/, "el héroe de Hoy lee el ajuste «Semana»");

console.log("PASS PF-AUDIT-031: el ajuste «Semana» cambia la cifra del héroe de Hoy");

// Snapshot v2 already consumed by installed widgets means forward 7 days.
// Two devices may legitimately retain different local choices; reading one
// must not choose a winner or silently change the household/widget.
const storage=()=>{const map=new Map();return {getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,String(value))};};
const deviceA=storage(),deviceB=storage();
guardarPrefsControl({semana:"lunes-domingo"},deviceA);
guardarPrefsControl({semana:"proximos7"},deviceB);
const storedA=cargarPrefsControl(deviceA),storedB=cargarPrefsControl(deviceB);
const before=JSON.stringify(state);
const original=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
const fixed=new Date("2026-12-17T15:00:00Z");
let snapA,snapB;
try{
  Object.defineProperty(globalThis,"localStorage",{value:deviceA,configurable:true,writable:true});
  snapA=ritmoSnapshotDeEstado(state,fixed);
  Object.defineProperty(globalThis,"localStorage",{value:deviceB,configurable:true,writable:true});
  snapB=ritmoSnapshotDeEstado(state,fixed);
}finally{if(original)Object.defineProperty(globalThis,"localStorage",original);else delete globalThis.localStorage;}
assert.deepEqual(snapA,snapB,"snapshot ignores whichever device published it");
assert.equal(snapA.version,2);
assert.deepEqual(snapA.semana,{presupuesto:513.33,queda:493.33});
assert.equal(veredictoGasto(state,0,storedA).quedaSemana,273.33);
assert.equal(veredictoGasto(state,0,storedB).quedaSemana,493.33);
assert.equal(avisoSemanaWidget(storedA),"Semana local · widget: próximos 7 días.");
assert.equal(avisoSemanaWidget(storedB),null,"matching window needs no repetitive warning");
assert.deepEqual(cargarPrefsControl(deviceA),storedA);
assert.deepEqual(cargarPrefsControl(deviceB),storedB);
assert.equal(JSON.stringify(state),before);

// Month boundary: prior plan evidence is required for the weekly percentage,
// never used to debit the new month's remaining allocation a second time.
function january(today) {
  return {today,budgetTotal:310,budget:{},
    ledger:[{month:{kind:"plan",year:Number(today.slice(0,4)),month:1},fijo:0,deuda:0,ahorro:0,variable:2,
      transactions:[{id:1,section:"variable",name:"Café",amount:2,date:today}]}],
    investments:{goals:{rows:[]}}};
}
{
 const s=january("2027-01-01"),prefs={semana:"lunes-domingo"};
 const absent=semanaRitmo(s,prefs),verdict=veredictoGasto(s,1,prefs);
 assert.equal(absent.dias,3,"viernes a domingo");
 assert.equal(absent.incompleta,true);
 assert.equal(verdict.quedaSemana,28);
 assert.equal(verdict.barras[1].pct,null);
 const when=new Date("2027-01-01T12:00:00-05:00");
 const widget=ritmoSnapshotDeEstado(s,when);
 assert.deepEqual(widget.semana,{presupuesto:70,queda:68});
 s.ledger.push({month:{kind:"history",year:2026,month:12},transactions:[]});
 assert.equal(semanaRitmo(s,prefs).incompleta,true);
 s.ledger.at(-1).month.kind="plan";
 assert.equal(semanaRitmo(s,prefs).incompleta,false,"empty known plan is zero spend");
 assert.equal(veredictoGasto(s,1,prefs).barras[1].pct,10);
 s.ledger.at(-1).transactions=[{id:2,section:"variable",name:"Comida",amount:10,date:"2026-12-28"}];
 const known=semanaRitmo(s,prefs);
 assert.equal(known.presupuesto,40);assert.equal(known.gastado,12);
 assert.equal(veredictoGasto(s,1,prefs).quedaSemana,28);
 assert.equal(veredictoGasto(s,1,prefs).barras[1].pct,33);
 assert.deepEqual(ritmoSnapshotDeEstado(s,when).semana,widget.semana);
}
{
 const s=january("2024-01-01"),prefs={semana:"lunes-domingo"};
 const monday=semanaRitmo(s,prefs);
 assert.equal(monday.dias,7,"lunes a domingo");
 assert.equal(monday.incompleta,false,"no previous month is needed");
 assert.equal(veredictoGasto(s,1,prefs).quedaSemana,68);
 assert.deepEqual(ritmoSnapshotDeEstado(s,new Date("2024-01-01T12:00:00-05:00")).semana,{presupuesto:70,queda:68});
}
const capture=readFileSync(new URL("../src/simple/GastoRapido.jsx",import.meta.url),"utf8");
assert.match(hoy,/data-semana-alcance/);
assert.match(hoy,/Semana en este dispositivo/);
assert.match(capture,/avisoSemanaWidget\(prefsControl\)/);
const widget=readFileSync(new URL("../scriptable/PanelRitmoWidget.js",import.meta.url),"utf8");
const lockWidget=readFileSync(new URL("../scriptable/PanelBloqueoWidget.js",import.meta.url),"utf8");
assert.match(widget,/7 días: \$\{dinero\(s\.semana\.queda\)\}/);
assert.match(lockWidget,/7 días \$\{dinero\(s\.semana\.queda\)\}/);
console.log("PASS AUD-031 local scope and v2 widget 7 days, independent devices, Jan boundary with/without prior plan, unchanged financial amounts");
