/**
 * Sprint I (30 dic 2026) · AUD-023: «¿Alcanza el saldo?» (Presupuesto por
 * cuenta) descuenta lo que ya está anotado con fecha futura en esa cuenta.
 * Antes la renta del 28 ya contaba como gastada (queda $0) y el saldo de hoy
 * todavía no la había restado, así que decía «alcanza» con $500 para $1,000.
 * Usa el cálculo real. Datos sintéticos.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { presupuestoPorCuenta } from "../src/simple/topes.js";

const today = new Date(2026, 11, 16);
function estado({ renta, apertura = 500, comida = null }) {
  const model = {
    household: { id: 1, name: "QA" },
    settings: { monthChoice: "AUTO", extraPayment: null, strategy: "Avalancha", windowDays: 30, emergencyFund: null },
    months: [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic-2026", sortOrder: 1 }],
    debts: [], categories: [], plans: [], manualPayments: [], debtPayments: [],
  };
  const mes = model.months[0];
  model.accounts = [{ id: 1, kind: "banco", name: "Banco QA", openingBalance: apertura, sortOrder: 1 }];
  model.settings.topes = [
    { categoria: "QA Renta", seccion: "fijo", dia: null, semana: null, cuentaId: 1 },
    { categoria: "QA Comida", seccion: "variable", dia: null, semana: null, cuentaId: 1 },
  ];
  model.budgetLines = [
    { id: 1, group: "fijo", name: "QA Renta", monthlyAmount: 1000, week: null, sortOrder: 1 },
    { id: 2, group: "variable", name: "QA Comida", monthlyAmount: 200, week: null, sortOrder: 2 },
  ];
  model.txns = [];
  if (renta) model.txns.push({ id: 1, monthId: mes.id, week: 4, section: "fijo", name: "QA Renta", amount: 1000, date: renta, accountId: 1, sortOrder: 1 });
  if (comida) model.txns.push({ id: 2, monthId: mes.id, week: 3, section: "variable", name: "QA Comida", amount: comida.monto, date: comida.fecha, accountId: 1, sortOrder: 2 });
  const s = { ...compute(model, today), settings: model.settings };
  return presupuestoPorCuenta(s).find((r) => r.cuentaId === 1);
}

// El caso de la auditoría: $500 hoy, la renta de $1,000 anotada para el 28.
{
  const fila = estado({ renta: "2026-12-28" });
  assert.equal(fila.saldo, 500, "el saldo de hoy no incluye la renta del 28");
  assert.equal(fila.comprometido, 1000, "lo anotado a futuro en la cuenta");
  assert.equal(fila.alcanza, false, "$500 no alcanzan para $1,000 ya comprometidos y $200 de comida");
}
// Con saldo suficiente para lo anotado y lo que queda, sí alcanza.
assert.equal(estado({ renta: "2026-12-28", apertura: 1200 }).alcanza, true, "$1,200 cubren $1,000 a futuro y $200 de comida");
assert.equal(estado({ renta: "2026-12-28", apertura: 1199.99 }).alcanza, false, "un centavo menos no");
// Sin nada a futuro, el resultado es el de antes y no aparece «comprometido».
{
  const fila = estado({ renta: "2026-12-10", apertura: 1500 });
  assert.equal(fila.comprometido, undefined);
  assert.equal(fila.saldo, 500);
  assert.equal(fila.alcanza, true, "$500 cubren los $200 de comida que quedan");
}
// Un gasto de hoy no es «a futuro»: ya está en el saldo de hoy.
assert.equal(estado({ apertura: 300, comida: { monto: 100, fecha: "2026-12-16" } }).comprometido, undefined);
// AUD-125: a category split into weekly lines has the same monthly cash
// commitment as one line. Distinct sections with the same name stay distinct.
function semanal({partes=4,apertura=500,doble=false}={}){
  const model={household:{id:1,name:"QA"},settings:{monthChoice:"AUTO",windowDays:30,topes:[
    {categoria:"QA Comida",seccion:"variable",cuentaId:1},
    ...(doble?[{categoria:"QA Comida",seccion:"fijo",cuentaId:1}]:[]),
  ]},months:[{id:1,year:2026,month:12,kind:"plan",label:"Dic-2026",sortOrder:1}],
    accounts:[{id:1,kind:"banco",name:"Banco QA",openingBalance:apertura,sortOrder:1}],
    debts:[],categories:[],plans:[],manualPayments:[],debtPayments:[]};
  model.budgetLines=Array.from({length:partes},(_,i)=>({id:i+1,group:"variable",name:"QA Comida",monthlyAmount:400/partes,week:partes===1?null:i+1,sortOrder:i+1}));
  if(doble)model.budgetLines.push({id:10,group:"fijo",name:"QA Comida",monthlyAmount:100,week:null,sortOrder:10});
  model.txns=[{id:1,monthId:1,week:4,section:"variable",name:"QA Comida",amount:100,date:"2026-12-27",accountId:1,sortOrder:1}];
  if(doble)model.txns.push({id:2,monthId:1,week:4,section:"fijo",name:"QA Comida",amount:50.01,date:"2026-12-27",accountId:1,sortOrder:2});
  return presupuestoPorCuenta({...compute(model,today),settings:model.settings}).find(r=>r.cuentaId===1);
}
const una=semanal({partes:1}),cuatro=semanal();
assert.equal(una.comprometido,100);
assert.equal(cuatro.comprometido,100,"no multiplicar los $100 por cuatro líneas semanales");
assert.equal(cuatro.limite,400);assert.equal(cuatro.gastado,100);assert.equal(cuatro.queda,300);assert.equal(cuatro.alcanza,true);
assert.equal(cuatro.alcanza,una.alcanza);
assert.equal(semanal({apertura:399.99}).alcanza,false,"un centavo menos no alcanza");
assert.equal(semanal({apertura:400}).alcanza,true,"el umbral exacto sí alcanza");
const dosSecciones=semanal({doble:true,apertura:500});
assert.equal(dosSecciones.comprometido,150.01,"no deduplicar fijo y variable solo por nombre");
assert.equal(dosSecciones.alcanza,true);
console.log("PASS sprint1 ¿alcanza el saldo?: lo anotado a futuro en la cuenta se descuenta del saldo de hoy");
