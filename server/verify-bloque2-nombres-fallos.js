/**
 * Bloque 2 · resto de AUD-070 (PF-AUDIT-074): el registro de fallos tapa los
 * nombres del hogar (cuentas, deudas, categorías, renglones, metas) en el
 * mensaje y en la cabecera de la pila. Antes «pago de 45 a Chase Sapphire»
 * subía tal cual a la nube. Datos inventados.
 */
import assert from "node:assert/strict";

const datos = new Map();
globalThis.localStorage = { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => { datos.set(k, v); }, removeItem: (k) => { datos.delete(k); } };
globalThis.window = { location: { hash: "#/hoy" }, matchMedia: () => ({ matches: true }) };
globalThis.document = { querySelector: () => ({ getAttribute: () => "/panel-financiero/assets/index-AbC123.js" }) };
const { anotarError, ERRORES_KEY } = await import("../src/registroErrores.js");
const { writeModel, readModel, STORAGE_KEY } = await import("../src/storageSafety.js");
const cola = () => JSON.parse(datos.get(ERRORES_KEY) || '{"cola":[]}').cola;

const modelo = {
  household: { id: 1, name: "Casa QA" }, settings: {},
  accounts: [{ id: 1, name: "Chase Sapphire" }, { id: 2, name: "Efectivo" }],
  debts: [{ id: 1, name: "Préstamo del carro" }],
  categories: [{ name: "Súper" }], budgetLines: [{ id: 1, name: "Gimnasio QA" }],
  savings: [{ id: 1, name: "Viaje a RD" }], investmentGoals: [{ id: 1, name: "Casa propia" }],
  manualPayments: [{ id: 1, debtName: "Préstamo del carro" }],
};
writeModel(modelo, { storage: localStorage });

anotarError(new Error("pago de 45 a Chase Sapphire no cuadra con Préstamo del carro"), "codigo");
let [fallo] = cola();
assert.equal(fallo.mensaje, "pago de 45 a [nombre] no cuadra con [nombre]");
assert.doesNotMatch(fallo.pila, /Chase|Préstamo/, "la cabecera de la pila tampoco lleva los nombres");
assert.match(fallo.pila, /verify-bloque2-nombres-fallos\.js:\d+:\d+/, "las posiciones del código siguen");

// Sin distinguir mayúsculas, y solo palabras enteras: «Súper» no tapa «Supermercado».
anotarError(new Error("chase sapphire rechazó el ahorro Viaje a RD en Supermercado"), "codigo");
fallo = cola().at(-1);
assert.equal(fallo.mensaje, "[nombre] rechazó el ahorro [nombre] en Supermercado");

// Al abrir la app (solo lectura) también se aprenden los nombres.
datos.delete(ERRORES_KEY);
const otro = { ...modelo, accounts: [{ id: 9, name: "Banco Popular QA" }] };
datos.set(STORAGE_KEY, JSON.stringify(otro));
assert.equal(readModel({ storage: localStorage }).status, "ok");
anotarError(new Error("Banco Popular QA sin saldo"), "codigo");
assert.equal(cola().at(-1).mensaje, "[nombre] sin saldo");
console.log("PASS bloque 2 nombres en fallos: cuentas, deudas y metas no suben en el mensaje ni en la pila");
