/**
 * Topes por categoría de día, semana y mes (server/topesSettings.js,
 * src/simple/topes.js) y sus widgets en Hoy.
 *
 * Lo que fija este archivo:
 *  - Mes = el límite de la categoría en Presupuesto; día y semana, los topes guardados.
 *  - El día es el día del panel; la semana va de lunes a domingo y cruza de mes.
 *  - Solo cuenta fijo/variable con el nombre de la categoría (sin importar mayúsculas),
 *    en la sección del tope, sin transferencias.
 *  - Guardar topes no toca nada más; una fila sin día ni semana se quita.
 *  - Ida y vuelta: Pages (clientStore), importación JSON y SQLite, con base vieja.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readFileSync } from "node:fs";
import { leerTopes, normalizeTopes, renameTopes } from "./topesSettings.js";
import { normalizeImportModel } from "./importModel.js";
import { loadModel, openDb, replaceModel } from "./db.js";
import { cuentaDeCategoria, nivelBarra, presupuestoPorCuenta, semanaDe, textoQueda, topesConCambios, topesDe, topesHoy, totalDe } from "../src/simple/topes.js";
import { HOY_WIDGETS } from "../src/simple/hoyWidgets.js";
import { categoryBars } from "../src/simple/simpleModel.js";
import * as topesModel from "../src/simple/topes.js";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";

// The visible scope must use the same selected book month as monthly caps;
// the civil week/day still follows today (including the year boundary).
assert.deepEqual(topesModel.rangoTope("mes","2027-01-01",{year:2026,month:12}),{desde:"2026-12-01",hasta:"2026-12-31"});
assert.deepEqual(topesModel.rangoTope("mes","2026-03-01",{year:2024,month:2}),{desde:"2024-02-01",hasta:"2024-02-29"});
assert.deepEqual(topesModel.rangoTope("mes","2026-03-01",{year:1900,month:2}),{desde:"1900-02-01",hasta:"1900-02-28"});
assert.deepEqual(topesModel.rangoTope("mes",null,{year:0,month:2}),{desde:"0000-02-01",hasta:"0000-02-29"});
assert.deepEqual(topesModel.rangoTope("semana","2026-12-31"),{desde:"2026-12-28",hasta:"2027-01-03"});
assert.deepEqual(topesModel.rangoTope("dia","2026-12-31"),{desde:"2026-12-31",hasta:"2026-12-31"});
for(const month of [null,{year:2026,month:13},{year:2026,month:"12"},{year:10000,month:1}])assert.equal(topesModel.rangoTope("mes","2026-12-31",month),null);
assert.equal(topesModel.rangoTope("dia","2026-12-32"),null);
assert.equal(topesModel.textoRangoTope(topesModel.rangoTope("mes",null,{year:2026,month:12})),"1–31 dic 2026");
assert.equal(topesModel.textoRangoTope(topesModel.rangoTope("semana","2026-12-31")),"28 dic 2026 – 3 ene 2027");
assert.equal(topesModel.textoRangoTope(topesModel.rangoTope("dia","2026-12-31")),"31 dic 2026");
assert.equal(topesModel.textoRangoTope(null),"Periodo por confirmar");

const checks = [];
function ok(name) {
  checks.push(`ok  ${name}`);
}
const fail = (message) => {
  throw new Error(message);
};

// --- 1. Guardado -----------------------------------------------------------------

assert.equal(normalizeTopes(null, fail), null);
assert.equal(normalizeTopes([], fail), null);
assert.deepEqual(
  normalizeTopes([{ categoria: "  Comida ", seccion: "variable", dia: "20", semana: 100.456 }], fail),
  [{ categoria: "Comida", seccion: "variable", dia: 20, semana: 100.46, cuentaId: null }],
);
assert.deepEqual(normalizeTopes([{ categoria: "Gas", dia: "", semana: null }], fail), null, "sin topes no se guarda");
assert.equal(normalizeTopes([{ categoria: "Gas", seccion: "otra", dia: 5 }], fail)[0].seccion, "variable");
assert.throws(() => normalizeTopes([{ categoria: "Comida", dia: -1 }], fail), /0 o más/);
assert.throws(() => normalizeTopes([{ categoria: "Comida", dia: "abc" }], fail), /0 o más/);
assert.throws(() => normalizeTopes([{ categoria: "Comida", semana: 200000000 }], fail), /100,000,000/);
assert.throws(() => normalizeTopes([{ categoria: "", dia: 1 }], fail), /categoría/);
assert.throws(() => normalizeTopes([{ categoria: "Comida", dia: 1 }, { categoria: "comida", semana: 2 }], fail), /dos topes/);
assert.throws(() => normalizeTopes({ categoria: "Comida" }, fail), /no son válidos/);
assert.equal(leerTopes([{ categoria: "x", dia: -5 }]), null, "lo roto se lee como vacío");
ok("normalizeTopes valida, redondea y suelta filas vacías");

// --- 2. Cálculo --------------------------------------------------------------------

assert.deepEqual(semanaDe("2026-12-18"), { desde: "2026-12-14", hasta: "2026-12-20" }, "viernes");
assert.deepEqual(semanaDe("2026-12-14"), { desde: "2026-12-14", hasta: "2026-12-20" }, "lunes");
assert.deepEqual(semanaDe("2026-12-20"), { desde: "2026-12-14", hasta: "2026-12-20" }, "domingo");
assert.deepEqual(semanaDe("2027-01-02"), { desde: "2026-12-28", hasta: "2027-01-03" }, "cruza de año");
assert.equal(semanaDe("no"), null);
ok("la semana va de lunes a domingo");

// Una fecha imposible no debe entrar en una semana que cruza de mes.
{
  const dateState = {
    today: "2026-03-01",
    settings: { topes: [{ categoria: "Comida", seccion: "variable", dia: 10, semana: 10 }] },
    budget: {},
    activeMonth: { id: 1 },
    ledger: [{ month: { id: 1, kind: "plan" }, transactions: [
      { date: "2026-02-28", name: "Comida", section: "variable", amount: 1.23 },
      { date: "2026-02-30", name: "Comida", section: "variable", amount: 9.99 },
      { date: "2026-02-28", name: "", section: "variable", amount: 1.23 },
      { date: "2026-02-30", name: "", section: "variable", amount: 9.99 },
    ] }],
  };
  assert.equal(topesHoy(dateState)[0].semana.gastado, 1.23);
  assert.equal(topesModel.topesSinCategoria(dateState).semana, 1.23);
  assert.equal(semanaDe("2026-02-30"), null);
  assert.equal(topesHoy(dateState, "2026-02-30")[0].semana, null);
  assert.equal(topesHoy(dateState, "2026-02-30")[0].dia, null);
  assert.equal(topesHoy(dateState, "2026-02-28")[0].dia.gastado, 1.23);
  assert.deepEqual(semanaDe("2028-02-29"), { desde: "2028-02-28", hasta: "2028-03-05" });
  assert.equal(semanaDe("2027-02-29"), null);
  for (const invalida of ["2026-13-01", "2026-02-28T00:00:00Z", "2026-00-10", "0000-01-01", "9999-12-31"]) {
    assert.equal(semanaDe(invalida), null, invalida);
  }
  assert.deepEqual(semanaDe("0099-03-01"), { desde: "0099-02-23", hasta: "0099-03-01" });
}
ok("M06 topes con o sin categoría: fecha civil real, incluido año bisiesto");

const txn = (id, date, name, amount, section = "variable", extra = {}) => ({ id, date, name, amount, section, ...extra });
const state = {
  today: "2027-01-02",
  settings: {
    topes: [
      { categoria: "Comida", seccion: "variable", dia: 20, semana: 100 },
      { categoria: "Gasolina", seccion: "variable", dia: null, semana: 60 },
      { categoria: "Seguro", seccion: "fijo", dia: 5, semana: null },
    ],
  },
  budget: {
    variable: { lines: [{ id: 1, name: "Comida", monthlyAmount: 400, spent: 35 }, { id: 2, name: "Ropa", monthlyAmount: 0, spent: 0 }] },
    fijo: { lines: [{ id: 3, name: "Renta", monthlyAmount: 900, spent: 950 }] },
  },
  ledger: [
    { month: { id: 12, kind: "plan" }, transactions: [
      txn(1, "2026-12-28", "Comida", 30),
      txn(2, "2026-12-31", "comida ", 15),
      txn(3, "2026-12-27", "Comida", 500, "variable"), // domingo anterior: fuera de la semana
      txn(4, "2026-12-30", "Gasolina", 40),
      txn(5, "2026-12-30", "Comida", 999, "variable", { transferGroupId: 7 }), // transferencia: no cuenta
    ] },
    { month: { id: 13, kind: "plan" }, transactions: [
      txn(6, "2027-01-02", "Comida", 25),
      txn(7, "2027-01-02", "Comida", 10, "fijo"), // otra sección
      txn(8, "2027-01-02", "Gasolina", 30),
      txn(9, "2027-01-02", "Comida", 0),
    ] },
    { month: { id: 99, kind: "historial" }, transactions: [txn(10, "2027-01-02", "Comida", 777)] },
  ],
};
const rows = topesHoy(state);
const byName = Object.fromEntries(rows.map((row) => [row.categoria, row]));
assert.deepEqual(Object.keys(byName).sort(), ["Comida", "Gasolina", "Renta", "Seguro"], "Ropa sin límite no sale");

assert.deepEqual(byName.Comida.dia, { tope: 20, gastado: 25, queda: -5, over: true, pct: 100 });
assert.deepEqual(byName.Comida.semana, { tope: 100, gastado: 70, queda: 30, over: false, pct: 70 }, "30 + 15 + 25, cruzando de mes");
assert.deepEqual(byName.Comida.mes, { tope: 400, gastado: 35, queda: 365, over: false, pct: 9 }, "el mes sale del límite de Presupuesto");
assert.equal(byName.Gasolina.dia, null);
assert.deepEqual(byName.Gasolina.semana, { tope: 60, gastado: 70, queda: -10, over: true, pct: 100 });
assert.equal(byName.Gasolina.mes, null, "sin línea en Presupuesto no hay tope de mes");
assert.deepEqual(byName.Seguro.dia, { tope: 5, gastado: 0, queda: 5, over: false, pct: 0 });
assert.equal(byName.Renta.mes.over, true);
ok("día, semana (lunes a domingo, cruzando de mes) y mes por categoría");

assert.deepEqual(topesDe(rows, "semana").map((row) => row.categoria), ["Gasolina", "Comida"], "las pasadas primero");
assert.deepEqual(totalDe(rows, "dia"), { count: 2, tope: 25, gastado: 25, queda: 0, over: false });
assert.deepEqual(totalDe(rows, "semana"), { count: 2, tope: 160, gastado: 140, queda: 20, over: false });
assert.deepEqual(totalDe([], "mes"), { count: 0, tope: 0, gastado: 0, queda: 0, over: false });
ok("topesDe ordena y totalDe suma");

for (const junk of [{}, { today: "x" }, { today: "2027-01-02", settings: { topes: "basura" }, ledger: "x" }]) {
  const list = topesHoy(junk);
  assert.ok(Array.isArray(list));
  assert.ok(!JSON.stringify(list).includes("NaN"));
}
ok("estados vacíos o con basura no lanzan ni dan NaN");

// --- 3. Cambios desde «Editar límites» -------------------------------------------

const actuales = state.settings.topes;
let next = topesConCambios(actuales, [{ categoria: "comida", seccion: "variable", dia: "25" }]);
assert.equal(next.length, 3);
assert.deepEqual(next.find((row) => row.categoria === "Comida"), { categoria: "Comida", seccion: "variable", dia: "25", semana: 100 }, "la semana se queda");
next = topesConCambios(actuales, [{ categoria: "Gasolina", seccion: "variable", semana: "" }]);
assert.ok(!next.some((row) => row.categoria === "Gasolina"), "sin día ni semana se quita");
next = topesConCambios(actuales, [{ categoria: "Ropa", seccion: "variable", dia: "10", semana: "" }]);
assert.deepEqual(next.at(-1), { categoria: "Ropa", seccion: "variable", dia: "10", semana: null });
assert.deepEqual(normalizeTopes(next, fail).at(-1), { categoria: "Ropa", seccion: "variable", dia: 10, semana: null, cuentaId: null });
ok("topesConCambios cambia solo lo tocado y quita lo vaciado");

// --- 3b. Cuenta de donde sale el dinero ------------------------------------------

assert.deepEqual(
  normalizeTopes([{ categoria: "Comida", seccion: "variable", cuentaId: "7" }], fail),
  [{ categoria: "Comida", seccion: "variable", dia: null, semana: null, cuentaId: 7 }],
  "solo cuenta, sin topes, también se guarda",
);
assert.throws(() => normalizeTopes([{ categoria: "Comida", cuentaId: -1 }], fail), /Cuenta de Comida/);
assert.throws(() => normalizeTopes([{ categoria: "Comida", cuentaId: 1.5 }], fail), /Cuenta de Comida/);
next = topesConCambios(actuales, [{ categoria: "Gasolina", seccion: "variable", semana: "", cuentaId: 3 }]);
assert.deepEqual(next.find((row) => row.categoria === "Gasolina"), { categoria: "Gasolina", seccion: "variable", dia: null, semana: null, cuentaId: 3 }, "vaciar el tope no quita la cuenta");
next = topesConCambios(next, [{ categoria: "Gasolina", seccion: "variable", cuentaId: "" }]);
assert.ok(!next.some((row) => row.categoria === "Gasolina"), "sin tope ni cuenta se quita");

const conCuentas = {
  ...state,
  budget: { ...state.budget, fijo: { lines: [{ id: 3, name: "Renta", monthlyAmount: 900, spent: 100 }] } },
  settings: { topes: [
    { categoria: "Comida", seccion: "variable", dia: null, semana: null, cuentaId: 1 },
    { categoria: "Renta", seccion: "fijo", dia: null, semana: null, cuentaId: 2 },
  ] },
  accounts: { rows: [
    { id: 1, name: "Chase", kind: "banco", openingBalance: 500, balance: 500, balanceToday: 500 },
    { id: 2, name: "Ally", kind: "banco", openingBalance: 300, balance: 300, balanceToday: 300 },
  ] },
};
assert.equal(cuentaDeCategoria(conCuentas, "variable", "comida"), 1);
assert.equal(cuentaDeCategoria(conCuentas, "variable", "Ropa"), null);
const porCuenta = presupuestoPorCuenta(conCuentas);
assert.deepEqual(porCuenta.map((row) => row.nombre), ["Ally", "Chase", "Sin cuenta"]);
assert.deepEqual(
  porCuenta.find((row) => row.nombre === "Chase"),
  { cuentaId: 1, nombre: "Chase", saldo: 500, limite: 400, gastado: 35, categorias: ["Comida"], queda: 365, alcanza: true },
);
assert.equal(porCuenta.find((row) => row.nombre === "Ally").alcanza, false, "saldo 300 no cubre lo que queda de Renta");
ok("cuenta por categoría: se guarda, agrupa el presupuesto y avisa si el saldo alcanza");
// A legacy amount is not a confirmed limit, even if it looks numeric.
{
  const st={...conCuentas,budget:{variable:{lines:[
    {id:1,name:"Comida",monthlyAmount:"80.01",spent:5.03},
    {id:4,name:"Comida",monthlyAmount:100.01,spent:0,week:1},
  ]},fijo:{lines:[]}}};
  const before=structuredClone(st);
  const line=categoryBars(st).find(b=>b.id===1);
  assert.equal(line.limit,0,"texto no cuenta como límite confirmado");
  assert.equal(line.limitProvisional,true);
  const group=presupuestoPorCuenta(st).find(b=>b.cuentaId===1);
  assert.equal(group.limite,100.01);
  assert.equal(group.queda,94.98);
  assert.equal(group.alcanza,null,"no certificar suficiencia con límite sin confirmar");
  assert.equal(group.limitProvisional,true);
  const cap=topesHoy(st).find(b=>b.categoria==="Comida");
  assert.equal(cap.mes.tope,100.01);assert.equal(cap.mes.queda,94.98);assert.equal(cap.mes.limitProvisional,true);
  assert.deepEqual(st,before);
}
{
  const st={...conCuentas,budget:{variable:{lines:[
    {id:1,name:"Comida",monthlyAmount:"80.01",spent:5.03},
    {id:4,name:"Transporte",monthlyAmount:100.01,spent:0,week:1},
  ]},fijo:{lines:[]}}};
  const rows=topesHoy(st),cap=rows.find(b=>b.categoria==="Comida");
  assert.equal(cap?.mes?.limitProvisional,true,"categoría sin límite confirmado no desaparece");
  assert.equal(cap.mes.gastado,5.03);assert.equal(cap.mes.pct,null);assert.equal(cap.mes.over,false);
  const total=totalDe(rows,"mes");assert.equal(total.tope,100.01);assert.equal(total.gastado,5.03);assert.equal(total.queda,94.98);
}
ok("límites legados: no se inventa plan ni suficiencia por cuenta");


// M05: the known balance as of today must be used, not its future forecast.
{
  const base = { id: 1, name: "Chase", kind: "banco", openingBalance: 100 };
  function grupo(account, state = conCuentas) {
    return presupuestoPorCuenta({ ...state, accounts: { rows: [account] } }).find(row => row.cuentaId === 1);
  }
  const hoy = grupo({ ...base, balance: 500, balanceToday: 364.99 });
  assert.equal(hoy.saldo, 364.99);assert.equal(hoy.alcanza, false);
  assert.equal(grupo({ ...base, balance: 500, balanceToday: 365 }).alcanza, true);
  const unknown = grupo({ ...base, balance: 500, balanceToday: null });
  assert.equal(unknown.saldo, null);assert.equal(unknown.alcanza, null);
  assert.equal(grupo({ ...base, balance: 500 }).saldo, null,"legacy projected balance isn't a confirmed current balance");
  assert.equal(grupo({ ...base, openingBalance: null, balance: 500, balanceToday: 500 }).alcanza, null);
  assert.equal(grupo({ ...base, openingBalance: 0, balance: 0, balanceToday: 0 }).saldo, 0);
  assert.equal(grupo({ ...base, balance: 0, balanceToday: 0 }).alcanza, false);
  for (const kind of ["tarjeta","otro"]) assert.equal(grupo({ ...base, kind, balance: 500, balanceToday: 500 }).saldo, null);
  assert.equal(grupo({ ...base, balanceToday: 1.005 }).saldo, null,"invalid legacy fractional cent");
  const centState = { ...conCuentas, budget: { variable: { lines: [{ id: 1, name: "Comida", monthlyAmount: 0.80, spent: 0.70 }] } } };
  const alCentavo = grupo({ ...base, balance: 0.10, balanceToday: 0.10 },centState);
  assert.equal(alCentavo.queda, 0.10);assert.equal(alCentavo.alcanza, true);
  const overspent = { ...conCuentas, budget: { variable: { lines: [{ id: 1, name: "Comida", monthlyAmount: 0.10, spent: 0.80 }] } } };
  assert.equal(grupo({ ...base, balanceToday: -.01 },overspent).alcanza,false);
}
ok("M05: saldo hoy autorizado, sin falso cero ni cobertura por tarjeta, comparación exacta");

for (const id of ["atencion", "mes", "tope-dia", "tope-semana", "tope-mes"]) {
  assert.ok(HOY_WIDGETS.some((widget) => widget.id === id), id);
}
ok("los topes son widgets de Hoy que se quitan y se ponen");

// --- 4. Ida y vuelta: Pages (clientStore) ------------------------------------------

const good = [{ categoria: "Comida", seccion: "variable", dia: 20, semana: 100, cuentaId: null }];
const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};
const { clientApi, seedToModel } = await import("../src/clientStore.js");
const guardado = await clientApi.patchSettings({ topes: good });
assert.deepEqual(guardado.settings.topes, good);
assert.deepEqual((await clientApi.state()).settings.topes, good, "los topes no sobrevivieron la recarga");
await assert.rejects(async () => clientApi.patchSettings({ topes: [{ categoria: "Comida", dia: -2 }] }), /0 o más/);
assert.deepEqual((await clientApi.state()).settings.topes, good, "un guardado malo borró lo anterior");
await clientApi.patchSettings({ strategy: "Avalancha" });
assert.deepEqual((await clientApi.state()).settings.topes, good, "guardar otro ajuste borró los topes");
const vacio = await clientApi.patchSettings({ topes: null });
assert.equal(vacio.settings.topes, undefined);
ok("Pages: guardar, recargar, rechazar basura sin perder lo anterior y vaciar");

const seed = JSON.parse(readFileSync(new URL("./seed-data.json", import.meta.url), "utf8"));
const conBasura = structuredClone(seed);
conBasura.settings = { ...(conBasura.settings || {}), topes: [{ categoria: "x", dia: "nope" }] };
assert.equal(seedToModel(conBasura).settings.topes, undefined);
const conBuenos = structuredClone(seed);
conBuenos.settings = { ...(conBuenos.settings || {}), topes: good };
assert.deepEqual(seedToModel(conBuenos).settings.topes, good);
ok("seedToModel toma topes buenos y suelta los rotos");

// --- 5. Ida y vuelta: importación y SQLite -----------------------------------------

const dbFile = path.join(os.tmpdir(), `panel-topes-verify-${process.pid}.db`);
fs.rmSync(dbFile, { force: true });
try {
  let db = openDb(dbFile);
  const exported = loadModel(db);
  assert.equal(exported.settings.topes, undefined);
  const imported = normalizeImportModel({ ...exported, settings: { ...exported.settings, topes: good } });
  assert.deepEqual(imported.settings.topes, good);
  assert.throws(() => normalizeImportModel({ ...exported, settings: { ...exported.settings, topes: [{ categoria: "a", dia: -1 }] } }), /0 o más/);
  assert.equal(normalizeImportModel({ ...exported, settings: { ...exported.settings } }).settings.topes, undefined, "un JSON viejo sin topes entra igual");
  replaceModel(db, imported);
  assert.deepEqual(loadModel(db).settings.topes, good, "SQLite no devolvió los topes");
  db.exec("UPDATE settings SET topes_json = '[{\"categoria\":\"\"}]'");
  assert.equal(loadModel(db).settings.topes, undefined, "un valor roto en la base tumbó la carga");
  db.exec("ALTER TABLE settings DROP COLUMN topes_json");
  db.close();
  db = openDb(dbFile);
  const cols = db.prepare("PRAGMA table_info(settings)").all().map((row) => row.name);
  assert.ok(cols.includes("topes_json"), "la migración local no agregó topes_json");
  db.close();
} finally {
  fs.rmSync(dbFile, { force: true });
}
const serverSrc = readFileSync(new URL("./index.js", import.meta.url), "utf8");
assert.ok(/normalizeTopes\(body\.topes/.test(serverSrc), "PATCH /api/settings no valida los topes");
ok("importación JSON y SQLite: ida y vuelta, basura rechazada y base vieja migrada");

// --- 6. Lectura de la barra en Presupuesto (igual que Hoy) ----------------------
// Antes una categoría al 92% o al 100% se veía igual de verde que una al 6% y
// el «$40 de $1,400» de Presupuesto por cuenta era lo que queda, no lo gastado.
assert.equal(nivelBarra({ limit: 500, spent: 460, pct: 92, over: false }), "apretado");
assert.equal(nivelBarra({ limit: 900, spent: 900, pct: 100, over: false }), "apretado", "justo en el límite avisa, no celebra");
assert.equal(nivelBarra({ limit: 300, spent: 330, pct: 100, over: true }), "pasado");
assert.equal(nivelBarra({ limit: 200, spent: 12.5, pct: 6, over: false }), "bien");
assert.equal(nivelBarra({ limit: 500, spent: 400, pct: 80, over: false }), "apretado", "el 80% ya aprieta, como en Hoy");
assert.equal(nivelBarra({ group: "fijo", limit: 1150, spent: 1150, pct: 100, over: false }), "bien", "la renta pagada completa no es una alarma");
assert.equal(nivelBarra({ group: "fijo", limit: 1150, spent: 1200, pct: 100, over: true }), "pasado", "un fijo que se pasa sí avisa");
assert.equal(nivelBarra({ group: "variable", limit: 180, spent: 180, pct: 100, over: false }), "apretado");
assert.equal(nivelBarra({ limit: 0, spent: 50, pct: 0, over: false }), null, "sin límite no hay nivel");
assert.equal(nivelBarra(null), null);
const fmt = (n) => `$${n}`;
assert.equal(textoQueda(40, fmt), "Quedan $40");
assert.equal(textoQueda(0, fmt), "Quedan $0");
assert.equal(textoQueda(-30, fmt), "Pasado $30", "nunca un negativo suelto");
assert.equal(textoQueda(-0.004, fmt), "Quedan $0", "el redondeo a centavos manda");
ok("nivelBarra y textoQueda leen igual en Hoy, categoría y cuenta");

// --- Arreglos de la revisión (PR #175) ------------------------------------------------

// 1. Varias líneas de la misma categoría (mes y semanas sueltas) suman su tope del mes.
{
  const st = {
    today: "2026-12-18",
    budget: { variable: { lines: [
      { id: 1, name: "Comida", monthlyAmount: 100, spent: 20, week: 1 },
      { id: 2, name: "Comida", monthlyAmount: 100, spent: 30, week: 2 },
    ] } },
    ledger: [],
  };
  const comida = topesHoy(st).find((row) => row.categoria === "Comida");
  assert.equal(comida.mes.tope, 200, "el tope del mes suma las dos líneas");
  assert.equal(comida.mes.gastado, 50, "lo gastado del mes suma las dos líneas");
  assert.equal(topesHoy(st).filter((row) => row.categoria === "Comida").length, 1);
}
{
  // assignToBudget asigna el gasto de $20 SOLO a la semana 1, no también al mes.
  // El guard original contra contar dos veces sigue exigiendo $20.
  const st = {
    today: "2026-12-18",
    budget: { variable: { lines: [
      { id: 1, name: "Comida", monthlyAmount: 100, spent: 0, week: null },
      { id: 2, name: "Comida", monthlyAmount: 50, spent: 20, week: 1 },
    ] } },
    ledger: [],
  };
  const comida = topesHoy(st).find((row) => row.categoria === "Comida");
  assert.equal(comida.mes.tope, 150);
  assert.equal(comida.mes.gastado, 20, "el gasto de la semana no se cuenta dos veces");
}
ok("una categoría con varias líneas suma su tope del mes");

// L2-22: test with the real computation rather than a fabricated overlapping
// monthly/weekly state. Two genuinely disjoint allocations must sum exactly in
// the aggregate cap and account rollup, but not be two editable monthly bars.
{
  const today = new Date(2026, 11, 20);
  const model = seedToModel(initialData(today));
  const month = model.months[0];
  model.accounts = [{ id: 1, kind: "banco", name: "Banco QA", openingBalance: 500, sortOrder: 1 }];
  model.settings.topes = [{ categoria: "Comida", seccion: "variable", dia: null, semana: null, cuentaId: 1 }];
  model.budgetLines = [
    { id: 1, group: "variable", name: "Comida", monthlyAmount: 10.01, week: null, sortOrder: 1 },
    { id: 2, group: "variable", name: "Comida", monthlyAmount: 5.02, week: 2, sortOrder: 2 },
    { id: 3, group: "fijo", name: "Gas", monthlyAmount: 7.03, week: 3, sortOrder: 3 },
  ];
  model.txns = [
    { id: 1, monthId: month.id, week: 1, section: "variable", name: "Comida", amount: 12.04, date: "2026-12-01", accountId: 1, sortOrder: 1 },
    { id: 2, monthId: month.id, week: 2, section: "variable", name: "Comida", amount: 6.05, date: "2026-12-08", accountId: 1, sortOrder: 2 },
    { id: 3, monthId: month.id, week: 3, section: "fijo", name: "Gas", amount: 8.06, date: "2026-12-15", accountId: 1, sortOrder: 3 },
  ];
  const computed = { ...compute(model, today), settings: model.settings };
  const original = structuredClone(computed);
  assert.deepEqual(computed.budget.variable.lines.map(l => [l.id,l.spent]), [[1,12.04],[2,6.05]]);
  assert.deepEqual(categoryBars(computed).map(b => b.id), [1], "solo la fila mensual se puede editar");
  assert.equal(categoryBars(computed).filter(b => b.over).length, 1, "Hoy no repite Comida ni presenta Gas semanal como mensual");
  const weekly = categoryBars(computed, "weekly");
  assert.deepEqual(weekly.map(b => [b.id,b.week]).sort((a,b)=>a[0]-b[0]), [[2,2],[3,3]], "aviso de líneas semanales identificables");
  assert.equal(categoryBars(computed, "all").length, 3, "la agrupación puede leer todas las asignaciones");
  const caps = topesHoy(computed);
  const comida = caps.find(r => r.categoria === "Comida");
  assert.deepEqual(comida.mes, { tope:15.03, gastado:18.09, queda:-3.06, over:true, pct:100 });
  assert.equal(caps.filter(r => r.categoria === "Comida").length,1);
  const account = presupuestoPorCuenta(computed).find(r => r.cuentaId===1);
  assert.equal(account.limite,15.03);
  assert.equal(account.gastado,18.09);
  assert.deepEqual(account.categorias,["Comida"],"una categoría se nombra una sola vez");
  const gas = presupuestoPorCuenta(computed).find(r => r.cuentaId==null);
  assert.equal(gas.limite,7.03);assert.equal(gas.gastado,8.06);
  assert.equal(computed.budgetSpent,26.15);
  assert.equal(computed.budgetTotal,22.06);
  assert.deepEqual(computed,original,"no se modifica estado ni asignación semanal");
}
ok("L2-22: barras mensuales separadas; asignaciones semanales siguen en tope y cuenta, sin pérdidas ni duplicados");

// L2-4: un gasto sin nombre no se atribuye a ningún tope. El importe adicional
// se ve aparte y desaparece cuando se asigna una categoría; el total general no cambia.
{
  assert.equal(typeof topesModel.topesSinCategoria,"function","los topes deben ofrecer gastos sin categoría aparte");
  const today = new Date(2026, 11, 20);
  const model = seedToModel(initialData(today));
  const month = model.months[0];
  model.settings.topes = [{ categoria: "Comida", seccion: "variable", dia: 40, semana: 60, cuentaId: null }];
  model.budgetLines = [{ id: 1, group: "variable", name: "Comida", monthlyAmount: 100, week: null, sortOrder: 1 }];
  model.txns = [{ id: 1, monthId: month.id, week: 3, section: "variable", name: null, amount: 20, date: "2026-12-20", sortOrder: 1 }];
  const st = () => ({ ...compute(model, today), settings: model.settings });
  const before = st(), original = structuredClone(before), capsBefore = topesHoy(before);
  assert.deepEqual(topesModel.topesSinCategoria(before),{dia:20,semana:20,mes:20});
  assert.equal(before.budgetUnplanned.total,20);
  assert.equal(capsBefore.find(r=>r.categoria==="Comida").dia.queda,40);
  for(const periodo of ["dia","semana","mes"]) assert.equal(totalDe(capsBefore,periodo).gastado,0);
  assert.deepEqual(before,original,"el cálculo aparte no muta los movimientos ni los topes");

  model.txns[0].name="Comida";
  const after=st(), capsAfter=topesHoy(after);
  assert.deepEqual(topesModel.topesSinCategoria(after),{dia:0,semana:0,mes:0});
  assert.equal(after.budgetUnplanned.total,0);
  assert.equal(after.budgetSpent,before.budgetSpent);
  assert.equal(after.budgetTotal,before.budgetTotal);
  for(const periodo of ["dia","semana","mes"]){
    assert.equal(totalDe(capsAfter,periodo).gastado,20);
    assert.equal(totalDe(capsBefore,periodo).queda-totalDe(capsAfter,periodo).queda,20);
  }
}
ok("L2-4: $20 sin categoría se informa aparte, al asignarla el tope baja $20");

// La semana cruza el año; el mes es el activo del presupuesto, incluso para
// un gasto registrado sin fecha. Día/semana no inventan fechas.
{
  const st = { today:"2027-01-02",activeMonth:{id:2},ledger:[
    {month:{id:1,kind:"plan"},transactions:[
      txn(1,"2026-12-28",null,1.01),
      txn(2,"2026-12-27",null,2.02),
      txn(3,"2026-12-31","Comida",88),
    ]},
    {month:{id:2,kind:"plan"},transactions:[
      txn(4,"2027-01-02",null,20),
      txn(5,"2027-01-03","",0.01,"fijo"),
      txn(6,"2027-01-04","  ",4.02),
      txn(7,null,null,3.33),
      txn(8,"2027-01-00",null,7.77),
      txn(9,"2027-01-02",null,99,"ahorro"),
      txn(10,"2027-01-02",null,99,"variable",{transferGroupId:55}),
      txn(11,"2027-01-02",null,99,"fijo",{transferLeg:"out"}),
      txn(12,"2027-01-02","Sin tope",99),
      txn(13,"2027-01-02",null,0),
      txn(14,"2027-01-02",null,null),
    ]},
    {month:{id:3,kind:"history"},transactions:[txn(15,"2027-01-02",null,999)]},
  ]};
  const snapshot=structuredClone(st);
  assert.deepEqual(topesModel.topesSinCategoria(st),{dia:20,semana:21.02,mes:35.13});
  assert.deepEqual(st,snapshot);
  assert.deepEqual(topesModel.topesSinCategoria({...st,activeMonth:{id:1}}),{dia:20,semana:21.02,mes:3.03});
  assert.deepEqual(topesModel.topesSinCategoria({...st,activeMonth:null}),{dia:20,semana:21.02,mes:0});
  assert.deepEqual(topesModel.topesSinCategoria({today:"2027-02-30",ledger:"x"}),{dia:0,semana:0,mes:0});
}
ok("L2-4: centavos, semana entre años, mes activo, sin fecha, exclusiones y estado vacío");

// A monthly category must not promise a remainder if the same budget
// ledger evidence is uncertain. The raw budget arithmetic is unchanged.
{
 const date=new Date(2026,11,16,12), model=seedToModel(initialData(date));
 model.months=[{id:1,kind:"plan",year:2026,month:12,label:"Dic-2026",sortOrder:1},{id:2,kind:"plan",year:2026,month:11,label:"Nov-2026",sortOrder:2}];
 model.settings.monthChoice="AUTO";model.budgetLines=[{id:1,name:"Comida QA",group:"variable",monthlyAmount:100,sortOrder:1},{id:2,name:"Gas QA",group:"variable",monthlyAmount:50,sortOrder:2}];
 model.txns=[
  {id:1,monthId:1,week:2,section:"variable",name:"Comida QA",amount:10.01,date:"2026-12-08",sortOrder:1},
  {id:2,monthId:1,week:2,section:"variable",name:"Gas QA",amount:5.01,date:"2026-12-08",sortOrder:2}
 ];
 const caps=s=>Object.fromEntries(topesHoy(s).map(r=>[r.categoria,r.mes]));
 assert.equal(caps(compute(model,date))["Comida QA"].spendProvisional,undefined);
 for(const row of [
  {id:3,monthId:1,week:2,section:"variable",name:"Comida QA",amount:.005,date:"2026-12-09",sortOrder:3},
  {id:3,monthId:1,week:2,section:"variable",name:"Comida QA",amount:10,date:"2026-12-00",sortOrder:3},
  {id:3,monthId:1,week:2,section:"variable",name:"Comida QA",amount:10,date:"2026-11-30",sortOrder:3},
  {id:"1",monthId:1,week:2,section:"variable",name:"Comida QA",amount:10,date:"2026-12-09",sortOrder:3},
  {id:3,monthId:2,week:2,section:"variable",name:"Comida QA",amount:10,date:"2026-12-09",sortOrder:3},
  {id:3,monthId:1,week:2,section:"fijo",name:"Comida QA",amount:null,date:"2026-12-09",sortOrder:3},
 ]){
  const fixture=structuredClone(model);fixture.txns.push(row);
  const s=compute(fixture,date), by=caps(s);
  assert.equal(by["Comida QA"].spendProvisional,true);
  assert.equal(by["Comida QA"].pct,null);assert.equal(by["Comida QA"].over,false);
  assert.equal(by["Comida QA"].gastado,categoryBars(s).find(r=>r.name==="Comida QA").spent);
  assert.equal(by["Gas QA"].spendProvisional,undefined,"otra categoría no pierde certeza");
  assert.equal(by["Gas QA"].pct,10);
 }
}
ok("tope mensual: no certifica saldo ni porcentaje con movimientos relevantes por confirmar");

// Legacy numeric-looking text and snake_case transfer identifiers cannot be expense evidence.
// Numeric subcent records use the same per-row cent rounding as the existing ledger.
{
  const today="2026-12-24";
  const st={today,activeMonth:{id:1},settings:{topes:[{categoria:"Comida",seccion:"variable",dia:10,semana:30}]},budget:{},
    ledger:[{month:{id:1,kind:"plan"},transactions:[
      txn(1,today,"Comida",5.03),txn(2,today,"Comida",.005),txn(3,today,"Comida",.005),
      txn(4,today,"Comida","80.01"),txn(5,today,"Comida",25.02,"variable",{transfer_group_id:4}),
      txn(6,today,null,.005),txn(7,today,null,.005),txn(8,today,null,"9.99"),
      txn(9,today,null,15.02,"variable",{transfer_group_id:2}),
      txn(10,today,"Comida",-10),txn(11,today,"Comida",7,"variable",{transferLeg:"out"}),
    ]}]};
  const before=structuredClone(st);
  const comida=topesHoy(st)[0];
  assert.equal(comida.dia.gastado,5.05,"día exacto por fila, sin texto ni transferencia");
  assert.equal(comida.semana.gastado,5.05,"semana usa los mismos centavos");
  assert.deepEqual(topesModel.topesSinCategoria(st),{dia:.02,semana:.02,mes:.02});
  assert.deepEqual(st,before);
}
ok("topes legacy: números válidos por fila, no texto ni transferencias snake_case");


// 2. El nombre se guarda como lo tiene la categoría: sin colapsar espacios ni cortar.
{
  const largo = "C".repeat(120);
  const saved = normalizeTopes([{ categoria: " Comida  fuera ", dia: 10 }, { categoria: largo, semana: 5 }], fail);
  assert.equal(saved[0].categoria, "Comida  fuera", "los espacios de adentro se quedan");
  assert.equal(saved[1].categoria, largo, "un nombre largo no se corta");
  const st = {
    today: "2026-12-18",
    settings: { topes: saved },
    ledger: [{ month: { id: 1, kind: "plan" }, transactions: [{ id: 1, date: "2026-12-18", name: "Comida  fuera", amount: 25, section: "variable" }] }],
  };
  const row = topesHoy(st).find((r) => r.categoria === "Comida  fuera");
  assert.equal(row.dia.gastado, 25, "el gasto cae en su tope");
  assert.equal(normalizeTopes([{ categoria: "x".repeat(500), dia: 1 }], fail)[0].categoria.length, 500, "sin largo máximo que la categoría no tenga");
}
ok("el nombre del tope queda igual al de la categoría");

// 3. Renombrar una categoría lleva su tope.
{
  const before = [
    { categoria: "Comida", seccion: "variable", dia: 20, semana: null, cuentaId: null },
    { categoria: "Comida", seccion: "fijo", dia: 5, semana: null, cuentaId: null },
    { categoria: "Super", seccion: "variable", dia: null, semana: 80, cuentaId: null },
  ];
  assert.deepEqual(renameTopes(before, "Comida", "Mercado", "variable").map((r) => `${r.seccion}:${r.categoria}`),
    ["fijo:Comida", "variable:Super", "variable:Mercado"], "solo cambia la sección renombrada");
  const merged = renameTopes(before, "Comida", "Super", "variable");
  assert.deepEqual(merged.find((r) => r.seccion === "variable" && r.categoria === "Super"),
    { categoria: "Super", seccion: "variable", dia: 20, semana: 80, cuentaId: null }, "se junta con el tope que ya había");
  assert.equal(merged.length, 2);
  assert.equal(renameTopes(null, "a", "b"), null);
  assert.equal(renameTopes(before, "Comida", "Comida").length, 3);
  const largo = "N".repeat(300);
  const renamed = renameTopes(before, "Super", largo, "variable");
  assert.deepEqual(normalizeTopes(renamed, fail).map((r) => r.categoria), ["Comida", "Comida", largo], "un nombre largo no deja topes inválidos");
}
ok("renombrar una categoría lleva su tope");

{
  const { clientApi: api2 } = await import("../src/clientStore.js");
  const state0 = await api2.state();
  const cat = (state0.categories || []).find((c) => c.group === "variable");
  if (cat) {
    await api2.patchSettings({ topes: [{ categoria: cat.name, seccion: "variable", dia: 12 }] });
    const nuevo = `${cat.name} renombrada`;
    await api2.patchCategory(cat.id, { name: nuevo });
    const topes = (await api2.state()).settings.topes || [];
    assert.ok(topes.some((t) => t.categoria === nuevo && t.dia === 12), "el tope no siguió el nombre nuevo en Pages");
    assert.ok(!topes.some((t) => t.categoria === cat.name), "quedó un tope con el nombre viejo");
  }
}
const serverSrc2 = readFileSync(new URL("./index.js", import.meta.url), "utf8");
assert.ok(/renameTopes\(/.test(serverSrc2), "el servidor no lleva el tope al renombrar");
ok("Pages y servidor llevan el tope al renombrar la categoría");

console.log(checks.join("\n"));

// The daily budget must not certify either an aliased line or an uncertain
// cash source. Preserve registered cents and clean independent categories.
{
 const st={...conCuentas,today:"2026-12-18",activeMonth:{id:1},
  budget:{variable:{lines:[
   {id:1,name:"Comida",monthlyAmount:100.01,spent:5.03,group:"variable"},
   {id:"01",name:"Ropa",monthlyAmount:20.02,spent:0,group:"variable"},
   {id:2,name:"Gas",monthlyAmount:30.03,spent:1.01,group:"variable"}
  ]},fijo:{lines:[]}},
  settings:{topes:[
   {categoria:"Comida",seccion:"variable",dia:null,semana:null,cuentaId:1},
   {categoria:"Gas",seccion:"variable",dia:null,semana:null,cuentaId:2}
  ]},
  accounts:{rows:[
   {id:1,name:"Banco QA",kind:"banco",openingBalance:100, balance:99.99,balanceToday:99.99},
   {id:2,name:"Efectivo QA",kind:"efectivo",openingBalance:100,balance:100,balanceToday:100}
  ]},
  ledger:[{month:{id:1,kind:"plan"},transactions:[
    {id:51,accountId:1,name:"Comida",section:"variable",amount:.01,date:null,week:1}
  ]}]
 };
 const before=structuredClone(st),bars=categoryBars(st),comida=bars.find(b=>b.name==="Comida");
 assert.equal(comida.identityProvisional,true);
 assert.equal(comida.limitProvisional,true);assert.equal(comida.limit,100.01);
 assert.equal(bars.find(b=>b.name==="Ropa").identityProvisional,true);
 assert.equal(bars.find(b=>b.name==="Gas").limitProvisional,undefined);
 const rows=presupuestoPorCuenta(st),affected=rows.find(r=>r.cuentaId===1),clean=rows.find(r=>r.cuentaId===2);
 assert.equal(affected.saldo,99.99);assert.equal(affected.saldoProvisional,true);assert.equal(affected.alcanza,null);
 assert.equal(affected.queda,94.98);assert.equal(clean.alcanza,true);
 assert.equal(topesHoy(st).find(r=>r.categoria==="Comida").mes.limitProvisional,true);
 assert.deepEqual(st,before);
 const aliased={...st,accounts:{rows:[...st.accounts.rows,{id:"01",name:"Alias",kind:"banco",openingBalance:500,balance:500,balanceToday:500}]}};
 assert.equal(presupuestoPorCuenta(aliased).find(r=>r.cuentaId===1).alcanza,null);
 const noLineAlias={...st,budget:{variable:{lines:[st.budget.variable.lines[0],st.budget.variable.lines[2]]},fijo:{lines:[]}}};
 assert.equal(presupuestoPorCuenta(noLineAlias).find(r=>r.cuentaId===1).alcanza,null,"saldo provisional alone blocks coverage");
}

// Keep the dated subtotal, but don't certify a daily/weekly allowance when
// a movement of that category may belong to the same period.
{
 const today="2026-12-31",op="000000000000000000000000000000b1";
 const st={today,activeMonth:{id:12},settings:{topes:[
   {categoria:"Comida",seccion:"variable",dia:30,semana:100},
   {categoria:"Gas",seccion:"variable",dia:20,semana:50},
   {categoria:"Ropa",seccion:"variable",dia:10,semana:30},
   {categoria:"Seguro",seccion:"fijo",dia:10,semana:30}
 ]},budget:{},ledger:[
   {month:{id:10,year:2026,month:10,kind:"plan"},transactions:[txn(100,null,"Gas",25)]},
   {month:{id:12,year:2026,month:12,kind:"plan"},transactions:[
     txn(101,today,"Comida",1.01),txn(102,"2026-12-32","Comida",90),
     txn(103,today,"Gas",2.02),txn(104,today,"Ropa",3.03,"variable",{creationId:op}),
     txn(105,"2026-12-29","Ropa",4.04,"variable",{creationId:op}),
     txn(106,today,"Seguro",.005,"fijo"),txn(107,today,"Comida",999,"variable",{transfer_group_id:8})
   ]},
   {month:{id:13,year:2027,month:1,kind:"plan"},transactions:[
     txn(108,null,"Comida",50),txn(109,"2027-01-01","Gas",5.05)
   ]}
 ]};
 const before=structuredClone(st),caps=Object.fromEntries(topesHoy(st).map(r=>[r.categoria,r]));
 assert.equal(caps.Comida.dia.gastado,1.01);assert.equal(caps.Comida.dia.queda,28.99);
 assert.equal(caps.Comida.dia.spendProvisional,true);assert.equal(caps.Comida.semana.spendProvisional,true);
 assert.equal(caps.Gas.dia.spendProvisional,undefined);assert.equal(caps.Gas.semana.spendProvisional,undefined);
 assert.equal(caps.Gas.semana.gastado,7.07);assert.equal(caps.Gas.semana.futureRegistered,5.05);
 assert.equal(caps.Ropa.dia.spendProvisional,true);assert.equal(caps.Ropa.semana.gastado,7.07);
 assert.equal(caps.Seguro.dia.gastado,.01);assert.equal(caps.Seguro.dia.spendProvisional,true);
 assert.equal(totalDe(Object.values(caps),"dia").over,false);assert.deepEqual(st,before);
 // A future month's uncertain row cannot taint today, but spans a cross-month week.
 const janOnly={...st,ledger:[st.ledger[2]]};
 const jan=topesHoy(janOnly).find(r=>r.categoria==="Comida");
 assert.equal(jan.dia.spendProvisional,undefined);assert.equal(jan.semana.spendProvisional,true);
}

// A nameless/invalid legacy line is still part of the registered plan, but
// it is not a category and must not borrow another category's linked account.
{
 const st={...conCuentas,budget:{variable:{lines:[
   {id:91,name:null,monthlyAmount:10.01,spent:0,group:"variable"},
   {id:92,name:{text:"Ropa"},monthlyAmount:20.02,spent:0,group:"variable"},
   {id:93,name:"Categoría por identificar",monthlyAmount:30.03,spent:1.01,group:"variable"}
 ]},fijo:{lines:[]}},
 settings:{topes:[{categoria:"Categoría por identificar",seccion:"variable",cuentaId:1,dia:10,semana:20}]}};
 const snapshot=structuredClone(st),bars=categoryBars(st);
 assert.equal(bars.filter(b=>b.nameProvisional).length,2);assert.equal(bars.filter(b=>b.nameProvisional).reduce((s,b)=>s+Math.round(b.limit*100),0),3003);
 const cuentas=presupuestoPorCuenta(st);assert.equal(cuentas.find(r=>r.cuentaId==null).limite,30.03);
 assert.equal(cuentas.find(r=>r.cuentaId===1).limite,30.03);
 const cap=topesHoy(st);assert.equal(cap.filter(r=>r.nameProvisional).length,1);
 assert.equal(cap.find(r=>r.nameProvisional).mes.limitProvisional,true);
 assert.equal(cap.find(r=>!r.nameProvisional&&r.categoria==="Categoría por identificar").mes.tope,30.03);
 assert.deepEqual(st,snapshot);
}
