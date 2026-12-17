/**
 * Guardarraíles de la API Node (SQLite), contra un servidor real y una DB temporal.
 *
 * Lo que fija este archivo:
 *  - Las bajas de ids inexistentes responden 404, no 200 en falso.
 *  - Un PATCH de ajustes que falla por el nombre del hogar no deja escritos los
 *    demás campos (regresión: antes guardaba y además devolvía error).
 *  - Una transferencia siempre deja dos patas o ninguna.
 *  - Renombrar una deuda arrastra movimientos y pagos sueltos de forma atómica.
 *  - Importar con «Reemplazar todo» deja un respaldo en disco antes de borrar.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { isStatePayload } from "../src/statePayload.js";

const PORT = Number(process.env.VERIFY_PORT || 8791);
const BASE = `http://127.0.0.1:${PORT}`;
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "panel-api-guards-"));
const dbPath = path.join(workDir, "panel.db");
const here = path.dirname(new URL(import.meta.url).pathname);
const root = path.join(here, "..");

const checks = [];
function check(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => checks.push(`ok  ${name}`))
    .catch((error) => {
      checks.push(`FAIL ${name}: ${error.message}`);
      process.exitCode = 1;
    });
}

async function call(method, route, body) {
  const response = await fetch(`${BASE}${route}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body == null ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  return { status: response.status, data };
}

function openReadOnly() {
  return new DatabaseSync(dbPath);
}

function countTransferLegs() {
  const db = openReadOnly();
  try {
    return db.prepare(
      "SELECT transfer_group_id AS g, COUNT(*) AS n FROM txn WHERE transfer_group_id IS NOT NULL GROUP BY g",
    ).all();
  } finally {
    db.close();
  }
}

const server = spawn(process.execPath, [path.join(root, "server", "index.js")], {
  env: { ...process.env, DB_PATH: dbPath, PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
server.stdout.on("data", (chunk) => { serverLog += chunk; });
server.stderr.on("data", (chunk) => { serverLog += chunk; });

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(`${BASE}/api/health`);
      if (response.ok) return;
    } catch {
      // Todavía arrancando.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`El servidor no arrancó en ${BASE}\n${serverLog}`);
}

function cleanup() {
  server.kill();
  fs.rmSync(workDir, { recursive: true, force: true });
  fs.rmSync(path.join(root, "data", "backups"), { recursive: true, force: true });
}

try {
  await waitForServer();

  // --- 404 en bajas de ids que no existen --------------------------------
  for (const [label, route] of [
    ["deuda", "/api/debts/99999"],
    ["categoría", "/api/categories/99999"],
    ["línea de presupuesto", "/api/budget/99999"],
    ["pago suelto", "/api/payments/99999"],
    ["mes", "/api/months/99999"],
    ["movimiento", "/api/txns/99999"],
    ["cuenta", "/api/accounts/99999"],
  ]) {
    await check(`borrar ${label} inexistente responde 404`, async () => {
      const { status } = await call("DELETE", route);
      assert.equal(status, 404);
    });
  }

  // --- ajustes: nada se escribe si la validación falla --------------------
  await check("PATCH de ajustes con nombre vacío no guarda nada", async () => {
    const before = (await call("GET", "/api/state")).data;
    const response = await call("PATCH", "/api/settings", {
      windowDays: 99,
      strategy: "Bola de nieve",
      householdName: "   ",
    });
    assert.equal(response.status, 400);
    const after = (await call("GET", "/api/state")).data;
    assert.equal(after.settings.windowDays, before.settings.windowDays, "windowDays no debe cambiar");
    assert.equal(after.settings.strategy, before.settings.strategy, "strategy no debe cambiar");
    assert.equal(after.household.name, before.household.name, "el hogar no debe cambiar");
  });

  await check("PATCH de ajustes válido sí guarda", async () => {
    const response = await call("PATCH", "/api/settings", { windowDays: 45, householdName: "Casa" });
    assert.equal(response.status, 200);
    assert.equal(response.data.settings.windowDays, 45);
    assert.equal(response.data.household.name, "Casa");
  });

  // --- transferencias: dos patas o ninguna --------------------------------
  const banco = await call("POST", "/api/accounts", { name: "Banco", kind: "banco", openingBalance: 500 });
  const efectivo = await call("POST", "/api/accounts", { name: "Efectivo", kind: "efectivo", openingBalance: 100 });
  assert.equal(banco.status, 200, "no se pudo crear la cuenta Banco");
  assert.equal(efectivo.status, 200, "no se pudo crear la cuenta Efectivo");
  const accounts = (() => {
    const db = openReadOnly();
    try {
      return db.prepare("SELECT id, name FROM account ORDER BY id").all();
    } finally {
      db.close();
    }
  })();
  const fromId = accounts[0].id;
  const toId = accounts[1].id;
  const monthId = (await call("GET", "/api/state")).data.activeMonth.id;

  await check("transferencia inválida no deja patas sueltas", async () => {
    const before = countTransferLegs().length;
    const same = await call("POST", "/api/transfers", {
      fromAccountId: fromId, toAccountId: fromId, amount: 50, monthId, week: 1,
    });
    assert.equal(same.status, 400);
    const zero = await call("POST", "/api/transfers", {
      fromAccountId: fromId, toAccountId: toId, amount: 0, monthId, week: 1,
    });
    assert.equal(zero.status, 400);
    assert.equal(countTransferLegs().length, before, "una transferencia rechazada no debe escribir nada");
  });

  await check("transferencia válida deja exactamente dos patas", async () => {
    const response = await call("POST", "/api/transfers", {
      fromAccountId: fromId, toAccountId: toId, amount: 50, monthId, week: 1,
    });
    assert.equal(response.status, 200);
    const groups = countTransferLegs();
    assert.ok(groups.length >= 1, "debe haber al menos un grupo");
    for (const group of groups) {
      assert.equal(group.n, 2, `el grupo ${group.g} tiene ${group.n} patas, deben ser 2`);
    }
  });

  // --- renombrar deuda: atómico y arrastrando referencias ------------------
  await check("renombrar una deuda arrastra movimientos y pagos sueltos", async () => {
    const created = await call("POST", "/api/debts", { name: "Tarjeta vieja" });
    assert.equal(created.status, 200);
    const debtId = (() => {
      const db = openReadOnly();
      try {
        return db.prepare("SELECT id FROM debt WHERE name = ?").get("Tarjeta vieja").id;
      } finally {
        db.close();
      }
    })();
    await call("POST", "/api/payments", { debtName: "Tarjeta vieja", date: "2026-12-01", amount: 25 });
    await call("POST", "/api/txns", {
      monthId, week: 1, section: "deuda", name: "Tarjeta vieja", date: "2026-12-02", amount: 30,
    });

    const renamed = await call("PATCH", `/api/debts/${debtId}`, { name: "Tarjeta nueva" });
    assert.equal(renamed.status, 200);

    const db = openReadOnly();
    try {
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM debt WHERE name = ?").get("Tarjeta nueva").n, 1);
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM txn WHERE name = ?").get("Tarjeta vieja").n, 0);
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM manual_payment WHERE debt_name = ?").get("Tarjeta vieja").n, 0);
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM manual_payment WHERE debt_name = ?").get("Tarjeta nueva").n, 1);
    } finally {
      db.close();
    }
  });

  await check("renombrar a un nombre que ya existe no toca nada", async () => {
    const other = await call("POST", "/api/debts", { name: "Préstamo" });
    assert.equal(other.status, 200);
    const ids = (() => {
      const db = openReadOnly();
      try {
        return db.prepare("SELECT id, name FROM debt ORDER BY id").all();
      } finally {
        db.close();
      }
    })();
    const target = ids.find((row) => row.name === "Préstamo");
    const clash = await call("PATCH", `/api/debts/${target.id}`, { name: "Tarjeta nueva", minPayment: 999 });
    assert.equal(clash.status, 400);
    const db = openReadOnly();
    try {
      const row = db.prepare("SELECT name, min_payment FROM debt WHERE id = ?").get(target.id);
      assert.equal(row.name, "Préstamo");
      assert.equal(row.min_payment, null, "un rename rechazado no debe guardar los otros campos");
    } finally {
      db.close();
    }
  });

  // --- contrato de save(): la API devuelve estados adoptables ---------------
  await check("cada respuesta de escritura es un estado que save() puede adoptar", async () => {
    const accountsNow = (() => {
      const db = openReadOnly();
      try {
        return db.prepare("SELECT id FROM account ORDER BY id").all();
      } finally {
        db.close();
      }
    })();
    const responses = [
      ["GET /api/state", await call("GET", "/api/state")],
      ["PATCH /api/settings", await call("PATCH", "/api/settings", { windowDays: 30 })],
      ["POST /api/categories", await call("POST", "/api/categories", { group: "variable", name: "Cat API" })],
      ["POST /api/txns", await call("POST", "/api/txns", {
        monthId, week: 2, section: "variable", name: "Mov API", amount: 7,
      })],
      ["POST /api/savings", await call("POST", "/api/savings", { name: "Ahorro API", balance: 5 })],
      ["POST /api/transfers", await call("POST", "/api/transfers", {
        fromAccountId: accountsNow[0].id, toAccountId: accountsNow[1].id, amount: 5, monthId, week: 2,
      })],
    ];
    for (const [label, response] of responses) {
      assert.equal(response.status, 200, `${label} respondió ${response.status}`);
      assert.ok(isStatePayload(response.data), `${label} no devolvió un estado adoptable`);
    }
  });

  // --- importar deja respaldo en disco -------------------------------------
  await check("importar sin «Reemplazar todo» se rechaza", async () => {
    const response = await call("POST", "/api/import", { model: {} });
    assert.equal(response.status, 400);
  });

  await check("importar con reemplazo escribe un respaldo previo", async () => {
    const current = await fetch(`${BASE}/api/export.json`).then((response) => response.json());
    const response = await call("POST", "/api/import", { replace: true, model: current });
    assert.equal(response.status, 200);
    assert.ok(response.data.backupPath, "la respuesta debe decir dónde quedó el respaldo");
    assert.ok(isStatePayload(response.data), "la respuesta de importar también la adopta save()");
    const file = path.join(root, response.data.backupPath);
    assert.ok(fs.existsSync(file), `no existe el respaldo ${response.data.backupPath}`);
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.ok(saved.household, "el respaldo debe contener el hogar anterior");
    assert.ok(Array.isArray(saved.debts), "el respaldo debe contener los pasivos");
  });
} finally {
  cleanup();
}

for (const line of checks) console.log(line);
if (process.exitCode) console.error("\nFallaron guardarraíles de la API.");
else console.log("\nPASS api guards: 404s, escrituras atómicas y respaldo previo a importar");
