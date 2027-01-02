/**
 * Disponible para gastar hoy, hasta el cobro y en el mes (src/disponibilidad.js).
 *
 * Todo con hogares inventados. Lo que fija:
 *  - Las cifras cuadran al centavo con el desglose y con Cheque (planPaycheck).
 *  - Gastar justo lo que dice la semana no abre un hueco en 30 días; un centavo
 *    más, sí. Se comprueba volviendo a correr Cheque, no la fórmula de aquí.
 *  - hoy ≤ semana ≤ mes, siempre.
 *  - Pago parcial, pago futuro anotado y varias cuentas cuentan una sola vez.
 *  - Un dato que falta deja el periodo sin cifra; nunca «$0» ni un número seguro.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { paycheckDefaults, planPaycheck } from "../src/paycheck.js";
import { disponibilidad } from "../src/disponibilidad.js";
import { trazar } from "../src/trazabilidad.js";

const c = (n) => Math.round(n * 100);
const MIE = new Date(2026, 11, 2); // miércoles 2 dic 2026; cobro sugerido el viernes 4

function hogar(extra = {}) {
  return {
    household: { id: 1, name: "Demo" },
    settings: { monthChoice: "AUTO", extraPayment: null, strategy: "Avalancha", windowDays: 30, emergencyFund: null },
    months: [
      { id: 1, year: 2026, month: 12, kind: "plan", label: "Dic-2026", sortOrder: 1 },
      { id: 2, year: 2027, month: 1, kind: "plan", label: "Ene-2027", sortOrder: 2 },
    ],
    accounts: [
      { id: 1, kind: "banco", openingBalance: 700, name: "Banco A", sortOrder: 1 },
      { id: 2, kind: "banco", openingBalance: 250.5, name: "Banco B", sortOrder: 2 },
      { id: 3, kind: "efectivo", openingBalance: 49.5, name: "Efectivo", sortOrder: 3 },
      { id: 4, kind: "ahorro", openingBalance: 5000, name: "Ahorro", sortOrder: 4 },
      { id: 5, kind: "tarjeta", openingBalance: 900, name: "Tarjeta", sortOrder: 5 },
    ],
    budgetLines: [], debts: [], debtPayments: [], manualPayments: [], txns: [], categories: [],
    investments: [], investmentAccounts: [], investmentGoals: [], savings: [], propFirms: [], plans: [],
    ...extra,
  };
}
const fijo = (id, name, monthlyAmount, dueDay) => ({ id, group: "fijo", name, monthlyAmount, dueDay, sortOrder: id });
const txn = (id, date, section, name, amount, accountId, extra = {}) => ({
  id, monthId: date?.startsWith("2027") ? 2 : 1, week: 1, date, section, name, amount, accountId, sortOrder: id, ...extra,
});
const ESCENARIO = { net: "500", essentials: "100", weekly: "150", floor: "50" };
function leer(model, escenario = ESCENARIO, hoy = MIE) {
  const state = compute(model, hoy);
  const input = { ...paycheckDefaults(state), ...escenario };
  const antes = JSON.stringify(state);
  const d = disponibilidad(state, input);
  assert.equal(JSON.stringify(state), antes, "solo lee");
  return { state, input, d };
}
function cuadra(d) {
  const s = d.semana.desglose;
  assert.equal(c(s.saldo) - c(s.compromisos) - c(s.gastos) - c(s.protegido), c(s.margenCobro), "margen hasta el cobro");
  assert.equal(c(s.margenCobro) - c(s.despues), c(s.neto), "neto de la semana");
  assert.ok(s.despues >= 0);
  assert.equal(c(d.semana.monto) - c(d.semana.falta), c(s.neto));
  assert.ok(d.hoy.monto <= d.semana.monto, "hoy ≤ semana");
  if (d.mes.monto != null) {
    const m = d.mes.desglose;
    assert.equal(c(m.saldo) + c(m.porCobrar) - c(m.compromisos) - c(m.gastos) - c(m.protegido), c(m.margenMes), "margen del mes");
    assert.equal(c(m.margenMes) - c(m.despues), c(m.neto), "neto del mes");
    assert.ok(m.despues >= 0);
    assert.ok(d.semana.monto <= d.mes.monto, "semana ≤ mes");
  }
}
const checks = [];
function check(name, fn) {
  try { fn(); checks.push(`ok  ${name}`); } catch (error) { checks.push(`FAIL ${name}: ${error.stack}`); process.exitCode = 1; }
}

check("suma banco y efectivo; ahorro y tarjeta no son dinero para gastar", () => {
  const { d } = leer(hogar());
  cuadra(d);
  assert.equal(d.semana.desglose.saldo, 1000);
  assert.equal(d.semana.monto, 850); // 1000 − 100 de gastos − 50 protegidos
  assert.equal(d.semana.dias, 2);
  assert.equal(d.hoy.monto, 425);
  // Cobros el 4, 11, 18 y 25: cuatro cheques de 500 menos 150 por semana.
  assert.equal(d.mes.cobros, 4);
  assert.equal(d.mes.porCobrar, 2000);
  assert.equal(d.mes.monto, 850 + 4 * 350);
  assert.equal(d.provisional, false);
});

check("una renta que vence después del cobro se guarda desde esta semana", () => {
  const { d, state, input } = leer(hogar({ budgetLines: [fijo(1, "Renta", 1000, 6)] }));
  cuadra(d);
  // Cheque dice 850 hasta el viernes; el 6 vence la renta de 1000 y solo entran 350 libres.
  assert.equal(planPaycheck(state, input).available, 850);
  assert.equal(d.semana.desglose.margenCobro, 850);
  assert.equal(d.semana.monto, 200);
  assert.equal(d.semana.desglose.despues, 650);
});

check("pago parcial: solo se reserva lo que falta, una vez", () => {
  const { d } = leer(hogar({
    budgetLines: [fijo(1, "Luz", 300, 3)],
    txns: [txn(1, "2026-12-01", "fijo", "Luz", 120, 1)],
  }));
  cuadra(d);
  assert.equal(d.semana.desglose.saldo, 880);
  assert.equal(d.semana.desglose.compromisos, 180);
  assert.equal(d.semana.desglose.margenCobro, 550); // 1000 − 300 − 100 − 50, igual que sin pagar nada
});

check("pago futuro ya anotado: ni libera dinero ni se resta dos veces", () => {
  const base = hogar({ budgetLines: [fijo(1, "Luz", 300, 3)] });
  const sin = leer(base).d;
  const con = leer({ ...base, txns: [txn(1, "2026-12-03", "fijo", "Luz", 300, 2)] }).d;
  cuadra(con);
  assert.equal(con.semana.desglose.saldo, 1000, "el saldo real es el de hoy");
  assert.equal(con.semana.desglose.compromisos, 300);
  assert.equal(con.semana.monto, sin.semana.monto);
  assert.equal(con.mes.monto, sin.mes.monto);
});

check("un ingreso futuro anotado no se suma al cheque del escenario", () => {
  const sin = leer(hogar()).d;
  const con = leer(hogar({ txns: [txn(1, "2026-12-04", "ingreso", "Cheque", 500, 1)] })).d;
  assert.equal(con.semana.monto, sin.semana.monto);
  assert.equal(con.mes.monto, sin.mes.monto);
  assert.equal(con.provisional, true);
});

check("mover dinero entre cuentas líquidas no cambia nada; al ahorro, sí", () => {
  const par = (id, a, b) => [
    txn(id, "2026-12-02", "transferencia", "Mover", 200, a, { transferGroupId: `g${id}`, transferLeg: "out" }),
    txn(id + 1, "2026-12-02", "transferencia", "Mover", 200, b, { transferGroupId: `g${id}`, transferLeg: "in" }),
  ];
  assert.equal(leer(hogar({ txns: par(1, 1, 2) })).d.semana.monto, 850);
  assert.equal(leer(hogar({ txns: par(1, 1, 4) })).d.semana.monto, 650);
});

check("lo gastado hoy baja lo de hoy, no el ritmo de mañana", () => {
  const { d } = leer(hogar({ txns: [txn(1, "2026-12-02", "variable", "Comida", 125, 1)] }));
  cuadra(d);
  assert.equal(d.hoy.parte, 425, "la parte del día es la del amanecer");
  assert.equal(d.hoy.monto, 300);
  assert.equal(d.semana.monto, 725);
  const pasado = leer(hogar({ txns: [txn(1, "2026-12-02", "variable", "Comida", 500, 1)] })).d;
  assert.equal(pasado.hoy.monto, 0);
  assert.equal(pasado.hoy.pasado, 75);
  // Pagar hoy un fijo o una compra con tarjeta no gasta la parte del día.
  const luz = leer(hogar({ budgetLines: [fijo(1, "Luz", 300, 3)], txns: [txn(1, "2026-12-02", "fijo", "Luz", 300, 1), txn(2, "2026-12-02", "variable", "Cena", 60, 5)] })).d;
  assert.equal(luz.hoy.gastado, 0);
  assert.equal(luz.semana.monto, 550);
});

check("faltante antes del cobro y faltante después se distinguen", () => {
  const antes = leer(hogar({ budgetLines: [fijo(1, "Renta", 1200, 3)] })).d;
  cuadra(antes);
  assert.equal(antes.semana.monto, 0);
  assert.equal(antes.semana.falta, 350);
  assert.equal(antes.semana.antesDelCobro, true);
  assert.equal(antes.hoy.monto, 0);
  const despues = leer(hogar({ budgetLines: [fijo(1, "Renta", 1500, 6)] })).d;
  cuadra(despues);
  assert.equal(despues.semana.antesDelCobro, false);
  assert.equal(despues.semana.falta, 300);
  assert.equal(despues.semana.fechaFalta, "2026-12-06");
});

check("un dato que falta deja el periodo sin cifra, nunca en cero", () => {
  const nada = leer(hogar(), {}).d;
  assert.deepEqual([nada.hoy.monto, nada.semana.monto, nada.mes.monto], [null, null, null]);
  assert.deepEqual(nada.faltan.map((row) => row.id), ["essentials", "net", "weekly"]);
  const sinCuentas = leer(hogar({ accounts: [] })).d;
  assert.equal(sinCuentas.semana.monto, null);
  assert.equal(sinCuentas.faltan[0].id, "saldo");
  // Una cuenta creada sin saldo inicial suma 0 en el motor, pero nadie dijo que tenga $0.
  const sinSaldo = leer(hogar({ accounts: [{ id: 1, kind: "banco", openingBalance: null, name: "Banco", sortOrder: 1 }] })).d;
  assert.equal(sinSaldo.semana.monto, null);
  // Un cero escrito sí es un dato.
  const cero = leer(hogar({ accounts: [{ id: 1, kind: "banco", openingBalance: 0, name: "Banco", sortOrder: 1 }] }), { ...ESCENARIO, essentials: "0", floor: "0" }).d;
  assert.equal(cero.semana.monto, 0);
  // Una de dos cuentas sin saldo: hay cifra, marcada como provisional.
  const parcial = leer(hogar({ accounts: [{ id: 1, kind: "banco", openingBalance: 400, name: "A", sortOrder: 1 }, { id: 2, kind: "banco", openingBalance: null, name: "B", sortOrder: 2 }] })).d;
  assert.equal(parcial.semana.monto, 250);
  assert.equal(parcial.provisional, true);
  assert.match(parcial.motivos.join(), /B: falta saldo inicial/);
});

check("sin cheque neto: la semana sale marcada y el mes no", () => {
  const { d } = leer(hogar({ budgetLines: [fijo(1, "Renta", 1000, 6)] }), { essentials: "100", floor: "50" });
  assert.equal(d.semana.monto, 850);
  assert.equal(d.semana.sinMirarDespues, true);
  assert.equal(d.mes.monto, null);
  assert.equal(d.provisional, true);
});

check("deuda sin mínimo o movimiento sin cuenta: cifra provisional y con su motivo", () => {
  const { d } = leer(hogar({
    debts: [{ id: 1, name: "Banco Z", currentBalance: 500, minPayment: null, dueDay: 5, apr: 0, sortOrder: 1 }],
    txns: [txn(1, "2026-12-01", "variable", "Café", 10, null)],
  }));
  assert.equal(d.provisional, true);
  assert.ok(d.motivos.includes("Banco Z: falta su saldo, su pago mínimo o su fecha; no se reserva"), "dice qué le falta a la deuda");
  assert.match(d.motivos.join(" · "), /1 movimiento sin cuenta: no cambia el saldo/);
});

check("previstos: se avisan con importe y no se restan solos", () => {
  const plan = (id, dueDate, amount, extra = {}) => ({ id, name: `P${id}`, section: "variable", dueDate, amount, saved: 0, paidTxnId: null, paidDate: null, sortOrder: id, ...extra });
  const { d } = leer(hogar({ plans: [plan(1, "2026-12-03", 80), plan(2, "2026-12-04", null), plan(3, "2026-12-20", 100), plan(4, "2027-01-20", 999), plan(5, "2026-12-03", 400, { section: "ingreso" })] }));
  cuadra(d);
  assert.equal(d.semana.monto, 850);
  assert.deepEqual(d.semana.previstos, { count: 2, monto: 80, sinMonto: 1, siSonAdicionales: 770 });
  assert.equal(d.mes.previstos.count, 3);
  assert.equal(d.mes.previstos.monto, 180);
  assert.equal(d.provisional, true);
});

const previsto = (id, dueDate, amount, extra = {}) => ({ id, name: `P${id}`, section: "variable", dueDate, amount, saved: 0, paidTxnId: null, paidDate: null, sortOrder: id, ...extra });

check("previsto después del cobro: provisional, con la semana y el mes por separado", () => {
  const { d } = leer(hogar({ plans: [previsto(1, "2026-12-20", 2000)] }));
  cuadra(d);
  assert.deepEqual([d.semana.monto, d.mes.monto], [850, 2250], "no se resta solo");
  assert.equal(d.provisional, true);
  assert.equal(d.previstos.cobro, null);
  assert.deepEqual(d.previstos.mes, { count: 1, monto: 2000, sinMonto: 0 });
  // El 20 ya entraron dos cheques (4, 11 y 18 dan 3 × 350): 850 + 1050 − 2000 = −100.
  assert.deepEqual(d.previstos.si, { semana: -100, mes: 250 });
});

check("previstos antes y después del cobro: cada plazo con lo suyo, sin repetir ninguno", () => {
  const { d } = leer(hogar({ plans: [previsto(1, "2026-12-03", 30), previsto(2, "2026-12-20", 3000), previsto(3, "2026-12-30", 10)] }));
  assert.deepEqual(d.previstos.cobro, { count: 1, monto: 30, sinMonto: 0 });
  assert.deepEqual(d.previstos.mes, { count: 2, monto: 3010, sinMonto: 0 });
  assert.equal(d.previstos.si.mes, -790);
  assert.equal(d.previstos.si.semana, 850 + 3 * 350 - 3030);
});

check("si van aparte, la cifra es la misma que si fueran gastos fijos", () => {
  // Oráculo: el mismo gasto como movimiento futuro, que Cheque sí resta en su fecha.
  for (const [fecha, monto] of [["2026-12-02", 40], ["2026-12-04", 700], ["2026-12-06", 1300], ["2026-12-20", 2000], ["2026-12-31", 2500]]) {
    const base = { budgetLines: [fijo(1, "Renta", 600, 10)] };
    const si = leer(hogar({ ...base, plans: [previsto(1, fecha, monto)] })).d.previstos.si;
    if (fecha === "2026-12-02") { assert.equal(si.semana, leer(hogar(base)).d.semana.desglose.neto - monto); continue; }
    const real = leer(hogar({ ...base, txns: [txn(9, fecha, "variable", "Compra", monto, 1)] })).d;
    assert.deepEqual(si, { semana: real.semana.desglose.neto, mes: real.mes.desglose.neto }, fecha);
  }
});

check("previsto sin fecha, con fecha imposible o sin monto: provisional y dicho aparte", () => {
  for (const fecha of [null, "", "2026-02-31"]) {
    const { d } = leer(hogar({ plans: [previsto(1, fecha, 2000)] }));
    assert.equal(d.provisional, true);
    assert.deepEqual(d.previstos.sinFecha, { count: 1, monto: 2000, sinMonto: 0 });
    assert.equal(d.previstos.sinContar.sinFecha, 1);
    assert.equal(d.previstos.si, null, "sin fecha no se inventa cuánto quedaría");
    assert.deepEqual([d.previstos.cobro, d.previstos.mes, d.previstos.despues], [null, null, null]);
  }
  const { d } = leer(hogar({ plans: [previsto(1, "2026-12-20", null)] }));
  assert.equal(d.provisional, true);
  assert.deepEqual(d.previstos.mes, { count: 1, monto: 0, sinMonto: 1 });
  assert.equal(d.previstos.si, null);
  // Fuera del plazo que miran las cifras, pagado o ingreso: no avisa.
  const nada = leer(hogar({ plans: [previsto(1, "2027-02-20", 900), previsto(2, null, 90, { section: "ingreso" })] })).d;
  assert.equal(nada.previstos, null);
  assert.equal(nada.provisional, false);
});

check("movimiento sin monto que toca el efectivo: provisional con su motivo", () => {
  const con = (extra) => leer(hogar({ txns: [txn(1, "2026-12-02", "variable", "Compra", null, 1, extra)] })).d;
  for (const extra of [{}, { date: "2026-12-10" }, { date: null }, { accountId: null }, { section: "fijo" }]) {
    const d = con(extra);
    assert.equal(d.provisional, true, JSON.stringify(extra));
    assert.match(d.motivos.join(), /1 movimiento sin monto: el saldo no lo incluye/);
    assert.equal(d.semana.monto, 850, "no se inventa el importe");
  }
  // Con tarjeta o ahorro no cambia este dinero.
  assert.equal(con({ accountId: 5 }).provisional, false);
  assert.equal(con({ accountId: 4 }).provisional, false);
  const sinFecha = leer(hogar({ txns: [txn(1, null, "variable", "Compra", 20, 1, { monthId: 1 })] })).d;
  assert.match(sinFecha.motivos.join(), /1 movimiento sin fecha/);
});

check("saldo inicial desconocido con un depósito futuro: sin cifra, no $0", () => {
  const cuenta = (id, openingBalance) => ({ id, kind: "banco", openingBalance, name: `C${id}`, sortOrder: id });
  const deposito = txn(1, "2026-12-10", "ingreso", "Depósito", 500, 1);
  const { d } = leer(hogar({ accounts: [cuenta(1, null)], txns: [deposito] }));
  assert.deepEqual([d.hoy.monto, d.semana.monto, d.mes.monto], [null, null, null]);
  assert.deepEqual(d.faltan.map((row) => row.id), ["saldo"]);
  // Un $0 escrito sigue siendo un dato, y otra cuenta con saldo da cifra provisional.
  assert.equal(leer(hogar({ accounts: [cuenta(1, 0)], txns: [deposito] })).d.semana.monto, 0);
  const parcial = leer(hogar({ accounts: [cuenta(1, null), cuenta(2, 400)], txns: [deposito] })).d;
  assert.equal(parcial.semana.monto, 250);
  assert.equal(parcial.provisional, true);
  assert.match(parcial.motivos.join(), /C1: falta saldo inicial/);
});

check("a fin de mes, el mes no promete más que la semana", () => {
  const { d } = leer(hogar({ budgetLines: [fijo(1, "Renta", 600, 1)] }), ESCENARIO, new Date(2026, 11, 28));
  cuadra(d);
  assert.equal(d.semana.hasta, "2027-01-01");
  assert.equal(d.mes.cobros, 0);
  assert.equal(d.mes.monto, d.semana.monto, "la renta del día 1 ya cuenta");
});

check("300 hogares al azar: cuadra, y la semana es justo el máximo que no abre hueco", () => {
  let seed = 20261225;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const cent = (max) => Math.round(rnd() * max * 100) / 100;
  let conCifra = 0;
  let conReserva = 0;
  for (let i = 0; i < 300; i += 1) {
    const hoy = new Date(2026, 11, 1 + Math.floor(rnd() * 31));
    const iso = (days) => { const x = new Date(2026, 11, hoy.getDate() + days); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
    const lines = Array.from({ length: Math.floor(rnd() * 5) }, (_, n) => fijo(n + 1, `F${n}`, cent(700) + 1, 1 + Math.floor(rnd() * 31)));
    const debts = Array.from({ length: Math.floor(rnd() * 3) }, (_, n) => ({ id: n + 1, name: `D${n}`, currentBalance: cent(3000) + 1, minPayment: cent(200) + 1, dueDay: 1 + Math.floor(rnd() * 28), apr: 0, sortOrder: n }));
    const names = [...lines.map((l) => ["fijo", l.name]), ...debts.map((l) => ["deuda", l.name]), ["variable", "Comida"]];
    const txns = Array.from({ length: Math.floor(rnd() * 7) }, (_, n) => {
      const [section, name] = names[Math.floor(rnd() * names.length)];
      return txn(n + 1, iso(Math.floor(rnd() * 24) - 8), section, name, cent(400) + 0.01, 1 + Math.floor(rnd() * 5));
    }).filter((t) => t.date >= "2026-12-01" && t.date < "2027-02-01");
    const escenario = { net: String(cent(1200)), essentials: String(cent(150)), weekly: String(cent(300)), floor: String(cent(100)) };
    const { state, input, d } = leer(hogar({ budgetLines: lines, debts, txns }), escenario, hoy);
    cuadra(d);
    const plan = planPaycheck(state, input);
    assert.equal(c(d.semana.desglose.margenCobro), c(plan.available) - c(plan.shortfall), "mismo margen que Cheque");
    if (d.semana.desglose.despues > 0) conReserva += 1;
    if (!(d.semana.monto > 0)) continue;
    conCifra += 1;
    const gastar = (monto) => {
      const otro = planPaycheck(state, { ...input, cash: ((c(input.cash) - c(monto)) / 100).toFixed(2) });
      const ultimo = Date.parse(d.mes.hasta) > Date.parse(state.today) + 29 * 864e5 ? d.mes.hasta : new Date(Date.parse(state.today) + 29 * 864e5).toISOString().slice(0, 10);
      const abre = otro.horizons[2].gap; // primer cruce en 90 días
      return Boolean(abre && abre <= ultimo);
    };
    assert.equal(gastar(d.semana.monto), false, `hogar ${i}: gastar la cifra no abre hueco`);
    assert.equal(gastar(d.semana.monto + 0.01), true, `hogar ${i}: un centavo más, sí`);
  }
  assert.ok(conCifra > 60 && conReserva > 60, `muestra útil: ${conCifra} con cifra, ${conReserva} con reserva`);
});

check("previsto en tarjeta: compra no es una salida de caja ni duplica el pago reservado", () => {
  const accounts=[{id:1,kind:"banco",openingBalance:100,name:"Banco",sortOrder:1},{id:5,kind:"tarjeta",openingBalance:20,name:"Tarjeta",sortOrder:2}];
  const scenario={net:"0",essentials:"0",weekly:"0",floor:"0"};
  const card=previsto(1,"2026-12-03",29.99,{accountId:5});
  const bank=previsto(2,"2026-12-03",30.01,{accountId:1});
  const fixed=previsto(3,"2026-12-04",.01,{accountId:5,section:"fijo"});
  const base=leer(hogar({accounts}),scenario).d;
  const cardOnly=leer(hogar({accounts,plans:[card]}),scenario).d;
  assert.equal(cardOnly.semana.monto,100);
  assert.equal(cardOnly.previstos.si,null,"la compra en tarjeta no reduce el efectivo disponible condicional");
  assert.deepEqual(cardOnly.previstos.tarjeta,{count:1,monto:29.99,sinMonto:0});
  const both=leer(hogar({accounts,plans:[card,bank,fixed]}),scenario).d;
  assert.equal(both.semana.monto,base.semana.monto);
  assert.deepEqual(both.previstos.si,{semana:69.99,mes:69.99});
  assert.deepEqual(both.previstos.tarjeta,{count:2,monto:30,sinMonto:0});
  assert.deepEqual(both.previstos.cobro,{count:1,monto:30.01,sinMonto:0});
  // If a card payment is reserved, it is an actual cash obligation; not the purchase itself.
  const debt={id:6,name:"Tarjeta",currentBalance:20,minPayment:10,dueDay:4,apr:0,sortOrder:1};
  const owed=leer(hogar({accounts,debts:[debt],plans:[card]}),scenario).d;
  const owedBase=leer(hogar({accounts,debts:[debt]}),scenario).d;
  assert.equal(owed.semana.monto,owedBase.semana.monto);
  assert.equal(owed.previstos.si,null);
  // A missing or ambiguous account cannot establish the purchase as card-funded.
  const unknown=leer(hogar({accounts,plans:[{...card,accountId:null}]}),scenario).d;
  assert.equal(unknown.previstos.si.semana,70.01);
  assert.equal(unknown.previstos.tarjeta,undefined);
  const aliased=leer(hogar({accounts:[...accounts,{...accounts[1],id:5,name:"Otra tarjeta"}],plans:[card]}),scenario).d;
  assert.equal(aliased.previstos.si.semana,70.01);
  assert.equal(aliased.previstos.tarjeta,undefined);
  const payment=leer(hogar({accounts,plans:[{...card,section:"deuda"}]}),scenario).d;
  assert.equal(payment.previstos.si.semana,70.01,"un pago de deuda puede necesitar efectivo; no se libera por la cuenta tarjeta");
  const unknownAmount=leer(hogar({accounts,plans:[{...card,amount:null}]}),scenario).d;
  assert.deepEqual(unknownAmount.previstos.tarjeta,{count:1,monto:0,sinMonto:1});
  assert.equal(unknownAmount.previstos.si,null);
});

check("AUD018: importe pendiente manual, no base histórica; mismo libro no identifica intención", () => {
  for (const [opening, anotado, pendiente] of [[1100,100,300],[1100.01,100.01,300.01]]) {
    const model = hogar({
      settings: { ...hogar().settings, paycheck: { net:800, essentials:pendiente, weekly:0, floor:0, hourlyNet:0 } },
      accounts: [{ id:1, kind:"banco", openingBalance:opening, name:"Banco", sortOrder:1 }],
      txns: [txn(1,"2026-12-02","variable","Comida QA",anotado,1)],
    });
    const bytes=JSON.stringify(model);
    const otro=JSON.parse(bytes); // misma evidencia si el usuario pretendía un presupuesto inicial
    const scenario={...model.settings.paycheck};
    const {state,input,d}=leer(model,scenario);
    const b=leer(otro,scenario);
    const p=planPaycheck(state,input);
    assert.equal(c(input.cash),100000);
    assert.equal(c(p.nextDeposit),80000);
    assert.equal(c(p.available),100000-c(pendiente));
    assert.equal(c(d.semana.desglose.gastos),c(pendiente));
    assert.equal(c(d.semana.monto),c(p.available));
    assert.deepEqual(b.d,d,"la intención no está serializada");
    const supuestoBase=100000-c(pendiente)+c(anotado);
    assert.notEqual(supuestoBase,c(p.available),"liberar reserva automáticamente adivina una intención");
    const t=trazar(d,"semana");
    assert.match(t.filas.find(row=>row.clave==="gastos")?.label||"",/gastos por registrar/);
    assert.equal(JSON.stringify(model),bytes,"sin escrituras");
    assert.equal(JSON.stringify(otro),bytes);
  }
});

console.log(checks.join("\n"));
if (process.exitCode) console.error("verify-disponibilidad: FALLÓ");
else console.log("PASS disponible hoy, hasta el cobro y en el mes");
