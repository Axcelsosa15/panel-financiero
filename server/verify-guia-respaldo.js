/**
 * Guía: avisos de la nube y respaldo seguro (problema 2 de la revisión del user flow).
 *
 * 1) Con la cuenta conectada, Empezar de cero, Importar y Restaurar se suben a
 *    la nube y llegan a los otros aparatos: el aviso lo dice.
 * 2) Un hogar vacío no pisa el único respaldo (empezar de cero y luego
 *    importar un JSON equivocado ya no borra los datos de verdad).
 * 3) Si el respaldo no cabe, no se reemplaza nada.
 * 4) Con sesión iniciada el aviso de nube aparece aunque la sincronización
 *    esté en error; sin sesión no, aunque el estado diga «offline».
 * 5) Un hogar solo con ajustes no está vacío (es dato del usuario).
 * 6) Si lo guardado está corrupto, no se reemplaza: podría ser la única copia.
 */
import "./relojFijo.js";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cloudOnFor, destructiveConfirm } from "../src/ayudaStats.js";
import { HISTORY_KEY, HISTORY_MAX_CHARS, exportJsonName, recordDailyCopy, withFormatVersion } from "../src/backupHistory.js";
import { seedToModel } from "../src/clientStore.js";
import { STORAGE_KEY } from "../src/storageSafety.js";
import { captureDailyDbBackup, dailyDbName, listDailyDbBackups, pruneDailyDbBackups, readDailyDbBackup } from "./dbBackups.js";
import { openDb, replaceModel } from "./db.js";
import { normalizeImportModel } from "./importModel.js";
import { initialData } from "./initial.js";

let full = false;
let historyFull = false;
const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => {
    if ((full && key.endsWith(".respaldo")) || (historyFull && key === HISTORY_KEY)) {
      const error = new Error("QuotaExceededError");
      error.name = "QuotaExceededError";
      throw error;
    }
    store.set(key, String(value));
  },
  removeItem: (key) => store.delete(key),
};
const { clientApi, isBlankHousehold } = await import("../src/clientStore.js");

const failures = [];
async function check(name, fn) {
  try {
    await fn();
    console.log(`ok  ${name}`);
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
  }
}

await check("con la nube, los avisos dicen que cambia en todos los aparatos", () => {
  for (const kind of ["reset", "import", "restore"]) {
    assert.match(destructiveConfirm(kind, { cloudOn: true }), /nube y en tus otros aparatos/, kind);
    assert.doesNotMatch(destructiveConfirm(kind, { cloudOn: false }), /nube/, kind);
  }
  assert.match(destructiveConfirm("reset", { cloudOn: true }), /Descargar JSON/);
  assert.match(destructiveConfirm("import", { backup: { label: "antes de empezar de cero" }, replacesBackup: true }), /reemplaza el que ya tenías \(antes de empezar de cero\)/);
  assert.doesNotMatch(destructiveConfirm("import", { backup: { label: "x" }, replacesBackup: false }), /reemplaza/);
  assert.match(destructiveConfirm("import", { clientStore: false }), /data\/backups/);
  assert.doesNotMatch(destructiveConfirm("import", {}), /No se puede deshacer/);
});

let state = await clientApi.state();
state = await clientApi.createTxn({ monthId: state.activeMonth.id, week: 1, section: "variable", name: "Dato real", amount: 42 });
const real = clientApi.exportModel();

await check("empezar de cero guarda el hogar real como respaldo", async () => {
  await clientApi.resetToSeed();
  assert.equal(clientApi.backupInfo().label, "antes de empezar de cero");
  assert.ok(isBlankHousehold(clientApi.exportModel()));
});

await check("importar sobre un hogar vacío no pisa el respaldo real", async () => {
  const wrong = clientApi.exportModel(); // otro hogar vacío, como un JSON equivocado
  await clientApi.importModel(wrong, { replace: true });
  assert.equal(clientApi.backupInfo().label, "antes de empezar de cero", "el respaldo sigue siendo el de los datos reales");
  await clientApi.restoreBackup();
  const names = clientApi.exportModel().txns.map((t) => t.name);
  assert.ok(names.includes("Dato real"), "restaurar devuelve los datos reales");
});

await check("si el respaldo no cabe, no se reemplaza nada", async () => {
  full = true;
  const before = JSON.stringify(clientApi.exportModel());
  await assert.rejects(async () => clientApi.resetToSeed(), /almacenamiento del navegador está lleno/);
  await assert.rejects(async () => clientApi.importModel(real, { replace: true }), /almacenamiento del navegador está lleno/);
  assert.equal(JSON.stringify(clientApi.exportModel()), before, "el hogar sigue igual");
  full = false;
});

