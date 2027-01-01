/**
 * Guardarraíles del almacén del navegador y de los parsers compartidos.
 *
 * Lo que fija este archivo:
 *  - Un hogar guardado que no se puede leer NUNCA se sobrescribe (regresión: antes
 *    loadModel() atrapaba el error y pisaba los datos con un hogar vacío).
 *  - Cuota llena / almacén bloqueado dan mensaje accionable, no DOMException cruda,
 *    y el valor anterior sobrevive.
 *  - El respaldo previo a importar / empezar de cero va y vuelve entero.
 *  - Los parsers compartidos se comportan igual con el `fail` de cada runtime.
 */
import assert from "node:assert/strict";
import {
  HISTORY_KEY,
  HISTORY_MAX_CHARS,
  clearDailyCopies,
  backupReminder,
  backupReminderForDisplay,
  BACKUP_SNOOZE_KEY,
  postponeBackupReminder,
  readBackupSnooze,
  settledSyncStatus,
  rememberDownload,
  readLastDownload,
  exportJsonName,
  listDailyCopies,
  readDailyCopy,
  recordDailyCopy,
  retainDays,
  withFormatVersion,
} from "../src/backupHistory.js";
import {
  BACKUP_KEY,
  MODEL_VERSION,
  QUARANTINE_KEY,
  STORAGE_KEY,
  StorageError,
  clearBackup,
  isModelShape,
  readBackup,
  readModel,
  writeBackup,
  writeBackupInfo,
  writeModel,
} from "../src/storageSafety.js";
import {
  formatStorageBytes,
  readStorageStatus,
  requestPersistentStorage,
  storageStatusCopy,
} from "../src/persistentStorage.js";
import {
  ACCOUNT_KINDS,
  BUDGET_GROUPS,
  SECTIONS,
  isEmpty,
  optionalDate,
  optionalDay,
  optionalNumber,
  optionalText,
} from "./fieldParsers.js";

/** localStorage de mentira, con fallo de escritura inyectable. */
function fakeStorage({ failOn = null, failKind = "QuotaExceededError" } = {}) {
  const map = new Map();
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => {
      if (failOn && failOn(key, value)) {
        const error = new Error("fake quota");
        error.name = failKind;
        throw error;
      }
      map.set(key, String(value));
    },
    removeItem: (key) => map.delete(key),
  };
}

const model = () => ({
  household: { id: 1, name: "Prueba" },
  settings: { monthChoice: "AUTO", strategy: "Avalancha", windowDays: 30 },
  debts: [{ id: 1, name: "Tarjeta", currentBalance: 100 }],
  txns: [],
});

const checks = [];
function check(name, fn) {
  try {
    fn();
    checks.push(`ok  ${name}`);
  } catch (error) {
    checks.push(`FAIL ${name}: ${error.message}`);
    process.exitCode = 1;
  }
}

// --- lectura ---------------------------------------------------------------

check("almacén vacío = status vacio", () => {
  assert.equal(readModel({ storage: fakeStorage() }).status, "vacio");
});

check("modelo válido se lee tal cual", () => {
  const storage = fakeStorage();
  storage.setItem(STORAGE_KEY, JSON.stringify(model()));
  const read = readModel({ storage });
  assert.equal(read.status, "ok");
  assert.equal(read.raw.household.name, "Prueba");
});

check("JSON roto NO se sobrescribe y queda en cuarentena", () => {
  const storage = fakeStorage();
  storage.setItem(STORAGE_KEY, '{"household":{"name":"Axcel"},"deb');
  const read = readModel({ storage });
  assert.equal(read.status, "corrupto");
  assert.ok(read.error instanceof StorageError);
  assert.equal(read.error.kind, "corrupto");
  // El original sigue intacto: es el único sitio donde viven estos datos.
  assert.equal(storage.getItem(STORAGE_KEY), '{"household":{"name":"Axcel"},"deb');
  assert.equal(storage.getItem(QUARANTINE_KEY), '{"household":{"name":"Axcel"},"deb');
});

