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
 *  - El deshacer se agrupa por gesto vía la cabecera X-Undo-Group: quitar 12
 *    movimientos se deshace de una vez y devuelve los doce, no uno.
 */
import "./relojFijo.js";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pairKey } from "./reconciliationReviews.js";
import { reconciliationFindings } from "../src/reconciliation.js";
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

async function call(method, route, body, group) {
  const headers = { "Content-Type": "application/json" };
  // Mismo grupo en varias peticiones = un solo deshacer, igual que hace save().
  if (group) headers["X-Undo-Group"] = group;
  const response = await fetch(`${BASE}${route}`, {
    method,
    headers,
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

const server = spawn(process.execPath, ["--import", new URL("./relojFijo.js", import.meta.url).href, path.join(root, "server", "index.js")], {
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

  await check("PATCH del escenario de Cheque guarda y se comparte", async () => {
    const bad = await call("PATCH", "/api/settings", { paycheck: { net: -5 } });
    assert.equal(bad.status, 400, "un importe negativo se rechaza");
    const response = await call("PATCH", "/api/settings", { paycheck: { net: 500, weekly: "200", essentials: "" } });
    assert.equal(response.status, 200);
    assert.ok(isStatePayload(response.data), "guardar Cheque devuelve estado adoptable");
    assert.deepEqual(response.data.settings.paycheck, { net: 500, hourlyNet: null, essentials: null, weekly: 200, floor: null });
    const again = (await call("GET", "/api/state")).data;
    assert.equal(again.settings.paycheck.net, 500, "se lee igual al volver");
    const updated = await call("PATCH", "/api/settings", { paycheck: { net: 600.01, weekly: 222.22, essentials: 0, hourlyNet: 0, floor: 100 } });
    assert.equal(updated.status, 200);
    assert.ok(isStatePayload(updated.data), "editar Cheque devuelve estado adoptable");
    assert.deepEqual(updated.data.settings.paycheck, { net: 600.01, hourlyNet: 0, essentials: 0, weekly: 222.22, floor: 100 });
    const cleared = await call("PATCH", "/api/settings", { paycheck: null });
    assert.ok(isStatePayload(cleared.data), "borrar Cheque devuelve estado adoptable");
    assert.equal(cleared.data.settings.paycheck, null, "restablecer lo borra");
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

  await check("PATCH de meses atrasados valida y guarda", async () => {
    const created = await call("POST", "/api/debts", { name: "Atrasos HTTP" });
    assert.equal(created.status, 200);
    const target = (() => {
      const db = openReadOnly();
      try {
        return db.prepare("SELECT id FROM debt WHERE name = ?").get("Atrasos HTTP");
      } finally {
        db.close();
      }
    })();
    const bad = await call("PATCH", `/api/debts/${target.id}`, { overdueMonths: 2.5 });
    assert.equal(bad.status, 400, "los decimales no son meses");
    const ok = await call("PATCH", `/api/debts/${target.id}`, {
      currentBalance: 1200,
      minPayment: 150,
      overdueMonths: 4,
    });
    assert.equal(ok.status, 200);
    const row = ok.data.debts.rows.find((debt) => debt.name === "Atrasos HTTP");
    assert.equal(row.overdueMonths, 4);
    assert.equal(row.monthsOverdue, 4);
    assert.equal(row.overdueAmount, 600, "mínimo 150 por cuatro meses");
    const db = openReadOnly();
    try {
      assert.equal(db.prepare("SELECT overdue_months FROM debt WHERE id = ?").get(target.id).overdue_months, 4);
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

  // --- deshacer por acción, del lado servidor -------------------------------
  // El agrupado vive en la cabecera X-Undo-Group, así que aquí se prueba lo que
  // de verdad puede romperse: que «quitar 12» devuelva los 12 y no uno solo.
  await check("quitar un movimiento se deshace y vuelve con sus datos", async () => {
    const month = (await call("GET", "/api/state")).data.activeMonth.id;
    const created = await call("POST", "/api/txns", {
      monthId: month, week: 1, section: "variable", name: "Deshacer uno", amount: 77,
    }, "alta");
    assert.equal(created.status, 200);
    const txn = created.data.ledger.flatMap((w) => w.transactions || [])
      .find((t) => t.name === "Deshacer uno");
    assert.ok(txn, "no se creó el movimiento de prueba");
    assert.equal(created.data.undo, null, "crear no es una baja");

    const removed = await call("DELETE", `/api/txns/${txn.id}`, null, "baja-1");
    assert.equal(removed.status, 200);
    assert.equal(removed.data.undo.label, "el movimiento");
    assert.equal(removed.data.undo.count, 1);

    const undone = await call("POST", "/api/undo", null, "deshacer-1");
    assert.equal(undone.status, 200);
    assert.ok(isStatePayload(undone.data), "deshacer también devuelve estado adoptable");
    const back = undone.data.ledger.flatMap((w) => w.transactions || [])
      .find((t) => t.name === "Deshacer uno");
    assert.ok(back, "el movimiento no volvió");
    assert.equal(back.amount, 77, "volvió sin su importe");
    assert.equal(undone.data.undo, null, "deshacer consume el deshacer");

    await call("DELETE", `/api/txns/${back.id}`, null, "limpieza");
    await call("POST", "/api/undo/clear");
  });

  await check("quitar 12 movimientos en un gesto se deshace de una vez", async () => {
    const month = (await call("GET", "/api/state")).data.activeMonth.id;
    for (let i = 0; i < 12; i += 1) {
      const made = await call("POST", "/api/txns", {
        monthId: month, week: 1, section: "variable", name: `Lote ${i}`, amount: 5 + i,
      }, "alta-lote");
      assert.equal(made.status, 200, `no se creó Lote ${i}`);
    }
    const lote = (state) => state.ledger.flatMap((w) => w.transactions || [])
      .filter((t) => (t.name || "").startsWith("Lote "));
    const before = (await call("GET", "/api/state")).data;
    const ids = lote(before).map((t) => t.id);
    assert.equal(ids.length, 12);

    // Un solo gesto del usuario: misma cabecera en las doce peticiones.
    let last = null;
    for (const id of ids) {
      last = await call("DELETE", `/api/txns/${id}`, null, "gesto-lote");
      assert.equal(last.status, 200);
    }
    assert.equal(lote(last.data).length, 0, "las doce tenían que irse");
    assert.equal(last.data.undo.label, "12 movimientos");
    assert.equal(last.data.undo.count, 12);

    const undone = await call("POST", "/api/undo", null, "deshacer-lote");
    assert.equal(undone.status, 200);
    assert.equal(lote(undone.data).length, 12, "deshacer tenía que devolver los DOCE, no uno");
    const five = lote(undone.data).find((t) => t.name === "Lote 5");
    assert.equal(five.amount, 10, "volvió sin su importe");

    for (const txn of lote(undone.data)) await call("DELETE", `/api/txns/${txn.id}`, null, "limpieza-lote");
    await call("POST", "/api/undo/clear");
  });

  await check("una baja rechazada no deja deshacer pendiente", async () => {
    const response = await call("DELETE", "/api/txns/999999", null, "baja-invalida");
    assert.equal(response.status, 404);
    const state = (await call("GET", "/api/state")).data;
    assert.equal(state.undo, null, "un 404 no debe ofrecer deshacer");
  });

  await check("deshacer sin nada que deshacer responde 404", async () => {
    const response = await call("POST", "/api/undo");
    assert.equal(response.status, 404);
    assert.match(response.data.error, /No hay nada que deshacer/);
  });

  await check("descartar el deshacer lo quita del estado", async () => {
    const month = (await call("GET", "/api/state")).data.activeMonth.id;
    const created = await call("POST", "/api/txns", {
      monthId: month, week: 1, section: "variable", name: "Descartable", amount: 3,
    }, "alta-descartable");
    const txn = created.data.ledger.flatMap((w) => w.transactions || [])
      .find((t) => t.name === "Descartable");
    const removed = await call("DELETE", `/api/txns/${txn.id}`, null, "baja-descartable");
    assert.ok(removed.data.undo, "debería haber deshacer");
    const cleared = await call("POST", "/api/undo/clear", null, "descartar");
    assert.equal(cleared.status, 200);
    assert.equal(cleared.data.undo, null);
    assert.ok(isStatePayload(cleared.data), "descartar también devuelve estado adoptable");
    const after = (await call("GET", "/api/state")).data;
    assert.equal(after.ledger.flatMap((w) => w.transactions || [])
      .filter((t) => t.name === "Descartable").length, 0, "descartar no debe revivir la fila");
  });

  // --- importar deja respaldo en disco -------------------------------------
  await check("conciliación persiste y reabre sin afectar el saldo", async () => {
    const { data: before } = await call("GET","/api/state");
    const name = "Prueba conciliación PF-01B";
    const spec = { monthId: before.activeMonth.id, week: 1, section: "variable", name, date:"2026-12-01", amount: 1, accountId:null };
    assert.equal((await call("POST","/api/txns",spec)).status,200);
    const { status, data: pending } = await call("POST","/api/txns",spec);
    assert.equal(status,200);
    const pair = reconciliationFindings(pending).duplicatePairs.find(p=>p.every(t=>t.name===name));
    assert.ok(pair);
    const body = { action:"distinct",ids:pair.map(t=>t.id),key:pairKey(...pair) };
    assert.equal((await call("POST","/api/reconciliation/reviews",{...body,key:"stale"})).status,409);
    const marked = await call("POST","/api/reconciliation/reviews",body);
    assert.equal(marked.status,200);
    assert.deepEqual(marked.data.dashboard,pending.dashboard);
    assert.deepEqual(marked.data.accounts,pending.accounts);
    const read=await call("GET","/api/state");
    assert.ok(reconciliationFindings(read.data).reviewedPairs.some(p=>p.every(t=>t.name===name)));
    const reopened=await call("POST","/api/reconciliation/reviews",{...body,action:"reopen"});
    assert.equal(reopened.status,200);
    assert.ok(reconciliationFindings(reopened.data).duplicatePairs.some(p=>p.every(t=>t.name===name)));
    for(const id of body.ids) assert.equal((await call("DELETE","/api/txns/"+id)).status,200);
    await call("POST","/api/undo/clear");
  });

  await check("excluir y restaurar un duplicado conserva el original en respaldo", async () => {
    const {data:before} = await call("GET","/api/state");
    const account = before.accounts.rows.find(a=>a.kind==="banco");
    assert.ok(account);
    const spec={monthId:before.activeMonth.id,week:1,section:"variable",name:"Fixture exclusión PF-01B2",date:"2026-12-01",amount:12,accountId:account.id};
    assert.equal((await call("POST","/api/txns",spec)).status,200);
    const {status,data:pending}=await call("POST","/api/txns",spec);
    assert.equal(status,200);
    const pair=reconciliationFindings(pending).duplicatePairs.find(p=>p.every(t=>t.name===spec.name));
    assert.ok(pair);
    const ids=pair.map(t=>t.id);
    const action={action:"exclude",ids,key:pairKey(...pair),keepId:ids[0],excludeId:ids[1],reason:"Comprobante repetido"};
    const excluded=await call("POST","/api/reconciliation/reviews",action);
    assert.equal(excluded.status,200);
    assert.equal(excluded.data.dashboard.variable,pending.dashboard.variable-12);
    assert.equal(excluded.data.accounts.rows.find(a=>a.id===account.id).balance,pending.accounts.rows.find(a=>a.id===account.id).balance+12);
    const record=excluded.data.reconciliationExclusions.find(e=>e.excludeId===ids[1]);
    assert.equal(record.status,"active");
    assert.deepEqual(excluded.data.ledger.flatMap(m=>m.transactions).filter(t=>ids.includes(t.id)).map(t=>t.id),[ids[0]]);
    const backup=await call("GET","/api/export.json");
    assert.equal(backup.data.txns.filter(t=>ids.includes(t.id)).length,2);
    assert.ok((await call("GET","/api/state")).data.reconciliationExclusions.some(e=>e.excludeId===ids[1] && e.status==="active"));
    const restored=await call("POST","/api/reconciliation/reviews",{action:"restore",eventIds:record.eventIds});
    assert.equal(restored.status,200);
    assert.deepEqual(restored.data.dashboard,pending.dashboard);
    assert.deepEqual(restored.data.accounts,pending.accounts);
    for(const id of ids) assert.equal((await call("DELETE","/api/txns/"+id)).status,200);
    await call("POST","/api/undo/clear");
  });

  await check("la fecha de un movimiento no sale de su mes (Node)", async () => {
    const state = (await call("GET", "/api/state")).data;
    const month = state.activeMonth;
    const pad = (n) => String(n).padStart(2, "0");
    const inMonth = `${month.year}-${pad(month.month)}-10`;
    const created = await call("POST", "/api/txns", { monthId: month.id, week: 2, section: "variable", name: "Fecha guard", amount: 5, date: inMonth });
    assert.equal(created.status, 200);
    const txn = created.data.ledger.flatMap((w) => w.transactions || []).find((t) => t.name === "Fecha guard");
    for (const bad of [`0002-${pad(month.month)}-10`, `${month.year + 1}-03-05`]) {
      const response = await call("PATCH", `/api/txns/${txn.id}`, { date: bad });
      assert.equal(response.status, 400, `${bad} debía rechazarse`);
      assert.match(response.data.error, bad.startsWith("0002-") ? /Fecha no válida/ : /tiene que ser de/);
    }
    const after = (await call("GET", "/api/state")).data.ledger.flatMap((w) => w.transactions || []).find((t) => t.id === txn.id);
    assert.equal(after.date, inMonth, "la fecha anterior sigue igual");
    const outside = await call("POST", "/api/txns", { monthId: month.id, week: 1, section: "variable", name: "Fuera", amount: 1, date: `${month.year + 1}-01-02` });
    assert.equal(outside.status, 400, "crear con fecha de otro mes se rechaza");
    assert.equal((await call("DELETE", `/api/txns/${txn.id}`)).status, 200);
    await call("POST", "/api/undo/clear");
  });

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
