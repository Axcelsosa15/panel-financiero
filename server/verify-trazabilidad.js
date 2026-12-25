/**
 * «¿De dónde sale?» de Para gastar (src/trazabilidad.js).
 *
 * Hogares inventados. Lo que fija:
 *  - Los renglones suman la cifra al centavo, y las partes de cada renglón
 *    suman el renglón: en casos a mano y en 300 hogares al azar.
 *  - Cada pago dice su fecha y lleva el enlace a su deuda, fijo o movimiento.
 *  - Las cuentas que forman el saldo son las de banco y efectivo, una a una.
 *  - Un saldo cambiado a mano en Cheque se dice como tal, con su monto.
 *  - Hoy se explica en pasos, con el redondeo al centavo a la vista.
 *  - No cambia ninguna cifra: con o sin traza, disponibilidad() da lo mismo.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { paycheckDefaults } from "../src/paycheck.js";
import { disponibilidad } from "../src/disponibilidad.js";
import { hrefDe, trazar } from "../src/trazabilidad.js";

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
  return { state, input, d: disponibilidad(state, input) };
}

/** Lo que tiene que cumplir toda traza de suma: renglones = cifra, partes = renglón. */
function cuadra(t, neto, nombre = "") {
  assert.ok(t, `${nombre}: hay traza`);
  assert.equal(t.cuadra, true, `${nombre}: los renglones suman la cifra`);
  assert.equal(t.partesCompletas, true, `${nombre}: ninguna parte sin explicar`);
  assert.equal(c(t.total), c(neto), `${nombre}: el total es la cifra de la tarjeta`);
  assert.equal(t.filas.reduce((s, row) => s + c(row.monto), 0), c(neto), `${nombre}: suma de renglones`);
  for (const row of t.filas) {
    assert.ok(row.origenLabel, `${nombre}: ${row.label} dice de dónde viene`);
    if (row.hijos.length) assert.equal(row.hijos.reduce((s, h) => s + c(h.monto), 0), c(row.monto), `${nombre}: partes de ${row.label}`);
  }
}

const checks = [];
function check(name, fn) {
  try { fn(); checks.push(`ok  ${name}`); } catch (error) { checks.push(`FAIL ${name}: ${error.stack}`); process.exitCode = 1; }
}

check("el saldo son tus cuentas de banco y efectivo, una a una, con su enlace", () => {
  const { d } = leer(hogar());
  const t = trazar(d, "semana");
  cuadra(t, d.semana.desglose.neto, "semana");
  const saldo = t.filas.find((row) => row.clave === "saldo");
  assert.deepEqual(saldo.hijos.map((h) => [h.label, h.monto, h.href]), [
    ["Banco A", 700, "#/cuentas#cuenta-1"],
    ["Banco B", 250.5, "#/cuentas#cuenta-2"],
    ["Efectivo", 49.5, "#/cuentas#cuenta-3"],
  ]);
  assert.equal(saldo.origen, "cuentas");
  // Lo escrito por ti se dice como tal, sin desglose inventado.
  for (const clave of ["gastos", "protegido"]) assert.equal(t.filas.find((row) => row.clave === clave).origen, "escrito");
});

check("cada pago con su fecha y su enlace: deuda, fijo y movimiento anotado", () => {
  const { d } = leer(hogar({
    budgetLines: [fijo(7, "Luz", 300, 3)],
    debts: [{ id: 9, name: "Tarjeta X", currentBalance: 800, minPayment: 45.25, dueDay: 4, apr: 0, sortOrder: 1 }],
    txns: [txn(11, "2026-12-03", "variable", "Gimnasio", 30, 1)],
  }));
  const t = trazar(d, "semana");
  cuadra(t, d.semana.desglose.neto, "semana");
  const pagos = t.filas.find((row) => row.clave === "compromisos").hijos;
  const por = (label) => pagos.find((h) => h.label.includes(label));
  assert.deepEqual([por("Luz").fecha, por("Luz").monto, por("Luz").href], ["2026-12-03", -300, "#/presupuesto#budget-line-7"]);
  assert.deepEqual([por("Tarjeta X").fecha, por("Tarjeta X").monto, por("Tarjeta X").href], ["2026-12-04", -45.25, "#/deudas#deuda-9"]);
  assert.deepEqual([por("Gimnasio").fecha, por("Gimnasio").href], ["2026-12-03", "#/mes/1#mov-11"]);
  assert.equal(por("Tarjeta X").nota, "Deuda");
});

check("pago parcial: solo aparece lo que falta, una vez", () => {
  const { d } = leer(hogar({ budgetLines: [fijo(1, "Luz", 300, 3)], txns: [txn(1, "2026-12-01", "fijo", "Luz", 120, 1)] }));
  const t = trazar(d, "semana");
  cuadra(t, d.semana.desglose.neto, "semana");
  const luz = t.filas.find((row) => row.clave === "compromisos").hijos.filter((h) => h.label.includes("Luz"));
  assert.deepEqual(luz.map((h) => h.monto), [-180]);
});

check("una renta después del cobro: la reserva dice el día en que el saldo baja más", () => {
  const { d } = leer(hogar({ budgetLines: [fijo(1, "Renta", 1000, 6)] }));
  const t = trazar(d, "semana");
  cuadra(t, d.semana.desglose.neto, "semana");
  const reserva = t.filas.find((row) => row.clave === "despues");
  assert.equal(reserva.monto, -650);
  assert.equal(reserva.bajo.fecha, "2026-12-06");
  assert.equal(reserva.origen, "calculado");
});

