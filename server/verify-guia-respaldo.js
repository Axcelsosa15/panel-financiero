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
import assert from "node:assert/strict";
import { cloudOnFor, destructiveConfirm } from "../src/ayudaStats.js";
import { STORAGE_KEY } from "../src/storageSafety.js";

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
