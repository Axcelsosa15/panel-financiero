/**
 * PF-AUDIT-086: una operación de IndexedDB que tardaba más que el tope se daba
 * por fallida, pero seguía corriendo y escribía después: (A) tras el borrado
 * del historial al salir de la cuenta, o (B) encima de una copia más nueva del
 * mismo día. Ahora, al vencer, no escribe, y la siguiente espera a que termine.
 * Almacén falso en memoria con un tope de 50 ms. Datos inventados.
 */
import assert from "node:assert/strict";

const almacen = () => { const d = new Map(); return { clear: () => d.clear(), getItem: (k) => d.get(k) ?? null, setItem: (k, v) => d.set(k, String(v)), removeItem: (k) => d.delete(k), key: (i) => [...d.keys()][i] ?? null, get length() { return d.size; } }; };
globalThis.localStorage = almacen();
globalThis.sessionStorage = almacen();
const copias = await import("../src/copiasDb.js");
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/** Su primera lectura tarda `lento` ms: la operación que la hace vence. */
function memoria(lento) {
  const indice = new Map(), textos = new Map();
  let primera = true;
  return {
    indice, textos,
    poner: async (ficha, texto) => { indice.set(ficha.clave, ficha); textos.set(ficha.clave, texto); },
    texto: async (clave) => textos.get(clave),
    fichas: async () => { if (primera) { primera = false; await esperar(lento); } return [...indice.values()]; },
    quitar: async (claves) => { for (const c of claves) { indice.delete(c); textos.delete(c); } },
  };
}
const copia = (savedAt) => ({ day: "2026-12-30", savedAt, txnCount: 5, texto: JSON.stringify({ hogar: "Casa A", savedAt }), now: new Date(2026, 11, 30, 12) });
let n = 0;

// A) Salir de la cuenta mientras la copia del día está trabada.
{
  localStorage.clear();
  const db = memoria(150);
  copias.usarAlmacenDeCopias(db, { limite: 50 });
  const tarde = copias.guardarCopiaDelDia(copia("2026-12-30T15:00:00.000Z"));
  await assert.rejects(tarde, /no contestó/, "la copia trabada vence");
  copias.borrarCopiasDelDia();
  await esperar(250);
  assert.deepEqual(await copias.listarCopiasDelDia(), [], "tras salir no queda la copia del hogar anterior");
  assert.equal(db.textos.size, 0, "no quedó texto del hogar anterior");
  assert.equal(localStorage.getItem(copias.BORRAR_KEY), null, "el borrado se confirmó");
  n++;
}

// B) Una copia de las 10:00 AM retrasada no pisa la de las 11:00 AM.
{
  localStorage.clear();
  const db = memoria(150);
  copias.usarAlmacenDeCopias(db, { limite: 50 });
  const diez = copias.guardarCopiaDelDia(copia("2026-12-30T15:00:00.000Z"));
  await assert.rejects(diez, /no contestó/);
  await copias.guardarCopiaDelDia(copia("2026-12-30T16:00:00.000Z"));
  await esperar(250);
  const [quedo] = await copias.listarCopiasDelDia();
  assert.equal(quedo?.savedAt, "2026-12-30T16:00:00.000Z", "queda la copia de las 11:00 AM");
  n++;
}

// C) Una IndexedDB que contesta a tiempo se comporta igual que antes.
{
  localStorage.clear();
  copias.usarAlmacenDeCopias(memoria(0), { limite: 50 });
  await copias.guardarCopiaDelDia(copia("2026-12-30T15:00:00.000Z"));
  assert.equal((await copias.listarCopiasDelDia()).length, 1, "la copia se guarda");
  assert.equal((await copias.leerCopiaDelDia("2026-12-30")).hogar, "Casa A");
  n++;
}

console.log(`PASS fase4 copias vencidas: ${n} casos (salir con copia trabada, copia vieja retrasada, IndexedDB a tiempo)`);
process.exit(0);
