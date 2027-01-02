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
import { hrefDe, trazar, trazarSeguro } from "../src/trazabilidad.js";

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
  assert.equal(t.coincideConTarjeta, true, `${nombre}: la hoja dice lo mismo que la tarjeta`);
  assert.equal(t.ilegible, false, `${nombre}: todo se puede leer`);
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
  // El punto más bajo con lo comprometido, menos lo protegido, es la cifra de la semana.
  assert.equal(c(reserva.bajo.saldo) - c(reserva.bajo.protegido), c(d.semana.desglose.neto));
  assert.equal(reserva.origen, "calculado");
});

check("el mes: cobros uno a uno y el gasto semanal por cada cobro", () => {
  const { d } = leer(hogar({ budgetLines: [fijo(1, "Renta", 1000, 6)] }));
  const t = trazar(d, "mes");
  cuadra(t, d.mes.desglose.neto, "mes");
  const cobros = t.filas.find((row) => row.clave === "porCobrar").hijos;
  assert.deepEqual(cobros.map((h) => [h.fecha, h.monto]), [["2026-12-04", 500], ["2026-12-11", 500], ["2026-12-18", 500], ["2026-12-25", 500]]);
  const gastos = t.filas.find((row) => row.clave === "gastos").hijos;
  assert.deepEqual(gastos.map((h) => [h.label, h.monto]), [["Gastos por registrar", -100], ["Gasto por semana × 4 cobros", -600]]);
});

check("saldo cambiado a mano en Cheque: la cifra usa el tuyo y se dice cuánto", () => {
  const { d } = leer(hogar(), { ...ESCENARIO, cash: "1100" });
  const t = trazar(d, "semana");
  cuadra(t, d.semana.desglose.neto, "semana");
  const saldo = t.filas.find((row) => row.clave === "saldo");
  assert.equal(saldo.origen, "escrito");
  assert.equal(saldo.ajuste, 100);
  assert.deepEqual(saldo.hijos.at(-1), { label: "Cambiado a mano en Cheque", cents: 10000, monto: 100, escrito: true });
});

check("transferencia futura al ahorro: aparece con su enlace al movimiento", () => {
  const { d } = leer(hogar({
    txns: [
      txn(21, "2026-12-03", "transferencia", "Mover", 200, 1, { transferGroupId: 1, transferLeg: "out" }),
      txn(22, "2026-12-03", "transferencia", "Mover", 200, 4, { transferGroupId: 1, transferLeg: "in" }),
    ],
  }));
  const t = trazar(d, "semana");
  cuadra(t, d.semana.desglose.neto, "semana");
  const mov = t.filas.find((row) => row.clave === "compromisos").hijos;
  assert.equal(mov.length, 1);
  assert.equal(mov[0].nota, "Transferencia");
  assert.equal(mov[0].href, "#/mes/1#mov-21");
});

