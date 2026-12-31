/**
 * PF-AUDIT-100: el formulario de alta rechazaba «comida» si existía «Comida»,
 * pero renombrar (y la tienda) comparaba el texto exacto y lo aceptaba. Quedaban
 * «Comida» y «comida», y el conteo de uso sumaba las dos aunque Presupuesto las
 * separa. Ahora crear y renombrar ignoran mayúsculas en los dos almacenes, y el
 * uso se cuenta por nombre exacto. Datos inventados ("QA").
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

async function historia(api, label) {
  await api.createCategory({ group: "variable", name: "QA Comida" });
  await api.createCategory({ group: "variable", name: "QA Gym" });
  let m = await api.model();
  const id = (name) => m.categories.find((c) => c.group === "variable" && c.name === name)?.id;
  await assert.rejects(async () => api.patchCategory(id("QA Gym"), { name: "qa comida" }), /Esa categoría ya existe/, `${label}: renombrar a otra con solo mayúsculas distintas`);
  await assert.rejects(async () => api.createCategory({ group: "variable", name: " QA COMIDA " }), /Esa categoría ya existe/, `${label}: crear una con solo mayúsculas distintas`);
  await api.createCategory({ group: "ingreso", name: "qa comida" });
  await api.patchCategory(id("QA Comida"), { name: "QA COMIDA" });
  m = await api.model();
  assert.ok(m.categories.some((c) => c.group === "variable" && c.name === "QA COMIDA"), `${label}: cambiar las mayúsculas de la misma categoría sí se puede`);
  assert.ok(m.categories.some((c) => c.group === "ingreso" && c.name === "qa comida"), `${label}: otro grupo no choca`);
  assert.ok(m.categories.some((c) => c.name === "QA Gym"), `${label}: el renombre rechazado no cambió nada`);
  console.log(`ok  ${label}: crear y renombrar ignoran mayúsculas`);
}

// --- navegador -----------------------------------------------------------------
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };
const { clientApi } = await import("../src/clientStore.js");
const { categoryUsage, isDuplicateName } = await import("../src/categoriasStats.js");
await clientApi.resetToSeed();
await historia({
  model: async () => clientApi.exportModel(),
  createCategory: (b) => clientApi.createCategory(b), patchCategory: (id, b) => clientApi.patchCategory(id, b),
}, "navegador");

// El uso se cuenta por nombre exacto, como Presupuesto; la variante sale aparte.
{
  await clientApi.resetToSeed();
  await clientApi.createCategory({ group: "variable", name: "QA Comida" });
  const mes = clientApi.exportModel().months.find((x) => x.kind === "plan");
  await clientApi.createTxn({ monthId: mes.id, week: 1, section: "variable", name: "QA Comida", amount: 40 });
  const state = await clientApi.createTxn({ monthId: mes.id, week: 1, section: "variable", name: "qa comida", amount: 30 });
  const uso = categoryUsage(state);
  assert.equal(uso.of("variable", "QA Comida").txns, 1, "«QA Comida» cuenta solo su movimiento");
  assert.equal(uso.of("variable", "qa comida").txns, 1, "la variante cuenta el suyo");
  assert.ok(isDuplicateName(state.categories, "variable", "qa comida"), "para repetidos, sí ignora mayúsculas");
  console.log("ok  uso por nombre exacto; repetidos sin importar mayúsculas");
}

// --- servidor Node ---------------------------------------------------------------
const PORT = Number(process.env.VERIFY_PORT || 8845), BASE = `http://127.0.0.1:${PORT}`;
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "panel-mayus-"));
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
  }, "servidor");
} finally {
  server.kill();
  fs.rmSync(workDir, { recursive: true, force: true });
}
console.log("PASS fase4 categoría mayúsculas: crear y renombrar no dejan dos categorías que solo cambian mayúsculas");
