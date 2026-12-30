/**
 * La emoción por gasto (txn.mood): «¿Cómo te sentías?» en Anotar.
 *
 * Lo que fija este archivo:
 *  - Una sola lista de emociones (server/txnMood.js). Al escribir se rechaza lo
 *    que no está en la lista; al leer, lo raro se vuelve null y nunca tumba nada.
 *  - Es opcional: un gasto sin emoción se guarda igual que antes.
 *  - Ida y vuelta en los dos runtimes: Pages (clientStore) y SQLite, la
 *    importación JSON, y una base vieja sin la columna que se migra sola.
 *  - Una transferencia no lleva emoción.
 *  - Anotar manda la emoción por quickTxnBody, solo en gastos ya hechos, y
 *    los botones caben en el teléfono.
 *  - Patrones usa la emoción del gasto cuando existe y la marca de Cierre del
 *    día como respaldo.
 *
 * Sin DOM y sin node_modules, como el resto de server/verify-*.js.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readFileSync } from "node:fs";
import { TXN_MOODS, TXN_MOOD_LABEL, leerMood, optionalMood } from "./txnMood.js";
import { openDb, loadModel, replaceModel } from "./db.js";
import { normalizeImportModel } from "./importModel.js";
import { seedToModel } from "../src/clientStore.js";
import { patrones, sumaDias } from "../src/simple/conducta.js";

const ok = (label) => console.log(`ok  ${label}`);
const fail = (message) => {
  throw new Error(message);
};
const TODAY = "2026-12-18";

// --- 1. La lista y sus dos lecturas -------------------------------------------------

assert.deepEqual(TXN_MOODS, ["aburrido", "estresado", "feliz", "cansado", "social"]);
for (const id of TXN_MOODS) assert.ok(TXN_MOOD_LABEL[id], `sin etiqueta para ${id}`);
assert.equal(optionalMood(undefined, fail), null);
assert.equal(optionalMood(null, fail), null);
assert.equal(optionalMood("", fail), null);
assert.equal(optionalMood(" Estresado ", fail), "estresado");
for (const bad of ["triste", "impulsivo", 3, {}, "aburrido; DROP TABLE txn"]) {
  assert.throws(() => optionalMood(bad, fail), /emoción/, `aceptó ${JSON.stringify(bad)}`);
}
for (const bad of [undefined, null, "", "Feliz", "triste", 1, {}, []]) assert.equal(leerMood(bad), null);
assert.equal(leerMood("social"), "social");
ok("optionalMood rechaza lo que no está en la lista; leerMood nunca lanza");

// --- 2. Pages (clientStore) ------------------------------------------------------------------

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};
const { clientApi } = await import("../src/clientStore.js");
const allTxns = (s) => (s.ledger || []).flatMap((m) => m.transactions || []);
const start = await clientApi.state();
const plan = start.months.plan[0];
assert.ok(plan, "el estado de ejemplo no tiene meses");
const base = { monthId: plan.id, week: 1, section: "variable", name: "Café", amount: 4.5, date: `${plan.year}-${String(plan.month).padStart(2, "0")}-02` };

let s = await clientApi.createTxn({ ...base, mood: "aburrido" });
let row = allTxns(s).find((t) => t.name === "Café" && t.amount === 4.5);
assert.equal(row.mood, "aburrido", "Pages no guardó la emoción");
s = await clientApi.createTxn({ ...base, name: "Sin emoción", amount: 7 });
assert.equal(allTxns(s).find((t) => t.name === "Sin emoción").mood, null, "un gasto sin emoción debería quedar en null");
await assert.rejects(async () => clientApi.createTxn({ ...base, name: "Mala", mood: "triste" }), /emoción/);
assert.equal(allTxns(await clientApi.state()).some((t) => t.name === "Mala"), false, "un gasto con emoción inválida quedó guardado");

s = await clientApi.patchTxn(row.id, { mood: "estresado" });
assert.equal(allTxns(s).find((t) => t.id === row.id).mood, "estresado");
s = await clientApi.patchTxn(row.id, { amount: 5 });
assert.equal(allTxns(s).find((t) => t.id === row.id).mood, "estresado", "editar el monto borró la emoción");
s = await clientApi.patchTxn(row.id, { mood: null });
assert.equal(allTxns(s).find((t) => t.id === row.id).mood, null, "no se pudo quitar la emoción");
await assert.rejects(async () => clientApi.patchTxn(row.id, { mood: "nervioso" }), /emoción/);

await clientApi.createAccount({ name: "Prueba A" });
await clientApi.createAccount({ name: "Prueba B" });
const cuentas = (await clientApi.state()).accounts?.rows || [];
assert.ok(cuentas.length >= 2, "el estado de ejemplo necesita dos cuentas para probar transferencias");
{
  s = await clientApi.createTransfer({ fromAccountId: cuentas[0].id, toAccountId: cuentas[1].id, amount: 10, monthId: plan.id, week: 1, date: base.date });
  const leg = allTxns(s).find((t) => t.transferGroupId != null);
  assert.equal(leg.mood, null);
  await assert.rejects(async () => clientApi.patchTxn(leg.id, { mood: "feliz" }), /transferencia/);
}
assert.equal(allTxns(await clientApi.state()).every((t) => t.mood === null || TXN_MOODS.includes(t.mood)), true);
ok("Pages: crear con y sin emoción, rechazar basura, cambiar, conservar al editar, quitar; transferencias sin emoción");

// Un respaldo con valores raros carga igual y los suelta.
const seed = JSON.parse(readFileSync(new URL("./seed-data.json", import.meta.url), "utf8"));
const conBasura = structuredClone(seed);
conBasura.transactions = conBasura.transactions.map((t, i) => ({ ...t, mood: i === 0 ? "feliz" : i === 1 ? "triste" : undefined }));
const modelo = seedToModel(conBasura);
assert.equal(modelo.txns[0].mood, "feliz");
assert.equal(modelo.txns[1].mood, null);
assert.equal(modelo.txns.every((t) => t.mood === null || TXN_MOODS.includes(t.mood)), true);
ok("seedToModel toma emociones buenas y suelta las raras");

// --- 3. Servidor: importación JSON y SQLite ---------------------------------------------------

const dbFile = path.join(os.tmpdir(), `panel-mood-verify-${process.pid}.db`);
fs.rmSync(dbFile, { force: true });
try {
  let db = openDb(dbFile);
  const exported = loadModel(db);
  assert.ok(exported.txns.length > 1, "la base nueva no trae movimientos");
  assert.ok(exported.txns.every((t) => t.mood === null), "una base nueva no debería traer emociones");
  const conEmocion = { ...exported, txns: exported.txns.map((t, i) => (i === 0 ? { ...t, mood: "cansado" } : t)) };
  const imported = normalizeImportModel(conEmocion);
  assert.equal(imported.txns[0].mood, "cansado");
  assert.equal(imported.txns[1].mood, null);
  assert.throws(() => normalizeImportModel({ ...exported, txns: exported.txns.map((t, i) => (i === 0 ? { ...t, mood: "enojado" } : t)) }), /emoción/);
  const viejo = { ...exported, txns: exported.txns.map(({ mood, ...rest }) => rest) };
  assert.ok(normalizeImportModel(viejo).txns.every((t) => t.mood === null), "un JSON viejo sin emociones debería entrar igual");
  replaceModel(db, imported);
  const firstId = imported.txns[0].id;
  assert.equal(loadModel(db).txns.find((t) => t.id === firstId).mood, "cansado", "SQLite no devolvió la emoción");

  db.exec(`UPDATE txn SET mood = 'furioso' WHERE id = ${Number(firstId)}`);
  assert.equal(loadModel(db).txns.find((t) => t.id === firstId).mood, null, "un valor raro en la base tumbó la lectura");

  // Una base de antes de la emoción: sin la columna. Al abrir se agrega sola.
  db.exec("ALTER TABLE txn DROP COLUMN mood");
  db.close();
  db = openDb(dbFile);
  const cols = db.prepare("PRAGMA table_info(txn)").all().map((r) => r.name);
  assert.ok(cols.includes("mood"), "la migración no agregó txn.mood");
  assert.ok(loadModel(db).txns.every((t) => t.mood === null));
  db.close();
} finally {
  fs.rmSync(dbFile, { force: true });
}
ok("importación JSON y SQLite: ida y vuelta, basura rechazada, valor raro leído como null y base vieja migrada");

const serverSrc = readFileSync(new URL("./index.js", import.meta.url), "utf8");
assert.ok(/optionalMood\(req\.body\?\.mood/.test(serverSrc), "POST /api/txns no valida la emoción");
assert.ok(/"mood" in body \? optionalMood\(body\.mood/.test(serverSrc), "PATCH /api/txns no valida la emoción");
assert.ok(/Una transferencia no lleva emoción/.test(serverSrc), "el servidor deja poner emoción a una transferencia");
ok("Express valida la emoción al crear y editar, y la niega en transferencias");

// --- 4. Anotar ---------------------------------------------------------------------------------

const quick = readFileSync(new URL("../src/simple/GastoRapido.jsx", import.meta.url), "utf8");
assert.ok(/mood: mood \|\| null/.test(quick), "quickTxnBody no manda la emoción");
assert.ok(/const askMood = !planned && direction === "variable"/.test(quick), "la emoción debería preguntarse solo en gastos hechos");
assert.ok(/mood: askMood \? mood : null/.test(quick), "un previsto o un ingreso no debería mandar emoción");
assert.ok(/setMood\(null\)/.test(quick), "la emoción no se limpia después de guardar");
assert.ok(/TXN_MOODS\.map/.test(quick) && /aria-pressed=\{mood === id\}/.test(quick), "faltan los botones de emoción");
assert.ok(!/required[^>]*mood|mood[^>]*required/.test(quick), "la emoción no puede ser obligatoria");
const css = readFileSync(new URL("../src/simple/simple.css", import.meta.url), "utf8");
const chip = /\.s-chip \{[^}]*min-height: (\d+)px/.exec(css);
assert.ok(chip && Number(chip[1]) >= 32, "los botones de emoción quedan chicos para el dedo");
ok("Anotar pregunta la emoción de un toque, opcional, solo en gastos hechos, y la limpia al guardar");

// --- 5. Patrones -------------------------------------------------------------------------------

const dia = (i) => sumaDias(TODAY, -i);
let siguienteGasto=0;
const gasto = (date, name, amount, mood = null, time = null) => ({ id:++siguienteGasto,date, section: "variable", name, amount, mood, time });
const soloEmociones = {
  today: TODAY,
  journal: { history: [] },
  ledger: [{ month: { id: 1 }, transactions: Array.from({ length: 14 }, (_, i) => gasto(dia(i), i % 2 ? "Antojos" : "Ropa", 10 + i, i % 2 ? "aburrido" : "estresado", "23:10")) }],
};
const sinNada = patrones({ ...soloEmociones, ledger: [{ month: { id: 1 }, transactions: soloEmociones.ledger[0].transactions.slice(0, 13) }] });
assert.equal(sinNada.visible, false);
assert.equal(sinNada.faltan, 1, "13 días con emoción deberían contar como 13 registrados");
const e = patrones(soloEmociones);
assert.equal(e.visible, true, "14 días con emoción anotada deberían bastar");
const sinIdentidad=patrones({...soloEmociones,ledger:[{month:{id:1},transactions:soloEmociones.ledger[0].transactions.map(t=>({...t,id:null}))}]});
assert.equal(sinIdentidad.visible,false,"una fila sin identidad no certifica un día impulsivo");
assert.equal(sinIdentidad.gastosIncompletos,14);

assert.equal(e.conEmocion, 14);
assert.equal(e.porRespaldo, 0);
assert.deepEqual(e.emociones.map((r) => [r.id, r.count]), [["aburrido", 7], ["estresado", 7]]);
const aburrido = e.emociones.find((r) => r.id === "aburrido");
assert.equal(aburrido.categoria, "Antojos");
assert.equal(aburrido.total, 11 + 13 + 15 + 17 + 19 + 21 + 23);
assert.equal(aburrido.label, "Aburrido");
assert.ok(e.categorias.length === 2 && e.franjas.find((f) => f.id === "noche")?.count === 14);
ok("Patrones con solo emociones: cuenta los días, agrupa por emoción y sale la noche");

// Mezcla: la emoción manda en su gasto; sin emoción, la marca de Cierre es el respaldo.
const mezcla = {
  today: TODAY,
  journal: { history: Array.from({ length: 14 }, (_, i) => ({ date: dia(i), mood: i === 0 ? "impulsivo" : "planeado" })) },
  ledger: [{
    month: { id: 1 },
    transactions: [
      gasto(dia(0), "Bar", 30), // sin emoción, día impulsivo → respaldo
      gasto(dia(0), "Taxi", 12, "social"), // con emoción
      gasto(dia(3), "Super", 50), // sin emoción, día planeado → no es impulso
      gasto(dia(3), "Dulces", 6, "cansado"), // con emoción en día planeado → cuenta por su emoción
    ],
  }],
};
const before = JSON.stringify(mezcla);
const m = patrones(mezcla);
assert.equal(JSON.stringify(mezcla), before, "Patrones cambió el estado");
assert.equal(m.visible, true);
assert.equal(m.impulsivos, 1, "la marca del día manda sobre el día");
assert.equal(m.conEmocion, 2);
assert.equal(m.porRespaldo, 1);
assert.deepEqual(m.categorias.map((r) => r.name).sort(), ["Bar", "Dulces", "Taxi"]);
assert.deepEqual(m.emociones.map((r) => r.id), ["social", "cansado"]);
ok("Patrones: la emoción manda en su gasto y la marca de Cierre cubre los que no la tienen");

const patronesSrc = readFileSync(new URL("../src/simple/Patrones.jsx", import.meta.url), "utf8");
assert.ok(/p\.emociones\.map/.test(patronesSrc) && /Por emoción/.test(patronesSrc), "Patrones no enseña la emoción");
for (const tab of ["Por día de la semana", "En qué se va los días impulsivos", "Hábito · últimos 30 días"]) {
  assert.ok(patronesSrc.includes(tab), `se perdió «${tab}» en Patrones`);
}
ok("Patrones enseña la tarjeta Por emoción sin quitar las de antes");

console.log("PASS txn-mood");
