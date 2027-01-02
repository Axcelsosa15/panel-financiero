/**
 * Datos que se podían perder sin aviso:
 *  - dos aparatos cambian lo mismo: el valor descartado se guarda y se puede usar;
 *  - restaurar el respaldo copia antes lo de ahora;
 *  - lo anotado mientras se restaura una versión de la nube no se pisa;
 *  - si la nube no cambió, no se baja el hogar;
 *  - lo que no se puede leer se puede descargar;
 *  - «Deshacer» aguanta lo que llega de otro aparato;
 *  - las copias viven en IndexedDB, y al salir de la cuenta se borran.
 *
 * Usa la librería real de Supabase con un `fetch` falso y un almacén de copias
 * en memoria: IndexedDB de verdad la prueba verify-datos-perdidos-browser.mjs.
 */
import assert from "node:assert/strict";

const store = new Map();
let topeLocal = Infinity;
let failSyncStamp = false;
let failSyncBase = false;
let failBackup = false;
let failBackupRead = false;
let failStash = false;
let failModelClear = false;
let failBackupClear = false;
let failHistoryMarkerRead = false;
let failHistoryMarkerClear = false;
let failHistoryMarkerWrite = false;
let failHistoryClear = false;
globalThis.localStorage = {
  getItem: (key) => {
    if (failHistoryMarkerRead && key.endsWith(".historial-por-borrar")) throw new Error("marca ilegible");
    if (failBackupRead && key.endsWith(".respaldo")) {
      failBackupRead = false;
      throw new Error("lectura de respaldo falló");
    }
    return store.has(key) ? store.get(key) : null;
  },
  setItem: (key, value) => {
    if (failModelClear && key === "panel-financiero-model-v1") return;
    if (failHistoryMarkerWrite && key.endsWith(".historial-por-borrar")) return;
    if(failBackup === "silent" && key.endsWith(".respaldo")) return;
    if(failBackup === "readback" && key.endsWith(".respaldo")) {
      store.set(key, String(value));
      failBackupRead = true;
      return;
    }
    if(failBackup && key.endsWith(".respaldo")) throw Object.assign(new Error("lleno"),{name:"QuotaExceededError"});
    if(failStash === "silent" && key.includes(".pendiente.")) return;
    if(failStash && key.includes(".pendiente.")) throw Object.assign(new Error("lleno"),{name:"QuotaExceededError"});
    if(failSyncStamp && key.endsWith(".sync-status")) throw Object.assign(new Error("lleno"),{name:"QuotaExceededError"});
    if(failSyncBase && key.endsWith(".sync") && JSON.parse(value).base) throw Object.assign(new Error("lleno"),{name:"QuotaExceededError"});
    const total = [...store].reduce((sum, [k, v]) => sum + (k === key ? 0 : v.length), String(value).length);
    if (total > topeLocal) throw Object.assign(new Error("lleno"), { name: "QuotaExceededError" });
    store.set(key, String(value));
  },
  removeItem: (key) => { if (failBackupClear && key.endsWith(".respaldo")) return; if(failHistoryClear && key.endsWith(".historial")) return; if(failHistoryMarkerClear && key.endsWith(".historial-por-borrar")) return; store.delete(key); },
  key: (index) => [...store.keys()][index] ?? null,
  get length() { return store.size; },
};
const sesion = new Map();
globalThis.sessionStorage = { getItem: (k) => sesion.get(k) ?? null, setItem: (k, v) => sesion.set(k, v), removeItem: (k) => sesion.delete(k) };
const noop = () => {};
globalThis.window = { addEventListener: noop, removeEventListener: noop, dispatchEvent: noop, location: { search: "", pathname: "/", hash: "", origin: "http://localhost" }, history: { replaceState: noop }, matchMedia: () => ({ matches: false }) };
globalThis.document = { addEventListener: noop, visibilityState: "hidden" };

const { STORAGE_KEY, BACKUP_KEY, readDamagedText, readModel } = await import("../src/storageSafety.js");
const { HISTORY_KEY, recordDailyCopy, listDailyCopies, readDailyCopiesStatus, clearHistoryKey } = await import("../src/backupHistory.js");
const { clientApi } = await import("../src/clientStore.js");
const { mergeModels } = await import("../src/sync/merge.js");
const { guardarChoques, leerChoques, MAX_CHOQUES } = await import("../src/sync/choques.js");
const { tituloChoque, valorChoque } = await import("../src/sync/textoChoque.js");
const copias = await import("../src/copiasDb.js");
const cloud = await import("../src/sync/cloud.js");

const failures = [];
async function check(name, fn) {
  try {
    await fn();
    console.log(`ok  ${name}`);
  } catch (error) {
    failures.push(`${name}: ${error.stack}`);
  }
}
const clone = (value) => structuredClone(value);
const esperar = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
async function hasta(cumple, que) {
  for (let i = 0; i < 300; i += 1) {
    if (await cumple()) return;
    await esperar(10);
  }
  throw new Error(`no llegó a tiempo: ${que}`);
}

/** Hogar de prueba con un gasto, una transferencia y una deuda. */
let base;
{
  const estado = await clientApi.state();
  const month = clientApi.exportModel().months[0];
  base = clientApi.exportModel();
  const date = `${month.year}-${String(month.month).padStart(2, "0")}-10`;
  const fila = (id, extra) => ({ id, monthId: month.id, week: 2, section: "variable", name: "Comida", date, time: null, mood: null, amount: 10, notes: null, paid: null, method: null, sortOrder: id, accountId: null, transferGroupId: null, transferLeg: null, ...extra });
  base.accounts = [{ id: 1, name: "Banco", kind: "banco", openingBalance: 100, sortOrder: 1 }, { id: 2, name: "Efectivo", kind: "efectivo", openingBalance: 0, sortOrder: 2 }];
  base.debts = [{ id: 1, name: "Tarjeta", currentBalance: 500, minPayment: 25, sortOrder: 1, sourceRow: 18 }];
  base.txns = [fila(1), fila(2, { amount: 20, name: "Gas" }),
    fila(3, { section: "transferencia", name: null, amount: 30, accountId: 1, transferGroupId: 3, transferLeg: "out" }),
    fila(4, { section: "transferencia", name: null, amount: 30, accountId: 2, transferGroupId: 3, transferLeg: "in" })];
  assert.ok(estado);
}
const poner = (model) => clientApi.applySyncedModel(model);
const cambiar = (model, fn) => { const otro = clone(model); fn(otro); return otro; };
/** Une como cloud.js y deja el resultado en este aparato. */
function unir(comun, local, nube) {
  const choques = [];
  const unido = guardarChoques(mergeModels(comun, local, nube, choques), choques, "2026-12-24T10:00:00.000Z");
  poner(unido);
  return leerChoques(clientApi.exportModel().settings);
}

/* ---------- 11 · dos aparatos cambian lo mismo ---------- */

await check("el valor descartado queda guardado y «Usar» lo pone", async () => {
  const [choque, ...mas] = unir(base, cambiar(base, (m) => { m.txns[0].amount = 50; }), cambiar(base, (m) => { m.txns[0].amount = 45; }));
  assert.equal(mas.length, 0);
  assert.deepEqual([choque.lista, choque.fila, choque.ruta, choque.queda, choque.descartado], ["txns", 1, ["amount"], 50, 45]);
  assert.equal(tituloChoque(choque), "Comida: monto");
  assert.equal(valorChoque(choque, choque.descartado), "$45");
  assert.equal(clientApi.exportModel().txns[0].amount, 50, "quién gana no cambia");
  await clientApi.resolveSyncConflict(choque.id, { usar: true });
  assert.equal(clientApi.exportModel().txns[0].amount, 45);
  assert.equal("syncConflicts" in clientApi.exportModel().settings, false, "el aviso se va");
});