await check("con sesión el aviso de nube aparece aunque la sincronización esté en error", () => {
  assert.equal(cloudOnFor({ state: "error", email: "a@b.com" }), true);
  assert.equal(cloudOnFor({ state: "offline", email: "a@b.com" }), true);
  assert.equal(cloudOnFor({ state: "ok", email: "a@b.com" }), true);
  assert.equal(cloudOnFor({ state: "choose", email: "a@b.com" }), true);
  assert.equal(cloudOnFor({ state: "offline", email: "" }), false, "apertura local sin sesión no es nube");
  assert.equal(cloudOnFor({ state: "signed-out", email: "" }), false);
  assert.equal(cloudOnFor({ state: "needs-config", email: "" }), false);
  assert.equal(cloudOnFor(null), false);
});

await check("un hogar solo con ajustes no está vacío", async () => {
  await clientApi.resetToSeed();
  const blank = clientApi.exportModel();
  assert.ok(isBlankHousehold(blank), "recién empezado de cero sí está vacío");
  const withFund = structuredClone(blank);
  withFund.settings.emergencyFund = 500;
  assert.equal(isBlankHousehold(withFund), false, "fondo de emergencia es dato");
  const withStrategy = structuredClone(blank);
  withStrategy.settings.strategy = "Bola de nieve";
  assert.equal(isBlankHousehold(withStrategy), false, "estrategia es dato");
  const withPaycheck = structuredClone(blank);
  withPaycheck.settings.paycheck = { amount: 800, every: "semana" };
  assert.equal(isBlankHousehold(withPaycheck), false, "cheque es dato");
  const withName = structuredClone(blank);
  withName.household.name = "Casa Sosa";
  assert.equal(isBlankHousehold(withName), false, "nombre del hogar es dato");
  const withCategory = structuredClone(blank);
  withCategory.categories[0].name = "Trabajo";
  assert.equal(isBlankHousehold(withCategory), false, "categoría renombrada es dato");
  const withCycle = structuredClone(blank);
  withCycle.cycleHistory = [{ id: 1, at: "2026-12-19" }];
  assert.equal(isBlankHousehold(withCycle), false, "historial de ciclos es dato");
});

await check("restaurar una copia deja respaldo previo y devuelve esos movimientos", async () => {
  await clientApi.resetToSeed();
  store.delete(HISTORY_KEY);
  let state = await clientApi.state();
  state = await clientApi.createTxn({ monthId: state.activeMonth.id, week: 1, section: "variable", name: "Copia vieja", amount: 7 });
  const older = clientApi.exportModel();
  recordDailyCopy(older, { now: new Date(2026, 11, 14, 10) });
  await clientApi.createTxn({ monthId: state.activeMonth.id, week: 1, section: "variable", name: "Lo de ahora", amount: 9 });
  const copy = clientApi.listBackupCopies().find((row) => row.day === "2026-12-14");
  assert.ok(copy, "la copia del 14 de diciembre sigue en el historial");
  assert.equal(copy.txnCount, 1);
  await clientApi.restoreBackupCopy(copy.id);
  assert.equal(clientApi.backupInfo().label, "antes de restaurar una copia");
  const names = clientApi.exportModel().txns.map((txn) => txn.name);
  assert.deepEqual(names, ["Copia vieja"]);
  assert.ok(clientApi.listBackupCopies().some((row) => row.day === "2026-12-14"), "restaurar no borra el historial");
});

await check("un hogar vacío no pisa el historial de copias", async () => {
  const before = store.get(HISTORY_KEY);
  await clientApi.resetToSeed();
  assert.equal(store.get(HISTORY_KEY), before, "empezar de cero no reescribe las copias");
  const copy = clientApi.listBackupCopies().find((row) => row.day === "2026-12-14");
  assert.equal(copy.txnCount, 1);
});

await check("la cuota llena del historial no borra copias anteriores", async () => {
  const before = store.get(HISTORY_KEY);
  const daysBefore = clientApi.listBackupCopies().map((row) => row.day);
  historyFull = true;
  const state = await clientApi.state();
  await clientApi.createTxn({ monthId: state.activeMonth.id, week: 1, section: "variable", name: "No entra en el historial", amount: 3 });
  historyFull = false;
  assert.equal(store.get(HISTORY_KEY), before, "un historial que no cabe se deja como estaba");
  assert.deepEqual(clientApi.listBackupCopies().map((row) => row.day), daysBefore);
});

await check("una sola copia sobre el techo conserva el historial previo", () => {
  const before = store.get(HISTORY_KEY);
  const live = store.get(STORAGE_KEY);
  const model = structuredClone(clientApi.exportModel());
  model.txns[0].name = "Q".repeat(HISTORY_MAX_CHARS + 1);
  const result = recordDailyCopy(model, { now: new Date(2026, 11, 25, 10) });
  assert.equal(result.status, "too-large");
  assert.equal(store.get(HISTORY_KEY), before);
  assert.equal(store.get(STORAGE_KEY), live);
  assert.ok(before.length <= HISTORY_MAX_CHARS);
});