check("forma inesperada tampoco se sobrescribe", () => {
  const storage = fakeStorage();
  storage.setItem(STORAGE_KEY, '{"algo":"otra cosa"}');
  const read = readModel({ storage });
  assert.equal(read.status, "corrupto");
  assert.equal(storage.getItem(STORAGE_KEY), '{"algo":"otra cosa"}');
});

check("si la cuarentena falla, el original se queda y se avisa", () => {
  const storage = fakeStorage({ failOn: (key) => key === QUARANTINE_KEY });
  storage.setItem(STORAGE_KEY, "no-json");
  const read = readModel({ storage });
  assert.equal(read.status, "corrupto");
  assert.match(read.error.message, /no lo borres/i);
  assert.equal(storage.getItem(STORAGE_KEY), "no-json");
});

check("sin almacén disponible = corrupto con mensaje claro", () => {
  // Sin storage inyectado se cae a localStorage global, que en Node no existe:
  // el mismo camino que un navegador en modo privado con el almacén bloqueado.
  const read = readModel();
  assert.equal(read.status, "corrupto");
  assert.equal(read.error.kind, "sin-almacen");
  assert.throws(() => writeModel(model()), (error) => error.kind === "sin-almacen");
});

// --- escritura -------------------------------------------------------------

check("escritura normal guarda el modelo", () => {
  const storage = fakeStorage();
  writeModel(model(), { storage });
  assert.equal(JSON.parse(storage.getItem(STORAGE_KEY)).household.name, "Prueba");
});

check("cuota llena: mensaje accionable y dato anterior intacto", () => {
  const storage = fakeStorage();
  writeModel(model(), { storage });
  const before = storage.getItem(STORAGE_KEY);
  storage.setItem = () => {
    const error = new Error("quota");
    error.name = "QuotaExceededError";
    throw error;
  };
  assert.throws(
    () => writeModel({ ...model(), household: { id: 1, name: "Nuevo" } }, { storage }),
    (error) => error instanceof StorageError
      && error.kind === "cuota"
      && /lleno/i.test(error.message)
      && /descarga el json/i.test(error.message),
  );
  assert.equal(storage.map.get(STORAGE_KEY), before, "la escritura fallida no debe perder lo anterior");
});

check("almacén bloqueado da StorageError, no DOMException", () => {
  const storage = fakeStorage({ failOn: () => true, failKind: "SecurityError" });
  assert.throws(
    () => writeModel(model(), { storage }),
    (error) => error instanceof StorageError && error.kind === "escritura",
  );
});

// --- respaldo / deshacer ----------------------------------------------------

check("respaldo va y vuelve entero", () => {
  const storage = fakeStorage();
  writeBackup(model(), { storage, label: "antes de importar JSON" });
  const entry = readBackup({ storage });
  assert.equal(entry.label, "antes de importar JSON");
  assert.equal(entry.model.household.name, "Prueba");
  assert.ok(entry.savedAt, "el respaldo guarda cuándo se hizo");
  clearBackup({ storage });
  assert.equal(readBackup({ storage }), null);
});

check("respaldo que no cabe no rompe la operación", () => {
  const storage = fakeStorage({ failOn: (key) => key === BACKUP_KEY });
  assert.equal(writeBackup(model(), { storage }), null);
});

check("una copia anterior ilegible no se sobrescribe al guardar hogar ni ficha", () => {
  const storage = fakeStorage();
  writeBackup(model(), { storage, label: "anterior" });
  const anterior = storage.map.get(BACKUP_KEY);
  const get = storage.getItem;
  storage.getItem = (key) => {
    if (key === BACKUP_KEY) throw new Error("lectura bloqueada");
    return get(key);
  };
  assert.equal(writeBackup(model(), { storage, label: "nueva" }), null);
  assert.equal(writeBackupInfo({ db: "respaldo:nuevo" }, { storage }), false);
  assert.equal(storage.map.get(BACKUP_KEY), anterior);
});