check("transferencia futura sin evidencia: reserva la salida y explica su origen", () => {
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
  assert.equal(mov[0].nota, "Transferencia por revisar");
  assert.equal(mov[0].cents, -20000);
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

check("un gasto de hoy que no se lee no deja Hoy sin cifra: no cuenta y se marca", () => {
  const malo = { ...txn(2, "2026-12-02", "variable", "Raro", 1, 1), amount: "abc" };
  const { d } = leer(hogar({ txns: [txn(1, "2026-12-02", "variable", "Café", 4.75, 1), malo] }), { ...ESCENARIO, essentials: "100.01" });
  // Igual que sin el gasto raro: el saldo tampoco lo cuenta.
  const { d: limpio } = leer(hogar({ txns: [txn(1, "2026-12-02", "variable", "Café", 4.75, 1)] }), { ...ESCENARIO, essentials: "100.01" });
  assert.equal(c(d.hoy.monto), c(limpio.hoy.monto), "Hoy tiene cifra y es la misma que sin el gasto raro");
  const t = trazar(d, "hoy");
  assert.equal(t.cuadra, true, "la cuenta cuadra con lo que se lee");
  assert.equal(t.partesCompletas, false, "pero falta una parte");
  assert.equal(t.ilegible, true);
  assert.equal(c(t.total), c(d.hoy.monto));
  const paso = t.pasos.find((p) => p.label === "Un gasto de hoy no cuenta");
  assert.ok(paso, "la hoja dice cuál no cuenta");
  assert.deepEqual(paso.hijos.map((h) => [h.label, h.monto, h.href]), [["Raro", null, "#/mes/1#mov-2"]]);
  assert.deepEqual(t.pasos.find((p) => p.label === "Menos lo que ya gastaste hoy").hijos.map((h) => h.label), ["Café"]);
  sinNaN(t, "gasto ilegible");
});

check("hoy dice cuánto tendrás mañana si hoy no gastas más", () => {
  // Miércoles 2 con cobro el viernes 4: quedan 2 días; mañana es el último y toma toda la semana.
  const { d } = leer(hogar({ txns: [txn(1, "2026-12-02", "variable", "Café", 4.75, 1)] }), { ...ESCENARIO, essentials: "100.01" });
  const t = trazar(d, "hoy");
  assert.equal(t.manana, 845.24);
  // Y es lo que de verdad dirá la tarjeta mañana, con los mismos datos.
  const { d: d2 } = leer(hogar({ txns: [txn(1, "2026-12-02", "variable", "Café", 4.75, 1)] }), { ...ESCENARIO, essentials: "100.01" }, new Date(2026, 11, 3));
  assert.equal(c(d2.hoy.monto), c(t.manana), "mañana coincide con la tarjeta de mañana");
  // El último día antes del cobro no hay mañana que contar.
  const { d: ultimo } = leer(hogar(), ESCENARIO, new Date(2026, 11, 3));
  assert.equal(trazar(ultimo, "hoy").manana, null);
  // Semana en cero o en contra: tampoco.
  const { d: corta } = leer(hogar({ accounts: [{ id: 1, kind: "banco", openingBalance: 10, name: "Banco", sortOrder: 1 }] }), { net: "500", essentials: "100", weekly: "0", floor: "0" });
  assert.equal(trazar(corta, "hoy").manana, null);
});

check("cuadrar no hace firme una cifra provisional: la hoja dice por qué lo es", () => {
  const sinMonto = { id: 9, group: "fijo", name: "Gimnasio", monthlyAmount: null, dueDay: 3, week: null, sortOrder: 9 };
  const base = hogar();
  const { d } = leer({ ...base, budgetLines: [...(base.budgetLines || []), sinMonto] });
  assert.equal(d.provisional, true);
  assert.ok(d.motivos.includes("Gimnasio: falta su monto o su fecha; no se reserva"), d.motivos.join(" | "));
  for (const periodo of ["hoy", "semana", "mes"]) {
    const t = trazar(d, periodo);
    if (!t) continue;
    assert.ok(t.provisional.includes("Gimnasio: falta su monto o su fecha; no se reserva"), `${periodo}: la hoja lo repite`);
  }
  // Sin motivos, nada que repetir.
  const limpio = leer(hogar()).d;
  if (!limpio.motivos.length) assert.deepEqual(trazar(limpio, "semana").provisional, []);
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

/** Ningún número de la traza es NaN ni infinito: lo que no se lee es null, dicho. */
function sinNaN(t, nombre) {
  const malos = [];
  const mirar = (row, donde) => {
    for (const key of ["monto", "total", "cents"]) if (key in row && row[key] != null && !Number.isFinite(row[key])) malos.push(`${donde}.${key}`);
    for (const h of row.hijos || []) mirar(h, `${donde}>${h.label}`);
  };
  mirar(t, "total");
  for (const row of t.filas || t.pasos || []) mirar(row, row.label);
  assert.deepEqual(malos, [], `${nombre}: sin NaN`);
}

check("datos rotos: nunca se cae y no cuadra a la vista, sin NaN", () => {
  const { d } = leer(hogar({ budgetLines: [fijo(7, "Luz", 300, 3)] }));
  const copia = () => structuredClone(d);
  const casos = {
    "saldo no numérico": (x) => { x.semana.desglose.saldo = "abc"; },
    "cuenta con monto NaN": (x) => { x.semana.fuentes.cuentas[0].monto = NaN; },
    "cuentas no es lista": (x) => { x.semana.fuentes.cuentas = { roto: true }; },
    "salida sin monto": (x) => { x.semana.fuentes.salidas[0].monto = undefined; },
    "salida nula": (x) => { x.semana.fuentes.salidas.push(null); },
    "fuentes vacías": (x) => { x.semana.fuentes = {}; },
    "compromisos infinitos": (x) => { x.semana.desglose.compromisos = Infinity; },
    "fecha imposible": (x) => { x.semana.fuentes.salidas[0].fecha = "mañana"; },
    "neto distinto de la tarjeta": (x) => { x.semana.monto += 1; },
  };
  for (const [nombre, romper] of Object.entries(casos)) {
    const x = copia();
    romper(x);
    const t = trazar(x, "semana");
    assert.ok(t, `${nombre}: hay hoja`);
    sinNaN(t, nombre);
    if (nombre === "fecha imposible") {
      assert.equal(t.cuadra, true, "una fecha rara no cambia la suma");
      assert.equal(t.filas.find((r) => r.clave === "compromisos").hijos[0].fecha, null, "y no se enseña");
      continue;
    }
    assert.equal(t.cuadra, false, `${nombre}: no cuadra`);
  }
  // Hoy roto: tampoco se cae.
  const h = copia();
  h.hoy.desglose.dias = 0;
  const th = trazar(h, "hoy");
  assert.equal(th.cuadra, false);
  assert.equal(th.ilegible, true);
  sinNaN(th, "hoy sin días");
  // Basura entera: null, nunca una excepción.
  for (const basura of [null, undefined, 3, "x", [], { semana: null }, { semana: { monto: 5 } }, { hoy: { monto: 1, desglose: {} } }]) {
    for (const periodo of ["hoy", "semana", "mes", "otro"]) assert.doesNotThrow(() => trazar(basura, periodo));
  }
  // Y si algo lanzara igual, la versión segura avisa y devuelve null.
  const avisos = [];
  const trampa = { get semana() { throw new Error("roto"); } };
  assert.equal(trazarSeguro(trampa, "semana", (e) => avisos.push(e.message)), null);
  assert.deepEqual(avisos, ["roto"]);
});

check("casos límite de fechas: último día del mes, cobro mañana y cobro el mes que viene", () => {
  for (const [hoy, payday] of [[new Date(2026, 11, 31), "2027-01-01"], [new Date(2026, 11, 30), "2027-01-01"], [new Date(2026, 11, 28), "2027-01-04"]]) {
    const { d } = leer(hogar({ budgetLines: [fijo(1, "Renta", 600, 1), fijo(2, "Luz", 90, 31)] }), { ...ESCENARIO, payday }, hoy);
    const nombre = d.today;
    cuadra(trazar(d, "semana"), d.semana.desglose.neto, `${nombre} semana`);
    if (d.mes.monto != null) cuadra(trazar(d, "mes"), d.mes.desglose.neto, `${nombre} mes`);
    const th = trazar(d, "hoy");
    assert.equal(th.cuadra, true, `${nombre} hoy`);
    assert.equal(c(th.total), c(d.hoy.monto));
  }
});

check("sobregiro, deuda atrasada, fijo sin id y pago con nombre raro: cuadra igual", () => {
  const { d } = leer(hogar({
    accounts: [
      { id: 1, kind: "banco", openingBalance: -120.37, name: "", sortOrder: 1 },
      { id: 3, kind: "efectivo", openingBalance: 15, name: "Efectivo", sortOrder: 2 },
    ],
    budgetLines: [{ group: "fijo", name: "  Seguro  ", monthlyAmount: 33.33, dueDay: 3, sortOrder: 1 }],
    debts: [{ id: 2, name: "Préstamo", currentBalance: 500, minPayment: 40, dueDay: 25, apr: 0, sortOrder: 1 }],
    txns: [txn(1, "2026-12-03", "variable", "", 9.99, 3)],
  }));
  const t = trazar(d, "semana");
  cuadra(t, d.semana.desglose.neto, "semana");
  const saldo = t.filas.find((r) => r.clave === "saldo");
  assert.equal(saldo.hijos[0].label, "Cuenta sin nombre");
  assert.equal(saldo.hijos[0].monto, -120.37, "un sobregiro resta, no se esconde");
  for (const h of t.filas.find((r) => r.clave === "compromisos").hijos) assert.ok(h.label.trim(), "todo pago tiene nombre");
  if (d.mes.monto != null) cuadra(trazar(d, "mes"), d.mes.desglose.neto, "mes");
});

check("la traza no cambia ninguna cifra: mismo resultado que sin mirar, y no toca el estado", () => {
  const { state, input } = leer(hogar({ budgetLines: [fijo(1, "Renta", 1000, 6)] }));
  const antes = JSON.stringify(state);
  const d1 = disponibilidad(state, input);
  for (const periodo of ["hoy", "semana", "mes"]) trazar(d1, periodo);
  const d2 = disponibilidad(state, input);
  assert.equal(JSON.stringify(d2), JSON.stringify(d1), "mirar no cambia nada");
  assert.equal(JSON.stringify(state), antes, "ni el estado");
});

check("pago anotado para después de su vencimiento: dice cuándo se reserva y cuándo es", () => {
  const { d } = leer(hogar({ budgetLines: [fijo(1, "Luz", 300, 3)], txns: [txn(5, "2026-12-04", "fijo", "Luz", 300, 1)] }));
  const t = trazar(d, "semana");
  cuadra(t, d.semana.desglose.neto, "semana");
  const luz = t.filas.find((r) => r.clave === "compromisos").hijos.filter((h) => /Luz/.test(h.label));
  assert.equal(luz.length, 1);
  assert.deepEqual([luz[0].fecha, luz[0].fechaOrigen, luz[0].fechaOrigenLabel, luz[0].href], ["2026-12-03", "2026-12-04", "Anotado para el", "#/mes/1#mov-5"]);
});

check("fijo vencido: se reserva hoy y dice cuándo vencía", () => {
  const { d } = leer(hogar({ budgetLines: [fijo(1, "Agua", 40, 1)] }));
  const agua = trazar(d, "semana").filas.find((r) => r.clave === "compromisos").hijos.find((h) => /Agua/.test(h.label));
  assert.deepEqual([agua.fecha, agua.fechaOrigen, agua.fechaOrigenLabel, agua.nota], ["2026-12-02", "2026-12-01", "Vencía el", "Gasto fijo vencido"]);
});

check("gastaste más que tu parte de hoy: el paso a cero se ve", () => {
  const { d } = leer(hogar({
    accounts: [{ id: 1, kind: "banco", openingBalance: 100, name: "Banco", sortOrder: 1 }],
    txns: [txn(1, "2026-12-02", "variable", "Cena", 80, 1)],
  }), { net: "500", essentials: "0", weekly: "0", floor: "0" });
  const t = trazar(d, "hoy");
  assert.equal(t.cuadra, true);
  assert.equal(t.total, 0);
  assert.equal(t.pasos.at(-1).label, "Ya pasaste tu parte de hoy");
  assert.equal(t.pasos.at(-2).monto, -80);
  assert.equal(t.pasos[2].monto, 50, "(20 + 80) entre 2 días");
});

check("300 hogares al azar: todo cuadra al centavo, semana, mes y hoy", () => {
  let seed = 20261225;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const cent = (max) => Math.round(rnd() * max * 100) / 100;
  let vistos = 0;
  let comparados = 0;
  let iguales = 0;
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
    // Algunos hogares con datos a medias: sin monto, sin fecha, sin cuenta, negativos.
    if (rnd() < 0.3) txns.push(txn(90, iso(Math.floor(rnd() * 10)), "variable", "Raro", rnd() < 0.5 ? null : -cent(50), rnd() < 0.5 ? null : 1));
    if (rnd() < 0.2) txns.push(txn(91, null, "variable", "Sin fecha", cent(40), 2));
    const model = hogar({ budgetLines: lines, debts, txns });
    const { d } = leer(model, escenario, hoy);
    for (const periodo of ["hoy", "semana", "mes"]) { const t = trazar(d, periodo); if (t) sinNaN(t, `hogar ${i} ${periodo}`); }
    if (d.semana.monto == null) continue;
    vistos += 1;
    cuadra(trazar(d, "semana"), d.semana.desglose.neto, `hogar ${i} semana`);
    if (d.mes.monto != null) cuadra(trazar(d, "mes"), d.mes.desglose.neto, `hogar ${i} mes`);
    for (const periodo of ["hoy", "semana", "mes"]) {
      const t = trazar(d, periodo);
      if (t) assert.deepEqual(t.provisional, d.motivos.slice(0, 4), `hogar ${i} ${periodo}: la hoja dice los mismos motivos que la tarjeta`);
    }
    const h = trazar(d, "hoy");
    assert.equal(h.cuadra, true, `hogar ${i} hoy`);
    assert.equal(c(h.total), c(d.hoy.monto), `hogar ${i} hoy = tarjeta`);
    if (h.manana != null) {
      // Repartido entre los días que quedan, sin pasarse de la semana y sin perder más de un centavo por día.
      const dias = d.hoy.desglose.dias - 1;
      const semana = c(d.hoy.desglose.semana);
      assert.ok(c(h.manana) * dias <= semana && semana - c(h.manana) * dias < dias, `hogar ${i}: mañana reparte la semana`);
      const manana = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 1);
      const { d: d2 } = leer(model, escenario, manana);
      if (d2.hoy.monto != null && d2.hoy.desglose.dias === d.hoy.desglose.dias - 1) {
        comparados += 1;
        if (c(d2.hoy.monto) === c(h.manana)) iguales += 1;
      }
    }
    for (const row of trazar(d, "semana").filas.find((r) => r.clave === "compromisos").hijos) {
      assert.ok(row.fecha && row.href, `hogar ${i}: ${row.label} con fecha y enlace`);
    }
  }
  assert.ok(vistos > 200, `muestra útil: ${vistos}`);
  // «Mañana» no es una estimación suelta: con los mismos datos es la tarjeta de mañana.
  assert.ok(comparados > 50, `muestra de mañanas: ${comparados}`);
  assert.equal(iguales, comparados, "mañana = la tarjeta de mañana en todos los hogares");
});

console.log(checks.join("\n"));
if (process.exitCode) console.error("verify-trazabilidad: FALLÓ");
else console.log("PASS de dónde sale cada cifra de Para gastar");
