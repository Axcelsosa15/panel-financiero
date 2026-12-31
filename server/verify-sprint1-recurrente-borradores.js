/**
 * Sprint I (30 dic 2026) · AUD-029: editar un recurrente reconcilia sus
 * borradores pendientes. Pasar de semanal a mensual quita los semanales que
 * ya no tocan; cambiar el monto lo cambia en el pendiente; pausar quita los
 * pendientes. Los confirmados y los saltados no se tocan. La misma historia
 * corre contra el almacén del navegador y el servidor Node. Datos sintéticos.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mock } from "node:test";

async function historia(api, label) {
  const st = await api.state();
  const dic = st.months.plan.find((m) => m.year === 2026 && m.month === 12);
  assert.ok(dic, `${label}: el hogar de prueba tiene diciembre 2026`);
  const borradores = async (nombre) => {
    const m = await api.model();
    const regla = m.recurring.find((r) => r.name === nombre);
    return m.recurringDrafts.filter((d) => d.recurringId === regla.id && d.monthId === dic.id).map((d) => [d.date, d.status, d.amount]).sort();
  };
  const reglaId = async (nombre) => (await api.model()).recurring.find((r) => r.name === nombre).id;

  await api.createRecurring({ kind: "recurring", cadence: "weekly", name: "QA Gym semanal", amount: 25, section: "variable", category: "QA Gym", startDate: "2026-12-02" });
  await api.propose({ monthId: dic.id });
  assert.deepEqual((await borradores("QA Gym semanal")).map((d) => d[0]), ["2026-12-02", "2026-12-09", "2026-12-16", "2026-12-23", "2026-12-30"], `${label}: cinco semanales`);
  const m0 = await api.model();
  const id = (fecha) => m0.recurringDrafts.find((d) => d.date === fecha && d.recurringId === m0.recurring.find((r) => r.name === "QA Gym semanal").id).id;
  await api.confirm(id("2026-12-02"));
  await api.skip(id("2026-12-09"));
  await api.patchRecurring(await reglaId("QA Gym semanal"), { cadence: "monthly" });
  assert.deepEqual(await borradores("QA Gym semanal"), [["2026-12-02", "confirmed", 25], ["2026-12-09", "skipped", 25]],
    `${label}: al pasar a mensual se van los pendientes semanales; el confirmado y el saltado quedan`);

  await api.createRecurring({ kind: "recurring", cadence: "monthly", name: "QA Luz", amount: 40, section: "fijo", category: "QA Luz", startDate: "2026-12-05" });
  await api.propose({ monthId: dic.id });
  assert.deepEqual(await borradores("QA Luz"), [["2026-12-05", "pending", 40]]);
  await api.patchRecurring(await reglaId("QA Luz"), { amount: 45, notes: "QA nota" });
  assert.deepEqual(await borradores("QA Luz"), [["2026-12-05", "pending", 45]], `${label}: el pendiente lleva el monto nuevo`);
  assert.equal((await api.model()).recurringDrafts.find((d) => d.date === "2026-12-05").notes, "QA nota");
  await api.patchRecurring(await reglaId("QA Luz"), { active: false });
  assert.deepEqual(await borradores("QA Luz"), [], `${label}: pausar quita los pendientes`);
  await api.patchRecurring(await reglaId("QA Luz"), { active: true });
  await api.propose({ monthId: dic.id });
  assert.deepEqual(await borradores("QA Luz"), [["2026-12-05", "pending", 45]], `${label}: al reanudar se propone de nuevo con el monto vigente`);
  console.log(`ok  ${label}: los borradores siguen a la regla`);
}

// --- navegador -----------------------------------------------------------------
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };
const { clientApi } = await import("../src/clientStore.js");
// La historia es de diciembre 2026 y el hogar vacío arranca en el mes de hoy.
mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 1, 12) });
await clientApi.resetToSeed();
await historia({
  state: () => clientApi.state(),
  model: async () => clientApi.exportModel(),
  createRecurring: (b) => clientApi.createRecurring(b), patchRecurring: (id, b) => clientApi.patchRecurring(id, b),
  propose: (b) => clientApi.proposeRecurringDrafts(b),
  confirm: (id) => clientApi.confirmRecurringDraft(id), skip: (id) => clientApi.skipRecurringDraft(id),
}, "navegador");
mock.timers.reset();

// --- servidor Node ---------------------------------------------------------------
const PORT = Number(process.env.VERIFY_PORT || 8827), BASE = `http://127.0.0.1:${PORT}`;
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "panel-recurrente-"));
const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const server = spawn(process.execPath, [path.join(root, "server", "index.js")], { env: { ...process.env, DB_PATH: path.join(workDir, "panel.db"), PORT: String(PORT) }, stdio: ["ignore", "pipe", "pipe"] });
const call = async (method, route, body) => {
  const r = await fetch(`${BASE}${route}`, { method, headers: { "Content-Type": "application/json" }, body: body == null ? undefined : JSON.stringify(body) });
  const data = await r.json().catch(() => null);
  if (r.status >= 400) throw new Error(`${method} ${route}: ${JSON.stringify(data)}`);
  return data;
};
try {
  for (let i = 0; i < 60; i += 1) { try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* arrancando */ } await new Promise((r) => setTimeout(r, 150)); }
  await historia({
    state: () => call("GET", "/api/state"),
    model: () => call("GET", "/api/export.json"),
    createRecurring: (b) => call("POST", "/api/recurring", b), patchRecurring: (id, b) => call("PATCH", `/api/recurring/${id}`, b),
    propose: (b) => call("POST", "/api/recurring/propose", b),
    confirm: (id) => call("POST", `/api/recurring/drafts/${id}/confirm`, {}), skip: (id) => call("POST", `/api/recurring/drafts/${id}/skip`, {}),
  }, "servidor");
} finally {
  server.kill();
  fs.rmSync(workDir, { recursive: true, force: true });
}
console.log("PASS sprint I recurrentes: editar la regla reconcilia sus borradores pendientes en los dos almacenes");