for (const ficha of [false, true]) check(`la lectura incierta conserva la copia anterior (${ficha ? "ficha" : "hogar"})`, () => {
  const storage = fakeStorage();
  writeBackup(model(), { storage, label: "anterior" });
  const anterior = storage.map.get(BACKUP_KEY);
  const get = storage.getItem;
  const set = storage.setItem;
  let incierta = false;
  storage.setItem = (key, value) => { set(key, value); if (key === BACKUP_KEY) incierta = true; };
  storage.getItem = (key) => {
    if (key === BACKUP_KEY && incierta) throw new Error("lectura de confirmación bloqueada");
    return get(key);
  };
  if (ficha) assert.equal(writeBackupInfo({ db: "respaldo:nuevo" }, { storage }), false);
  else assert.equal(writeBackup(model(), { storage, label: "nueva" }), null);
  assert.equal(storage.map.get(BACKUP_KEY), anterior);
});

check("una copia confirmada por otra pestaña no se pisa al recuperar una lectura fallida", () => {
  const storage = fakeStorage();
  writeBackup(model(), { storage, label: "anterior" });
  const otra = JSON.stringify({ savedAt: "2026-12-20", label: "otra pestaña", model: model() });
  const get = storage.getItem;
  const set = storage.setItem;
  let fallar = false;
  storage.setItem = (key, value) => { set(key, value); if (key === BACKUP_KEY) fallar = true; };
  storage.getItem = (key) => {
    if (key === BACKUP_KEY && fallar) {
      fallar = false;
      storage.map.set(BACKUP_KEY, otra);
      throw new Error("lectura fallida");
    }
    return get(key);
  };
  assert.equal(writeBackup(model(), { storage, label: "nueva" }), null);
  assert.equal(storage.map.get(BACKUP_KEY), otra);
});

check("respaldo con forma inválida se ignora", () => {
  const storage = fakeStorage();
  storage.setItem(BACKUP_KEY, JSON.stringify({ savedAt: "x", model: { nada: true } }));
  assert.equal(readBackup({ storage }), null);
});

check("isModelShape distingue hogar de basura", () => {
  assert.equal(isModelShape(model()), true);
  assert.equal(isModelShape({ household: {}, settings: {} }), false);
  assert.equal(isModelShape(null), false);
});

check("hay versión de esquema", () => {
  assert.equal(typeof MODEL_VERSION, "number");
});

check("el JSON descargado lleva fecha y versión, y sin versión sigue siendo un modelo", () => {
  assert.equal(exportJsonName(new Date(2026, 11, 21, 15)), "panel-financiero-2026-12-21.json");
  const exported = withFormatVersion(model());
  assert.equal(exported.formatVersion, MODEL_VERSION);
  assert.equal(exported.household.name, "Prueba");
  assert.equal(withFormatVersion(exported).formatVersion, MODEL_VERSION);
  assert.equal(isModelShape({ ...model(), formatVersion: undefined }), true);
});

check("retención: 7 diarias y la última de cada semana en 8 semanas", () => {
  const now = new Date(2026, 11, 21, 12);
  const days = [];
  for (let cursor = new Date(2026, 9, 1); cursor <= now; cursor.setDate(cursor.getDate() + 1)) {
    const year = cursor.getFullYear();
    const month = String(cursor.getMonth() + 1).padStart(2, "0");
    const day = String(cursor.getDate()).padStart(2, "0");
    days.push(`${year}-${month}-${day}`);
  }
  const keep = [...retainDays(days, { now })].sort();
  assert.deepEqual(keep, [
    "2026-11-08", "2026-11-15", "2026-11-22", "2026-11-29",
    "2026-12-06", "2026-12-13",
    "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21",
  ]);
  assert.equal(retainDays(["2026-12-01", "2026-12-20", "2026-12-21"], { now }).size, 3);
});

check("un hogar vacío no pisa copias buenas", () => {
  const storage = fakeStorage();
  const saved = recordDailyCopy(model(), { storage, now: new Date(2026, 11, 21, 9), blank: false });
  assert.equal(saved.status, "saved");
  const before = storage.getItem(HISTORY_KEY);
  const skipped = recordDailyCopy({ household: { name: "Mi hogar" }, settings: {}, debts: [], txns: [] }, {
    storage,
    now: new Date(2026, 11, 21, 18),
    blank: true,
  });
  assert.equal(skipped.status, "skipped-blank");
  assert.equal(storage.getItem(HISTORY_KEY), before);
  assert.equal(listDailyCopies({ storage })[0].txnCount, 0);
  assert.equal(readDailyCopy("2026-12-21", { storage }).model.household.name, "Prueba");
});

