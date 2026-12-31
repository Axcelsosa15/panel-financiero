/**
 * PF-AUDIT-085: un gasto anotado a mano el jueves y asentado por el banco el
 * lunes (4 días, por el fin de semana) entraba como «nuevo» y quedaba dos
 * veces. Ahora, con el mismo monto, sentido y cuenta a 7 días o menos, la fila
 * va a «revisar» con el gasto anotado como candidato. Nada se enlaza solo.
 * Datos inventados ("QA").
 */
import assert from "node:assert/strict";

const almacen = () => {
  const datos = new Map();
  return { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, String(v)), removeItem: (k) => datos.delete(k), key: (i) => [...datos.keys()][i] ?? null, get length() { return datos.size; } };
};
globalThis.localStorage = almacen();
globalThis.sessionStorage = almacen();
const RealDate = Date;
const AHORA = new RealDate(2026, 11, 30, 12).getTime();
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

await api.resetToSeed();
let state = await api.createAccount({ name: "Cheques QA", kind: "banco", openingBalance: 500 });
const cuenta = state.accounts.rows.find((a) => a.name === "Cheques QA").id;
const dic = state.ledger.map((r) => r.month).find((m) => m.year === 2026 && m.month === 12);
assert.ok(dic, "el hogar de prueba tiene diciembre 2026");
state = await api.createTxn({ monthId: dic.id, week: 4, section: "variable", name: "Gasolina", amount: 45.2, date: "2026-12-24", accountId: cuenta });
const manual = state.ledger.flatMap((r) => r.transactions).find((t) => t.name === "Gasolina");
assert.ok(manual, "el gasto manual existe");

let n = 0;
for (const [fecha, dias] of [["12/26/2026", 2], ["12/27/2026", 3], ["12/28/2026", 4], ["12/29/2026", 5]]) {
  const [fila] = revisar(`Date,Description,Amount\n${fecha},SHELL OIL 57444 HAZLETON PA,-45.20\n`, cuenta, state);
  assert.equal(fila.grupo, "revisar", `${dias} días: se pregunta si ya está anotado`);
  assert.deepEqual(fila.candidatos.map((t) => t.id), [manual.id], `${dias} días: el candidato es el gasto manual`);
  assert.equal(fila.sugerida, "", `${dias} días: no se elige nada solo`);
  n++;
}

// Más allá de 7 días sigue siendo nuevo.
{
  const [fila] = revisar("Date,Description,Amount\n12/16/2026,SHELL OIL 57444 HAZLETON PA,-45.20\n", cuenta, state);
  assert.equal(fila.grupo, "nuevo", "8 días: es otro cargo");
  n++;
}

// Otro monto u otra cuenta no se proponen.
{
  const [fila] = revisar("Date,Description,Amount\n12/28/2026,SHELL OIL 57444 HAZLETON PA,-45.21\n", cuenta, state);
  assert.equal(fila.grupo, "nuevo", "un centavo distinto no es el mismo gasto");
  n++;
}

// Con dos candidatos, el más cercano va primero.
{
  const s2 = await api.createTxn({ monthId: dic.id, week: 4, section: "variable", name: "Gasolina 2", amount: 45.2, date: "2026-12-27", accountId: cuenta });
  const segundo = s2.ledger.flatMap((r) => r.transactions).find((t) => t.name === "Gasolina 2");
  const [fila] = revisar("Date,Description,Amount\n12/28/2026,SHELL OIL 57444 HAZLETON PA,-45.20\n", cuenta, s2);
  assert.equal(fila.grupo, "revisar");
  assert.deepEqual(fila.candidatos.map((t) => t.id), [segundo.id, manual.id], "el de 1 día va antes que el de 4");
  n++;
}

console.log(`PASS fase4 banco desfase: ${n} casos (2 a 5 días se preguntan, 8 días y otro monto son nuevos, orden por cercanía)`);
