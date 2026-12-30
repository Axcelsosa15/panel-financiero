/**
 * Reglas «ordénalo una vez» (Herramientas › Reglas). Datos inventados.
 *
 * Lo que fija: una regla guardada viaja como los topes (Pages, importación y
 * SQLite), al importar del banco propone su categoría por encima de la última
 * elección, nunca guarda sola, sigue a la categoría si se renombra, y ordena lo
 * ya importado solo dentro del mismo tipo.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { leerReglas, normalizeReglas, reglaPara, reglaParaCaptura, reglaParaPendiente, renameReglas, textoRegla } from "./reglasSettings.js";
import { normalizeImportModel } from "./importModel.js";
import { initialData } from "./initial.js";
import { loadModel, openDb, replaceModel } from "./db.js";

const almacen = () => {
  const datos = new Map();
  return { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, String(v)), removeItem: (k) => datos.delete(k), key: (i) => [...datos.keys()][i] ?? null, get length() { return datos.size; } };
};
globalThis.localStorage = almacen();
globalThis.sessionStorage = almacen();
const RealDate = Date;
const AHORA = new RealDate(2026, 11, 24, 12).getTime();
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [AHORA])); } static now() { return AHORA; } };

const { clientApi: api, seedToModel, isBlankHousehold } = await import("../src/clientStore.js");
const { leerCsv, leerFilas, ordenFechas, reconocer } = await import("../src/banco/csv.js");
const { clasificar } = await import("../src/banco/clasificar.js");
const { agregarRegla, destinosRegla, porOrdenar, textoSugerido } = await import("../src/simple/reglas.js");

const ok = (msg) => console.log("ok ", msg);
const fail = (message) => { throw new Error(message); };

// --- 1. La regla en sí -------------------------------------------------------
const UBER = { texto: "Uber", seccion: "variable", categoria: "Transporte" };
const UBER_EATS = { texto: "uber eats", seccion: "variable", categoria: "Comida" };
const NOMINA = { texto: "Nómina Acme", seccion: "ingreso", categoria: "Sueldo" };
const soloRegla=seedToModel(initialData(new Date(2026,11,24)));
assert.equal(isBlankHousehold(soloRegla),true);
soloRegla.settings.reglas=[UBER];
assert.equal(isBlankHousehold(soloRegla),false,"una regla guardada sola es dato del usuario");
delete soloRegla.settings.reglas;
assert.equal(isBlankHousehold(soloRegla),true);
assert.deepEqual(normalizeReglas([{ ...UBER, texto: "  Uber  " }, NOMINA], fail), [UBER, NOMINA], "recorta espacios y conserva el orden");
assert.equal(normalizeReglas(null, fail), null);
assert.equal(normalizeReglas([], fail), null, "sin reglas no se guarda una lista vacía");
assert.throws(() => normalizeReglas({}, fail), /no son válidas/);
assert.throws(() => normalizeReglas([{ ...UBER, texto: "" }], fail), /palabras/);
assert.throws(() => normalizeReglas([{ ...UBER, texto: "1234 #" }], fail), /no tiene letras/);
assert.throws(() => normalizeReglas([{ ...UBER, seccion: "transferencia" }], fail), /tipo válido/);
assert.throws(() => normalizeReglas([{ ...UBER, categoria: " " }], fail), /categoría/);
assert.throws(() => normalizeReglas([UBER, { ...UBER, texto: "UBER", categoria: "Otra" }], fail), /Ya hay una regla/, "mayúsculas no hacen otra regla");
assert.deepEqual(normalizeReglas([UBER, { texto: "uber", seccion: "ingreso", categoria: "Reembolsos" }], fail).length, 2, "entra y sale pueden compartir palabra");
assert.throws(() => normalizeReglas(Array.from({ length: 101 }, (_, i) => ({ ...UBER, texto: `uber ${"x".repeat(i % 5 + 1)}${i}` })), fail), /100 reglas/);
assert.equal(leerReglas([{ texto: "" }]), null, "lo guardado roto cuenta como sin reglas");
assert.equal(textoRegla("SÚPER 0123 #4"), "super");

const reglas = [UBER, UBER_EATS, NOMINA];
assert.equal(reglaPara("UBER *TRIP 8812 SAN FRANCISCO", -1500, reglas), UBER);
assert.equal(reglaPara("UBER EATS PENDING", -2200, reglas), UBER_EATS, "gana la que busca más palabras");
assert.equal(reglaPara("UBERX", -1000, reglas), null, "busca palabras enteras, no pedazos");
assert.equal(reglaPara("NOMINA ACME 0012", 150000, reglas), NOMINA, "sin acentos ni cifras");
assert.equal(reglaPara("NOMINA ACME", -150000, reglas), null, "un gasto no toma una regla de ingreso");
assert.equal(reglaPara("UBER", 1500, reglas), null, "un ingreso no toma una regla de gasto");
assert.equal(reglaPara("", -100, reglas), null);

// The same rules suggest category in capture, but only for matching direction
// and an existing category; never guess an account or debt.
const captureCats = [{group:"variable",name:"Transporte"},{group:"variable",name:"Comida"},{group:"ingreso",name:"Sueldo"}];
assert.deepEqual(reglaParaCaptura("UBER EATS 77", "variable", reglas, captureCats), {group:"variable",name:"Comida"});
assert.equal(reglaParaCaptura("UBERX", "variable", reglas, captureCats), null);
assert.equal(reglaParaCaptura("UBER", "ingreso", reglas, captureCats), null);
assert.equal(reglaParaCaptura("UBER", "deuda", reglas, captureCats), null);
assert.deepEqual(reglaParaCaptura("NOMINA ACME", "ingreso", reglas, captureCats), {group:"ingreso",name:"Sueldo"});
assert.equal(reglaParaCaptura("UBER", "variable", reglas, []), null, "category deleted: do not recreate it");
// The pending ledger keeps its section and amount, and only proposes a
// matching current user-authored rule. No inference from arbitrary history.
const p = {section:"variable",name:null,amount:0.01,notes:"UBER EATS 77"};
assert.deepEqual(reglaParaPendiente(p, reglas, captureCats), {name:"Comida", clave:"variable:uber eats"});
assert.deepEqual(reglaParaPendiente({...p,bank:{text:"UBER 222"}}, reglas,captureCats), {name:"Transporte",clave:"variable:uber"});
for (const bad of [{...p,section:"fijo"},{...p,name:"Ya asignado"},{...p,transferGroupId:10},{...p,amount:null},{...p,amount:0.001},{...p,notes:"UBERX"}]) assert.equal(reglaParaPendiente(bad,reglas,captureCats),null);
assert.equal(reglaParaPendiente(p,reglas,[]),null,"regla de categoría eliminada no es sugerencia");
assert.deepEqual(renameReglas(reglas, "Transporte", "Viajes", "variable")[0], { ...UBER, categoria: "Viajes" });
assert.deepEqual(renameReglas(reglas, "Transporte", "Viajes", "fijo"), reglas, "otro tipo no se toca");
assert.equal(textoSugerido("SUPER NORTE S.A. 0123 MEXICO"), "super norte s");
assert.deepEqual(agregarRegla([UBER], { texto: "uber", seccion: "variable", categoria: "X" }), { error: "Ya hay una regla para «uber»" });
assert.deepEqual(agregarRegla([], { texto: "cine", seccion: "variable", categoria: "" }), { error: "Elige a qué categoría va" });
ok("la regla: valida, busca palabras enteras, gana la más precisa y sigue al renombre");

// --- 2. Guardar en Pages -----------------------------------------------------
await api.resetToSeed();
let state = await api.createAccount({ name: "Cheques", kind: "banco", openingBalance: 100 });
state = await api.createCategory({ group: "variable", name: "Gasolina" });
state = await api.createCategory({ group: "variable", name: "Taxis y más" });
state = await api.createCategory({ group: "fijo", name: "Libros del curso" });
const cheques = state.accounts.rows[0].id;
const destino = (nombre) => destinosRegla(state).find((d) => d.categoria === nombre);
const comida = destinosRegla(state).find((d) => d.seccion === "variable" && d.categoria === "Gasolina");
assert.ok(comida, "hay una categoría variable a la que mandar");
const otra = destinosRegla(state).find((d) => d.seccion === "variable" && d.categoria === "Taxis y más");
assert.ok(otra, "hay una segunda categoría variable");
const regla = { texto: "gasolinera", seccion: "variable", categoria: comida.categoria };
state = await api.patchSettings({ reglas: [regla] });
assert.deepEqual(state.settings.reglas, [regla]);
assert.deepEqual((await api.state()).settings.reglas, [regla], "sobrevive la recarga");
await assert.rejects(async () => api.patchSettings({ reglas: [{ texto: "", seccion: "variable", categoria: "x" }] }), /palabras/);
assert.deepEqual((await api.state()).settings.reglas, [regla], "un guardado malo no borra lo anterior");
await api.patchSettings({ strategy: "Avalancha" });
assert.deepEqual((await api.state()).settings.reglas, [regla], "guardar otro ajuste no borra las reglas");
ok("Pages: guardar, recargar y rechazar basura sin perder lo anterior");

// --- 3. Importar del banco ---------------------------------------------------
const leer = (texto) => {
  const hoja = reconocer(leerCsv(texto));
  const orden = ordenFechas(hoja.datos.map((f) => f.celdas[hoja.columnas.fecha]));
  return leerFilas(hoja.datos, { columnas: hoja.columnas, orden });
};
const OPCIONES = { has: (accion) => Boolean(accion) };
const CSV = "Date,Description,Amount\n12/16/2026,GASOLINERA 77,-30.00\n12/17/2026,GASOLINERA 81,-28.00\n12/18/2026,LIBRERIA CENTRAL,-12.00\n";
let filas = clasificar({ filas: leer(CSV).filas, cuentaId: cheques, state, opciones: OPCIONES });
const gas = filas.filter((f) => f.crudo.startsWith("GASOLINERA"));
assert.deepEqual(gas.map((f) => [f.grupo, f.sugerida]), [["nuevo", `nuevo:variable:${comida.categoria}`], ["nuevo", `nuevo:variable:${comida.categoria}`]]);
assert.match(gas[0].motivo, /Regla: «gasolinera»/);
assert.equal(filas.find((f) => f.crudo.startsWith("LIBRERIA")).sugerida, "nuevo:variable:", "sin regla, sin categoría");
// Una regla con una categoría que ya no está en las opciones no se propone.
const sinEsa = clasificar({ filas: leer(CSV).filas, cuentaId: cheques, state, opciones: { has: (a) => a !== `nuevo:variable:${comida.categoria}` && Boolean(a) } });
assert.equal(sinEsa.find((f) => f.crudo.startsWith("GASOLINERA")).sugerida, "nuevo:variable:");
assert.equal((await api.state()).ledger.flatMap((r) => r.transactions).filter((t) => t.bank).length, 0, "proponer no guarda nada");
ok("banco: la regla propone, dice por qué y no guarda nada sola");

state = await api.importBank({
  accountId: cheques,
  rows: filas.map((f) => ({ fecha: f.fecha, centavos: f.centavos, ref: f.ref, texto: f.texto, accion: f.crudo.startsWith("GASOLINERA") ? `nuevo:variable:${otra.categoria}` : f.sugerida })),
});
// La regla manda sobre la memoria del comercio: lo último que se eligió fue «otra».
filas = clasificar({ filas: leer("Date,Description,Amount\n12/20/2026,GASOLINERA 90,-31.00\n").filas, cuentaId: cheques, state, opciones: OPCIONES });
assert.equal(filas[0].sugerida, `nuevo:variable:${comida.categoria}`, "la regla gana sobre la última elección");
ok("banco: la regla gana sobre la última categoría elegida para ese comercio");

// --- 4. Ordenar lo ya importado ----------------------------------------------
let pendientes = porOrdenar(state);
assert.deepEqual(pendientes.map(({ txn }) => [txn.bank.text, txn.name]).sort(), [["GASOLINERA 77", otra.categoria], ["GASOLINERA 81", otra.categoria]]);
assert.ok(pendientes.every(({ regla: r }) => r.categoria === comida.categoria));
for (const { txn, regla: r } of pendientes) state = await api.patchTxn(txn.id, { name: r.categoria });
assert.deepEqual(porOrdenar(state), [], "ordenado, ya no hay pendientes");
// Una regla de otro tipo no mueve lo guardado: el tipo se cambia en Movimientos.
state = await api.patchSettings({ reglas: [{ texto: "libreria", seccion: "fijo", categoria: "Libros del curso" }] });
assert.deepEqual(porOrdenar(state), [], "solo cambia la categoría dentro del mismo tipo");
ok("lo ya importado: se ordena con la regla, dentro del mismo tipo");

// --- 5. Renombrar la categoría -----------------------------------------------
state = await api.patchSettings({ reglas: [regla] });
const cat = state.categories.find((c) => c.group === "variable" && c.name === comida.categoria);
state = await api.patchCategory(cat.id, { name: `${comida.categoria} y más` });
assert.deepEqual(state.settings.reglas, [{ ...regla, categoria: `${comida.categoria} y más` }], "la regla sigue a la categoría renombrada");
assert.ok(destino(`${comida.categoria} y más`) || destinosRegla(state).some((d) => d.categoria === `${comida.categoria} y más`));
ok("renombrar una categoría arrastra sus reglas");

// --- 6. Importación JSON y SQLite --------------------------------------------
const dbFile = path.join(os.tmpdir(), `panel-reglas-verify-${process.pid}.db`);
fs.rmSync(dbFile, { force: true });
try {
  let db = openDb(dbFile);
  const exported = loadModel(db);
  assert.equal(exported.settings.reglas, undefined);
  const imported = normalizeImportModel({ ...exported, settings: { ...exported.settings, reglas: [UBER] } });
  assert.deepEqual(imported.settings.reglas, [UBER]);
  assert.throws(() => normalizeImportModel({ ...exported, settings: { ...exported.settings, reglas: [{ texto: "x" }] } }), /tipo válido/);
  assert.equal(normalizeImportModel({ ...exported, settings: { ...exported.settings } }).settings.reglas, undefined, "un JSON viejo sin reglas entra igual");
  replaceModel(db, imported);
  assert.deepEqual(loadModel(db).settings.reglas, [UBER], "SQLite devuelve las reglas");
  db.exec("UPDATE settings SET reglas_json = '[{\"texto\":\"\"}]'");
  assert.equal(loadModel(db).settings.reglas, undefined, "un valor roto en la base no tumba la carga");
  db.exec("ALTER TABLE settings DROP COLUMN reglas_json");
  db.close();
  db = openDb(dbFile);
  assert.ok(db.prepare("PRAGMA table_info(settings)").all().some((row) => row.name === "reglas_json"), "la base local vieja recibe la columna");
  db.close();
} finally {
  fs.rmSync(dbFile, { force: true });
}
const serverSrc = fs.readFileSync(new URL("./index.js", import.meta.url), "utf8");
assert.ok(/normalizeReglas\(body\.reglas/.test(serverSrc), "PATCH /api/settings valida las reglas");
ok("importación JSON y SQLite: ida y vuelta, basura rechazada y base vieja al día");

console.log("PASS reglas: validan, proponen al importar, siguen al renombre y viajan con el respaldo");
