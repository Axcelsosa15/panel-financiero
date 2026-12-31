/**
 * PF-AUDIT-103: renombrar un método de pago cambiaba los movimientos pero no
 * las vistas guardadas que filtraban por él: la vista «Solo Visa» quedaba en
 * 0 movimientos sin aviso. Ahora el filtro pasa al nombre nuevo. La misma
 * historia corre contra el almacén del navegador y el servidor Node.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { emptyLedgerFilter } from "./ledgerViewsSettings.js";
import { filterTxns } from "../src/ledgerFilter.js";

async function historia(api, label) {
  let m = await api.model();
  await api.createCategory({ group: "metodo", name: "QA Visa" });
  await api.createCategory({ group: "metodo", name: "QA Debito" });
  m = await api.model();
  const mes = m.months.find((x) => x.kind === "plan");
  await api.createTxn({ monthId: mes.id, week: 1, section: "variable", name: "QA Super", amount: 20, method: "QA Visa" });
  await api.createTxn({ monthId: mes.id, week: 1, section: "variable", name: "QA Cafe", amount: 3, method: "QA Debito" });
  const vista = (id, name, extra) => ({ id, name, filter: { ...emptyLedgerFilter(), ...extra } });
  await api.patchSettings({ ledgerViews: [
    vista(1, "QA Solo Visa", { method: "QA Visa" }),
    vista(2, "QA Solo Debito", { method: "QA Debito" }),
    vista(3, "QA Sin metodo", { method: "none" }),
  ] });
  m = await api.model();
  const visa = m.categories.find((c) => c.group === "metodo" && c.name === "QA Visa").id;
  await api.patchCategory(visa, { name: "QA Visa Chase" });
  m = await api.model();
  const filtro = (name) => m.settings.ledgerViews.find((v) => v.name === name).filter;
  assert.equal(filtro("QA Solo Visa").method, "QA Visa Chase", `${label}: la vista sigue al nombre nuevo`);
  assert.equal(filtro("QA Solo Debito").method, "QA Debito", `${label}: otra vista no cambia`);
  assert.equal(filtro("QA Sin metodo").method, "none", `${label}: «sin método» no cambia`);
  const txns = m.txns.filter((t) => t.name?.startsWith("QA "));
  assert.deepEqual(filterTxns(txns, filtro("QA Solo Visa")).map((t) => t.name), ["QA Super"], `${label}: la vista encuentra 1 de 1`);
  console.log(`ok  ${label}: la vista guardada sigue al método renombrado`);
}

// --- navegador -----------------------------------------------------------------
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };
const { clientApi } = await import("../src/clientStore.js");
await clientApi.resetToSeed();
await historia({
  model: async () => clientApi.exportModel(),
  createCategory: (b) => clientApi.createCategory(b), patchCategory: (id, b) => clientApi.patchCategory(id, b),
  createTxn: (b) => clientApi.createTxn(b), patchSettings: (b) => clientApi.patchSettings(b),
}, "navegador");

// --- servidor Node ---------------------------------------------------------------
const PORT = Number(process.env.VERIFY_PORT || 8843), BASE = `http://127.0.0.1:${PORT}`;
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "panel-metodo-"));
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
    createCategory: (b) => call("POST", "/api/categories", b), patchCategory: (id, b) => call("PATCH", `/api/categories/${id}`, b),
    createTxn: (b) => call("POST", "/api/txns", b), patchSettings: (b) => call("PATCH", "/api/settings", b),
  }, "servidor");
} finally {
  server.kill();
  fs.rmSync(workDir, { recursive: true, force: true });
}
console.log("PASS fase4 método en vistas: renombrar un método de pago lleva consigo las vistas guardadas");
