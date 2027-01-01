/**
 * Deshacer no se lleva lo que se guardó después de la baja.
 * Antes: quitar A, anotar C, Deshacer => volvía A y C desaparecía, porque
 * deshacer restaura la foto de todo el hogar tomada antes de quitar A.
 * Ahora cualquier guardado de otra acción quita el deshacer (Pages y Node).
 */
import "./test-seed-clock.js";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// --- Pages (almacén del navegador) -------------------------------------------
const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};
const { clientApi } = await import("../src/clientStore.js");
const names = () => clientApi.exportModel().txns.map((t) => t.name).sort();
const monthId = clientApi.exportModel().months[0].id;
const add = (name, group) => {
  clientApi.beginUndoGroup(group);
  const done = clientApi.createTxn({ monthId, week: 1, section: "variable", name, amount: "10" });
  clientApi.beginUndoGroup(null);
  return done;
};
const remove = async (name, group) => {
  const id = clientApi.exportModel().txns.find((t) => t.name === name).id;
  clientApi.beginUndoGroup(group);
  const done = await clientApi.deleteTxn(id);
  clientApi.beginUndoGroup(null);
  return done;
};

await add("A", "g1");
await add("B", "g2");
{
  const afterDelete = await remove("A", "g3");
  assert.ok(afterDelete.undo, "después de quitar hay deshacer");
  const afterAdd = await add("C", "g4");
  assert.equal(afterAdd.undo, null, "anotar otra cosa quita el deshacer");
  await assert.rejects(async () => clientApi.undo(), /nada que deshacer/);
  assert.deepEqual(names(), ["B", "C"], "C sigue ahí");
  console.log("ok  Pages: anotar después de quitar no se pierde");
}
{
  await remove("B", "g5");
  clientApi.beginUndoGroup("g6");
  const id = clientApi.exportModel().txns.find((t) => t.name === "C").id;
  await clientApi.patchTxn(id, { amount: "15" });
  clientApi.beginUndoGroup(null);
  assert.equal((await clientApi.state()).undo, null, "editar otra cosa quita el deshacer");
  console.log("ok  Pages: editar después de quitar quita el deshacer");
}
{
  // Dentro de la misma acción (p. ej. quitar y luego ajustar en un solo gesto) la foto sigue.
  await add("D", "g7");
  clientApi.beginUndoGroup("g8");
  await clientApi.deleteTxn(clientApi.exportModel().txns.find((t) => t.name === "D").id);
  await clientApi.createTxn({ monthId, week: 1, section: "variable", name: "E", amount: "1" });
  clientApi.beginUndoGroup(null);
  assert.ok((await clientApi.state()).undo, "misma acción: sigue el deshacer");
  await clientApi.undo();
  assert.ok(names().includes("D") && !names().includes("E"), "deshace la acción entera");
  console.log("ok  Pages: dentro de la misma acción el deshacer sigue");
}
{
  await remove("D", "g9");
  const back = await clientApi.undo();
  assert.ok(names().includes("D"), "deshacer normal sigue funcionando");
  assert.equal(back.undo, null);
  console.log("ok  Pages: quitar y deshacer sigue igual");
}

// --- Node (SQLite) -------------------------------------------------------------
const PORT = Number(process.env.VERIFY_PORT || 8797);
const BASE = `http://127.0.0.1:${PORT}`;
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "panel-undo-despues-"));
const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const server = spawn(process.execPath, ["--import", path.join(root, "server", "test-seed-clock.js"), path.join(root, "server", "index.js")], {
  env: { ...process.env, DB_PATH: path.join(workDir, "panel.db"), PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
server.stdout.on("data", (c) => { log += c; });
server.stderr.on("data", (c) => { log += c; });
async function call(method, route, body, group) {
  const headers = { "Content-Type": "application/json" };
  if (group) headers["X-Undo-Group"] = group;
  const response = await fetch(`${BASE}${route}`, { method, headers, body: body == null ? undefined : JSON.stringify(body) });
  const text = await response.text();
  return { status: response.status, data: text ? JSON.parse(text) : null };
}
try {
  for (let i = 0; i < 60; i += 1) {
    try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* arrancando */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  const state = (await call("GET", "/api/state")).data;
  const month = state.months?.[0]?.id ?? state.activeMonth?.id;
  assert.ok(month, `sin mes en el estado\n${log}`);
  const created = [];
  for (const name of ["A", "B"]) {
    const r = await call("POST", "/api/txns", { monthId: month, week: 1, section: "variable", name, amount: 10 }, `n-${name}`);
    assert.equal(r.status < 400, true, JSON.stringify(r.data));
  }
  const ledgerIds = async () => {
    const s = (await call("GET", "/api/state")).data;
    return s.ledger.flatMap((w) => w.transactions || []).filter((t) => ["A", "B", "C"].includes(t.name));
  };
  const a = (await ledgerIds()).find((t) => t.name === "A");
  const del = await call("DELETE", `/api/txns/${a.id}`, null, "n-del");
  assert.ok(del.data.undo, "Node: después de quitar hay deshacer");
  const addC = await call("POST", "/api/txns", { monthId: month, week: 1, section: "variable", name: "C", amount: 10 }, "n-c");
  assert.equal(addC.status < 400, true);
  const after = (await call("GET", "/api/state")).data;
  assert.equal(after.undo, null, "Node: anotar otra cosa quita el deshacer");
  assert.ok((await call("POST", "/api/undo", {})).status >= 400, "Node: no hay nada que deshacer");
  assert.deepEqual((await ledgerIds()).map((t) => t.name).sort(), ["B", "C"]);
  console.log("ok  Node: anotar después de quitar no se pierde");
  const b = (await ledgerIds()).find((t) => t.name === "B");
  const del2 = await call("DELETE", `/api/txns/${b.id}`, null, "n-del2");
  assert.ok(del2.data.undo);
  const back = await call("POST", "/api/undo", {});
  assert.equal(back.status < 400, true);
  assert.ok((await ledgerIds()).some((t) => t.name === "B"), "Node: quitar y deshacer sigue igual");
  console.log("ok  Node: quitar y deshacer sigue igual");
} finally {
  server.kill();
  fs.rmSync(workDir, { recursive: true, force: true });
}