check("cuota llena no borra las copias anteriores", () => {
  const storage = fakeStorage();
  recordDailyCopy(model(), { storage, now: new Date(2026, 11, 20, 9) });
  recordDailyCopy({ ...model(), txns: [{ id: 1, name: "Café" }] }, { storage, now: new Date(2026, 11, 21, 9) });
  const before = storage.getItem(HISTORY_KEY);
  storage.setItem = (key, value) => {
    if (key === HISTORY_KEY) {
      const error = new Error("quota");
      error.name = "QuotaExceededError";
      throw error;
    }
    storage.map.set(key, String(value));
  };
  const failed = recordDailyCopy({ ...model(), txns: [{ id: 1 }, { id: 2 }] }, { storage, now: new Date(2026, 11, 21, 18) });
  assert.equal(failed.status, "quota");
  assert.equal(storage.map.get(HISTORY_KEY), before, "el historial anterior sigue intacto");
  const days = listDailyCopies({ storage }).map((copy) => copy.day).sort();
  assert.deepEqual(days, ["2026-12-20", "2026-12-21"]);
  assert.equal(readDailyCopy("2026-12-21", { storage }).txnCount, 1);
});

check("el historial respeta un techo y deja sitio al modelo vivo", () => {
  const storage = fakeStorage();
  const grande = () => ({ ...model(), txns: [{ id: 1, name: "x".repeat(400_000) }] });
  for (let day = 15; day <= 21; day += 1) {
    recordDailyCopy(grande(), { storage, now: new Date(2026, 11, day, 9) });
  }
  const text = storage.getItem(HISTORY_KEY);
  assert.ok(text.length <= HISTORY_MAX_CHARS, `historial de ${text.length} caracteres sobre el techo`);
  const days = listDailyCopies({ storage }).map((copy) => copy.day);
  assert.ok(days.includes("2026-12-21"), "la copia de hoy se queda");
  assert.ok(days.length < 7, "las más viejas se soltaron por tamaño");
});

check("cada conjunto del historial se serializa una vez, sin cambiar sus bytes o retención", () => {
  const storage = fakeStorage();
  const base = (i, count) => ({...model(),txns:Array.from({length:count},(_,j)=>({id:j+1,name:`Compra QA ${i}-${j}`,amount:100.01,notes:"Café ☕ cadena QA".repeat(32)}))});
  const models=[base(1,1100),base(2,1100),base(3,1100)];
  const now=i=>new Date(2026,11,19+i,9);
  const entry=(m,i)=>({id:`2026-12-${19+i}`,savedAt:now(i).toISOString(),day:`2026-12-${19+i}`,txnCount:m.txns.length,model:m});
  const entries=models.map(entry);
  const expectedTwo=JSON.stringify({copies:entries.slice(0,2)});
  const expectedTrimmed=JSON.stringify({copies:entries.slice(1)});
  assert.ok(expectedTwo.length<HISTORY_MAX_CHARS);
  assert.ok(JSON.stringify({copies:entries}).length>HISTORY_MAX_CHARS);
  recordDailyCopy(models[0],{storage,now:now(0)});
  const stringify=JSON.stringify;
  let calls=[]; const count=(next,i)=>{
    calls=[];
    JSON.stringify=(value,...rest)=>{
      const serialized=stringify(value,...rest);
      if(Array.isArray(value?.copies))calls.push({length:serialized.length,bytes:Buffer.byteLength(serialized,"utf8")});
      return serialized;
    };
    try{return recordDailyCopy(next,{storage,now:now(i)});}finally{JSON.stringify=stringify;}
  };
  assert.equal(count(models[1],1).status,"saved");
  assert.equal(storage.getItem(HISTORY_KEY),expectedTwo);
  assert.deepEqual(calls,[{length:expectedTwo.length,bytes:Buffer.byteLength(expectedTwo,"utf8")}]);
  assert.equal(count(models[2],2).status,"saved");
  assert.equal(storage.getItem(HISTORY_KEY),expectedTrimmed);
  assert.deepEqual(calls.map(c=>c.length),[stringify({copies:entries}).length,expectedTrimmed.length]);
  const prior=storage.getItem(HISTORY_KEY);
  assert.equal(count(base(4,4000),2).status,"too-large");
  assert.equal(storage.getItem(HISTORY_KEY),prior,"oversized today never replaces previous history");
});