await check("«Dejar como está» quita el aviso y no toca el dato", async () => {
  const [choque] = unir(base, cambiar(base, (m) => { m.debts[0].currentBalance = 400; }), cambiar(base, (m) => { m.debts[0].currentBalance = 450; }));
  await clientApi.resolveSyncConflict(choque.id);
  assert.equal(clientApi.exportModel().debts[0].currentBalance, 400);
  await assert.rejects(clientApi.resolveSyncConflict(choque.id), /ya se resolvió/);
});

await check("cambios en datos distintos no avisan", () => {
  assert.deepEqual(unir(base, cambiar(base, (m) => { m.txns[0].amount = 50; }), cambiar(base, (m) => { m.txns[0].notes = "x"; m.txns[1].amount = 9; })), []);
});

await check("una transferencia es un solo aviso y cambia sus dos partes", async () => {
  const monto = (n) => (m) => { m.txns[2].amount = n; m.txns[3].amount = n; };
  const choques = unir(base, cambiar(base, monto(31)), cambiar(base, monto(32)));
  assert.equal(choques.length, 1);
  await clientApi.resolveSyncConflict(choques[0].id, { usar: true });
  assert.deepEqual(clientApi.exportModel().txns.slice(2).map((t) => t.amount), [32, 32]);
});

await check("renombrar una deuda en los dos aparatos es un solo aviso", async () => {
  // Los pagos de una deuda van en la sección «deuda»: renombrar la deuda solo
  // arrastra esa sección (sprint I, AUD-033), no gastos de otra con el mismo nombre.
  const conPagos = cambiar(base, (m) => { for (const t of m.txns.slice(0, 2)) { t.name = "Tarjeta"; t.section = "deuda"; } });
  const nombre = (n) => (m) => { m.debts[0].name = n; m.txns[0].name = n; m.txns[1].name = n; };
  const choques = unir(conPagos, cambiar(conPagos, nombre("Visa A")), cambiar(conPagos, nombre("Visa B")));
  assert.equal(choques.length, 1);
  await clientApi.resolveSyncConflict(choques[0].id, { usar: true });
  const m = clientApi.exportModel();
  assert.deepEqual([m.debts[0].name, m.txns[0].name, m.txns[1].name], ["Visa B", "Visa B", "Visa B"]);
});

await check("ajustes, topes, fecha y cierre del día también se recuperan", async () => {
  const comun = cambiar(base, (m) => { m.settings.topes = [{ categoria: "Café", seccion: "variable", dia: 10, semana: null }]; m.settings.extraPayment = 5; });
  const dia = base.txns[0].date;
  const lado = (tope, extra, fecha, semana, nota) => (m) => {
    m.settings.topes = [{ categoria: "Café", seccion: "variable", dia: tope, semana: null }];
    m.settings.extraPayment = extra;
    m.txns[0].date = fecha;
    m.txns[0].week = semana;
    m.journal = [{ id: 1, date: dia, mood: "planeado", note: nota }];
  };
  const choques = unir(comun, cambiar(comun, lado(20, 6, dia.replace(/10$/, "02"), 1, "aquí")), cambiar(comun, lado(30, 7, dia.replace(/10$/, "25"), 4, "allá")));
  assert.deepEqual(choques.map((c) => [c.lista, ...c.ruta].join("/")).sort(), ["/settings/extraPayment", "journal", "settings.topes/variable:café", "txns/date"]);
  const tope=choques.find(c=>c.lista==="settings.topes");
  assert.equal(tope.queda.dia,20);assert.equal(tope.descartado.dia,30);
  for (const choque of choques) await clientApi.resolveSyncConflict(choque.id, { usar: true });
  const m = clientApi.exportModel();
  assert.equal(m.settings.extraPayment, 7);
  assert.equal(m.settings.topes[0].dia, 30);
  assert.deepEqual([m.txns[0].date, m.txns[0].week], [dia.replace(/10$/, "25"), 4]);
  assert.equal(m.journal[0].note, "allá");
  assert.equal(m.journal.length, 1);
});

await check("un reintento no repite el aviso y hay un máximo", () => {
  const choque = { lista: "txns", fila: 1, nombre: "", ruta: ["amount"], queda: 1, descartado: 2 };
  const una = guardarChoques(base, [choque]);
  assert.equal(leerChoques(guardarChoques(una, [choque]).settings).length, 1);
  const muchos = Array.from({ length: MAX_CHOQUES + 20 }, (_, i) => ({ ...choque, fila: 100 + i }));
  assert.equal(leerChoques(guardarChoques(base, muchos).settings).length, MAX_CHOQUES);
});

await check("si la fila ya no existe, se dice y se puede cerrar", async () => {
  const [choque] = unir(base, cambiar(base, (m) => { m.txns[0].amount = 50; }), cambiar(base, (m) => { m.txns[0].amount = 45; }));
  await clientApi.deleteTxn(1);
  await assert.rejects(clientApi.resolveSyncConflict(choque.id, { usar: true }), /ya no existe/);
  await clientApi.resolveSyncConflict(choque.id);
});

/* ---------- 17 · Deshacer con cambios de otro aparato ---------- */

await check("deshacer devuelve lo borrado y conserva lo que llegó de otro aparato", async () => {
  poner(base);
  clientApi.beginUndoGroup("baja");
  await clientApi.deleteTxn(1);
  const llega = cambiar(clientApi.exportModel(), (m) => { m.txns.push({ ...base.txns[1], id: 77, name: "Del móvil" }); });
  assert.ok(clientApi.applySyncedModel(llega, { conservarDeshacer: true }).undo, "sigue el botón");
  await clientApi.undo();
  assert.deepEqual(clientApi.exportModel().txns.map((t) => t.id).sort((a, b) => a - b), [1, 2, 3, 4, 77]);
});

await check("si lo que llega choca con la foto, no se ofrece deshacer", async () => {
  poner(base);
  // En la misma acción se borró una fila y se cambió otra; esa otra también cambió en la nube.
  clientApi.beginUndoGroup("baja 2");
  await clientApi.deleteTxn(1);
  await clientApi.patchTxn(2, { amount: 99 });
  const llega = cambiar(clientApi.exportModel(), (m) => { m.txns[0].amount = 77; });
  assert.equal(clientApi.applySyncedModel(llega, { conservarDeshacer: true }).undo, null);
});

/* Una entrada vieja parcialmente dañada puede contener datos rescatables. */
await check("una copia diaria nueva no borra las entradas históricas parcialmente dañadas", () => {
  store.clear();
  const valid = { day: "2026-12-20", savedAt: "2026-12-20T10:00:00.000Z", model: base };
  const partial = { day: "2026-12-21", model: { household: base.household, txns: base.txns } };
  const raw = JSON.stringify({ copies: [valid, partial] });
  store.set(HISTORY_KEY, raw);
  assert.equal(readDailyCopiesStatus().incomplete, true);
  assert.equal(listDailyCopies().length, 1);
  assert.equal(recordDailyCopy(base, { now: new Date("2026-12-22T12:00:00.000Z") }).status, "kept-unreadable");
  assert.equal(store.get(HISTORY_KEY), raw, "mantener el dato parcialmente rescatable");
});
await check("la migración a IndexedDB conserva el historial local parcialmente dañado", () => {
  store.clear();
  const valid = { day: "2026-12-20", savedAt: "2026-12-20T10:00:00.000Z", model: base };
  const partial = { day: "2026-12-21", model: { household: base.household, txns: base.txns } };
  const raw = JSON.stringify({ copies: [valid, partial] });
  store.set(HISTORY_KEY, raw);
  clearHistoryKey();
  assert.equal(store.get(HISTORY_KEY), raw, "migrar las entradas válidas no autoriza eliminar las demás");
  store.set(HISTORY_KEY, JSON.stringify({ copies: [valid] }));
  clearHistoryKey();
  assert.equal(store.has(HISTORY_KEY), false, "la migración completa sí puede liberar espacio");
});