await check("importar un JSON sin formatVersion sigue funcionando", async () => {
  const current = clientApi.exportModel();
  const legacy = { ...current, txns: [...current.txns, { ...current.txns[0], id: 99, name: "Sin versión" }] };
  delete legacy.formatVersion;
  const normalized = normalizeImportModel(legacy);
  assert.equal(normalized.formatVersion, undefined);
  assert.ok(normalized.txns.some((txn) => txn.name === "Sin versión"));
  const versioned = normalizeImportModel(withFormatVersion(legacy));
  assert.ok(versioned.txns.some((txn) => txn.name === "Sin versión"));
  assert.equal(exportJsonName(new Date(2026, 11, 21)), "panel-financiero-2026-12-21.json");
});

await check("la base local copia el día, no pisa con un hogar vacío y restaura", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "panel-db-backup-"));
  const dbFile = path.join(dir, "panel.db");
  const backupsDir = path.join(dir, "backups");
  const database = openDb(dbFile);
  try {
    const now = new Date(2026, 11, 21, 12);
    const saved = captureDailyDbBackup(database, { dbPath: dbFile, backupsDir, now });
    assert.equal(saved.status, "saved");
    const listed = listDailyDbBackups({ backupsDir });
    assert.equal(listed.length, 1);
    assert.ok(listed[0].txnCount > 0, "la copia cuenta los movimientos");
    const bytes = fs.readFileSync(listed[0].file);
    replaceModel(database, seedToModel(initialData(now)));
    const skipped = captureDailyDbBackup(database, { dbPath: dbFile, backupsDir, now: new Date(2026, 11, 21, 18) });
    assert.equal(skipped.status, "skipped-blank");
    assert.deepEqual(fs.readFileSync(listed[0].file), bytes, "un hogar vacío no pisa la copia del día");

    const good = readDailyDbBackup("2026-12-21", { backupsDir });
    assert.ok(good.txns.length > 0);
    replaceModel(database, good);
    const failed = captureDailyDbBackup(database, { dbPath: path.join(dir, "no-existe.db"), backupsDir, now });
    assert.equal(failed.status, "failed");
    assert.deepEqual(fs.readFileSync(path.join(backupsDir, dailyDbName("2026-12-21"))), bytes, "un fallo no borra la copia anterior");

    for (const day of ["2026-11-08", "2026-11-01", "2026-12-13", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]) {
      fs.copyFileSync(listed[0].file, path.join(backupsDir, dailyDbName(day)));
    }
    const pruned = pruneDailyDbBackups({ backupsDir, now });
    assert.ok(pruned.kept.includes("2026-12-21"));
    assert.ok(pruned.kept.includes("2026-12-13"));
    assert.ok(pruned.kept.includes("2026-11-08"));
    assert.ok(pruned.removed.includes("2026-11-01"), "una semana fuera de las 8 se suelta");
    const restored = readDailyDbBackup("2026-11-08", { backupsDir });
    assert.ok(restored.household?.name, "restaurar lee el hogar de esa copia");
  } finally {
    database.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await check("restaurar una copia invalida el deshacer pendiente", async () => {
  await clientApi.resetToSeed();
  store.delete(HISTORY_KEY);
  let state = await clientApi.state();
  state = await clientApi.createTxn({ monthId: state.activeMonth.id, week: 1, section: "variable", name: "Copia guardada", amount: 5 });
  recordDailyCopy(clientApi.exportModel(), { now: new Date(2026, 11, 14, 10) });
  const txn = clientApi.exportModel().txns.find((row) => row.name === "Copia guardada");
  clientApi.beginUndoGroup("borrado");
  const afterDelete = await clientApi.deleteTxn(txn.id);
  assert.ok(afterDelete.undo, "hay un deshacer pendiente tras borrar");
  await clientApi.restoreBackupCopy("2026-12-14");
  const after = await clientApi.state();
  assert.equal(after.undo, null, "restaurar invalida el deshacer viejo");
  assert.ok(clientApi.exportModel().txns.some((row) => row.name === "Copia guardada"));
});

await check("al cerrar sesión el historial no queda para la siguiente persona", async () => {
  assert.ok(clientApi.listBackupCopies().length > 0, "hay copias antes de salir");
  clientApi.takeOutForSignOut();
  assert.deepEqual(clientApi.listBackupCopies(), [], "sin copias ajenas tras cerrar sesión");
  assert.equal(store.has(HISTORY_KEY), false);
});

await check("si lo guardado está corrupto, no se reemplaza nada", async () => {
  store.set(STORAGE_KEY, "{esto no es json");
  await assert.rejects(async () => clientApi.importModel(real, { replace: true }), /no se puede leer/);
  await assert.rejects(async () => clientApi.resetToSeed(), /no se puede leer/);
  assert.equal(store.get(STORAGE_KEY), "{esto no es json", "el payload corrupto queda intacto para rescatarlo");
  assert.equal(clientApi.backupCurrent("prueba"), "unreadable");
});

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("verify-guia-respaldo: ok");