check("borrar el historial lo deja vacío para la siguiente persona", () => {
  const storage = fakeStorage();
  storage.removeItem = (key) => storage.map.delete(key);
  recordDailyCopy(model(), { storage, now: new Date(2026, 11, 21, 9) });
  assert.equal(listDailyCopies({ storage }).length, 1);
  assert.equal(clearDailyCopies({ storage }), true);
  assert.deepEqual(listDailyCopies({ storage }), []);
  assert.equal(storage.getItem(HISTORY_KEY), null);
});

check("el recordatorio aparece a los 7 días y no con un hogar vacío", () => {
  const now = new Date(2026, 11, 21, 12);
  assert.equal(backupReminder({ lastDownload: null, now, hasData: false }), null);
  assert.equal(backupReminder({ lastDownload: null, now, hasData: true }).never, true);
  const recent = new Date(2026, 11, 15, 12).toISOString();
  assert.equal(backupReminder({ lastDownload: recent, now, hasData: true }), null);
  const exact = new Date(2026, 11, 14, 12).toISOString();
  assert.equal(backupReminder({ lastDownload: exact, now, hasData: true }), null, "siete días justos todavía no avisan");
  const old = new Date(2026, 11, 10, 12).toISOString();
  const due = backupReminder({ lastDownload: old, now, hasData: true });
  assert.equal(due.due, true);
  assert.equal(due.never, false);
  assert.equal(due.days, 11);
});

check("L2-26: solo nube confirmada reciente amplía a 30 días", () => {
  const now = new Date("2026-12-25T17:00:00.000Z");
  const fecha = days => new Date(+now - days * 86400000).toISOString();
  const status = { state: "ok", pending: false, lastSync: fecha(1) };
  const reminder = (days, syncStatus = status) => backupReminder({ lastDownload: fecha(days), now, syncStatus });
  assert.equal(reminder(10), null);
  assert.equal(reminder(30), null);
  assert.equal(reminder(31).cloudCurrent, true);
  for (const bad of [
    {...status, lastSync: fecha(1.001)}, {...status, pending: true},
    {...status, pending: null}, {...status, state: "offline"},
    {...status, state: "error"}, {...status, lastSync: fecha(-1)},
    {...status, lastSync: "2026-02-30T00:00:00.000Z"}, null,
  ]) assert.equal(reminder(10, bad).cloudCurrent, false);
  const never = backupReminder({ now, syncStatus: status });
  assert.equal(never.never, true, "aunque haya nube, nunca descargó copia independiente");
  assert.equal(backupReminder({ now, hasData: false, syncStatus: status }), null);
});

