import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { obligacionesIncompletas } from "../src/obligacionesIncompletas.js";

const today = new Date(2026, 11, 24);
const model = seedToModel(initialData(today));
model.months = [{ id: 1, year: 2026, month: 12, label: "Dec", kind: "plan", sortOrder: 1 }];
model.accounts = [{ id: 1, name: "QA Bank", kind: "banco", openingBalance: 1000, sortOrder: 1 }];
model.settings.windowDays = 3;
const debt = (id,name,currentBalance,minPayment,dueDay,extra={}) => ({ id,name,currentBalance,minPayment,dueDay,apr:.12,sortOrder:id,...extra });
const bill = (id,name,monthlyAmount,dueDay,extra={}) => ({ id,group:"fijo",name,monthlyAmount,dueDay,sortOrder:id,...extra });
model.debts = [
  debt(1,"Saldo desconocido",null,50,25),
  debt(2,"Sin vencimiento",500,100,null),
  debt(3,"Mínimo desconocido",500,null,25),
  debt(4,"Cerrada",0,null,null),
  debt(5,"Mínimo explícito cero",500,0,null),
  debt(6,"Rescheduled",500,60,20,{plan:{repeat:false,parts:[{date:"2027-01-03",amount:60}]}}),
  debt(7,"Todo desconocido",null,null,null),
  debt(8,"Saldo desconocido mínimo cero",null,0,null),
];
model.budgetLines = [
  bill(1,"Fijo sin importe",null,25),
  bill(2,"Fijo sin fecha",40,null),
  bill(3,"Fijo cero",0,null),
  bill(4,"Saldo desconocido",null,null), // exact same owner as debt 1; never duplicate.
  bill(5,"Fijo reprogramado",60,20,{plan:{repeat:false,parts:[{date:"2027-01-03",amount:60}]}}),
  bill(6,"Fijo regular",40,25),
  bill(7,"Fijo falta todo",null,null),
  bill(8,"Cerrada",null,null), // dedup even when zero balance, same as finance.js
  bill(9,"Cuotas con fecha",60,null,{plan:{repeat:false,parts:[{date:"2027-01-03",amount:60}]}}),
];
const state = compute(model,today);
const original = JSON.stringify(state);
const rows = obligacionesIncompletas(state);
assert.equal(JSON.stringify(state),original,"pure model does not mutate computed state");
const byKey = Object.fromEntries(rows.map(row=>[row.key,row]));
assert.deepEqual(byKey["deuda:1"].missing,["Saldo de deuda"]);
assert.deepEqual(byKey["deuda:2"].missing,["Fecha de pago"]);
assert.deepEqual(byKey["deuda:3"].missing,["Pago mínimo"]);
assert.equal(byKey["deuda:4"],undefined,"known zero balance is closed");
assert.equal(byKey["deuda:5"],undefined,"known zero minimum not missing");
assert.equal(byKey["deuda:6"],undefined,"known reprogrammed installment not flagged");
assert.deepEqual(byKey["deuda:7"].missing,["Saldo de deuda","Pago mínimo","Fecha de pago"]);
assert.deepEqual(byKey["deuda:8"].missing,["Saldo de deuda"]);
assert.equal(byKey["deuda:8"].amount,0,"preserves explicit zero minimum");
assert.deepEqual(byKey["fijo:1"].missing,["Monto del gasto"]);
assert.equal(byKey["fijo:1"].amount,null,"unknown amount is not zero");
assert.deepEqual(byKey["fijo:2"].missing,["Fecha de pago"]);
assert.equal(byKey["fijo:3"],undefined,"known zero fixed expense not flagged");
assert.equal(byKey["fijo:4"],undefined,"same named debt owns the obligation");
assert.equal(byKey["fijo:5"],undefined,"reprogrammed installment is not a missing date");
assert.equal(byKey["fijo:6"],undefined);
assert.deepEqual(byKey["fijo:7"].missing,["Monto del gasto","Fecha de pago"]);
assert.equal(byKey["fijo:8"],undefined,"same owner rule even when debt closed");
assert.equal(byKey["fijo:9"],undefined,"explicit installment schedule supplies a date");
assert.equal(state.upcoming.rows.some(row=>row.name==="Sin vencimiento"),false);
assert.equal(rows.some(row=>row.name==="Sin vencimiento"),true,"undated obligation visible outside calendar window");
assert.deepEqual(obligacionesIncompletas(compute({...model,settings:{...model.settings,windowDays:45}},today)),rows,"inventory does not depend on upcoming window");
assert.deepEqual(obligacionesIncompletas({}),[],"empty input does not fabricate missing obligations");
console.log("PASS obligaciones incompletas: 23 comprobaciones, compute real, lectura pura; null vs cero, sin fecha, reprogramado, no duplicados y ventana independiente");

