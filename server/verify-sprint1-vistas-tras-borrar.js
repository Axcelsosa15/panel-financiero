/**
 * Sprint I (30 dic 2026) · AUD-065: al borrar una cuenta o un mes, las vistas
 * guardadas de Movimientos que los filtraban dejan de apuntar a ese id. Antes,
 * la cuenta o el mes nuevo que reutiliza el id quedaba enganchado a la vista.
 * La misma historia corre contra el almacén del navegador y el servidor Node.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { emptyLedgerFilter } from "./ledgerViewsSettings.js";

async function historia(api, label) {
  await api.createAccount({ name: "QA Vieja", kind: "banco", openingBalance: 0 });
  await api.createMonth({ year: 2030, month: 3 });
  let m = await api.model();
  const cuenta = m.accounts.find((a) => a.name === "QA Vieja").id;
  const mes = m.months.find((x) => x.year === 2030 && x.month === 3).id;
  const otroMes = m.months.find((x) => x.id !== mes).id;
  const vista = (id, name, extra) => ({ id, name, filter: { ...emptyLedgerFilter(), ...extra } });
  await api.patchSettings({ ledgerViews: [
    vista(1, "QA Cuenta vieja", { accountId: cuenta }),
    vista(2, "QA Desde marzo", { fromMonthId: mes, toMonthId: mes }),
    vista(3, "QA Otro mes", { fromMonthId: otroMes }),
  ] });

  await api.deleteAccount(cuenta);
  await api.createAccount({ name: "QA Nueva", kind: "banco", openingBalance: 0 });
  m = await api.model();
  const nueva = m.accounts.find((a) => a.name === "QA Nueva").id;
  const filtro = (name) => m.settings.ledgerViews.find((v) => v.name === name).filter;
  assert.equal(filtro("QA Cuenta vieja").accountId, "all", `${label}: la vista no apunta a la cuenta borrada`);
  assert.notEqual(filtro("QA Cuenta vieja").accountId, nueva, `${label}: ni a la nueva que reutilice el id`);

  await api.deleteMonth(mes);
  m = await api.model();
  assert.deepEqual([filtro("QA Desde marzo").fromMonthId, filtro("QA Desde marzo").toMonthId], [null, null], `${label}: el mes borrado sale de la vista`);
  assert.equal(filtro("QA Otro mes").fromMonthId, otroMes, `${label}: las demás vistas no cambian`);
  console.log(`ok  ${label}: las vistas sueltan la cuenta y el mes borrados`);
}

// --- navegador -----------------------------------------------------------------
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };
const { clientApi } = await import("../src/clientStore.js");
await clientApi.resetToSeed();
await historia({
  model: async () => clientApi.exportModel(),
  createAccount: (b) => clientApi.createAccount(b), deleteAccount: (id) => clientApi.deleteAccount(id),
  createMonth: (b) => clientApi.createMonth(b), deleteMonth: (id) => clientApi.deleteMonth(id),
  patchSettings: (b) => clientApi.patchSettings(b),
}, "navegador");

// --- servidor Node ---------------------------------------------------------------
const PORT = Number(process.env.VERIFY_PORT || 8829), BASE = `http://127.0.0.1:${PORT}`;
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "panel-vistas-"));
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
    model: () => call("GET", "/api/export.json"),
    createAccount: (b) => call("POST", "/api/accounts", b), deleteAccount: (id) => call("DELETE", `/api/accounts/${id}`),
    createMonth: (b) => call("POST", "/api/months", b), deleteMonth: (id) => call("DELETE", `/api/months/${id}`),
    patchSettings: (b) => call("PATCH", "/api/settings", b),
  }, "servidor");
} finally {
  server.kill();
  fs.rmSync(workDir, { recursive: true, force: true });
}
console.log("PASS sprint I vistas guardadas: borrar una cuenta o un mes no deja la vista enganchada a otro");
