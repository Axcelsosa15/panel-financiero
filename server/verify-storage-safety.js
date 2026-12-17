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
  writeModel,
} from "../src/storageSafety.js";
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

for (const line of checks) console.log(line);
if (process.exitCode) {
  console.error("\nFallaron comprobaciones de almacenamiento.");
} else {
  console.log("\nPASS storage safety: cuarentena, cuota, respaldo y parsers compartidos");
}