// Imported legacy amounts must not certify that an obligation is closed or known.
const legacy = {debts:{rows:[
  {id:101,name:'Saldo texto cero',currentBalance:'0',minPayment:20,nextDue:'2026-12-25'},
  {id:102,name:'Saldo subcentavo',currentBalance:0.001,minPayment:20,nextDue:'2026-12-25'},
  {id:103,name:'Mínimo texto',currentBalance:100,minPayment:'20.01',nextDue:'2026-12-25'},
  {id:104,name:'Mínimo negativo',currentBalance:100,minPayment:-0.01,nextDue:'2026-12-25'},
  {id:105,name:'Saldo a favor',currentBalance:-12.34,minPayment:null,nextDue:null},
  {id:106,name:'Plan desbalanceado',currentBalance:100,minPayment:20.01,nextDue:null,plan:{parts:[{date:'2026-12-25',amount:10.01}]}},
  {id:107,name:'Cuota imposible',currentBalance:100,minPayment:20.01,nextDue:'2026-12-25',plan:{parts:[{date:'2026-12-25',amount:10},{date:'2026-12-32',amount:10.01}]}},
]},budget:{fijo:{lines:[
  {id:201,name:'Fijo texto cero',monthlyAmount:'0',nextDue:'2026-12-25'},
  {id:202,name:'Fijo negativo',monthlyAmount:-0.01,nextDue:'2026-12-25'},
  {id:203,name:'Fijo subcentavo',monthlyAmount:12.345,nextDue:'2026-12-25'},
  {id:204,name:'Fijo cuotas mal',monthlyAmount:20.01,nextDue:null,plan:{parts:[{date:'2026-12-25',amount:20}]}},
  {id:205,name:'Fijo cuotas bien',monthlyAmount:20.01,nextDue:null,plan:{parts:[{date:'2026-12-25',amount:10.01},{date:'2026-12-26',amount:10}]}},
]}}};
const legacyBefore=JSON.stringify(legacy), actual=Object.fromEntries(obligacionesIncompletas(legacy).map(r=>[r.key,r]));
for(const [key,missing] of Object.entries({'deuda:101':['Saldo de deuda'],'deuda:102':['Saldo de deuda'],'deuda:103':['Pago mínimo'],'deuda:104':['Pago mínimo'],'deuda:106':['Plan de cuotas','Fecha de pago'],'deuda:107':['Plan de cuotas'],'fijo:201':['Monto del gasto'],'fijo:202':['Monto del gasto'],'fijo:203':['Monto del gasto'],'fijo:204':['Plan de cuotas','Fecha de pago']})) assert.deepEqual(actual[key]?.missing,missing,key);
assert.equal(actual['deuda:105'],undefined,'genuine credit balance is not debt');
assert.equal(actual['fijo:205'],undefined,'valid contract is not flagged');
assert.equal(JSON.stringify(legacy),legacyBefore,'legacy values remain untouched');
console.log('PASS legacy amounts and malformed installment contracts remain incomplete');

// A valid but expired non-repeating installment template is not a due date
// for the current cycle. These obligations still carry positive amounts.
const rollover = seedToModel(initialData(today));
const once = (month,amount) => ({repeat:false,parts:[{date:`${month}-10`,amount}]});
const repeat = amount => ({repeat:true,parts:[{date:"2026-11-10",amount}]});
rollover.debts = [
  debt(301,"Cuota anterior deuda",500,50.01,null,{plan:once("2026-11",50.01)}),
  debt(302,"Cuota mensual deuda",500,40.02,null,{plan:repeat(40.02)}),
  debt(303,"Cuota actual deuda",500,30.03,null,{plan:once("2026-12",30.03)}),
  debt(304,"Cuota futura deuda",500,20.04,null,{plan:once("2027-01",20.04)}),
  debt(305,"Fecha contractual deuda",500,10.05,25,{plan:once("2026-11",10.05)}),
];
rollover.budgetLines = [
  bill(401,"Cuota anterior fijo",25.01,null,{plan:once("2026-11",25.01)}),
  bill(402,"Cuota mensual fijo",20.02,null,{plan:repeat(20.02)}),
  bill(403,"Cuota actual fijo",15.03,null,{plan:once("2026-12",15.03)}),
  bill(404,"Cuota futura fijo",10.04,null,{plan:once("2027-01",10.04)}),
  bill(405,"Fecha contractual fijo",5.05,25,{plan:once("2026-11",5.05)}),
];
rollover.settings.windowDays=3;
const december=compute(rollover,today),beforeRollover=JSON.stringify(december);
assert.equal(december.upcoming.rows.some(r=>["Cuota anterior deuda","Cuota anterior fijo"].includes(r.name)),false,"expired templates do not supply a December occurrence");
const expired=obligacionesIncompletas(december);
assert.deepEqual(expired.map(r=>[r.key,r.amount,r.missing]),[
  ["deuda:301",50.01,["Fecha de pago"]],["fijo:401",25.01,["Fecha de pago"]],
],"expired one-time templates without contractual fallback must be repaired, not certified complete");
assert.equal(JSON.stringify(december),beforeRollover,"inventory stays read-only");
assert.deepEqual(obligacionesIncompletas(compute({...rollover,settings:{...rollover.settings,windowDays:90}},today)),expired,"missing-date inventory independent of display window");
const november=compute(rollover,new Date(2026,10,30));
assert.equal(obligacionesIncompletas(november).some(r=>r.key==="deuda:301"||r.key==="fijo:401"),false,"past day in current cycle still provides a date");
console.log("PASS one-time installments expire at month rollover, recurring/same/future and contractual fallback kept");
