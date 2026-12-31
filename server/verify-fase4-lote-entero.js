/**
 * PF-AUDIT-104: «Quitar» y «Marcar pagado» en lote eran un bucle de llamadas
 * sueltas. Si una fila fallaba (ya no existía), las anteriores quedaban hechas,
 * la pantalla seguía mostrándolas y el reintento tropezaba siempre con la misma
 * fila. Ahora el lote es todo o nada y se deshace de una vez. Datos inventados.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const almacen = () => { const d = new Map(); return { getItem: (k) => d.get(k) ?? null, setItem: (k, v) => d.set(k, String(v)), removeItem: (k) => d.delete(k), key: (i) => [...d.keys()][i] ?? null, get length() { return d.size; } }; };
globalThis.localStorage = almacen();
globalThis.sessionStorage = almacen();
const RealDate = Date;
const AHORA = new RealDate(2026, 11, 30, 12).getTime();
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [AHORA])); } static now() { return AHORA; } };
const { clientApi: api } = await import("../src/clientStore.js");

const filas = () => api.exportModel().txns;
const id = (name) => filas().find((t) => t.name === name)?.id;
let n = 0;

async function hogar() {
  await api.resetToSeed();
  const dic = api.exportModel().months.find((m) => m.year === 2026 && m.month === 12 && m.kind === "plan");
  for (const name of ["QA A", "QA B", "QA C"]) await api.createTxn({ monthId: dic.id, week: 4, section: "fijo", name, amount: 10, date: "2026-12-28" });
  return dic;
}

// Quitar A, B y C cuando B ya no existe: no se quita ninguno.
{
  await hogar();
  const [a, b, c] = ["QA A", "QA B", "QA C"].map(id);
  await api.deleteTxn(b);
  await assert.rejects(async () => api.deleteTxns([a, b, c]), /no se quitó ninguno/, "el aviso dice que no se quitó nada");
  assert.ok(id("QA A") && id("QA C"), "A y C siguen: todo o nada");
  // El reintento con lo que sí existe funciona, y un Deshacer lo repone todo.
  const tras = await api.deleteTxns([a, c]);
  assert.ok(!id("QA A") && !id("QA C"), "el lote válido se quita");
  assert.deepEqual([tras.undo?.count, tras.undo?.label], [2, "2 movimientos"], "la barra dice «Se quitaron 2 movimientos»");
  await api.undo();
  assert.ok(id("QA A") && id("QA C"), "un solo Deshacer repone el lote");
  n++;
}

// Marcar pagado A, B y C con B inexistente: ninguno queda pagado.
{
  await hogar();
  const [a, b, c] = ["QA A", "QA B", "QA C"].map(id);
  await api.deleteTxn(b);
  await assert.rejects(async () => api.patchTxns([a, b, c], { paid: true }), /No encontré/);
  assert.deepEqual([a, c].map((x) => filas().find((t) => t.id === x).paid ?? null), [null, null], "nada quedó pagado a medias");
  await api.patchTxns([a, c], { paid: true });
  assert.deepEqual([a, c].map((x) => filas().find((t) => t.id === x).paid), [1, 1], "el lote válido se marca");
  n++;
}

// Las dos patas de una transferencia elegidas a la vez cuentan como una.
{
  const dic = await hogar();
  let s = await api.createAccount({ name: "QA Uno", kind: "banco", openingBalance: 50 });
  s = await api.createAccount({ name: "QA Dos", kind: "banco", openingBalance: 0 });
  const [uno, dos] = ["QA Uno", "QA Dos"].map((name) => s.accounts.rows.find((r) => r.name === name).id);
  await api.createTransfer({ fromAccountId: uno, toAccountId: dos, amount: 5, monthId: dic.id, week: 4, date: "2026-12-28" });
  const patas = filas().filter((t) => t.transferGroupId != null).map((t) => t.id);
  assert.equal(patas.length, 2);
  await api.deleteTxns([...patas, id("QA A")]);
  assert.equal(filas().filter((t) => t.transferGroupId != null).length, 0, "la transferencia se quitó entera");
  assert.ok(!id("QA A"), "y el resto del lote también");
  n++;
}

// Las cinco pantallas con barra en lote usan el lote, no un bucle de llamadas sueltas.
for (const archivo of ["src/pages/Mes.jsx", "src/pages/Semana.jsx", "src/pages/Dia.jsx", "src/simple/MesPlan.jsx", "src/simple/SemanaDia.jsx"]) {
  const texto = readFileSync(new URL(`../${archivo}`, import.meta.url), "utf8");
  assert.doesNotMatch(texto, /for \(const id of [^)]*\) await api\.(deleteTxn|patchTxn)\(/, `${archivo}: sin bucle de llamadas sueltas`);
  assert.match(texto, /api\.deleteTxns\(/, `${archivo}: quitar en lote`);
  assert.match(texto, /api\.patchTxns\(/, `${archivo}: marcar pagado en lote`);
}
n++;

console.log(`PASS fase4 lote entero: ${n} casos (quitar todo o nada, marcar pagado todo o nada, transferencia en el lote, cinco pantallas)`);