check("una sincronización de paso no enseña ni esconde el recordatorio", () => {
  const now = new Date("2026-12-25T17:00:00.000Z");
  const ok = { state: "ok", pending: false, lastSync: now.toISOString() };
  const due = (status, previous) => Boolean(backupReminder({ lastDownload: new Date(+now - 10 * 86400000).toISOString(), now, syncStatus: settledSyncStatus(status, previous) }));
  assert.equal(due(ok), false);
  for (const passing of [{ ...ok, state: "syncing" }, { ...ok, pending: true }, { state: "off" }]) {
    assert.equal(due(passing, ok), false, "sigue escondido mientras sube");
    assert.equal(due(passing, { ...ok, state: "error" }), true, "sigue visible si la nube venía fallando");
    const desconocido = settledSyncStatus(passing, null);
    assert.equal(desconocido, null, "la primera consulta no demuestra nube al día");
    assert.equal(due(passing), true, "el diagnóstico no prolonga 7 días a 30 sin evidencia");
    const aviso = backupReminder({lastDownload:new Date(+now-10*86400000).toISOString(),now,syncStatus:desconocido});
    assert.equal(aviso.cloudCurrent,false);
    assert.equal(backupReminderForDisplay(aviso,{initialChecking:true}),null,"solo se aplaza la presentación durante la primera consulta");
    assert.equal(backupReminderForDisplay(aviso,{initialChecking:true,graceElapsed:true}),aviso,"la consulta colgada no oculta el riesgo");
    const nunca=backupReminder({now,syncStatus:desconocido});
    assert.equal(backupReminderForDisplay(nunca,{initialChecking:true}),nunca,"nunca ocultar falta de respaldo");
    assert.equal(backupReminderForDisplay(aviso,{initialChecking:false}),aviso,"error asentado visible");
  }
  for (const state of ["error", "offline", "signed-out", "needs-config", "choose"]) assert.equal(due({ ...ok, state }, ok), true, state);
});

check("L2-26: posponer persiste siete días sin cambiar la descarga ni el diagnóstico", () => {
  const storage = fakeStorage();
  const now = new Date("2026-12-25T17:00:00.000Z");
  const lastDownload = "2026-12-10T17:00:00.000Z";
  assert.equal(rememberDownload(new Date(lastDownload), { storage }), true);
  assert.equal(postponeBackupReminder({ storage, now }), true);
  const saved = readBackupSnooze({ storage, now });
  assert.equal(saved, "2027-01-01T17:00:00.000Z");
  for (const offset of [0, 6 * 86400000, 7 * 86400000 - 1]) {
    const at = new Date(+now + offset);
    assert.equal(backupReminder({ lastDownload, now: at, snoozeUntil: readBackupSnooze({storage, now: at}) }), null);
  }
  const expires = new Date(+now + 7 * 86400000);
  assert.equal(readBackupSnooze({storage, now: expires}), null);
  assert.equal(backupReminder({ lastDownload, now: expires }).due, true);
  assert.equal(readLastDownload({storage}), lastDownload);
  assert.equal(backupReminder({ lastDownload, now }).due, true, "diagnóstico no se oculta sin solicitar snooze");
  assert.equal(clearDailyCopies({storage}), true);
  assert.equal(storage.getItem(BACKUP_SNOOZE_KEY), null, "no se hereda a otra cuenta");
});

check("L2-26: datos inválidos y cuota no silencian el aviso", () => {
  const now = new Date("2026-12-25T17:00:00.000Z");
  const storage = fakeStorage({ failOn: key => key === BACKUP_SNOOZE_KEY });
  assert.equal(postponeBackupReminder({storage, now}), false);
  assert.equal(readBackupSnooze({storage, now}), null);
  const bad = fakeStorage();
  for (const value of ["texto", "2027-12-25T17:00:00.000Z", "2026-02-30T17:00:00.000Z"]) {
    bad.setItem(BACKUP_SNOOZE_KEY, value);
    assert.equal(readBackupSnooze({storage: bad, now}), null);
    assert.equal(backupReminder({now, snoozeUntil: value}).due, true);
  }
  assert.equal(backupReminder({now, lastDownload: "2027-01-25T17:00:00.000Z"}).never, true);
});

// --- parsers compartidos ----------------------------------------------------

const fail = (message) => {
  throw new Error(message);
};

check("optionalNumber acepta coma de miles y coma decimal", () => {
  assert.equal(optionalNumber("1,234.56", fail), 1234.56);
  assert.equal(optionalNumber("1,5", fail), 1.5);
  assert.equal(optionalNumber(" 42 ", fail), 42);
  assert.equal(optionalNumber("", fail), null);
  assert.equal(optionalNumber(null, fail), null);
  assert.throws(() => optionalNumber("abc", fail), /Número no válido/);
});

check("optionalDate exige AAAA-MM-DD", () => {
  assert.equal(optionalDate("2026-12-17T10:00:00Z", fail), "2026-12-17");
  assert.equal(optionalDate("", fail), null);
  assert.throws(() => optionalDate("17/12/2026", fail), /Fecha no válida/);
});

