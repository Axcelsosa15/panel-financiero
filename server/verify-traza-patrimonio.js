/**
 * «¿De dónde sale?» del patrimonio neto (trazaPatrimonio, src/trazaCuentas.js).
 * Hogares inventados.
 *
 *  - Cuentas sin tarjeta + inversiones + ahorro − deudas = la cifra de Patrimonio, al centavo.
 *  - Cada renglón suma sus partes; cada deuda lleva a su deuda.
 *  - Lo que falta (sin valor, sin saldo) no se vuelve cero en silencio: no hay visto.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { resumenPatrimonio } from "../src/simple/patrimonioResumen.js";
import { trazaCapital, trazaDeudas, trazaPatrimonio, trazaLiquido } from "../src/trazaCuentas.js";

const c = (n) => Math.round(n * 100);
const base = (extra = {}) => ({
  household: { id: 1, name: "Demo" },
  settings: { monthChoice: "AUTO", extraPayment: null, strategy: "Avalancha", windowDays: 30, emergencyFund: null },
  months: [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic-2026", sortOrder: 1 }],
  accounts: [
    { id: 1, kind: "banco", openingBalance: 1650, name: "Banco", sortOrder: 1 },
    { id: 2, kind: "efectivo", openingBalance: 250, name: "Efectivo", sortOrder: 2 },
    { id: 3, kind: "tarjeta", openingBalance: 400, name: "Tarjeta", sortOrder: 3 },
  ],
  budgetLines: [], debts: [], debtPayments: [], manualPayments: [], txns: [], categories: [],
  investments: [], investmentAccounts: [], investmentGoals: [], savings: [], propFirms: [], plans: [], ...extra,
});
const leer = (model, hoy = new Date(2026, 11, 14)) => compute(model, hoy);
const cifra = (state, id = "neto") => resumenPatrimonio(state).find((row) => row.id === id).value;
const deuda = (id, name, currentBalance) => ({ id, name, currentBalance, minPayment: 25, dueDay: 10, apr: 0, sortOrder: id });

function cuadra(t, total, donde) {
  assert.ok(t, `${donde}: hay traza`);
  assert.equal(c(t.total), c(total), `${donde}: el total es la cifra de la pantalla`);
  assert.equal(t.filas.reduce((sum, row) => sum + c(row.monto), 0), c(total), `${donde}: los renglones suman`);
  for (const row of t.filas) if (row.hijos.length) assert.equal(row.hijos.reduce((sum, h) => sum + c(h.monto), 0), c(row.monto), `${donde}: partes de ${row.label}`);
  assert.equal(t.coincideConTarjeta, true, `${donde}: dice lo mismo que la tarjeta`);
}

const checks = [];
function check(name, fn) {
  try { fn(); checks.push(`ok  ${name}`); } catch (error) { checks.push(`FAIL ${name}: ${error.stack}`); process.exitCode = 1; }
}

check("neto: cuentas sin tarjeta + inversiones + ahorro − deudas, cada parte con su nombre", () => {
  const state = leer(base({
    investments: [{ id: 1, name: "Índice", currentValue: 1200.55, costBasis: 1000, sortOrder: 1 }],
    savings: [{ id: 1, name: "Colchón", balance: 800, apr: 4, sortOrder: 1 }],
    debts: [deuda(1, "Auto", 3000), deuda(2, "Saldada", 0)],
  }));
  const t = trazaPatrimonio(state);
  // 1650 + 250 + 1200.55 + 800 − 3000 = 900.55
  assert.equal(c(cifra(state)), c(900.55));
  cuadra(t, 900.55, "a mano");
  assert.equal(t.cuadra, false,"tarjeta de $400 sin vínculo impide certificar el neto");
  assert.equal(t.cuadraRegistro,true,"aritmética del registro permanece exacta");
  assert.ok(t.provisional.some(reason=>reason.includes("Tarjeta: tarjeta por conciliar")));
  assert.deepEqual(t.filas.map((row) => [row.label, row.monto]), [["Cuentas sin tarjeta", 1900], ["Inversiones", 1200.55], ["Ahorro registrado", 800], ["Menos lo que debes", -3000]]);
  assert.deepEqual(t.filas[0].hijos.map((h) => h.label), ["Banco", "Efectivo"], "la tarjeta no entra en las cuentas");
  const auto = t.filas[3].hijos.find((h) => h.label === "Auto");
  assert.equal(auto.href, "#/deudas#deuda-1");
  assert.equal(t.filas[3].hijos.find((h) => h.label === "Saldada").nota, "Saldada");
});

check("inversiones y ahorro, y deudas: cada una con sus partes y la cifra de su tarjeta", () => {
  const state = leer(base({
    investments: [{ id: 1, name: "Índice", currentValue: 1200.55, costBasis: 1000, sortOrder: 1 }, { id: 2, name: "Bonos", currentValue: 99.45, costBasis: 90, sortOrder: 2 }],
    savings: [{ id: 1, name: "Colchón", balance: 800, apr: 4, sortOrder: 1 }],
    debts: [deuda(1, "Auto", 3000), deuda(2, "Tarjeta tienda", 412.3), deuda(3, "Saldada", -5)],
  }));
  const capital = trazaCapital(state, cifra(state, "capital"));
  cuadra(capital, 2100, "capital");
  assert.equal(capital.cuadra, true);
  assert.deepEqual(capital.filas.map((row) => [row.label, row.monto]), [["Inversiones", 1300], ["Ahorro registrado", 800]]);
  const deudas = trazaDeudas(state, cifra(state, "deudas"));
  cuadra(deudas, 3412.3, "deudas");
  assert.equal(deudas.cuadra, true);
  assert.deepEqual(deudas.filas[0].hijos.map((h) => [h.label, h.monto, h.href]), [["Auto", 3000, "#/deudas#deuda-1"], ["Tarjeta tienda", 412.3, "#/deudas#deuda-2"], ["Saldada", 0, "#/deudas#deuda-3"]]);
  // Sin filas, no hay traza.
  const vacio = leer(base());
  assert.equal(trazaCapital(vacio, cifra(vacio, "capital")), null);
  assert.equal(trazaDeudas(vacio, cifra(vacio, "deudas")), null);
});

check("lo que falta no es cero: sin valor, sin saldo o deuda sin saldo quitan el visto", () => {
  const state = leer(base({
    investments: [{ id: 1, name: "Cripto", currentValue: null, costBasis: 500, sortOrder: 1 }],
    savings: [{ id: 1, name: "Vacaciones", balance: "", apr: null, sortOrder: 1 }],
    debts: [deuda(1, "Préstamo", null)],
  }));
  const t = trazaPatrimonio(state);
  cuadra(t, cifra(state), "incompleto");
  assert.equal(t.cuadra, false, "sin visto");
  assert.equal(t.cuadraRegistro, true, "aunque lo registrado sí suma");
  assert.ok(t.provisional.includes("1 inversión sin valor de hoy: no entra · Cripto"), t.provisional.join(" | "));
  assert.ok(t.provisional.includes("1 ahorro sin saldo: no entra · Vacaciones"));
  assert.ok(t.provisional.includes("Préstamo: falta lo que debes; no se resta"));
});

check("todas las cifras pendientes explican lo que falta, sin presentar cero", () => {
  const state=leer(base({
    accounts:[{id:1,name:"Banco pendiente",kind:"banco",openingBalance:null,sortOrder:1}],
    investments:[{id:1,name:"Cripto pendiente",currentValue:null,sortOrder:1}],
    savings:[{id:2,name:"Fondo pendiente",balance:null,sortOrder:1}],
    debts:[deuda(3,"Préstamo pendiente",null)],
  }));
  const before=JSON.stringify(state);
  for(const [id,fn,text] of [
    ["neto",trazaPatrimonio,"Banco pendiente"],["efectivo",trazaLiquido,"saldo inicial"],
    ["capital",trazaCapital,"Cripto pendiente"],["deudas",trazaDeudas,"Préstamo pendiente"],
  ]){
    const card=resumenPatrimonio(state).find(c=>c.id===id);
    assert.equal(card.value,null,id);
    assert.equal(card.inspectable,true,id);
    assert.equal(card.warn,true,id);
    const t=fn(state,card.value);
    assert.ok(t.sinDatos,id);
    assert.equal(t.total,null);
    assert.equal(t.cuadra,false);
    assert.ok(t.provisional.some(m=>m.includes(text)),JSON.stringify(t));
  }
  assert.equal(JSON.stringify(state),before);
});

check("capital y deudas parciales conservan centavos, señalan precisión y no inventan un importe legado", () => {
  const state=leer(base({
    investments:[
      {id:1,name:"Índice",currentValue:100,sortOrder:1},
      {id:2,name:"Pendiente",currentValue:null,sortOrder:2},
      {id:3,name:"Fracción",currentValue:1.005,sortOrder:3},
      {id:4,name:"Cadena antigua",currentValue:"99",sortOrder:4},
    ],
    savings:[{id:1,name:"Fondo pendiente",balance:null,sortOrder:1}],
    debts:[deuda(1,"Auto",10.005),deuda(2,"Pendiente",null)],
  }));
  const before=JSON.stringify(state);
  for(const [id,fn,expected] of [["capital",trazaCapital,state.balance.investments],["deudas",trazaDeudas,state.balance.debts]]){
    const card=resumenPatrimonio(state).find(c=>c.id===id);
    assert.equal(card.warn,true,id);assert.match(card.note,/Provisional/);
    const t=fn(state,card.value);
    cuadra(t,expected,id);
    assert.equal(t.cuadra,false);
    assert.equal(t.cuadraRegistro,true);
    assert.ok(t.provisional.some(m=>m.includes("precisión no válida")));
    assert.ok(t.provisional.some(m=>m.includes("Pendiente")));
    if(id==="capital"){assert.ok(t.provisional.some(m=>m.includes("Cadena antigua")));assert.ok(!t.filas.flatMap(r=>r.hijos).some(h=>h.label==="Cadena antigua"));}
  }
  const patrimonio=trazaPatrimonio(state);
  cuadra(patrimonio,cifra(state),"neto parcial");
  assert.equal(patrimonio.cuadra,false);
  assert.equal(JSON.stringify(state),before);
});

check("sin datos de patrimonio: no hay traza, no una de ceros", () => {
  assert.equal(trazaPatrimonio({}), null);
  assert.equal(trazaPatrimonio({ balance: { netWorthToday: "x" } }), null);
});

check("300 hogares al azar: el neto cuadra al centavo con la cifra de Patrimonio", () => {
  let seed = 20261226;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const cent = (max) => Math.round(rnd() * max * 100) / 100;
  const tipos = ["banco", "efectivo", "ahorro", "tarjeta"];
  let vistos = 0;
  for (let i = 0; i < 300; i += 1) {
    const accounts = Array.from({ length: 1 + Math.floor(rnd() * 4) }, (_, n) => ({ id: n + 1, kind: tipos[Math.floor(rnd() * tipos.length)], name: `C${n}`, openingBalance: rnd() < 0.1 ? null : cent(5000), sortOrder: n }));
    const investments = Array.from({ length: Math.floor(rnd() * 3) }, (_, n) => ({ id: n + 1, name: `I${n}`, currentValue: rnd() < 0.15 ? null : cent(9000), costBasis: cent(5000), sortOrder: n }));
    const savings = Array.from({ length: Math.floor(rnd() * 3) }, (_, n) => ({ id: n + 1, name: `S${n}`, balance: rnd() < 0.15 ? null : cent(4000), apr: 0, sortOrder: n }));
    const debts = Array.from({ length: Math.floor(rnd() * 3) }, (_, n) => deuda(n + 1, `D${n}`, rnd() < 0.1 ? null : rnd() < 0.1 ? -cent(50) : cent(8000)));
    const txns = Array.from({ length: Math.floor(rnd() * 8) }, (_, n) => ({ id: n + 1, monthId: 1, week: 1, date: `2026-12-${String(1 + Math.floor(rnd() * 28)).padStart(2, "0")}`, section: rnd() < 0.3 ? "ingreso" : "variable", name: "M", amount: cent(400) + 0.01, accountId: 1 + Math.floor(rnd() * accounts.length), sortOrder: n }));
    const state = leer(base({ accounts, investments, savings, debts, txns }));
    const t = trazaPatrimonio(state);
    const neto = cifra(state);
    if (neto == null) continue;
    vistos += 1;
    cuadra(t, neto, `hogar ${i}`);
    for (const [id, traza] of [["capital", trazaCapital], ["deudas", trazaDeudas]]) {
      const valor = cifra(state, id);
      const t2 = traza(state, valor);
      if (valor == null) continue;
      if (!t2) { assert.equal(valor, 0, `hogar ${i} ${id}: sin filas solo si es cero`); continue; }
      cuadra(t2, valor, `hogar ${i} ${id}`);
    }
    const falta = investments.some((r) => r.currentValue == null) || savings.some((r) => r.balance == null) || debts.some((r) => r.currentBalance == null);
    if (falta) assert.equal(t.cuadra, false, `hogar ${i}: con datos que faltan no hay visto`);
    for (const h of t.filas.flatMap((row) => row.hijos)) assert.ok(Number.isFinite(h.monto), `hogar ${i}: ${h.label} con importe`);
  }
  assert.ok(vistos > 250, `muestra útil: ${vistos}`);
});

console.log(checks.join("\n"));
if (process.exitCode) console.error("verify-traza-patrimonio: FALLÓ");
else console.log("PASS el patrimonio neto dice de dónde sale");

// Una tarjeta explícitamente conciliada se resta una sola vez, y una discrepancia de un centavo bloquea certeza.
{
  const exact=leer(base({debts:[{...deuda(1,"Tarjeta",400),accountId:3}]}));
  assert.equal(trazaPatrimonio(exact).total,1500);
  assert.equal(trazaPatrimonio(exact).cuadra,true);
  const diff=leer(base({debts:[{...deuda(1,"Tarjeta",399.99),accountId:3}]}));
  assert.equal(trazaPatrimonio(diff).total,1500.01);
  assert.equal(trazaPatrimonio(diff).cuadra,false);
  assert.ok(trazaPatrimonio(diff).provisional.some(reason=>reason.includes("tarjeta por conciliar")));
}
