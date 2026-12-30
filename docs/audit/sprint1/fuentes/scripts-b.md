# Scripts de reproducción (b)

Rutas a la copia de `/tmp` cambiadas por rutas relativas a la raíz del repo (`../../../..` desde `docs/audit/sprint1/fuentes/scripts-b/`). Para correr uno, cópialo a esa carpeta con su nombre.

## build.mjs

```js
import { raw, model, KEY } from "./shim.mjs";
const R = "../../../../";
export const { clientApi } = await import(R + "src/clientStore.js");
export async function buildRich() {
  await clientApi.resetToSeed();
  const m0 = model();
  const dec = m0.months.find(m => m.year === 2026 && m.month === 12) || m0.months[0];
  await clientApi.createAccount({ name: "Banco A", kind: "banco", openingBalance: "100.50" });
  await clientApi.createAccount({ name: "Tarjeta B", kind: "tarjeta", openingBalance: "-20" });
  await clientApi.createDebt({ name: "Visa QA" });
  const debt = model().debts.at(-1);
  await clientApi.patchDebt(debt.id, { currentBalance: "500", apr: "0.2", minPayment: "25", dueDay: 15, accountId: model().accounts.find(a=>a.kind==="tarjeta").id });
  const acc = model().accounts[0].id;
  await clientApi.createTxn({ monthId: dec.id, section: "variable", name: "Comida", amount: "12.34", date: "2026-12-05", accountId: acc, mood: undefined, notes: "n1", method: null });
  await clientApi.createTxn({ monthId: dec.id, section: "ingreso", name: "Sueldo", amount: "1000", date: "2026-12-01", accountId: acc });
  await clientApi.createTxn({ monthId: dec.id, section: "deuda", name: "Visa QA", amount: "25", date: "2026-12-10", accountId: acc, time: "10:30" });
  await clientApi.createTransfer({ fromAccountId: acc, toAccountId: model().accounts[1].id, amount: "50", monthId: dec.id, date: "2026-12-06" });
  await clientApi.createPayment({ debtName: "Visa QA", date: "2026-12-12", amount: "10", notes: "p" });
  await clientApi.createBudget({ group: "variable", name: "Comida", monthlyAmount: "300" });
  await clientApi.createBudget({ group: "fijo", name: "Renta", monthlyAmount: "800", dueDay: 1 });
  await clientApi.createPlan({ name: "Regalo", amount: "40", section: "variable", dueDate: "2026-12-20", accountId: acc, category: "Comida" });
  await clientApi.createRecurring({ kind: "recurring", cadence: "monthly", name: "Netflix", amount: "15", section: "fijo", category: "Netflix", startDate: "2026-12-03", accountId: acc });
  await clientApi.saveJournal({ date: "2026-12-05", mood: "planeado", note: "ok" });
  await clientApi.createInvestmentAccount({ name: "Broker" });
  const ia = model().investmentAccounts.at(-1).id;
  await clientApi.createInvestment({ name: "VOO", assetClass: "fondos", currentValue: "100", costBasis: "90", investmentAccountId: ia });
  await clientApi.createInvestmentGoal({ name: "Meta", targetAmount: "1000", targetDate: "2027-12-31", investmentAccountId: ia });
  await clientApi.createSaving({ name: "Colchón", balance: "200", apr: "0.04" });
  await clientApi.createPropEval({ firmName: "FirmQA", cost: "50", status: "activa", purchaseDate: "2026-12-01" });
  return { dec, acc };
}
```

## shim.mjs

```js
// Map-based localStorage/sessionStorage shim, must be imported before clientStore.
export const raw = new Map();
export const sraw = new Map();
const mk = (m) => ({ getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), clear: () => m.clear(), key: i => [...m.keys()][i] ?? null, get length() { return m.size; } });
globalThis.localStorage = mk(raw);
globalThis.sessionStorage = mk(sraw);
export const KEY = "panel-financiero-model-v1";
export const model = () => JSON.parse(raw.get(KEY));
export function diff(a, b, path = "", out = []) {
  if (a === b) return out;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") {
    if (Number.isNaN(a) && Number.isNaN(b)) return out;
    out.push(`${path}: ${JSON.stringify(a)?.slice(0,120)} -> ${JSON.stringify(b)?.slice(0,120)}`); return out;
  }
  if (Array.isArray(a) !== Array.isArray(b)) { out.push(`${path}: array/obj mismatch`); return out; }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) diff(a[k], b[k], path + "." + k, out);
  return out;
}
```

## srv.mjs

```js
export const BASE = "http://127.0.0.1:18787";
export async function call(method, path, body) {
  const r = await fetch(BASE + path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  let j = null; try { j = await r.json(); } catch {}
  return { status: r.status, json: j };
}
```

## t01-roundtrip.mjs

```js
import { diff, model } from "./shim.mjs";
import { clientApi, buildRich } from "./build.mjs";
const R = "../../../../";
const { normalizeImportModel } = await import(R + "server/importModel.js");
const { migrateModel } = await import(R + "src/clientModel.js");
await buildRich();
const exported = clientApi.exportModel();
const norm = normalizeImportModel(JSON.parse(JSON.stringify(exported)));
console.log("CLIENT export -> normalizeImportModel diffs:");
console.log(diff(migrateModel(structuredClone(exported)), migrateModel(structuredClone(norm))).join("\n") || "(none)");
// SQLite roundtrip
const { openDb, replaceModel, loadModel } = await import(R + "server/db.js");
const fs = await import("node:fs");
fs.rmSync("/tmp/aud-b/rt.db", { force: true });
const db = openDb("/tmp/aud-b/rt.db");
replaceModel(db, norm, 1);
const back = loadModel(db);
console.log("\nnormalized -> SQLite replaceModel -> loadModel diffs:");
console.log(diff(migrateModel(structuredClone(norm)), migrateModel(structuredClone(back))).join("\n") || "(none)");
```

## t02-import-accepts.mjs