/* ---------- 12 · restaurar copia antes lo de ahora ---------- */

for (const conDb of [false, true]) {
  const donde = conDb ? "IndexedDB" : "localStorage";
  const datos = new Map();
  let falla = false;
  const memoria = {
    poner: async (ficha, texto) => { if (falla) throw new Error("falla"); datos.set(ficha.clave, { ficha: clone(ficha), texto }); },
    texto: async (clave) => datos.get(clave)?.texto,
    fichas: async () => [...datos.values()].map((dato) => clone(dato.ficha)),
    quitar: async (claves) => { for (const clave of claves) datos.delete(clave); },
  };
  const usar = () => { store.clear(); datos.clear(); falla = false; copias.usarAlmacenDeCopias(conDb ? memoria : null); poner(base); };

  await check(`${donde}: restaurar el respaldo deja copia de lo de ahora, y se puede volver`, async () => {
    usar();
    await clientApi.importModel(cambiar(base, (m) => { m.household.name = "Importado"; }), { replace: true });
    assert.equal(clientApi.backupInfo().label, "antes de importar JSON");
    await clientApi.createTxn({ monthId: base.months[0].id, week: 1, section: "variable", name: "Anotado después", amount: 3 });
    await clientApi.restoreBackup();
    assert.equal(clientApi.exportModel().household.name, base.household.name);
    assert.equal(clientApi.backupInfo().label, "antes de restaurar el respaldo");
    await clientApi.restoreBackup();
    assert.ok(clientApi.exportModel().txns.some((t) => t.name === "Anotado después"), "lo de antes de restaurar vuelve");
  });

  await check(`${donde}: probar respaldo lee datos reales sin cambiar hogar o copia`, async () => {
    usar();
    await clientApi.importModel(cambiar(base, (m) => { m.household.name = "Importado"; }), { replace: true });
    const antes = [store.get(STORAGE_KEY), store.get(BACKUP_KEY)];
    const dbAntes = [...datos];
    const probado = await clientApi.inspectBackup();
    assert.equal(probado.txnCount, base.txns.length);
    assert.equal(probado.accountCount, base.accounts.length);
    assert.equal(probado.savedAt, clientApi.backupInfo().savedAt);
    assert.deepEqual([store.get(STORAGE_KEY), store.get(BACKUP_KEY)], antes);
    assert.deepEqual([...datos], dbAntes);
    if (conDb) {
      const ficha = JSON.parse(store.get(BACKUP_KEY));
      datos.delete(ficha.db);
    } else store.set(BACKUP_KEY, "JSON roto");
    const dañado = [store.get(STORAGE_KEY), store.get(BACKUP_KEY)];
    await assert.rejects(() => clientApi.inspectBackup(), /no se puede leer|No hay respaldo/);
    assert.deepEqual([store.get(STORAGE_KEY), store.get(BACKUP_KEY)], dañado);
  });

  await check(`${donde}: si no cabe la copia previa, no se restaura`, async () => {
    usar();
    await clientApi.importModel(cambiar(base, (m) => { m.household.name = "Importado"; }), { replace: true });
    const antes = [store.get(STORAGE_KEY), store.get(BACKUP_KEY)];
    falla = true;
    topeLocal = store.get(STORAGE_KEY).length;
    await assert.rejects(async () => clientApi.restoreBackup(), /almacenamiento del navegador está lleno/);
    topeLocal = Infinity;
    assert.deepEqual([store.get(STORAGE_KEY), store.get(BACKUP_KEY)], antes);
  });

  await check(`${donde}: el respaldo previo debe confirmarse incluso si la escritura no lanza excepción`, async () => {
    usar();
    await clientApi.importModel(cambiar(base, (m) => { m.household.name = "Importado"; }), { replace: true });
    const antes = [store.get(STORAGE_KEY), store.get(BACKUP_KEY)];
    const claves = [...datos.keys()];
    failBackup = "silent";
    try {
      await assert.rejects(async () => clientApi.restoreBackup(), /almacenamiento del navegador está lleno/);
      assert.deepEqual([store.get(STORAGE_KEY), store.get(BACKUP_KEY)], antes);
      assert.deepEqual([...datos.keys()], claves, "no dejar un respaldo nuevo inaccesible");
    } finally { failBackup = false; }
    await clientApi.restoreBackup();
    assert.equal(clientApi.exportModel().household.name, base.household.name);
    await clientApi.restoreBackup();
    assert.equal(clientApi.exportModel().household.name, "Importado", "se puede recuperar el hogar previo después del reintento");
  });

  await check(`${donde}: una lectura de confirmación fallida conserva el respaldo original y permite reintentar`, async () => {
    usar();
    await clientApi.importModel(cambiar(base, (m) => { m.household.name = "Importado"; }), { replace: true });
    const antes = [store.get(STORAGE_KEY), store.get(BACKUP_KEY)];
    const infoAnterior = clientApi.backupInfo();
    const textoAnterior = infoAnterior.db ? datos.get(infoAnterior.db)?.texto : null;
    failBackup = "readback";
    try {
      await assert.rejects(async () => clientApi.restoreBackup(), /almacenamiento del navegador está lleno/);
      assert.deepEqual([store.get(STORAGE_KEY), store.get(BACKUP_KEY)], antes);
      if (infoAnterior.db) assert.equal(datos.get(infoAnterior.db)?.texto, textoAnterior);
    } finally { failBackup = false; failBackupRead = false; }
    await clientApi.restoreBackup();
    assert.equal(clientApi.exportModel().household.name, base.household.name);
    await clientApi.restoreBackup();
    assert.equal(clientApi.exportModel().household.name, "Importado");
  });

  await check(`${donde}: cerrar sesión exige lectura y limpieza confirmadas`, async () => {
    for (const fallo of ["lectura","modelo","respaldo","historial",...(conDb?["marca"]:[])]) {
      usar();
      await clientApi.importModel(cambiar(base,m=>{m.household.name="Importado";}),{replace:true});
      store.set(HISTORY_KEY,JSON.stringify({copies:[]}));
      const antes=[store.get(STORAGE_KEY),store.get(BACKUP_KEY),store.get(HISTORY_KEY)];
      const generation=JSON.parse(store.get(STORAGE_KEY)).household.name;
      failBackupRead=fallo==="lectura";failModelClear=fallo==="modelo";failBackupClear=fallo==="respaldo";failHistoryClear=fallo==="historial";failHistoryMarkerWrite=fallo==="marca";
      try {
        assert.throws(()=>clientApi.takeOutForSignOut(),/No pude|No se pudo|No se confirmó/);
        assert.deepEqual([store.get(STORAGE_KEY),store.get(BACKUP_KEY),store.get(HISTORY_KEY)],antes,"copia y hogar conservados tras fallo");
        assert.equal(clientApi.exportModel().household.name,generation);
      } finally { failBackupRead=false;failModelClear=false;failBackupClear=false;failHistoryClear=false;failHistoryMarkerWrite=false; }
      const resultado=clientApi.takeOutForSignOut();
      assert.ok(resultado.backup);
      assert.equal(store.has(BACKUP_KEY),false);
      assert.notEqual(clientApi.exportModel().household.name,"Importado");
    }
  });

  if (!conDb) continue;

  await check("IndexedDB: si falla la lectura de una ficha recién escrita, no borrar su texto", async () => {
    usar();
    const texto = store.get(STORAGE_KEY);
    failBackup = "readback";
    try {
      assert.equal(await copias.guardarRespaldo(texto, { label: "lectura no confirmada" }), false);
      const info = JSON.parse(store.get(BACKUP_KEY));
      assert.equal(datos.get(info.db)?.texto, texto, "la ficha posiblemente escrita conserva su texto");
    } finally { failBackup = false; failBackupRead = false; }
  });

  /* ---------- 15 · copias en IndexedDB ---------- */

  await check("el respaldo ya no ocupa localStorage", async () => {
    usar();
    await clientApi.resetToSeed();
    assert.ok(store.get(BACKUP_KEY).length < 200, "aquí solo queda la ficha");
    await clientApi.restoreBackup();
    assert.equal(clientApi.exportModel().txns.length, base.txns.length);
  });

  await check("lo anotado mientras se escribe el respaldo también entra en él", async () => {
    usar();
    const seguir = clientApi.resetToSeed();
    await clientApi.createTxn({ monthId: base.months[0].id, week: 1, section: "variable", name: "Justo ahora", amount: 3 });
    await seguir;
    assert.equal(clientApi.exportModel().txns.length, 0);
    await clientApi.restoreBackup();
    assert.ok(clientApi.exportModel().txns.some((t) => t.name === "Justo ahora"));
  });

  await check("la copia del día se escribe aparte, se lista y se restaura", async () => {
    usar();
    await clientApi.createTxn({ monthId: base.months[0].id, week: 1, section: "variable", name: "Para la copia", amount: 3 });
    await hasta(async () => (await clientApi.listBackupCopies()).length === 1, "copia del día");
    assert.equal(store.has(HISTORY_KEY), false);
    const [copia] = await clientApi.listBackupCopies();
    assert.equal(copia.txnCount, base.txns.length + 1);
    await clientApi.importModel(cambiar(base, (m) => { m.txns = []; }), { replace: true });
    await clientApi.restoreBackupCopy(copia.id);
    assert.ok(clientApi.exportModel().txns.some((t) => t.name === "Para la copia"));
  });

  await check("se quedan 7 días y una por semana, sin tope de tamaño", async () => {
    usar();
    const texto = "x".repeat(1_100_000);
    for (let i = 0; i < 70; i += 1) {
      const dia = new Date(2026, 9, 1 + i, 12);
      const day = `${dia.getFullYear()}-${String(dia.getMonth() + 1).padStart(2, "0")}-${String(dia.getDate()).padStart(2, "0")}`;
      await copias.guardarCopiaDelDia({ day, savedAt: dia.toISOString(), txnCount: 1, texto, now: dia });
    }
    const dias = [...datos.keys()].filter((clave) => clave.startsWith("dia:"));
    assert.ok(dias.length >= 13 && dias.length <= 15, `quedan ${dias.length}`);
  });

  await check("al salir de la cuenta no queda ninguna copia, ni con la app cerrada a medias", async () => {
    usar();
    await clientApi.importModel(cambiar(base, (m) => { m.household.name = "Otro"; }), { replace: true });
    await copias.guardarCopiaDelDia({ day: "2026-12-20", savedAt: "2026-12-20T10:00:00Z", txnCount: 1, texto: "{}" });
    clientApi.takeOutForSignOut();
    await clientApi.forgetLooseBackups();
    assert.deepEqual([...datos.keys()], []);
    assert.equal(store.has(copias.BORRAR_KEY), false);
    // Se cerró antes de borrar: quedó la marca y la copia. Lo primero al abrir es terminar.
    datos.set("dia:2026-12-20", { ficha: { clave: "dia:2026-12-20", day: "2026-12-20" }, texto: "{}" });
    store.set(copias.BORRAR_KEY, "1");
    assert.deepEqual(await clientApi.listBackupCopies(), []);
  });

  await check("una marca de historial no confirmada bloquea la operación hasta reintentar", async () => {
    usar();
    await copias.guardarCopiaDelDia({day:"2026-12-20",savedAt:"2026-12-20T10:00:00Z",txnCount:1,texto:JSON.stringify(base)});
    store.set(copias.BORRAR_KEY,"1");
    failHistoryMarkerRead=true;
    try { await assert.rejects(()=>copias.listarCopiasDelDia(),/marca ilegible/); }
    finally { failHistoryMarkerRead=false; }
    failHistoryMarkerClear=true;
    try { await assert.rejects(()=>copias.listarCopiasDelDia(),/No se confirmó el fin/); }
    finally { failHistoryMarkerClear=false; }
    assert.equal(store.get(copias.BORRAR_KEY),"1");
    assert.deepEqual(await copias.listarCopiasDelDia(),[]);
    assert.equal(store.has(copias.BORRAR_KEY),false);
  });

  await check("quien sale conserva su respaldo y al volver lo recupera", async () => {
    usar();
    await clientApi.importModel(cambiar(base, (m) => { m.household.name = "Otro"; }), { replace: true });
    const { backup } = clientApi.takeOutForSignOut();
    store.set(`${STORAGE_KEY}.pendiente.alguien`, JSON.stringify({ model: null, meta: null, backup }));
    await clientApi.forgetLooseBackups();
    assert.equal(clientApi.backupInfo(), null);
    clientApi.restoreBackupEntry(backup);
    await clientApi.restoreBackup();
    assert.equal(clientApi.exportModel().household.name, base.household.name);
  });

  await check("una copia diaria fallida después de salir no devuelve los datos del dueño anterior", async () => {
    usar();
    let rechazarCopia;
    const copiaEnCurso = new Promise((_, reject) => { rechazarCopia = reject; });
    let iniciada = false;
    copias.usarAlmacenDeCopias({
      ...memoria,
      poner: async (ficha, texto) => {
        if (ficha.clave.startsWith("dia:")) {
          iniciada = true;
          await copiaEnCurso;
        }
        return memoria.poner(ficha, texto);
      },
    });
    await clientApi.patchTxn(1, { amount: 7.25 });
    await hasta(() => iniciada, "la copia del dueño está escribiéndose");
    clientApi.takeOutForSignOut();
    assert.equal(store.has(HISTORY_KEY), false, "el historial quedó vacío al salir");
    rechazarCopia(new Error("IndexedDB se cerró al pasar a segundo plano"));
    await clientApi.listBackupCopies();
    await esperar(20);
    assert.equal(store.has(HISTORY_KEY), false, "no reaparece el historial de la cuenta que salió");
    assert.equal((await clientApi.listBackupCopies()).length, 0);
    // If the household has not changed, fallback is still useful.
    copias.usarAlmacenDeCopias({ ...memoria, poner: async () => { throw new Error("falla"); } });
    poner(cambiar(base, (m) => { m.txns[0].amount = 8.75; }));
    await hasta(() => store.has(HISTORY_KEY), "la copia actual se guarda localmente si falla IndexedDB");
    const history = JSON.parse(store.get(HISTORY_KEY));
    assert.equal(history.copies[0].model.txns[0].amount, 8.75);
  });

  await check("una restauración pendiente no instala datos del dueño anterior tras salir", async () => {
    for (const tipo of ["respaldo", "diaria"]) {
      usar();
      if (tipo === "respaldo") assert.equal(await clientApi.backupCurrent("Respaldo QA"), "saved");
      else await copias.guardarCopiaDelDia({ day: "2026-12-20", savedAt: "2026-12-20T10:00:00Z", txnCount: base.txns.length, texto: JSON.stringify(base) });
      let liberar;
      const espera = new Promise(resolve => { liberar = resolve; });
      let leida = false;
      copias.usarAlmacenDeCopias({
        ...memoria,
        texto: async clave => {
          const texto = await memoria.texto(clave);
          leida = true;
          await espera;
          return texto;
        },
      });
      const restaurar = tipo === "respaldo" ? clientApi.restoreBackup() : clientApi.restoreBackupCopy("2026-12-20");
      const rechazo = assert.rejects(restaurar, /El hogar cambió.*No se restauró/i);
      await hasta(() => leida, "lectura de la copia pendiente");
      clientApi.takeOutForSignOut();
      const siguiente = cambiar(base, m => { m.household.name = "Siguiente cuenta"; m.txns[0].amount = 8.75; });
      poner(siguiente);
      liberar();
      await rechazo;
      assert.equal(clientApi.exportModel().household.name, "Siguiente cuenta", tipo);
      assert.equal(clientApi.exportModel().txns[0].amount, 8.75, tipo);
      assert.equal(clientApi.backupInfo(), null, "sin respaldo ajeno en la cuenta nueva");
      await clientApi.listBackupCopies();
    }
  });

  await check("un reemplazo pendiente tampoco puede guardar un respaldo en otro hogar", async () => {
    usar();
    let liberar;
    const espera = new Promise(resolve => { liberar = resolve; });
    let iniciada = false;
    copias.usarAlmacenDeCopias({
      ...memoria,
      poner: async (ficha, texto) => {
        if (ficha.clave.startsWith("respaldo:")) {
          iniciada = true;
          await espera;
        }
        return memoria.poner(ficha, texto);
      },
    });
    const reset = clientApi.resetToSeed();
    const rechazo = assert.rejects(reset, /El hogar cambió.*No se restauró/i);
    await hasta(() => iniciada, "escritura del respaldo pendiente");
    clientApi.takeOutForSignOut();
    poner(cambiar(base, m => { m.household.name = "Otro hogar"; m.txns[0].amount = 8.75; }));
    liberar();
    await rechazo;
    assert.equal(clientApi.exportModel().household.name, "Otro hogar");
    assert.equal(clientApi.exportModel().txns[0].amount, 8.75);
    assert.equal(clientApi.backupInfo(), null, "no aparece un puntero a un respaldo del dueño anterior");
    await clientApi.listBackupCopies();
    assert.equal([...datos.keys()].some(k => k.startsWith("respaldo:")), false, "se retira la escritura tardía");
  });

  await check("si IndexedDB falla, el respaldo va a localStorage como antes", async () => {
    usar();
    falla = true;
    await clientApi.resetToSeed();
    assert.equal(JSON.parse(store.get(BACKUP_KEY)).model.txns.length, base.txns.length);
    await clientApi.restoreBackup();
    assert.equal(clientApi.exportModel().txns.length, base.txns.length);
  });
}
copias.usarAlmacenDeCopias(null);

