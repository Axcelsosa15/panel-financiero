/**
 * AUD-058: si el banco reescribe el texto de un cargo que cae justo en el
 * primer o el último día del extracto nuevo, la fila va a «revisar» igual que
 * si cayera dentro del rango. Antes salía como «nuevo» y al aprobar la tanda
 * quedaba el gasto duplicado. Datos inventados ("QA").
 */
import assert from "node:assert/strict";

const almacen = () => {
  const datos = new Map();
  return { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, String(v)), removeItem: (k) => datos.delete(k), key: (i) => [...datos.keys()][i] ?? null, get length() { return datos.size; } };
};
globalThis.localStorage = almacen();
globalThis.sessionStorage = almacen();
const RealDate = Date;
const AHORA = new RealDate(2026, 11, 24, 12).getTime();
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [AHORA])); } static now() { return AHORA; } };

const { clientApi: api } = await import("../src/clientStore.js");
const { leerCsv, leerFilas, ordenFechas, reconocer } = await import("../src/banco/csv.js");
const { clasificar } = await import("../src/banco/clasificar.js");

const leer = (texto) => {
  const hoja = reconocer(leerCsv(texto));
  const orden = ordenFechas(hoja.datos.map((f) => f.celdas[hoja.columnas.fecha]));
  return leerFilas(hoja.datos, { columnas: hoja.columnas, orden }).filas;
};
const OPCIONES = { has: (accion) => Boolean(accion) };
const revisar = (texto, cuentaId, state) => clasificar({ filas: leer(texto), cuentaId, state, opciones: OPCIONES });
const cuerpo = (filas, cuentaId) => ({ accountId: cuentaId, rows: filas.filter((f) => f.grupo !== "fuera").map((f) => ({ fecha: f.fecha, centavos: f.centavos, ref: f.ref, texto: f.texto, accion: f.sugerida || "nuevo:variable:Comida" })) });

async function hogar() {
  await api.resetToSeed();
  const state = await api.createAccount({ name: "Cheques QA", kind: "banco", openingBalance: 100 });
  const cuenta = state.accounts.rows.find((a) => a.name === "Cheques QA").id;
  const archivoA = "Date,Description,Amount\n12/18/2026,CAFE QA,-3.00\n12/20/2026,AMAZON QA PENDING,-25.10\n";
  const filasA = revisar(archivoA, cuenta, state);
  assert.equal(filasA.find((f) => f.texto.includes("AMAZON")).grupo, "nuevo", "el cargo es nuevo la primera vez");
  return { cuenta, state: await api.importBank(cuerpo(filasA, cuenta)) };
}

let n = 0;
for (const [caso, archivoB] of [
  ["empieza el mismo día", "Date,Description,Amount\n12/20/2026,AMAZON QA US*1A2B,-25.10\n12/22/2026,GAS QA,-9.00\n"],
  ["termina el mismo día", "Date,Description,Amount\n12/16/2026,GAS QA,-9.00\n12/20/2026,AMAZON QA US*1A2B,-25.10\n"],
  ["dentro del rango", "Date,Description,Amount\n12/19/2026,GAS QA,-9.00\n12/20/2026,AMAZON QA US*1A2B,-25.10\n12/22/2026,TIENDA QA,-1.00\n"],
]) {
  const { cuenta, state } = await hogar();
  const fila = revisar(archivoB, cuenta, state).find((f) => f.texto.includes("AMAZON"));
  assert.equal(fila.grupo, "revisar", caso + ": el cargo reescrito se pregunta");
  assert.match(fila.motivo, /cambiar el texto/, caso);
  n++;
}

// Un archivo de un solo día: el importado de ese día también es candidato.
{
  const { cuenta, state } = await hogar();
  const fila = revisar("Date,Description,Amount\n12/20/2026,AMAZON QA US*1A2B,-25.10\n", cuenta, state)[0];
  assert.equal(fila.grupo, "revisar", "archivo de un solo día");
  n++;
}

// Lo que ya coincide por huella sigue fuera, y un importado fuera del rango no se toca.
{
  const { cuenta, state } = await hogar();
  const filas = revisar("Date,Description,Amount\n12/20/2026,AMAZON QA PENDING,-25.10\n12/21/2026,AMAZON QA US*9Z,-25.10\n", cuenta, state);
  assert.deepEqual(filas.map((f) => f.grupo), ["fuera", "nuevo"], "la misma huella es «ya importado» y el cargo nuevo del día siguiente es nuevo");
  n++;
}

console.log(`PASS sprint1 reimportar borde: ${n} casos (primer/último día del extracto, un solo día, huella igual)`);