check("optionalDay se queda en 1..31", () => {
  assert.equal(optionalDay("15", fail), 15);
  assert.equal(optionalDay("", fail), null);
  assert.throws(() => optionalDay("0", fail), /entre 1 y 31/);
  assert.throws(() => optionalDay("32", fail), /entre 1 y 31/);
  assert.throws(() => optionalDay("1.5", fail), /entre 1 y 31/);
});

check("isEmpty / optionalText", () => {
  assert.equal(isEmpty(null), true);
  assert.equal(isEmpty(""), true);
  assert.equal(isEmpty(0), false);
  assert.equal(optionalText(""), null);
  assert.equal(optionalText(0), "0");
});

check("los enums compartidos siguen completos", () => {
  assert.equal(SECTIONS.size, 5);
  assert.ok(ACCOUNT_KINDS.has("tarjeta"));
  assert.ok(BUDGET_GROUPS.has("deuda"));
});

// --- Storage API del navegador (navigator.storage) -------------------------

function fakeManager({
  persist,
  persisted,
  estimate,
  persistImpl,
  persistedImpl,
  estimateImpl,
} = {}) {
  const manager = {};
  if (persist !== undefined || persistImpl) {
    manager.persist = persistImpl || (async () => persist);
  }
  if (persisted !== undefined || persistedImpl) {
    manager.persisted = persistedImpl || (async () => persisted);
  }
  if (estimate !== undefined || estimateImpl) {
    manager.estimate = estimateImpl || (async () => estimate);
  }
  return manager;
}

const asyncChecks = [];
function checkAsync(name, fn) {
  asyncChecks.push(Promise.resolve().then(fn).then(
    () => { checks.push(`ok  ${name}`); },
    (error) => {
      checks.push(`FAIL ${name}: ${error.message}`);
      process.exitCode = 1;
    },
  ));
}

checkAsync("sin API: persist y status informan que no hay soporte", async () => {
  const requested = await requestPersistentStorage({ manager: null });
  assert.deepEqual(requested, { supported: false, granted: false });
  const status = await readStorageStatus({ manager: null });
  assert.equal(status.supported, false);
  assert.equal(status.persisted, null);
  assert.equal(status.usage, null);
  const asked = await requestPersistentStorage({ manager: {} });
  assert.equal(asked.supported, false);
  const empty = await readStorageStatus({ manager: {} });
  assert.equal(empty.supported, false);
  const live = await requestPersistentStorage();
  assert.equal(typeof live.supported, "boolean");
  assert.equal(typeof live.granted, "boolean");
});

checkAsync("concesión: persist() true y persisted() true", async () => {
  const manager = fakeManager({
    persist: true,
    persisted: true,
    estimate: { usage: 2048, quota: 10 * 1024 * 1024 },
  });
  const requested = await requestPersistentStorage({ manager });
  assert.equal(requested.supported, true);
  assert.equal(requested.granted, true);
  const status = await readStorageStatus({ manager });
  assert.equal(status.supported, true);
  assert.equal(status.persisted, true);
  assert.equal(status.usage, 2048);
  assert.equal(status.quota, 10 * 1024 * 1024);
  const copy = storageStatusCopy(status);
  assert.match(copy.persist, /concedido/);
  assert.match(copy.usage, /KB/);
  assert.match(copy.usage, /MB/);
});

checkAsync("rechazo: persist() false no lanza y persisted queda en no", async () => {
  const manager = fakeManager({ persist: false, persisted: false, estimate: { usage: 100, quota: 1000 } });
  const requested = await requestPersistentStorage({ manager });
  assert.equal(requested.supported, true);
  assert.equal(requested.granted, false);
  const status = await readStorageStatus({ manager });
  assert.equal(status.persisted, false);
  assert.match(storageStatusCopy(status).persist, /no concedido/);
});