/* ---------- 14 · descargar lo que no se puede leer ---------- */

await check("lo dañado se puede descargar tal cual, y el mensaje no manda a la consola", () => {
  store.clear();
  const roto = '{"household":{"name":"Casa"},"txns":[{"amount":12';
  store.set(STORAGE_KEY, roto);
  assert.equal(readDamagedText(), roto);
  const { error } = readModel();
  assert.match(error.message, /Descarga la copia dañada/);
  assert.doesNotMatch(error.message, /consola|Application|Local Storage/i);
  store.set(STORAGE_KEY, JSON.stringify(base));
  assert.equal(readDamagedText(), null, "si se lee bien no hay nada que rescatar");
});

/* ---------- 13 y 16 · la nube ---------- */

const USER = "11111111-2222-3333-4444-555555555555";
const versiones = new Map();
let fila = null;
let pedidos = [];
let alRestaurar = noop;
let rechazarSync = false;
let rechazarCommit = false;
let restoreFailure = null;
const responder = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  const cuerpo = init.body ? JSON.parse(init.body) : {};
  const subir = (model) => {
    fila = { rev: fila.rev + 1, model: clone(model), updated_at: "", device: "x" };
    versiones.set(fila.rev, clone(model));
    return responder({ applied: true, revision: fila.rev });
  };
  if (url.pathname.endsWith("/panel_state")) {
    if (rechazarSync) return responder({code:"XX000",message:"Prueba: error de sincronización"},500);
    const campos = url.searchParams.get("select").split(",").map((campo) => campo.trim());
    pedidos.push(campos.join(","));
    return responder([Object.fromEntries(campos.map((campo) => [campo, fila[campo]]))]);
  }
  if (url.pathname.endsWith("/rpc/panel_commit")) {
    pedidos.push("subir");
    if (rechazarCommit) return responder({code:"XX000",message:"Prueba: error al confirmar"},500);
    return cuerpo.p_expected_rev === fila.rev ? subir(cuerpo.p_model) : responder({ applied: false, revision: fila.rev });
  }
  if (url.pathname.endsWith("/rpc/panel_restore_revision")) {
    pedidos.push("restaurar");
    if(restoreFailure&&restoreFailure.revision===cuerpo.p_source_rev){
      await alRestaurar();
      if(restoreFailure.network)throw new TypeError("Failed to fetch");
      return responder({code:restoreFailure.code,message:restoreFailure.message},400);
    }
    const respuesta = subir(versiones.get(cuerpo.p_source_rev));
    await alRestaurar();
    return respuesta;
  }
  return responder([]);
};

