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
