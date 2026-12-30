/**
 * Sprint I (30 dic 2026) · AUD-062: borrar el mes elegido en «Mes» vuelve a
 * AUTO, el panel sigue con mes activo y el respaldo descargado se puede
 * importar. Navegador y servidor Node.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { compute } from "./finance.js";
import { normalizeImportModel } from "./importModel.js";

// compute: un mes elegido que no existe cae en AUTO.
{
  const model = { household: { id: 1, name: "QA" }, settings: { monthChoice: "Ene-2031", strategy: "Avalancha", windowDays: 30 },
    months: [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic-2026", sortOrder: 1 }], accounts: [], budgetLines: [], debts: [],
    debtPayments: [], manualPayments: [], categories: [], txns: [], plans: [] };
  assert.equal(compute(model, new Date(2026, 11, 20)).activeMonth?.label, "Dic-2026");
}

async function historia(api, label) {
  let m = await api.model();
  const elegido = m.months.filter((x) => x.kind === "plan").at(-1);
  await api.patchSettings({ monthChoice: elegido.label });
  await api.deleteMonth(elegido.id);
  m = await api.model();
  assert.equal(m.settings.monthChoice, "AUTO", `${label}: el mes elegido borrado vuelve a AUTO`);
  assert.doesNotThrow(() => normalizeImportModel(m), `${label}: el respaldo descargado se puede importar`);
  const viejo = structuredClone(m); viejo.settings.monthChoice = elegido.label;
  assert.equal(normalizeImportModel(viejo).settings.monthChoice, "AUTO", `${label}: un respaldo viejo con el mes borrado se importa en AUTO`);
  console.log(`ok  ${label}: borrar el mes elegido no deja el panel sin mes`);
}

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { clientApi } = await import("../src/clientStore.js");
await historia({ model: async () => clientApi.exportModel(), patchSettings: (b) => clientApi.patchSettings(b), deleteMonth: (id) => clientApi.deleteMonth(id) }, "navegador");

const PORT = Number(process.env.VERIFY_PORT || 8815), BASE = `http://127.0.0.1:${PORT}`;
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "panel-mes-"));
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
  await historia({ model: () => call("GET", "/api/export.json"), patchSettings: (b) => call("PATCH", "/api/settings", b), deleteMonth: (id) => call("DELETE", `/api/months/${id}`) }, "servidor");
} finally {
  server.kill();
  fs.rmSync(workDir, { recursive: true, force: true });
}
console.log("PASS sprint I mes elegido: borrarlo vuelve a AUTO y el respaldo se importa");