async function entrar(model) {
  store.clear();
  fila = { rev: 5, model: clone(model), updated_at: "", device: "x" };
  versiones.clear();
  versiones.set(5, clone(model));
  store.set(STORAGE_KEY, JSON.stringify(model));
  store.set(`${STORAGE_KEY}.supabase`, JSON.stringify({ url: "https://ejemplo.supabase.co", key: "sb_publishable_ejemplo_de_prueba_123456" }));
  store.set("panel-financiero-auth", JSON.stringify({
    access_token: "x.y.z", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: 4102444800,
    user: { id: USER, email: "persona@ejemplo.com", aud: "authenticated", role: "authenticated" },
  }));
  store.set(`${STORAGE_KEY}.sync`, JSON.stringify({ userId: USER, baseRev: 5, base: model, dirty: false }));
  await cloud.start();
  assert.equal(cloud.getStatus().state, "ok", cloud.getStatus().message);
}

await check("L2-25: una sincronización confirmada persiste la fecha y solo confirma lo subido",async()=>{
  await entrar(base);
  const key=`${STORAGE_KEY}.sync-status`;
  const confirmado=cloud.getStatus().lastSync;
  assert.ok(confirmado);
  assert.equal(JSON.parse(store.get(key)).lastSync,confirmado);
  assert.equal(JSON.parse(store.get(key)).owner,USER);
  assert.equal(cloud.getStatus().pending,false);
  await clientApi.patchTxn(1,{amount:12.01});
  assert.equal(cloud.getStatus().pending,true);
  assert.equal(cloud.getStatus().lastSync,confirmado);
  rechazarSync=true;
  try{
    await cloud.syncNow();
    assert.ok(["error","offline"].includes(cloud.getStatus().state));
    assert.equal(cloud.getStatus().pending,true);
    assert.equal(cloud.getStatus().lastSync,confirmado);
    assert.equal(JSON.parse(store.get(key)).lastSync,confirmado);
  }finally{rechazarSync=false;}
  await cloud.syncNow();
  assert.equal(cloud.getStatus().pending,false);
  assert.equal(fila.model.txns.find(t=>t.id===1).amount,12.01);
  assert.equal(JSON.parse(store.get(key)).lastSync,cloud.getStatus().lastSync);
});

await check("L2-25: falta de espacio para la fecha no invalida el guardado ni inventa una fecha persistida",async()=>{
  await entrar(base);
  const key=`${STORAGE_KEY}.sync-status`;
  const record=JSON.parse(store.get(key));
  const ayer={...record,lastSync:"2026-12-24T09:12:00.000Z"};
  store.set(key,JSON.stringify(ayer));
  await clientApi.patchTxn(1,{amount:13.01});
  failSyncStamp=true;
  try{
    await cloud.syncNow();
    assert.equal(cloud.getStatus().state,"ok");
    assert.equal(cloud.getStatus().pending,false);
    assert.equal(fila.model.txns[0].amount,13.01);
    assert.deepEqual(JSON.parse(store.get(key)),ayer);
  } finally {failSyncStamp=false;}
  await cloud.signOut();
  assert.equal(cloud.getStatus().lastSync,null);
  assert.equal(cloud.getStatus().pending,null);
  assert.equal(store.has(key),false);
});

