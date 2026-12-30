/**
 * Sprint I (30 dic 2026): borrar el renglón quita su tope de día/semana. Antes
 * el tope seguía en Hoy, no se podía quitar y bloqueaba borrar la cuenta
 * ligada. Borrar solo la categoría conserva el tope, como avisa la pantalla
 * (#664). Navegador y servidor Node.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

async function historia(api, label) {
  await api.createAccount({ name: "QA Efectivo", kind: "efectivo" });
  let m = await api.model();
  const cuenta = m.accounts.find((a) => a.name === "QA Efectivo").id;
  await api.createCategory({ group: "variable", name: "QA Antojos" });
  await api.createBudget({ group: "variable", name: "QA Antojos", monthlyAmount: 100 });
  await api.createBudget({ group: "variable", name: "QA Café", monthlyAmount: 40 });
  await api.patchSettings({ topes: [
    { categoria: "QA Antojos", seccion: "variable", dia: 10, semana: 40, cuentaId: cuenta },
    { categoria: "QA Café", seccion: "variable", dia: 5, semana: null },
    { categoria: "QA Sin renglón", seccion: "variable", dia: 7, semana: null },
  ] });
  // Borrar solo la categoría no borra sus referencias.
  await api.createCategory({ group: "variable", name: "QA Café" });
  m = await api.model();
  await api.deleteCategory(m.categories.find((c) => c.group === "variable" && c.name === "QA Café").id);
  m = await api.model();
  assert.deepEqual((m.settings.topes || []).map((t) => t.categoria), ["QA Antojos", "QA Café", "QA Sin renglón"], `${label}: borrar la categoría conserva los topes`);
  await api.deleteBudget(m.budgetLines.find((b) => b.name === "QA Antojos").id);
  await api.deleteCategory(m.categories.find((c) => c.group === "variable" && c.name === "QA Antojos").id);
  m = await api.model();
  const topes = (m.settings.topes || []).map((t) => t.categoria);
  assert.ok(!topes.includes("QA Antojos"), `${label}: el tope del renglón borrado se va`);
  assert.deepEqual(topes, ["QA Café", "QA Sin renglón"], `${label}: los demás topes se quedan, tengan renglón o no`);
  await api.deleteAccount(cuenta);
  m = await api.model();
  assert.ok(!m.accounts.some((a) => a.id === cuenta), `${label}: la cuenta ya se puede borrar`);
  console.log(`ok  ${label}: borrar el renglón quita su tope y libera la cuenta`);
}

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { clientApi } = await import("../src/clientStore.js");
const cli = (name) => (...args) => clientApi[name](...args);
await historia({ model: async () => clientApi.exportModel(), createAccount: cli("createAccount"), createCategory: cli("createCategory"), createBudget: cli("createBudget"),
  patchSettings: cli("patchSettings"), deleteBudget: cli("deleteBudget"), deleteCategory: cli("deleteCategory"), deleteAccount: cli("deleteAccount") }, "navegador");

const PORT = Number(process.env.VERIFY_PORT || 8817), BASE = `http://127.0.0.1:${PORT}`;
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "panel-topes-"));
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
  await historia({ model: () => call("GET", "/api/export.json"), createAccount: (b) => call("POST", "/api/accounts", b), createCategory: (b) => call("POST", "/api/categories", b),
    createBudget: (b) => call("POST", "/api/budget", b), patchSettings: (b) => call("PATCH", "/api/settings", b), deleteBudget: (id) => call("DELETE", `/api/budget/${id}`),
    deleteCategory: (id) => call("DELETE", `/api/categories/${id}`), deleteAccount: (id) => call("DELETE", `/api/accounts/${id}`) }, "servidor");
} finally {
  server.kill();
  fs.rmSync(workDir, { recursive: true, force: true });
}
console.log("PASS sprint I topes huérfanos: el tope se va con su renglón en los dos almacenes");