check("el mes: cobros uno a uno y el gasto semanal por cada cobro", () => {
  const { d } = leer(hogar({ budgetLines: [fijo(1, "Renta", 1000, 6)] }));
  const t = trazar(d, "mes");
  cuadra(t, d.mes.desglose.neto, "mes");
  const cobros = t.filas.find((row) => row.clave === "porCobrar").hijos;
  assert.deepEqual(cobros.map((h) => [h.fecha, h.monto]), [["2026-12-04", 500], ["2026-12-11", 500], ["2026-12-18", 500], ["2026-12-25", 500]]);
  const gastos = t.filas.find((row) => row.clave === "gastos").hijos;
  assert.deepEqual(gastos.map((h) => [h.label, h.monto]), [["Gastos hasta cobrar", -100], ["Gasto por semana × 4 cobros", -600]]);
});

check("saldo cambiado a mano en Cheque: la cifra usa el tuyo y se dice cuánto", () => {
  const { d } = leer(hogar(), { ...ESCENARIO, cash: "1100" });
  const t = trazar(d, "semana");
  cuadra(t, d.semana.desglose.neto, "semana");
  const saldo = t.filas.find((row) => row.clave === "saldo");
  assert.equal(saldo.origen, "escrito");
  assert.equal(saldo.ajuste, 100);
  assert.deepEqual(saldo.hijos.at(-1), { label: "Cambiado a mano en Cheque", monto: 100, escrito: true });
});

check("transferencia futura al ahorro: aparece con su enlace al movimiento", () => {
  const { d } = leer(hogar({
    txns: [
      txn(21, "2026-12-03", "transferencia", "Mover", 200, 1, { transferGroupId: "g1", transferLeg: "out" }),
      txn(22, "2026-12-03", "transferencia", "Mover", 200, 4, { transferGroupId: "g1", transferLeg: "in" }),
    ],
  }));
  const t = trazar(d, "semana");
  cuadra(t, d.semana.desglose.neto, "semana");
  const mov = t.filas.find((row) => row.clave === "compromisos").hijos;
  assert.equal(mov.length, 1);
  assert.equal(mov[0].nota, "Transferencia");
  assert.equal(mov[0].href, "#/mes/1#mov-21");
});

check("hoy en pasos: la semana, lo gastado vuelve, entre los días, sin perder centavos", () => {
  const { d } = leer(hogar({ txns: [txn(1, "2026-12-02", "variable", "Café", 4.75, 1)] }), { ...ESCENARIO, essentials: "100.01" });
  const t = trazar(d, "hoy");
  assert.equal(t.cuadra, true);
  assert.equal(c(t.total), c(d.hoy.monto));
  assert.deepEqual(t.pasos.map((p) => p.label), [
    "Para gastar esta semana", "Más lo que ya gastaste hoy", "Repartido entre 2 días hasta el cobro", "Menos lo que ya gastaste hoy",
  ]);
  const menos = t.pasos.at(-1);
  assert.deepEqual(menos.hijos.map((h) => [h.label, h.monto, h.href]), [["Café", -4.75, "#/mes/1#mov-1"]]);
  // El café ya bajó el saldo: 845.24 de semana + 4.75 = 849.99 entre 2 días.
  // 424.99 por día y el centavo que sobra se queda en la semana, dicho.
  assert.equal(t.pasos[0].monto, 845.24);
  assert.equal(t.pasos[2].monto, 424.99);
  assert.match(t.pasos[2].nota, /sobra 1 centavo/);
  assert.equal(t.total, 420.24);
});

check("periodo sin cifra: no hay traza, no una de ceros", () => {
  const { d } = leer(hogar({ accounts: [] }));
  assert.equal(trazar(d, "semana"), null);
  assert.equal(trazar(d, "hoy"), null);
  assert.equal(trazar(leer(hogar(), { ...ESCENARIO, net: "" }).d, "mes"), null);
});

check("enlaces: solo a lo que existe", () => {
  assert.equal(hrefDe(null), null);
  assert.equal(hrefDe({ tipo: "movimiento", id: 3 }), null, "sin mes no hay a dónde ir");
  assert.equal(hrefDe({ tipo: "transferencia", id: "g" }), "#/cuentas#transferencia");
});

check("300 hogares al azar: todo cuadra al centavo, semana, mes y hoy", () => {
  let seed = 20261225;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const cent = (max) => Math.round(rnd() * max * 100) / 100;
  let vistos = 0;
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
    const { d } = leer(hogar({ budgetLines: lines, debts, txns }), escenario, hoy);
    if (d.semana.monto == null) continue;
    vistos += 1;
    cuadra(trazar(d, "semana"), d.semana.desglose.neto, `hogar ${i} semana`);
    if (d.mes.monto != null) cuadra(trazar(d, "mes"), d.mes.desglose.neto, `hogar ${i} mes`);
    const h = trazar(d, "hoy");
    assert.equal(h.cuadra, true, `hogar ${i} hoy`);
    assert.equal(c(h.total), c(d.hoy.monto), `hogar ${i} hoy = tarjeta`);
    for (const row of trazar(d, "semana").filas.find((r) => r.clave === "compromisos").hijos) {
      assert.ok(row.fecha && row.href, `hogar ${i}: ${row.label} con fecha y enlace`);
    }
  }
  assert.ok(vistos > 200, `muestra útil: ${vistos}`);
});

console.log(checks.join("\n"));
if (process.exitCode) console.error("verify-trazabilidad: FALLÓ");
else console.log("PASS de dónde sale cada cifra de Para gastar");