for (const failMode of [true, "silent"]) await check(`cerrar sesión sin confirmar hogar pendiente conserva sesión y datos (${failMode})`, async () => {
  await entrar(base);
  await clientApi.patchTxn(1, { amount: 7.25, accountId: 1 });
  const actual = store.get(STORAGE_KEY);
  const meta = store.get(`${STORAGE_KEY}.sync`);
  const auth = store.get("panel-financiero-auth");
  await clientApi.backupCurrent("respaldo por conservar");
  const respaldo = store.get(BACKUP_KEY);
  rechazarSync = true;
  failStash = failMode;
  try {
    await assert.rejects(() => cloud.signOut(), /No pude apartar.*no se cambiaron/i);
    assert.equal(store.get(STORAGE_KEY), actual);
    assert.equal(store.get(`${STORAGE_KEY}.sync`), meta);
    assert.equal(store.get(BACKUP_KEY), respaldo);
    assert.equal(store.get("panel-financiero-auth"), auth);
    assert.equal(cloud.usuarioActualId(), USER);
    assert.notEqual(cloud.getStatus().state, "signed-out");
    assert.equal(fila.model.txns[0].amount, 10, "el cambio tampoco llegó a la nube");
    assert.equal(cloud.deviceCopies(), 0);
    failStash = false;
    await cloud.signOut();
    const stash = JSON.parse(store.get(`${STORAGE_KEY}.pendiente.${USER}`));
    assert.equal(stash.model.txns[0].amount, 7.25, "el movimiento pendiente queda ligado a su dueño");
    assert.equal(stash.backup.label, "respaldo por conservar");
    assert.equal(cloud.getStatus().state, "signed-out");
    assert.equal(cloud.usuarioActualId(), null);
  } finally { failStash = false; rechazarSync = false; }
});

await check("volver a entrar conserva el respaldo apartado si no cabe al recuperarlo", async () => {
  await entrar(base);
  const auth = store.get("panel-financiero-auth");
  await clientApi.backupCurrent("respaldo para recuperar");
  await cloud.signOut();
  const key = `${STORAGE_KEY}.pendiente.${USER}`;
  const stash = store.get(key);
  assert.ok(JSON.parse(stash).backup);
  store.set("panel-financiero-auth", auth);
  failBackup = true;
  pedidos = [];
  try {
    await cloud.start();
    assert.equal(store.get(key), stash, "no consumir la única copia si no se pudo recuperar");
    assert.equal(cloud.getStatus().state, "signed-out");
    assert.match(cloud.getStatus().message, /respaldo/i);
    assert.deepEqual(pedidos, [], "no sincronizar mientras se recupera el respaldo");
  } finally { failBackup = false; }
  await cloud.start();
  assert.equal(cloud.usuarioActualId(), USER);
  assert.equal(clientApi.backupInfo().label, "respaldo para recuperar");
  assert.equal(store.has(key), false, "solo consumir al confirmar la recuperación");
});

await check("un respaldo IndexedDB apartado no desaparece si se rechaza su ficha sin excepción", async () => {
  await entrar(base);
  const auth = store.get("panel-financiero-auth");
  await cloud.signOut();
  const key = `${STORAGE_KEY}.pendiente.${USER}`;
  const backup = { db: "respaldo:prueba", label: "respaldo en IndexedDB", savedAt: "2026-12-20T10:00:00Z" };
  const stash = JSON.stringify({ model: null, meta: null, backup });
  store.set(key, stash);
  store.set("panel-financiero-auth", auth);
  failBackup = "silent";
  try {
    await cloud.start();
    assert.equal(store.get(key), stash);
    assert.equal(cloud.getStatus().state, "signed-out");
  } finally { failBackup = false; }
  await cloud.start();
  assert.equal(cloud.usuarioActualId(), USER);
  assert.deepEqual(JSON.parse(store.get(BACKUP_KEY)), backup);
  assert.equal(store.has(key), false);
});

for (const reshelve of [false, true]) await check(`la recuperación de cambios pendientes conserva el respaldo apartado (${reshelve ? "re-apartar" : "reintentar"})`, async () => {
  await entrar(base);
  const auth = store.get("panel-financiero-auth");
  await clientApi.backupCurrent("respaldo y cambios");
  await clientApi.patchTxn(1, { amount: 7.25, accountId: 1 });
  rechazarSync = true;
  try { await cloud.signOut(); } finally { rechazarSync = false; }
  const key = `${STORAGE_KEY}.pendiente.${USER}`;
  const stash = store.get(key);
  assert.equal(JSON.parse(stash).model.txns[0].amount, 7.25);
  store.set("panel-financiero-auth", auth);
  failBackup = true;
  try {
    await cloud.start();
    assert.equal(store.get(key), stash);
    assert.equal(clientApi.exportModel().txns[0].amount, 7.25, "los cambios instalados siguen ligados al dueño");
    assert.equal(JSON.parse(store.get(`${STORAGE_KEY}.sync`)).userId, USER);
    assert.equal(cloud.getStatus().state, "signed-out");
    if (reshelve) {
      await cloud.signOut(); // re-apartar después de un intento parcial
      assert.equal(JSON.parse(store.get(key)).backup.label, "respaldo y cambios");
      store.set("panel-financiero-auth", auth);
    }
  } finally { failBackup = false; }
  await cloud.start();
  assert.equal(cloud.usuarioActualId(), USER);
  assert.equal(clientApi.backupInfo().label, "respaldo y cambios");
  assert.equal(fila.model.txns[0].amount, 7.25);
  assert.equal(store.has(key), false);
});