checkAsync("si persist() o estimate() lanzan, se informa y no se rompe", async () => {
  const manager = fakeManager({
    persistImpl: async () => { throw new Error("denied"); },
    persistedImpl: async () => { throw new Error("blocked"); },
    estimateImpl: async () => { throw new Error("nope"); },
  });
  const requested = await requestPersistentStorage({ manager });
  assert.equal(requested.supported, true);
  assert.equal(requested.granted, false);
  assert.equal(requested.rejected, true);
  const status = await readStorageStatus({ manager });
  assert.equal(status.supported, true);
  assert.equal(status.persisted, null);
  assert.equal(status.usage, null);
  assert.equal(status.quota, null);
});

check("el hogar activo sigue en la clave de localStorage (ADR-001)", () => {
  assert.equal(STORAGE_KEY, "panel-financiero-model-v1");
  assert.equal(formatStorageBytes(null), null);
  assert.equal(formatStorageBytes(-1), null);
  assert.equal(formatStorageBytes(0), "0 B");
  assert.equal(formatStorageBytes(512), "512 B");
  assert.equal(formatStorageBytes(73728), "72 KB");
  assert.match(storageStatusCopy({ supported: true, canEstimate: true, persisted: false, usage: 73728, quota: 10 * 1024 * 1024 * 1024 }).usage, /72 KB de 10 GB/);
});

// Capacity is separate from origin-wide quota; tests never use browser data.
const {panelStorageCapacity, cloudModelSize, LOCAL_ESTIMATE_BYTES, CLOUD_LIMIT_BYTES} = await import("../src/storageCapacity.js");
const {panelCapacityCopy} = await import("../src/persistentStorage.js");
check("AUD-088 localStorage: separate estimate, threshold, other keys ignored and no writes",()=>{
  const values=new Map([
    [STORAGE_KEY,'{"name":"a,b:c","rows":[1,2],"x":"é"}'],
    [STORAGE_KEY+".sync","x".repeat(3*1024*1024/2)],
    ["other-app","x".repeat(3*1024*1024)],
  ]);
  const store={get length(){return values.size},key:i=>[...values.keys()][i],getItem:k=>values.get(k)??null,
    setItem:()=>assert.fail("capacity must not write"),removeItem:()=>assert.fail("capacity must not delete")};
  const cap=panelStorageCapacity(store);
  assert.equal(cap.bytes,2*[...values].filter(([k])=>k.startsWith("panel-financiero")).reduce((n,[k,v])=>n+k.length+v.length,0));
  assert.equal(cap.estimatedLimit,LOCAL_ESTIMATE_BYTES);assert.equal(cap.nearLimit,false);
  assert.match(panelCapacityCopy(cap).local,/3 MB de ~5 MB/);
  assert.match(panelCapacityCopy(cap).cloud,/de 4 MB/);
  values.set(STORAGE_KEY+".sync","x".repeat(3.5*1024*1024/2));
  const near=panelStorageCapacity(store);assert.equal(near.nearLimit,true);assert.match(panelCapacityCopy(near).warning,/respaldo/);
  assert.equal(panelStorageCapacity({get length(){throw Error("blocked")}}),null);
});
check("AUD-066 cloud size counts UTF-8, only structural separators, advisory estimate",()=>{
  const compact=JSON.stringify({text:"a,b:c"+String.fromCharCode(92,34)+"é",rows:[1,2]});
  const info=cloudModelSize(compact);
  assert.equal(info.bytes,new TextEncoder().encode(compact).length);
  assert.equal(info.estimatedJsonbBytes-info.bytes,4);
  const max='{"note":"'+'x'.repeat(CLOUD_LIMIT_BYTES-11)+'"}';
  assert.equal(cloudModelSize(max).bytes,CLOUD_LIMIT_BYTES);
  assert.equal(cloudModelSize(max).definitelyOversized,false);
  assert.equal(cloudModelSize(max+" ").definitelyOversized,true);
  assert.equal(cloudModelSize(max).nearLimit,true);
  assert.equal(cloudModelSize("null").nearLimit,false);
});
await Promise.all(asyncChecks);

for (const line of checks) console.log(line);
if (process.exitCode) {
  console.error("\nFallaron comprobaciones de almacenamiento.");
} else {
  console.log("\nPASS storage safety: cuarentena, cuota, respaldo, parsers y Storage API");
}
