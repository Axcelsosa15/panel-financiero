/**
 * Guía: avisos de la nube y respaldo seguro (problema 2 de la revisión del user flow).
 *
 * 1) Con la cuenta conectada, Empezar de cero, Importar y Restaurar se suben a
 *    la nube y llegan a los otros aparatos: el aviso lo dice.
 * 2) Un hogar vacío no pisa el único respaldo (empezar de cero y luego
 *    importar un JSON equivocado ya no borra los datos de verdad).
 * 3) Si el respaldo no cabe, no se reemplaza nada.
 */
import assert from "node:assert/strict";
import { destructiveConfirm } from "../src/ayudaStats.js";

let full = false;
const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => {
    if (full && key.endsWith(".respaldo")) {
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

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("verify-guia-respaldo: ok");