```js
import { model } from "./shim.mjs";
import { clientApi, buildRich } from "./build.mjs";
const R = "../../../../";
const { normalizeImportModel } = await import(R + "server/importModel.js");
const { compute } = await import(R + "server/finance.js");
await buildRich();
const base = JSON.parse(JSON.stringify(clientApi.exportModel()));
const cases = {
  "extraPayment negativo": m => { m.settings.extraPayment = -500; },
  "extraPayment 3 decimales": m => { m.settings.extraPayment = 10.555; },
  "emergencyFund negativo": m => { m.settings.emergencyFund = -1000; },
  "categoría grupo inválido": m => { m.categories[0].group = "zzz"; },
  "categoría nombre vacío": m => { m.categories[0].name = "  "; },
  "categorías duplicadas": m => { m.categories.push({ ...m.categories[0], id: 9999 }); },
  "cuenta kind inválido": m => { m.accounts[0].kind = "zzz"; },
  "cuenta nombre vacío": m => { m.accounts[0].name = ""; },
  "cuentas nombre duplicado": m => { m.accounts[1].name = m.accounts[0].name; },
  "deuda nombre vacío": m => { m.debts[0].name = ""; },
  "deudas nombre duplicado": m => { m.debts.push({ ...m.debts[0], id: 999, accountId: undefined }); },
  "mes etiqueta duplicada": m => { m.months.push({ ...m.months[0], id: 999 }); },
  "mes kind inválido": m => { m.months[0].kind = "zzz"; },
  "prop status inválido": m => { m.propEvals[0].status = "zzz"; },
  "prop fecha imposible": m => { m.propEvals[0].purchaseDate = "2026-02-30"; },
  "deuda collectionDate basura": m => { m.debts[0].collectionDate = "banana"; },
  "meta targetDate imposible": m => { m.investmentGoals[0].targetDate = "2026-13-45"; },
  "inversión assetClass inválida": m => { m.investments[0].assetClass = "zzz"; },
  "sortOrder NaN": m => { m.txns[0].sortOrder = "abc"; },
  "transferencia con una sola pata": m => { const i = m.txns.findIndex(t => t.transferLeg === "in"); m.txns.splice(i, 1); },
  "patas con montos distintos": m => { m.txns.find(t => t.transferLeg === "in").amount = 999; },
  "transferencia monto 0": m => { for (const t of m.txns) if (t.transferLeg) t.amount = 0; },
  "plan sin nombre": m => { m.plans[0].name = ""; },
  "plan paidTxnId inexistente": m => { m.plans[0].paidTxnId = 4242; m.plans[0].paidDate = "2026-12-01"; },
  "deuda status inventado": m => { m.debts[0].status = 123; },
  "settlementDeadline número": m => { m.debts[0].settlementDeadline = 5; },
  "txn paid=7": m => { m.txns[0].paid = 7; },
  "deuda inCollection 'quizá'": m => { m.debts[0].inCollection = "quizá"; },
  "txn section transferencia sin grupo": m => { const t = m.txns.find(t => t.section === "variable"); t.section = "transferencia"; },
  "sourceRow NaN": m => { m.debts[0].sourceRow = "x"; },
  "household id 1.5": m => { m.household.id = 1.5; },
};
for (const [name, mut] of Object.entries(cases)) {
  const m = structuredClone(base); mut(m);
  let res;
  try {
    const n = normalizeImportModel(m);
    let c = "compute ok";
    try { const s = compute(n, new Date(2026, 11, 30)); c = "compute ok"; } catch (e) { c = "COMPUTE THROWS: " + e.message; }
    res = "ACEPTADO · " + c;
  } catch (e) { res = "rechazado: " + e.message; }
  console.log(name.padEnd(36), res);
}
```

## t03-sqlite-settings.mjs

```js
import { diff, model, raw, KEY } from "./shim.mjs";
import { clientApi, buildRich } from "./build.mjs";
const R = "../../../../";
const { normalizeImportModel } = await import(R + "server/importModel.js");
const { migrateModel } = await import(R + "src/clientModel.js");
const { cerrarMeses } = await import(R + "src/patrimonioMensual.js");
const { emptyLedgerFilter } = await import(R + "server/ledgerViewsSettings.js");
const { dec, acc } = await buildRich();
await clientApi.patchSettings({ cierrePorDia: [21, 21, 22, 21, 23, 20, 21] });
await clientApi.patchSettings({ ledgerViews: [{ id: 1, name: "Vista QA", filter: { ...emptyLedgerFilter(), accountId: acc } }] });
await clientApi.patchSettings({ reglas: [{ texto: "gasolinera", seccion: "variable", categoria: "Comida" }] });
await clientApi.patchSettings({ topes: [{ categoria: "Comida", seccion: "variable", semana: 20, cuentaId: acc }] }).catch(e=>console.log("topes:", e.message));
await clientApi.patchSettings({ paycheck: { net: "1250.50", essentials: 0, weekly: "0" } });
// Simulate a household that already closed November, then the user corrects that closure.
const m = model();
m.settings.patrimonioMensual = { mes: "2026-11", meses: {} };
cerrarMeses(m, new Date(2026, 11, 30));
raw.set(KEY, JSON.stringify(m));
const st = clientApi.exportModel().settings.patrimonioMensual;
console.log("patrimonioMensual (client):", JSON.stringify(st));
await clientApi.corregirCierre("2026-11", { deudas: "480" }).catch(e => console.log("corregir:", e.message));
console.log("after correction:", JSON.stringify(clientApi.exportModel().settings.patrimonioMensual));
const exported = clientApi.exportModel();
const norm = normalizeImportModel(JSON.parse(JSON.stringify(exported)));
console.log("client export->import diffs:", diff(migrateModel(structuredClone(exported)), migrateModel(structuredClone(norm))).join("\n") || "(none)");
const { openDb, replaceModel, loadModel } = await import(R + "server/db.js");
const fs = await import("node:fs");
fs.rmSync("/tmp/aud-b/rt3.db", { force: true });
const db = openDb("/tmp/aud-b/rt3.db");
replaceModel(db, norm, 1);
const back = loadModel(db);
console.log("\nSQLite replaceModel->loadModel diffs:");
console.log(diff(migrateModel(structuredClone(norm)), migrateModel(structuredClone(back))).join("\n") || "(none)");
// what server /api/export.json would give, re-imported in the browser
const { withFormatVersion } = await import(R + "src/backupHistory.js");
const reimport = normalizeImportModel(JSON.parse(JSON.stringify(withFormatVersion(back))));
console.log("\nreimport into browser keeps patrimonioMensual?", JSON.stringify(reimport.settings.patrimonioMensual));
```

## t04-double.mjs