for (const failMode of [true, "silent"]) await check(`otra cuenta no entra ni sincroniza sin confirmar hogar anterior (${failMode})`, async () => {
  await entrar(base);
  const auth = store.get("panel-financiero-auth");
  await clientApi.patchTxn(1, { amount: 7.25 });
  const actual = store.get(STORAGE_KEY);
  const meta = store.get(`${STORAGE_KEY}.sync`);
  const nueva = JSON.parse(auth);
  nueva.user = { ...nueva.user, id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", email: "otra@ejemplo.com" };
  store.set("panel-financiero-auth", JSON.stringify(nueva));
  failStash = failMode;
  pedidos = [];
  try {
    await cloud.start();
    assert.equal(cloud.getStatus().state, "signed-out", "la cuenta ajena no ve el panel");
    assert.match(cloud.getStatus().message, /No pude apartar/);
    assert.equal(cloud.usuarioActualId(), null);
    assert.equal(store.get(STORAGE_KEY), actual);
    assert.equal(store.get(`${STORAGE_KEY}.sync`), meta);
    assert.deepEqual(pedidos, [], "no lee ni escribe en la nube de la cuenta ajena");
    store.set("panel-financiero-auth", auth);
    failStash = false;
    await cloud.start();
    assert.equal(cloud.usuarioActualId(), USER);
    assert.equal(fila.model.txns[0].amount, 7.25, "el dueño puede entrar y recuperar el movimiento");
  } finally { failStash = false; }
});

await check("L2-25: elegir el hogar de la nube confirma la fecha solo después de elegir",async()=>{
  await entrar(base);
  const key=`${STORAGE_KEY}.sync-status`;
  store.delete(key);
  store.delete(`${STORAGE_KEY}.sync`);
  fila={...fila,model:cambiar(base,m=>{m.txns[0].amount=22.01;})};
  await cloud.start();
  assert.equal(cloud.getStatus().state,"choose");
  assert.equal(cloud.getStatus().lastSync,null);
  assert.equal(store.has(key),false);
  const revAntes = fila.rev;
  await cloud.resolveFirstLink("cloud");
  assert.equal(fila.rev, revAntes, "si ya es canónica, elegir nube no reescribe");
  assert.equal(cloud.getStatus().state,"ok");
  assert.equal(cloud.getStatus().pending,false);
  assert.equal(clientApi.exportModel().txns[0].amount,22.01);
  assert.equal(JSON.parse(store.get(key)).lastSync,cloud.getStatus().lastSync);
});

await check("elegir nube con movimientos antiguos termina de sincronizar la normalización al confirmar", async () => {
  await entrar(base);
  store.delete(`${STORAGE_KEY}.sync`);
  fila = { ...fila, model: cambiar(base, m => {
    m.txns[0].amount = 42.01;
    delete m.txns[0].time;
    delete m.txns[0].mood;
    delete m.txns[0].transferGroupId;
    delete m.txns[0].transferLeg;
  }) };
  await cloud.start();
  assert.equal(cloud.getStatus().state, "choose");
  const previousRev = fila.rev;
  await cloud.resolveFirstLink("cloud");
  assert.equal(clientApi.exportModel().txns[0].amount, 42.01);
  assert.equal(cloud.getStatus().pending, false, "no confirma limpio hasta subir la normalización");
  assert.equal(cloud.getStatus().state, "ok");
  assert.equal(fila.rev, previousRev + 1, "solo una escritura para normalizar");
  assert.equal(fila.model.txns[0].time, null);
  assert.equal(fila.model.txns[0].mood, null);
  assert.equal(fila.model.txns[0].transferGroupId, null);
  assert.equal(fila.model.txns[0].transferLeg, null);
  assert.deepEqual(fila.model, clientApi.exportModel(), "la versión confirmada es idéntica");
});

await check("normalización pendiente: si falla la confirmación no oculta cambios y el reintento no los pierde", async () => {
  await entrar(base);
  store.delete(`${STORAGE_KEY}.sync`);
  fila = { ...fila, model: cambiar(base, m => { m.txns[0].amount = 49.01; delete m.txns[0].time; }) };
  await cloud.start();
  assert.equal(cloud.getStatus().state, "choose");
  const rev = fila.rev;
  rechazarCommit = true;
  try {
    await cloud.resolveFirstLink("cloud");
    assert.equal(cloud.getStatus().state, "error");
    assert.equal(cloud.getStatus().pending, true);
    assert.equal(fila.rev, rev);
    assert.equal(clientApi.exportModel().txns[0].amount, 49.01);
  } finally { rechazarCommit = false; }
  await cloud.syncNow();
  assert.equal(cloud.getStatus().pending, false);
  assert.equal(fila.rev, rev + 1);
  assert.deepEqual(fila.model, clientApi.exportModel());
});

await check("normalización con base que no cupo: sube por revisión pero indicador permanece desconocido", async () => {
  await entrar(base);
  store.delete(`${STORAGE_KEY}.sync`);
  fila = { ...fila, model: cambiar(base, m => { m.txns[0].amount = 51.01; delete m.txns[0].time; }) };
  await cloud.start();
  assert.equal(cloud.getStatus().state, "choose");
  const rev = fila.rev;
  failSyncBase = true;
  try {
    await cloud.resolveFirstLink("cloud");
    assert.equal(fila.rev, rev + 1);
    assert.deepEqual(fila.model, clientApi.exportModel());
    assert.equal(JSON.parse(store.get(`${STORAGE_KEY}.sync`)).base, null);
    assert.equal(cloud.getStatus().pending, null, "sin base persistida no hay evidencia para el indicador");
  } finally { failSyncBase = false; }
});

await check("sin cambios, cada minuto solo se pregunta la versión", async () => {
  await entrar(base);
  pedidos = [];
  await cloud.syncNow();
  await cloud.syncNow();
  assert.deepEqual(pedidos, ["rev", "rev"]);
});

await check("abrir en un mes nuevo sube una vez, y el cierre del mes no hace elegir entre dos hogares", async () => {
  await entrar(base);
  await clientApi.abrir();
  pedidos = [];
  await cloud.syncNow();
  await clientApi.abrir();
  await cloud.syncNow();
  assert.deepEqual(pedidos, ["rev", "subir", "rev"]);
  // Este aparato entra por primera vez y solo se distingue de la nube en eso.
  fila = { ...fila, model: clone(base) };
  store.delete(`${STORAGE_KEY}.sync`);
  await cloud.start();
  assert.equal(cloud.getStatus().state, "ok", cloud.getStatus().message);
});

await check("lo anotado aquí se sube sin bajar el hogar", async () => {
  await entrar(base);
  await clientApi.patchTxn(1, { amount: 11 });
  pedidos = [];
  await cloud.syncNow();
  assert.deepEqual(pedidos, ["rev", "subir"]);
  assert.equal(fila.model.txns[0].amount, 11);
});

await check("un choque de verdad llega a la nube con el valor descartado", async () => {
  await entrar(base);
  fila = { ...fila, rev: 6, model: cambiar(base, (m) => { m.txns[0].amount = 45; }) };
  await clientApi.patchTxn(1, { amount: 50 });
  await cloud.syncNow();
  assert.equal(fila.model.txns[0].amount, 50);
  assert.equal(leerChoques(fila.model.settings)[0].descartado, 45, "el otro aparato también lo verá");
});

await check("volver a una versión sin tocar nada deja exactamente esa versión", async () => {
  const vieja = cambiar(base, (m) => { m.txns[0].amount = 1; });
  await entrar(base);
  versiones.set(3, vieja);
  alRestaurar = noop;
  await cloud.restoreCloudVersion(3);
  assert.equal(clientApi.exportModel().txns[0].amount, 1);
  assert.equal(JSON.parse(store.get(`${STORAGE_KEY}.sync`)).dirty, false);
  assert.equal(JSON.parse(store.get(`${STORAGE_KEY}.sync-status`)).lastSync,cloud.getStatus().lastSync);
  assert.equal(cloud.getStatus().pending,false);
});


for(const [message,label] of [
  ["panel_subscription_book_update_required","Suscripciones"],
  ["panel_plan_evidence_update_required","pagos vinculados"],
])await check("AUD-057 restore guard: "+label,async()=>{
  const guarded=cambiar(base,m=>{m.txns[0].amount=1;});
  const current=clone(base);
  if(label==="Suscripciones"){
    const {addSubscription,readSubscriptionBook}=await import("./subscriptionBook.js");
    current.settings.subscriptionsV1=addSubscription(readSubscriptionBook({}).book,{
      creationId:"a".repeat(32),currency:"USD",name:"QA protegido",provider:"QA",anchorDate:"2027-01-31",
      intervalUnit:"month",intervalCount:1,calendarPolicy:"last-day",cancelAt:null,trialUntil:null,pauses:[],
      terms:[{effectiveFrom:"2027-01-31",amountMinor:1234}],priority:"esencial",accountCreationId:null});
  }else{
    const {applyPartialLink}=await import("./partialPlanLinks.js");
    const day=base.txns[0].date,txn={...base.txns[0],id:9,creationId:"b".repeat(32),name:"Pago QA",amount:40.01,accountId:1};
    current.txns.push(txn);
    current.plans=[{id:1,creationId:"a".repeat(32),name:txn.name,amount:100.01,section:"variable",dueDate:day,accountId:1,saved:0,paidTxnId:null,sortOrder:1}];
    current.plans=applyPartialLink(current,{planId:1,txnId:9,reviewedRemaining:10001,reviewedActual:4001,
      reviewedDate:day,reviewedDueDate:day,acceptExcess:false},day,()=>"c".repeat(32));
  }
  await entrar(current);
  const allowed=cambiar(current,m=>{m.txns[0].amount=2;});
  versiones.set(3,guarded);versiones.set(4,allowed);
  alRestaurar=noop;
  const local=store.get(STORAGE_KEY),meta=store.get(STORAGE_KEY+".sync"),stamp=store.get(STORAGE_KEY+".sync-status");
  const before=clone(fila),versionsBefore=clone([...versiones]);
  const previousStatus=clone(cloud.getStatus());
  restoreFailure={revision:3,code:"23514",message};
  pedidos=[];
  try{
    await assert.rejects(()=>cloud.restoreCloudVersion(3),failure=>{
      assert.equal(failure.code,"PANEL_RESTORE_PROTECTED");
      assert.equal(failure.revision,3);
      assert.match(failure.message,new RegExp(label));
      assert.match(failure.message,/No se restauró.*protegido|No se restauró.*protegida/);
      assert.doesNotMatch(failure.message,/actualiza|panel_/i);
      return true;
    });
    assert.equal(store.get(STORAGE_KEY),local);
    assert.equal(store.get(STORAGE_KEY+".sync"),meta);
    assert.equal(store.get(STORAGE_KEY+".sync-status"),stamp);
    assert.deepEqual(fila,before);
    assert.deepEqual([...versiones],versionsBefore);
    assert.deepEqual(pedidos,["rev","restaurar"],"no extra read, fallback, or commit");
    assert.equal(cloud.getStatus().state,previousStatus.state);
    assert.equal(cloud.getStatus().lastSync,previousStatus.lastSync);
    assert.equal(cloud.getStatus().pending,false);
    assert.deepEqual(JSON.parse(store.get(BACKUP_KEY)).model,JSON.parse(local),"mandatory current backup remains recoverable");
    assert.equal(await cloud.restoreCloudVersion(4),6,"another saved version still restores");
    assert.equal(fila.model.txns[0].amount,2);
    assert.equal(clientApi.exportModel().txns[0].amount,2);
    if(label==="Suscripciones")assert.deepEqual(clientApi.exportModel().settings.subscriptionsV1,current.settings.subscriptionsV1);
    else assert.deepEqual(clientApi.exportModel().plans[0].partialLinks,current.plans[0].partialLinks);
    assert.deepEqual(versiones.get(3),guarded);
    assert.equal(versiones.get(5).txns[0].amount,10);
  }finally{restoreFailure=null;}
});


await check("AUD-057 rejected restore cannot claim a newer remote revision is synchronized",async()=>{
  await entrar(base);versiones.set(3,cambiar(base,m=>{m.txns[0].amount=1;}));
  fila={...fila,rev:6,model:cambiar(base,m=>{m.txns[0].amount=22;})};
  versiones.set(6,clone(fila.model));
  const before=store.get(STORAGE_KEY),remote=clone(fila),last=cloud.getStatus().lastSync;
  restoreFailure={revision:3,code:"23514",message:"panel_subscription_book_update_required"};
  try{
    await assert.rejects(()=>cloud.restoreCloudVersion(3),e=>e.code==="PANEL_RESTORE_PROTECTED");
    assert.equal(cloud.getStatus().state,"error");
    assert.match(cloud.getStatus().message,/La nube cambió/);
    assert.equal(cloud.getStatus().lastSync,last);
    assert.equal(store.get(STORAGE_KEY),before);
    assert.deepEqual(fila,remote);
  }finally{restoreFailure=null;}
});

await check("AUD-057 rejected restore preserves a concurrent local edit and its pending status",async()=>{
  await entrar(base);versiones.set(3,cambiar(base,m=>{m.txns[0].amount=1;}));
  const remote=clone(fila),last=cloud.getStatus().lastSync;
  restoreFailure={revision:3,code:"23514",message:"panel_plan_evidence_update_required"};
  alRestaurar=()=>clientApi.patchTxn(1,{amount:33});
  try{
    await assert.rejects(()=>cloud.restoreCloudVersion(3),e=>e.code==="PANEL_RESTORE_PROTECTED");
    assert.equal(cloud.getStatus().pending,true);
    assert.equal(cloud.getStatus().lastSync,last);
    assert.equal(clientApi.exportModel().txns[0].amount,33);
    assert.deepEqual(fila,remote);
  }finally{restoreFailure=null;alRestaurar=noop;}
  await cloud.syncNow();
  assert.equal(fila.model.txns[0].amount,33,"normal sync uploads the later edit, not the refused revision");
});

await check("AUD-057 restore network failure remains distinct and preserves state",async()=>{
  await entrar(base);versiones.set(3,cambiar(base,m=>{m.txns[0].amount=1;}));
  const before=store.get(STORAGE_KEY),remote=clone(fila),last=cloud.getStatus().lastSync;
  restoreFailure={revision:3,network:true};
  try{
    await assert.rejects(()=>cloud.restoreCloudVersion(3),failure=>{
      assert.notEqual(failure.code,"PANEL_RESTORE_PROTECTED");
      assert.match(String(failure.message),/fetch|network/i);return true;
    });
    assert.equal(store.get(STORAGE_KEY),before);assert.deepEqual(fila,remote);
    assert.equal(cloud.getStatus().lastSync,last);
    assert.match(cloud.getStatus().message,/Sin conexión|red|internet/i);
  }finally{restoreFailure=null;}
});
await check("volver a una versión exige respaldo local antes de modificar la nube", async () => {
  await entrar(base);
  versiones.set(3, cambiar(base, (m) => { m.txns[0].amount = 1; }));
  alRestaurar = noop;
  assert.equal(await clientApi.backupCurrent("previo QA"), "saved");
  const previo = [store.get(STORAGE_KEY), store.get(BACKUP_KEY), store.get(`${STORAGE_KEY}.sync`)];
  pedidos = [];
  failBackup = true;
  try {
    await assert.rejects(() => cloud.restoreCloudVersion(3), /respaldo.*No se cambió nada/i);
    assert.deepEqual([store.get(STORAGE_KEY), store.get(BACKUP_KEY), store.get(`${STORAGE_KEY}.sync`)], previo);
    assert.equal(fila.rev, 5, "no se creó una revisión remota");
    assert.deepEqual(fila.model, base, "la nube queda igual");
    assert.ok(!pedidos.includes("restaurar"), "ni siquiera se pidió la restauración");
    assert.equal(cloud.getStatus().state, "error");
  } finally { failBackup = false; }
  assert.equal(await cloud.restoreCloudVersion(3), 6, "se puede volver a intentar");
  assert.equal(clientApi.exportModel().txns[0].amount, 1);
});

await check("lo anotado mientras se restaura no se pierde", async () => {
  const vieja = cambiar(base, (m) => { m.txns[0].amount = 1; });
  await entrar(base);
  versiones.set(3, vieja);
  alRestaurar = () => clientApi.createTxn({ monthId: base.months[0].id, week: 1, section: "variable", name: "Mientras restauraba", amount: 3 });
  await cloud.restoreCloudVersion(3);
  for (const model of [clientApi.exportModel(), fila.model]) {
    assert.ok(model.txns.some((t) => t.name === "Mientras restauraba"), "sigue lo anotado");
    assert.equal(model.txns.find((t) => t.id === 1).amount, 1, "y lo demás es la versión restaurada");
  }
  alRestaurar = noop;
});

await check("aplicar nube con comparación obsoleta no toca un guardado local confirmado", async () => {
  const previous = store.get(STORAGE_KEY);
  const newer = JSON.parse(previous);
  newer.txns[0].notes = "Cambio de otra pestaña después de leer";
  store.set(STORAGE_KEY, JSON.stringify(newer));
  const result = clientApi.applySyncedModel(base, { expectedRaw: previous });
  assert.deepEqual(result, { applied: false, reason: "stale-local-model" });
  assert.deepEqual(JSON.parse(store.get(STORAGE_KEY)), newer);
});

cloud.stopForTests();
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("verify-datos-perdidos: ok");
process.exit(0);
