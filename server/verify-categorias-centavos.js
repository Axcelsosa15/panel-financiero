/**
 * Renombrar una categoría arrastra también los movimientos de otra sección
 * anotados con ella (un fijo con una categoría de variables), sin tocar los que
 * su propia sección nombra igual. Y el estado del presupuesto compara en
 * centavos: 0.10 + 0.20 no debe salir "Te pasaste" contra un tope de 0.30.
 */
import "./test-seed-clock.js";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { budgetStatus, incomeStatus } from "./finance.js";

// --- centavos -------------------------------------------------------------------
assert.equal(budgetStatus(0.3, 0.1 + 0.2), "Cuidado", "0.1 + 0.2 es 0.30, no se pasó");
assert.equal(budgetStatus(0.3, 0.31), "⚠ Te pasaste");
// AUD-027: 80% exact, fixed expense only warns above 100%, income unchanged.
assert.equal(budgetStatus(100, 79.99), "OK");
assert.equal(budgetStatus(100, 80), "Cuidado");
assert.equal(budgetStatus(100, 89.99), "Cuidado");
assert.equal(budgetStatus(100, 90), "Cuidado");
assert.equal(budgetStatus(100, 100, "fijo"), "OK");
assert.equal(budgetStatus(100, 100.01, "fijo"), "⚠ Te pasaste");
assert.equal(incomeStatus(0.3, 0.1 + 0.2), "OK", "cobró justo lo esperado");
assert.equal(incomeStatus(100, 89.99), "Falta");
console.log("ok  el presupuesto compara en centavos");

// --- Pages ----------------------------------------------------------------------
const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};
const { clientApi } = await import("../src/clientStore.js");
{
  const monthId = clientApi.exportModel().months[0].id;
  await clientApi.createCategory({ group: "variable", name: "Gym" });
  await clientApi.createCategory({ group: "fijo", name: "Comida" });
  await clientApi.createCategory({ group: "variable", name: "Comida" });
  await clientApi.createTxn({ monthId, week: 1, section: "variable", name: "Gym", amount: 10 });
  await clientApi.createTxn({ monthId, week: 1, section: "fijo", name: "Gym", amount: 20 });
  await clientApi.createTxn({ monthId, week: 1, section: "variable", name: "Comida", amount: 5 });
  await clientApi.createTxn({ monthId, week: 1, section: "fijo", name: "Comida", amount: 6 });
  const model = clientApi.exportModel();
  const gym = model.categories.find((c) => c.group === "variable" && c.name === "Gym");
  const comida = model.categories.find((c) => c.group === "variable" && c.name === "Comida");
  await clientApi.patchCategory(gym.id, { name: "Gimnasio" });
  await clientApi.patchCategory(comida.id, { name: "Super" });
  const txns = clientApi.exportModel().txns;
  const names = (section) => txns.filter((t) => t.section === section).map((t) => t.name).sort();
  assert.ok(!txns.some((t) => t.name === "Gym"), "ningún movimiento queda con la categoría vieja");
  assert.ok(names("fijo").includes("Gimnasio"), "el fijo anotado con Gym se renombra");
  assert.ok(names("fijo").includes("Comida"), "el fijo con su propia categoría Comida no se toca");
  assert.ok(names("variable").includes("Super"));
  console.log("ok  Pages: renombrar arrastra movimientos de otra sección sin pisar los suyos");
}

// --- Node -----------------------------------------------------------------------
const PORT = Number(process.env.VERIFY_PORT || 8799);
const BASE = `http://127.0.0.1:${PORT}`;
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "panel-categorias-"));
const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const server = spawn(process.execPath, ["--import", path.join(root, "server", "test-seed-clock.js"), path.join(root, "server", "index.js")], {
  env: { ...process.env, DB_PATH: path.join(workDir, "panel.db"), PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
});
const call = async (method, route, body) => {
  const response = await fetch(`${BASE}${route}`, { method, headers: { "Content-Type": "application/json" }, body: body == null ? undefined : JSON.stringify(body) });
  return { status: response.status, data: await response.json().catch(() => null) };
};
try {
  for (let i = 0; i < 60; i += 1) {
    try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* arrancando */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  const st = (await call("GET", "/api/state")).data;
  const month = st.months?.[0]?.id ?? st.activeMonth?.id;
  for (const body of [{ group: "variable", name: "Pesas" }, { group: "fijo", name: "Antojos" }, { group: "variable", name: "Antojos" }]) {
    const made = await call("POST", "/api/categories", body);
    assert.ok(made.status < 400, JSON.stringify(made.data));
  }
  for (const [section, name] of [["variable", "Pesas"], ["fijo", "Pesas"], ["variable", "Antojos"], ["fijo", "Antojos"]]) {
    const created = await call("POST", "/api/txns", { monthId: month, week: 1, section, name, amount: 1 });
    assert.ok(created.status < 400, JSON.stringify(created.data));
  }
  const categories = (await call("GET", "/api/state")).data.categories;
  const list = Array.isArray(categories) ? categories : Object.values(categories).flat();
  const find = (group, name) => list.find((c) => (c.group ?? c.grp) === group && c.name === name);
  assert.ok((await call("PATCH", `/api/categories/${find("variable", "Pesas").id}`, { name: "Pesas libres" })).status < 400);
  assert.ok((await call("PATCH", `/api/categories/${find("variable", "Antojos").id}`, { name: "Golosinas" })).status < 400);
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(path.join(workDir, "panel.db"), { readOnly: true });
  const rows = db.prepare("SELECT section, name FROM txn ORDER BY section, name").all();
  db.close();
  const has = (section, name) => rows.some((r) => r.section === section && r.name === name);
  assert.ok(!rows.some((r) => r.name === "Pesas"), JSON.stringify(rows));
  assert.ok(has("fijo", "Pesas libres") && has("fijo", "Antojos") && has("variable", "Golosinas"), JSON.stringify(rows));
  console.log("ok  Node: la misma regla al renombrar");
} finally {
  server.kill();
  fs.rmSync(workDir, { recursive: true, force: true });
}