```js
import { model } from "./shim.mjs";
import { clientApi, buildRich } from "./build.mjs";
const { dec, acc } = await buildRich();
const plan = model().plans[0];
const n0 = model().txns.length;
const call = f => Promise.resolve().then(f);
const r = await Promise.allSettled([call(()=>clientApi.payPlan(plan.id, {date:"2026-12-20"})), call(()=>clientApi.payPlan(plan.id, {date:"2026-12-20"}))]);
console.log("payPlan x2:", r.map(x => x.status + (x.reason ? " " + x.reason.message : "")), "txns +", model().txns.length - n0);
// confirm recurring draft twice
const drafts = model().recurringDrafts;
console.log("drafts", drafts.length, drafts.map(d=>[d.id,d.status,d.monthId]));
const pend = drafts.find(d => d.status === "pending");
if (pend) {
  const n1 = model().txns.length;
  const r2 = await Promise.allSettled([call(()=>clientApi.confirmRecurringDraft(pend.id)), call(()=>clientApi.confirmRecurringDraft(pend.id))]);
  console.log("confirmDraft x2:", r2.map(x => x.status + (x.reason ? " " + x.reason.message : "")), "txns +", model().txns.length - n1);
}
// deleteTxn twice
const t = model().txns.find(t => t.section === "variable");
const r3 = await Promise.allSettled([call(()=>clientApi.deleteTxn(t.id)), call(()=>clientApi.deleteTxn(t.id))]);
console.log("deleteTxn x2:", r3.map(x => x.status + (x.reason ? " " + x.reason.message : "")), "undo:", JSON.stringify((await clientApi.state()).undo));
// setAside twice
const p2 = (await clientApi.createPlan({ name: "Viaje", amount: "100", section: "variable", dueDate: "2026-12-28" }), model().plans.at(-1));
await Promise.all([clientApi.setAsidePlan(p2.id, 30), clientApi.setAsidePlan(p2.id, 30)]);
console.log("setAside 30 x2 -> saved", model().plans.find(p=>p.id===p2.id).saved);
```

## t05-transfer-import.mjs

```js
import { model, raw, KEY } from "./shim.mjs";
import { clientApi, buildRich } from "./build.mjs";
const R = "../../../../";
const { compute } = await import(R + "server/finance.js");
await buildRich();
const today = new Date(2026, 11, 30);
const base = JSON.parse(JSON.stringify(clientApi.exportModel()));
const nw = m => { const s = compute(m, today); return { liquid: s.balance.liquid, netWorth: s.balance.netWorth, accounts: s.accounts.rows.map(r => [r.name, r.balance]) }; };
console.log("ORIGINAL       ", JSON.stringify(nw(base)));
const oneLeg = structuredClone(base); oneLeg.txns.splice(oneLeg.txns.findIndex(t => t.transferLeg === "out"), 1);
const uneven = structuredClone(base); uneven.txns.find(t => t.transferLeg === "in").amount = 5000;
for (const [label, m] of [["solo pata 'in'", oneLeg], ["patas 50/5000", uneven]]) {
  const st = await clientApi.importModel(m, { replace: true });
  console.log(label.padEnd(15), JSON.stringify(nw(model())), "· transfers block:", JSON.stringify(st.transfers?.rows?.length ?? st.transfers?.length ?? null));
}
// live API refuses to create such state:
await clientApi.importModel(base, { replace: true });
const leg = model().txns.find(t => t.transferLeg === "in");
try { await clientApi.patchTxn(leg.id, { amount: "5000" }); } catch (e) { console.log("patch error", e.message); }
console.log("live patch of one leg keeps both equal:", model().txns.filter(t => t.transferGroupId === leg.transferGroupId).map(t => t.amount));
// dos transferencias distintas con el mismo transferGroupId (JSON combinado a mano o de otra herramienta)
await clientApi.importModel(base, { replace: true });
await clientApi.createTransfer({ fromAccountId: model().accounts[0].id, toAccountId: model().accounts[1].id, amount: "30", monthId: model().txns[0].monthId, date: "2026-12-07" });
const shared = model();
const groups = [...new Set(shared.txns.filter(t => t.transferGroupId != null).map(t => t.transferGroupId))];
for (const t of shared.txns) if (t.transferGroupId === groups[1]) t.transferGroupId = groups[0];
await clientApi.importModel(shared, { replace: true });
const before = model().txns.filter(t => t.transferGroupId != null).length;
await clientApi.deleteTxn(model().txns.find(t => t.transferGroupId != null && t.amount === 30).id);
console.log("grupo compartido: patas antes", before, "→ después de borrar UNA transferencia de $30:", model().txns.filter(t => t.transferGroupId != null).length);
```

## t06-monthchoice.mjs

```js
import { model } from "./shim.mjs";
import { clientApi, buildRich } from "./build.mjs";
const R = "../../../../";
const { normalizeImportModel } = await import(R + "server/importModel.js");
const { withFormatVersion } = await import(R + "src/backupHistory.js");
await buildRich();
const jan = model().months.find(m => m.kind === "plan" && m.year === 2027 && m.month === 1) || model().months.find(m=>m.kind==="plan" && m.label !== undefined && !(m.year===2026&&m.month===12));
console.log("elijo mes:", jan.label);
await clientApi.patchSettings({ monthChoice: jan.label });
await clientApi.deleteMonth(jan.id);
const st = await clientApi.state();
console.log("monthChoice tras borrar el mes:", st.settings.monthChoice, "· mes activo:", st.active?.label ?? st.activeMonth?.label ?? JSON.stringify(st.kpis?.month ?? null));
const json = JSON.parse(JSON.stringify(withFormatVersion(clientApi.exportModel())));
try { normalizeImportModel(json); console.log("import OK"); } catch (e) { console.log("IMPORTAR LA COPIA DESCARGADA FALLA:", e.message); }
try { await clientApi.importModel(json, { replace: true }); console.log("clientApi.importModel OK"); } catch (e) { console.log("clientApi.importModel:", e.message); }
// ¿la UI deja cambiar a AUTO?
await clientApi.patchSettings({ monthChoice: "AUTO" });
try { normalizeImportModel(JSON.parse(JSON.stringify(withFormatVersion(clientApi.exportModel())))); console.log("tras volver a AUTO: import OK"); } catch (e) { console.log(e.message); }
```

## t07-assisted-account.mjs

