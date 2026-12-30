/**
 * Sprint I (30 dic 2026) · AUD-061: dos reemplazos seguidos (restaurar dos
 * copias, o importar dos JSON) no borran lo anotado hoy. La copia automática
 * de hoy no se pisa con el hogar que llega en un reemplazo.
 * Camino localStorage (sin IndexedDB), como en Node.
 */
import assert from "node:assert/strict";

const raw = new Map();
const mk = (m) => ({ getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } });
globalThis.localStorage = mk(raw);
globalThis.sessionStorage = mk(new Map());

const { clientApi } = await import("../src/clientStore.js");
const { recordDailyCopy } = await import("../src/backupHistory.js");

const ahora = new Date();
const dia = (n) => new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() - n, 12);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const enAlgunLado = () => [...raw.values()].some((v) => String(v).includes("SOLO-HOY-QA"));

async function preparar() {
  raw.clear();
  const base = clientApi.exportModel();
  const viejo = structuredClone(base); viejo.household.name = "Anteayer QA";
  recordDailyCopy(viejo, { now: dia(2) });
  const ayer = structuredClone(base); ayer.household.name = "Ayer QA";
  recordDailyCopy(ayer, { now: dia(1) });
  const hoy = dia(0);
  const month = clientApi.exportModel().months.find((m) => m.year === hoy.getFullYear() && m.month === hoy.getMonth() + 1) || clientApi.exportModel().months[0];
  const fecha = month.year === hoy.getFullYear() && month.month === hoy.getMonth() + 1 ? iso(hoy) : `${month.year}-${String(month.month).padStart(2, "0")}-08`;
  await clientApi.createTxn({ monthId: month.id, section: "variable", name: "SOLO-HOY-QA", amount: "77", date: fecha });
  assert.ok(enAlgunLado());
  return { viejo, ayer };
}

// Dos restauraciones seguidas del historial.
{
  await preparar();
  const ids = () => clientApi.listBackupCopies().map((c) => c.id);
  const deDia = (n) => ids().find((id) => id === iso(dia(n))) ?? ids()[n];
  await clientApi.restoreBackupCopy(deDia(1));
  await clientApi.restoreBackupCopy(deDia(2));
  assert.ok(enAlgunLado(), "lo anotado hoy sigue recuperable tras dos restauraciones");
  const hoyCopia = clientApi.listBackupCopies().find((c) => c.id === iso(dia(0)));
  assert.ok(hoyCopia, "la copia de hoy sigue en la lista");
  console.log("ok  dos restauraciones seguidas no borran lo de hoy");
}

// Dos importaciones de JSON seguidas.
{
  const { viejo, ayer } = await preparar();
  await clientApi.importModel(ayer, { replace: true });
  await clientApi.importModel(viejo, { replace: true });
  assert.ok(enAlgunLado(), "lo anotado hoy sigue recuperable tras dos importaciones");
  console.log("ok  dos importaciones seguidas no borran lo de hoy");
}

// Un guardado normal sí actualiza la copia de hoy (no se congela).
{
  await preparar();
  const antes = clientApi.listBackupCopies().find((c) => c.id === iso(dia(0)))?.txnCount;
  const m = clientApi.exportModel();
  await clientApi.createTxn({ monthId: m.months[0].id, section: "variable", name: "Otro QA", amount: "1", date: `${m.months[0].year}-${String(m.months[0].month).padStart(2, "0")}-09` });
  assert.equal(clientApi.listBackupCopies().find((c) => c.id === iso(dia(0))).txnCount, antes + 1);
  console.log("ok  un guardado normal sigue actualizando la copia de hoy");
}
console.log("PASS sprint I respaldo del día: los reemplazos no pisan la copia de hoy");