```js
import { model } from "./shim.mjs";
const R = "../../../../";
const { clientApi, seedToModel } = await import(R + "src/clientStore.js");
const { initialData } = await import(R + "server/initial.js");
const { compute } = await import(R + "server/finance.js");
const { applyAssistedBatch, blankPlannerRow, expandPlannerRows, plannerPeriod, plannerMatchProof } = await import(R + "server/assistedPlanning.js");
const today = new Date(2026, 11, 30), fail = m => { throw Error(m); };
const base = seedToModel(initialData(today));
base.accounts = [{ id: 1, name: "Banco QA", kind: "banco", openingBalance: 500, sortOrder: 1 }, { id: 2, name: "Efectivo QA", kind: "efectivo", openingBalance: 50, sortOrder: 2 }, { id: 3, name: "Viejo QA", kind: "banco", openingBalance: 0, sortOrder: 3 }];
base.txns = []; base.plans = [];
const period = plannerPeriod({ year: 2026, month: 12 });
const transfer = { ...blankPlannerRow("transferencia", "a".repeat(32)), name: "Traspaso QA", amount: "75", date: "2026-12-31", accountId: 1, toAccountId: 3, cadence: "monthly", future: true };
const ex = expandPlannerRows([transfer], period, base.accounts); console.log("issues", [...ex.issues]); const entries = ex.entries; console.log(entries.length);
const templates = [{ id: transfer.id, section: "transferencia", name: transfer.name, amount: 75, date: transfer.date, cadence: "monthly", category: null, accountId: 1, toAccountId: 3 }];
const proof = plannerMatchProof(entries, { storedPlans: [], settings: base.settings, accounts: base.accounts, ledger: [{ transactions: [] }] });
base.plans = applyAssistedBatch(base, entries, proof, fail, templates);
await clientApi.importModel(base, { replace: true });
const show = () => { const s = compute(model(), today); return JSON.stringify(s.plans.transfers.rows.map(t => ({ name: t.name, from: t.accountId ?? t.fromAccountId, to: t.toAccountId, liquidDelta: t.liquidDelta, pending: s.plans.transfers.pending.length }))); };
console.log("previsto:", show());
await clientApi.deleteAccount(3);
console.log("cuenta 3 borrada sin queja. assistedPlanning.transfers apunta a:", JSON.stringify(Object.values(model().settings.assistedPlanning.transfers).map(t => [t.accountId, t.toAccountId])));
try { console.log("tras borrar:", show()); } catch (e) { console.log("COMPUTE THROWS:", e.message); }
await clientApi.createAccount({ name: "Cuenta nueva sin relación", kind: "banco" });
console.log("nueva cuenta id:", model().accounts.at(-1).id);
console.log("tras crear otra cuenta:", show());
```

## t08-ledgerviews.mjs

```js
import { model } from "./shim.mjs";
import { clientApi, buildRich } from "./build.mjs";
const R = "../../../../";
const { emptyLedgerFilter } = await import(R + "server/ledgerViewsSettings.js");
await buildRich();
await clientApi.createAccount({ name: "Cuenta temporal", kind: "efectivo" });
const tmp = model().accounts.at(-1);
const lastMonth = model().months.reduce((a, b) => (a.id > b.id ? a : b));
await clientApi.patchSettings({ ledgerViews: [{ id: 1, name: "Solo temporal", filter: { ...emptyLedgerFilter(), accountId: tmp.id, fromMonthId: lastMonth.id, toMonthId: lastMonth.id } }] });
await clientApi.deleteAccount(tmp.id);
await clientApi.deleteMonth(lastMonth.id);
console.log("vista tras borrar cuenta y mes:", JSON.stringify(model().settings.ledgerViews[0].filter));
await clientApi.createAccount({ name: "Tarjeta de mi pareja", kind: "tarjeta" });
await clientApi.createMonth({ year: 2030, month: 5, kind: "history" });
console.log("cuenta nueva:", JSON.stringify(model().accounts.at(-1).id), model().accounts.at(-1).name, "· mes nuevo:", model().months.at(-1).id, model().months.at(-1).label);
console.log("la vista «Solo temporal» ahora filtra cuenta", model().settings.ledgerViews[0].filter.accountId, "y mes", model().settings.ledgerViews[0].filter.fromMonthId);
```

## t09-monthchoice-server.mjs

```js
import { call } from "./srv.mjs";
import { clientApi, buildRich } from "./build.mjs";
const R = "../../../../";
const { withFormatVersion } = await import(R + "src/backupHistory.js");
await buildRich();
const json = JSON.parse(JSON.stringify(withFormatVersion(clientApi.exportModel())));
let r = await call("POST", "/api/import", { replace: true, model: json });
console.log("seed import:", r.status, r.json?.error ?? "ok");
const st = (await call("GET", "/api/state")).json;
const months = st.months ?? st.planMonths ?? null;
const exp = (await call("GET", "/api/export.json")).json;
const jan = exp.months.find(m => m.kind === "plan" && m.year === 2027 && m.month === 1);
console.log("patch monthChoice:", (await call("PATCH", "/api/settings", { monthChoice: jan.label })).status);
console.log("delete month:", (await call("DELETE", "/api/months/" + jan.id)).status);
const exp2 = (await call("GET", "/api/export.json")).json;
console.log("server monthChoice after delete:", exp2.settings.monthChoice);
r = await call("POST", "/api/import", { replace: true, model: exp2 });
console.log("re-import server's own export.json:", r.status, r.json?.error);
```

## t10-parity.mjs

```js
import { call } from "./srv.mjs";
import { model } from "./shim.mjs";
import { clientApi, buildRich } from "./build.mjs";
const R = "../../../../";
const { withFormatVersion } = await import(R + "src/backupHistory.js");
await buildRich();
const base = JSON.parse(JSON.stringify(withFormatVersion(clientApi.exportModel())));
const dec = base.months.find(m => m.year === 2026 && m.month === 12 && m.kind === "plan");
const acc = base.accounts[0].id, debt = base.debts[0].id, cat = base.categories[0].id, bl = base.budgetLines[0].id, inv = base.investments[0].id, sav = base.savings[0].id, pe = base.propEvals[0].id, plan = base.plans[0].id, txn = base.txns.find(t=>!t.transferLeg).id, pay = base.manualPayments[0].id, goal = base.investmentGoals[0].id;
const ops = [];
const add = (label, client, method, path, body) => ops.push({ label, client, method, path, body });
for (const amount of ["1e3", "Infinity", "NaN", "-5", "1.234", "0", " 12 ", "1,5", "1.000", "0x10", "100000001"]) {
  add(`createTxn amount=${JSON.stringify(amount)}`, () => clientApi.createTxn({ monthId: dec.id, section: "variable", name: "X", amount, date: "2026-12-07" }), "POST", "/api/txns", { monthId: dec.id, section: "variable", name: "X", amount, date: "2026-12-07" });
}
for (const date of ["2026-02-30", "2026-12-31T25:00", "2026-12-07T10:00:00Z", "2027-01-02", "07/12/2026"]) add(`createTxn date=${date}`, () => clientApi.createTxn({ monthId: dec.id, section: "variable", name: "X", amount: "5", date }), "POST", "/api/txns", { monthId: dec.id, section: "variable", name: "X", amount: "5", date });
add("createTxn section=transferencia", () => clientApi.createTxn({ monthId: dec.id, section: "transferencia", amount: "5", date: "2026-12-07" }), "POST", "/api/txns", { monthId: dec.id, section: "transferencia", amount: "5", date: "2026-12-07" });
add("createTxn accountId=999", () => clientApi.createTxn({ monthId: dec.id, section: "variable", amount: "5", date: "2026-12-07", accountId: 999 }), "POST", "/api/txns", { monthId: dec.id, section: "variable", amount: "5", date: "2026-12-07", accountId: 999 });
add("createTxn accountId='1.0'", () => clientApi.createTxn({ monthId: dec.id, section: "variable", amount: "5", date: "2026-12-07", accountId: acc + ".0" }), "POST", "/api/txns", { monthId: dec.id, section: "variable", amount: "5", date: "2026-12-07", accountId: acc + ".0" });
add("createTxn mood=feliz", () => clientApi.createTxn({ monthId: dec.id, section: "variable", amount: "5", date: "2026-12-07", mood: "feliz" }), "POST", "/api/txns", { monthId: dec.id, section: "variable", amount: "5", date: "2026-12-07", mood: "feliz" });
add("patchTxn amount=0", () => clientApi.patchTxn(txn, { amount: "0" }), "PATCH", "/api/txns/" + txn, { amount: "0" });
add("patchTxn week=5", () => clientApi.patchTxn(txn, { week: 5 }), "PATCH", "/api/txns/" + txn, { week: 5 });
add("patchTxn time=24:00", () => clientApi.patchTxn(txn, { time: "24:00" }), "PATCH", "/api/txns/" + txn, { time: "24:00" });
add("createAccount name='   '", () => clientApi.createAccount({ name: "   " }), "POST", "/api/accounts", { name: "   " });
add("createAccount kind=zzz", () => clientApi.createAccount({ name: "Z", kind: "zzz" }), "POST", "/api/accounts", { name: "Z", kind: "zzz" });
add("patchAccount kind=['banco']", () => clientApi.patchAccount(acc, { kind: ["banco"] }), "PATCH", "/api/accounts/" + acc, { kind: ["banco"] });
add("createAccount opening=-1e9", () => clientApi.createAccount({ name: "Neg", openingBalance: "-1000000000" }), "POST", "/api/accounts", { name: "Neg", openingBalance: "-1000000000" });
add("createDebt ' Visa QA '", () => clientApi.createDebt({ name: " Visa QA " }), "POST", "/api/debts", { name: " Visa QA " });
add("createDebt 'visa qa'", () => clientApi.createDebt({ name: "visa qa" }), "POST", "/api/debts", { name: "visa qa" });
add("patchDebt apr=150", () => clientApi.patchDebt(debt, { apr: "150" }), "PATCH", "/api/debts/" + debt, { apr: "150" });
add("patchDebt apr=-0.1", () => clientApi.patchDebt(debt, { apr: "-0.1" }), "PATCH", "/api/debts/" + debt, { apr: "-0.1" });
add("patchDebt dueDay=31.5", () => clientApi.patchDebt(debt, { dueDay: 31.5 }), "PATCH", "/api/debts/" + debt, { dueDay: 31.5 });
add("patchDebt inCollection=['Sí']", () => clientApi.patchDebt(debt, { inCollection: ["Sí"] }), "PATCH", "/api/debts/" + debt, { inCollection: ["Sí"] });
add("patchDebt collectionDate=2026-02-29", () => clientApi.patchDebt(debt, { collectionDate: "2026-02-29" }), "PATCH", "/api/debts/" + debt, { collectionDate: "2026-02-29" });
add("patchDebt minPayment > balance", () => clientApi.patchDebt(debt, { minPayment: "99999" }), "PATCH", "/api/debts/" + debt, { minPayment: "99999" });
add("patchDebt accountId=banco(no tarjeta)", () => clientApi.patchDebt(debt, { accountId: acc }), "PATCH", "/api/debts/" + debt, { accountId: acc });
add("createCategory metodo dup case", () => clientApi.createCategory({ group: "variable", name: base.categories.find(c=>c.group==="variable").name.toUpperCase() }), "POST", "/api/categories", { group: "variable", name: base.categories.find(c=>c.group==="variable").name.toUpperCase() });
add("patchCategory no name", () => clientApi.patchCategory(cat, {}), "PATCH", "/api/categories/" + cat, {});
add("createBudget week=0", () => clientApi.createBudget({ group: "variable", name: "W", week: 0 }), "POST", "/api/budget", { group: "variable", name: "W", week: 0 });
add("createBudget dup", () => clientApi.createBudget({ group: "variable", name: "Comida" }), "POST", "/api/budget", { group: "variable", name: "Comida" });
add("patchBudget monthly=-3", () => clientApi.patchBudget(bl, { monthlyAmount: "-3" }), "PATCH", "/api/budget/" + bl, { monthlyAmount: "-3" });
add("createMonth 2026-12 again", () => clientApi.createMonth({ year: 2026, month: 12 }), "POST", "/api/months", { year: 2026, month: 12 });
add("createMonth year 2026.5", () => clientApi.createMonth({ year: 2026.5, month: 1 }), "POST", "/api/months", { year: 2026.5, month: 1 });
add("patchSettings extraPayment=-1", () => clientApi.patchSettings({ extraPayment: "-1" }), "PATCH", "/api/settings", { extraPayment: "-1" });
add("patchSettings windowDays=30.5", () => clientApi.patchSettings({ windowDays: 30.5 }), "PATCH", "/api/settings", { windowDays: 30.5 });
add("patchSettings householdName=''", () => clientApi.patchSettings({ householdName: "  " }), "PATCH", "/api/settings", { householdName: "  " });
add("patchSettings strategy=x", () => clientApi.patchSettings({ strategy: "x" }), "PATCH", "/api/settings", { strategy: "x" });
add("patchSettings monthChoice=Hist", () => clientApi.patchSettings({ monthChoice: "Hist Dic-2026" }), "PATCH", "/api/settings", { monthChoice: "Hist Dic-2026" });
add("createSaving apr=2", () => clientApi.createSaving({ name: "S", apr: "2" }), "POST", "/api/savings", { name: "S", apr: "2" });
add("patchSaving balance=-5", () => clientApi.patchSaving(sav, { balance: "-5" }), "PATCH", "/api/savings/" + sav, { balance: "-5" });
add("createInvestment class=zzz", () => clientApi.createInvestment({ name: "I", assetClass: "zzz" }), "POST", "/api/investments", { name: "I", assetClass: "zzz" });
add("patchInvestment invAcc=999", () => clientApi.patchInvestment(inv, { investmentAccountId: 999 }), "PATCH", "/api/investments/" + inv, { investmentAccountId: 999 });
add("createGoal target=0", () => clientApi.createInvestmentGoal({ name: "G", targetAmount: "0" }), "POST", "/api/investment-goals", { name: "G", targetAmount: "0" });
add("patchGoal targetDate=2026-02-30", () => clientApi.patchInvestmentGoal(goal, { targetDate: "2026-02-30" }), "PATCH", "/api/investment-goals/" + goal, { targetDate: "2026-02-30" });
add("createPropEval status=zzz", () => clientApi.createPropEval({ firmName: "F", status: "zzz" }), "POST", "/api/prop-evals", { firmName: "F", status: "zzz" });
add("patchPropEval status=zzz", () => clientApi.patchPropEval(pe, { status: "zzz" }), "PATCH", "/api/prop-evals/" + pe, { status: "zzz" });
add("patchPropEval firmName=''", () => clientApi.patchPropEval(pe, { firmName: "" }), "PATCH", "/api/prop-evals/" + pe, { firmName: "" });
add("createPayment amount=-5", () => clientApi.createPayment({ debtName: "Visa QA", amount: "-5", date: "2026-12-01" }), "POST", "/api/payments", { debtName: "Visa QA", amount: "-5", date: "2026-12-01" });
add("createPayment debtName inexistente", () => clientApi.createPayment({ debtName: "No existe", amount: "5", date: "2026-12-01" }), "POST", "/api/payments", { debtName: "No existe", amount: "5", date: "2026-12-01" });
add("createPayment sin fecha", () => clientApi.createPayment({ debtName: "Visa QA", amount: "5" }), "POST", "/api/payments", { debtName: "Visa QA", amount: "5" });
add("patchPayment amount='abc'", () => clientApi.patchPayment(pay, { amount: "abc" }), "PATCH", "/api/payments/" + pay, { amount: "abc" });
add("createPlan amount=-5", () => clientApi.createPlan({ name: "P", amount: "-5", section: "variable", dueDate: "2026-12-29" }), "POST", "/api/plans", { name: "P", amount: "-5", section: "variable", dueDate: "2026-12-29" });
add("createPlan name ''", () => clientApi.createPlan({ name: "", amount: "5", section: "variable", dueDate: "2026-12-29" }), "POST", "/api/plans", { name: "", amount: "5", section: "variable", dueDate: "2026-12-29" });
add("createPlan section=transferencia", () => clientApi.createPlan({ name: "P", amount: "5", section: "transferencia", dueDate: "2026-12-29" }), "POST", "/api/plans", { name: "P", amount: "5", section: "transferencia", dueDate: "2026-12-29" });
add("patchPlan dueDate=2026-02-30", () => clientApi.patchPlan(plan, { dueDate: "2026-02-30" }), "PATCH", "/api/plans/" + plan, { dueDate: "2026-02-30" });
add("setAside 1e9", () => clientApi.setAsidePlan(plan, 1e9), "POST", `/api/plans/${plan}/aside`, { amount: 1e9 });
add("createRecurring amount=0", () => clientApi.createRecurring({ kind: "recurring", cadence: "monthly", name: "R", amount: "0", section: "fijo", startDate: "2026-12-03" }), "POST", "/api/recurring", { kind: "recurring", cadence: "monthly", name: "R", amount: "0", section: "fijo", startDate: "2026-12-03" });
add("createRecurring accountId=999", () => clientApi.createRecurring({ kind: "recurring", cadence: "monthly", name: "R", amount: "5", section: "fijo", startDate: "2026-12-03", accountId: 999 }), "POST", "/api/recurring", { kind: "recurring", cadence: "monthly", name: "R", amount: "5", section: "fijo", startDate: "2026-12-03", accountId: 999 });
add("saveJournal date=2026-02-30", () => clientApi.saveJournal({ date: "2026-02-30", mood: "planeado" }), "PUT", "/api/journal", { date: "2026-02-30", mood: "planeado" });
add("createTransfer amount=0.001", () => clientApi.createTransfer({ fromAccountId: acc, toAccountId: base.accounts[1].id, amount: "0.001", monthId: dec.id, date: "2026-12-06" }), "POST", "/api/transfers", { fromAccountId: acc, toAccountId: base.accounts[1].id, amount: "0.001", monthId: dec.id, date: "2026-12-06" });
add("deleteTxn de una pata", () => clientApi.deleteTxn(base.txns.find(t=>t.transferLeg==="out").id), "DELETE", "/api/txns/" + base.txns.find(t=>t.transferLeg==="out").id);
const verdict = (ok, err) => ok ? "OK" : "ERR(" + String(err).slice(0, 55) + ")";
let mism = 0;
for (const op of ops) {
  await clientApi.importModel(base, { replace: true });
  let c; try { await Promise.resolve().then(op.client); c = verdict(true); } catch (e) { c = verdict(false, e.message); }
  const cm = model();
  await call("POST", "/api/import", { replace: true, model: base });
  const s = await call(op.method, op.path, op.body);
  const sv = s.status < 400 ? "OK" : `ERR${s.status}(` + String(s.json?.error).slice(0, 55) + ")";
  const flag = (c === "OK") !== (s.status < 400) ? "  <<< DIFIERE" : "";
  if (flag) mism++;
  console.log(op.label.padEnd(40), "| cliente:", c.padEnd(30), "| servidor:", sv, flag);
}
console.log("diferencias:", mism);
```

## t11-restore-chain.mjs

```js
import { model, raw, KEY } from "./shim.mjs";
import { clientApi, buildRich } from "./build.mjs";
const R = "../../../../";
const { recordDailyCopy, HISTORY_KEY } = await import(R + "src/backupHistory.js");
const { BACKUP_KEY } = await import(R + "src/storageSafety.js");
const { dec } = await buildRich();
const now = new Date();
const d = n => new Date(now.getFullYear(), now.getMonth(), now.getDate() - n, 12);
// copias de anteayer y de ayer (sintéticas, distinto número de movimientos)
const older = model(); older.txns = older.txns.slice(0, 1);
recordDailyCopy(older, { now: d(2) });
const yest = model(); yest.txns = yest.txns.slice(0, 2);
recordDailyCopy(yest, { now: d(1) });
// trabajo de hoy, con un movimiento que solo existe hoy
await clientApi.createTxn({ monthId: dec.id, section: "variable", name: "SOLO-HOY-QA", amount: "77", date: "2026-12-08" });
const has = text => (text || "").includes("SOLO-HOY-QA");
const where = () => ({ vivo: has(raw.get(KEY)), copiaHoy: (JSON.parse(raw.get(HISTORY_KEY)).copies.find(c => c.day === d(0).toISOString().slice(0,10)) ? has(JSON.stringify(JSON.parse(raw.get(HISTORY_KEY)).copies.at(-1))) : "n/a"), respaldo: has(raw.get(BACKUP_KEY)) });
console.log("copias:", clientApi.listBackupCopies().map(c => c.day + ":" + c.txnCount).join(", "));
console.log("antes:", JSON.stringify(where()));
const ids = clientApi.listBackupCopies().map(c => c.id);
await clientApi.restoreBackupCopy(ids[1]); // ayer
console.log("tras restaurar ayer:", JSON.stringify(where()));
await clientApi.restoreBackupCopy(ids[2]); // anteayer
console.log("tras restaurar anteayer:", JSON.stringify(where()));
console.log("copias ahora:", clientApi.listBackupCopies().map(c => c.day + ":" + c.txnCount).join(", "));
console.log("¿queda SOLO-HOY-QA en algún lugar del almacenamiento?", [...raw.values()].some(has), "· sessionStorage/undo:", clientApi.backupInfo());
```

## t11b-import-chain.mjs

```js
import { model, raw, KEY } from "./shim.mjs";
import { clientApi, buildRich } from "./build.mjs";
const { dec } = await buildRich();
await clientApi.createTxn({ monthId: dec.id, section: "variable", name: "SOLO-HOY-QA", amount: "77", date: "2026-12-08" });
const otro = model(); otro.txns = []; otro.household.name = "JSON equivocado 1";
const otro2 = structuredClone(otro); otro2.household.name = "JSON equivocado 2";
await clientApi.importModel(otro, { replace: true });
console.log("tras importar JSON 1: respaldo =", clientApi.backupInfo()?.label, "· tiene SOLO-HOY-QA:", [...raw.values()].some(v => v.includes("SOLO-HOY-QA")));
await clientApi.importModel(otro2, { replace: true });
console.log("tras importar JSON 2: tiene SOLO-HOY-QA en algún lado:", [...raw.values()].some(v => v.includes("SOLO-HOY-QA")));
```

## t12-parity-fields.mjs

```js
import { call } from "./srv.mjs";
import { model } from "./shim.mjs";
import { clientApi, buildRich } from "./build.mjs";
const R = "../../../../";
const { withFormatVersion } = await import(R + "src/backupHistory.js");
await buildRich();
const base = JSON.parse(JSON.stringify(withFormatVersion(clientApi.exportModel())));
const plan = base.plans[0];
// 1) pagar un previsto con emoción
await clientApi.importModel(base, { replace: true });
await clientApi.payPlan(plan.id, { date: "2026-12-20", mood: "estresado" });
const cTxn = model().txns.at(-1);
await call("POST", "/api/import", { replace: true, model: base });
const r = await call("POST", `/api/plans/${plan.id}/pay`, { date: "2026-12-20", mood: "estresado" });
const sExp = (await call("GET", "/api/export.json")).json;
const sTxn = sExp.txns.reduce((a, b) => (a.id > b.id ? a : b));
console.log("payPlan con mood → cliente:", cTxn.name, cTxn.mood, "| servidor:", r.status, sTxn.name, sTxn.mood);
// 2) horario de cierre
await clientApi.importModel(base, { replace: true });
await clientApi.patchSettings({ cierrePorDia: [21, 21, 22, 21, 23, 20, 21] });
await call("POST", "/api/import", { replace: true, model: base });
const r2 = await call("PATCH", "/api/settings", { cierrePorDia: [21, 21, 22, 21, 23, 20, 21] });
console.log("cierrePorDia → cliente:", JSON.stringify(model().settings.cierrePorDia), "| servidor:", r2.status, JSON.stringify(r2.json?.settings?.cierrePorDia));
const r3 = await call("PATCH", "/api/settings", { cierrePorDia: [99] });
console.log("cierrePorDia inválido → servidor:", r3.status, "(cliente rechaza)");
// 3) corregir cierre del mes
const r4 = await call("POST", "/api/patrimonio/2026-11", { deudas: 1 });
console.log("ruta para corregir cierre en servidor:", r4.status);
```

## t13-undo-sync.mjs

```js
import { model, raw, KEY } from "./shim.mjs";
import { clientApi, buildRich } from "./build.mjs";
const { dec, acc } = await buildRich();
await clientApi.createTxn({ monthId: dec.id, section: "variable", name: "A-borrar", amount: "11", date: "2026-12-09" });
await clientApi.createTxn({ monthId: dec.id, section: "variable", name: "B-editar-remoto", amount: "22", date: "2026-12-09" });
await clientApi.createTxn({ monthId: dec.id, section: "variable", name: "C-borrar-remoto", amount: "33", date: "2026-12-09" });
const ids = Object.fromEntries(model().txns.map(t => [t.name, t.id]));
clientApi.beginUndoGroup("g1");
await clientApi.deleteTxn(ids["A-borrar"]);
clientApi.beginUndoGroup(null);
// remoto: parte del estado actual, edita B, borra C, agrega D
const remote = model();
remote.txns.find(t => t.id === ids["B-editar-remoto"]).amount = 222;
remote.txns = remote.txns.filter(t => t.id !== ids["C-borrar-remoto"]);
remote.txns.push({ ...remote.txns[0], id: 9001, creationId: "d".repeat(32), name: "D-nuevo-remoto", amount: 44, transferGroupId: null, transferLeg: null, section: "variable" });
remote.debts[0].currentBalance = 450;
const st = clientApi.applySyncedModel(remote, { conservarDeshacer: true, expectedRaw: raw.get(KEY) });
console.log("undo tras sync:", JSON.stringify(st.undo));
if (st.undo) {
  await clientApi.undo();
  const names = model().txns.map(t => `${t.name}:${t.amount}`).filter(s => /-/.test(s));
  console.log("tras deshacer:", names.join(", "), "· deuda:", model().debts[0].currentBalance);
}
```

## t14-import-impact.mjs

```js
import { model } from "./shim.mjs";
import { clientApi, buildRich } from "./build.mjs";
const R = "../../../../";
const { compute } = await import(R + "server/finance.js");
await buildRich();
const today = new Date(2026, 11, 30);
const base = JSON.parse(JSON.stringify(clientApi.exportModel()));
const d = s => ({ totalPaid: s.debts.totalPaid, totalBalance: s.debts.totalBalance, rows: s.debts.rows.map(r => [r.name, r.paid ?? r.totalPaid ?? r.paidTotal]), sim: [s.simulator.months, s.simulator.freeLabel] });
console.log("base:", JSON.stringify(d(compute(base, today))));
const dup = structuredClone(base); dup.debts.push({ ...dup.debts[0], id: 77, sourceRow: 99, accountId: undefined });
await clientApi.importModel(dup, { replace: true });
console.log("deuda con nombre repetido importada:", JSON.stringify(d(compute(model(), today))));
const neg = structuredClone(base); neg.settings.extraPayment = -20;
await clientApi.importModel(neg, { replace: true });
console.log("extraPayment=-20 importado: settings", model().settings.extraPayment, "·", JSON.stringify(d(compute(model(), today)).sim));
try { await clientApi.patchSettings({ extraPayment: -20 }); } catch (e) { console.log("la escritura en vivo lo rechaza:", e.message); }
const dates = structuredClone(base); dates.investmentGoals[0].targetDate = "2026-02-30"; dates.propEvals[0].purchaseDate = "ayer";
await clientApi.importModel(dates, { replace: true });
console.log("fechas imposibles guardadas tal cual:", model().investmentGoals[0].targetDate, model().propEvals[0].purchaseDate);
try { await clientApi.patchInvestmentGoal(model().investmentGoals[0].id, { targetDate: "2026-02-30" }); } catch (e) { console.log("en vivo:", e.message); }
```

## t15-sqlite-extra.mjs

```js
import { model } from "./shim.mjs";
import { clientApi, buildRich } from "./build.mjs";
import { call } from "./srv.mjs";
const R = "../../../../";
const { withFormatVersion } = await import(R + "src/backupHistory.js");
await buildRich();
const renta = model().budgetLines.find(b => b.group === "fijo");
await clientApi.changeCycle("fijo", renta.id, renta.plan ?? null, { repeat: true, parts: [{ date: "2026-12-01", amount: 400 }, { date: "2026-12-15", amount: 400 }] }, "2026-12");
console.log("cliente cycleHistory:", model().cycleHistory?.length, "· plan cuotas:", model().budgetLines.find(b => b.id === renta.id).plan?.parts?.length);
const json = JSON.parse(JSON.stringify(withFormatVersion(clientApi.exportModel())));
const r = await call("POST", "/api/import", { replace: true, model: json });
const back = (await call("GET", "/api/export.json")).json;
console.log("servidor tras importar: cycleHistory =", JSON.stringify(back.cycleHistory ?? null), "· cuotas renta:", back.budgetLines.find(b => b.name === "Renta").plan?.parts?.length);
```

## t16-assisted-server.mjs

```js
import { call } from "./srv.mjs";
const R = "../../../../";
const { seedToModel } = await import(R + "src/clientModel.js");
const { initialData } = await import(R + "server/initial.js");
const { applyAssistedBatch, blankPlannerRow, expandPlannerRows, plannerPeriod, plannerMatchProof } = await import(R + "server/assistedPlanning.js");
const today = new Date(2026, 11, 30), fail = m => { throw Error(m); };
const base = seedToModel(initialData(today));
base.accounts = [{ id: 1, name: "Banco QA", kind: "banco", openingBalance: 500, sortOrder: 1 }, { id: 2, name: "Efectivo QA", kind: "efectivo", openingBalance: 50, sortOrder: 2 }, { id: 3, name: "Viejo QA", kind: "banco", openingBalance: 0, sortOrder: 3 }];
base.txns = []; base.plans = [];
const transfer = { ...blankPlannerRow("transferencia", "a".repeat(32)), name: "Traspaso QA", amount: "75", date: "2026-12-31", accountId: 1, toAccountId: 3, cadence: "monthly", future: true };
const entries = expandPlannerRows([transfer], plannerPeriod({ year: 2026, month: 12 }), base.accounts).entries;
const templates = [{ id: transfer.id, section: "transferencia", name: transfer.name, amount: 75, date: transfer.date, cadence: "monthly", category: null, accountId: 1, toAccountId: 3 }];
base.plans = applyAssistedBatch(base, entries, plannerMatchProof(entries, { storedPlans: [], settings: base.settings, accounts: base.accounts, ledger: [{ transactions: [] }] }), fail, templates);
console.log("import:", (await call("POST", "/api/import", { replace: true, model: base })).status);
console.log("DELETE cuenta 3:", (await call("DELETE", "/api/accounts/3")).status);
console.log("POST cuenta nueva:", (await call("POST", "/api/accounts", { name: "Cuenta nueva sin relación", kind: "banco" })).status);
const exp = (await call("GET", "/api/export.json")).json;
console.log("cuentas:", JSON.stringify(exp.accounts.map(a => [a.id, a.name])), "· previsto apunta a:", JSON.stringify(Object.values(exp.settings.assistedPlanning.transfers).map(t => [t.accountId, t.toAccountId])));
```

## t17-payment.mjs

```js
import { model } from "./shim.mjs";
import { clientApi, buildRich } from "./build.mjs";
const R = "../../../../";
const { compute } = await import(R + "server/finance.js");
await buildRich();
const t = new Date(2026, 11, 30);
const tot = () => { const s = compute(model(), t); return JSON.stringify({ totalPaid: s.debts.totalPaid, bal: s.debts.totalBalance }); };
console.log("antes:", tot());
await clientApi.createPayment({ debtName: "Visa QA", amount: "100" });
console.log("pago suelto SIN fecha:", tot());
await clientApi.createPayment({ debtName: "Visaa QA", amount: "100", date: "2026-12-20" });
console.log("pago a deuda inexistente:", tot(), "· pagos:", model().manualPayments.length);
await clientApi.createPayment({});
console.log("pago vacío creado:", JSON.stringify(model().manualPayments.at(-1)));
```

## t18-monthkind.mjs

```js
import { model } from "./shim.mjs";
import { clientApi, buildRich } from "./build.mjs";
const R = "../../../../";
const { compute } = await import(R + "server/finance.js");
await buildRich();
const t = new Date(2026, 11, 30);
const base = JSON.parse(JSON.stringify(clientApi.exportModel()));
const view = m => { const s = compute(m, t); return JSON.stringify({ activo: s.activeMonth?.label ?? null, ledgerMeses: s.ledger.length, movsEnLibro: s.ledger.reduce((n, mo) => n + mo.transactions.length, 0), liquid: s.balance.liquid, gastoMes: s.kpis?.spent ?? s.activeTotals?.spent ?? null }); };
console.log("base:", view(base));
const m = structuredClone(base); const dec = m.months.find(x => x.year === 2026 && x.month === 12 && x.kind === "plan"); dec.kind = "Plan";
await clientApi.importModel(m, { replace: true });
console.log("kind 'Plan' (mayúscula):", view(model()), "· movimientos guardados:", model().txns.length);
```

## t19-bigcopy.mjs

```js
import { model, raw, KEY } from "./shim.mjs";
import { clientApi, buildRich } from "./build.mjs";
const R = "../../../../";
const { HISTORY_KEY } = await import(R + "src/backupHistory.js");
await buildRich();
const m = model();
const t0 = m.txns.find(t => !t.transferLeg);
for (let i = 0; i < 7000; i++) m.txns.push({ ...t0, id: 1000 + i, creationId: i.toString(16).padStart(32, "0"), name: "Gasto sintético " + i, notes: "nota de prueba " + i });
raw.delete(HISTORY_KEY);
await clientApi.importModel(m, { replace: true });
console.log("tamaño del hogar:", (raw.get(KEY).length / 1e6).toFixed(2), "MB");
await clientApi.createTxn({ monthId: t0.monthId, section: "variable", name: "otro", amount: "1", date: "2026-12-09" });
console.log("copias automáticas:", JSON.stringify(clientApi.listBackupCopies()), "· clave historial:", raw.has(HISTORY_KEY));
```
