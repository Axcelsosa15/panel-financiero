import { accountKindChangeEvidence } from "./accountKindChange.js";
/** Ligar una deuda de Pasivos con su tarjeta en Cuentas (`debt.accountId`), en los dos almacenes.
 * Las deudas sin liga (formato de antes) siguen exactamente igual. Datos inventados. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { initialData } from "./initial.js";
import { compute } from "./finance.js";
import { seedToModel, clientApi, migrateModel } from "../src/clientStore.js";
import { normalizeImportModel } from "./importModel.js";
import { mergeModels } from "../src/sync/merge.js";
import { openDb, replaceModel, loadModel } from "./db.js";
import { cleanDebtAccountLinks } from "./debtAccountLink.js";
import { buildAccountTree } from "../src/pages/estructuraCuentas.js";

const today = new Date(2026, 11, 25, 12);
const debt = (id, name, debtType, currentBalance, extra = {}) => ({ id, name, debtType, originalBalance: currentBalance + 100, currentBalance, apr: 0.2, minPayment: 25, dueDay: 5, status: null, notes: null, inCollection: null, collector: null, collectionDate: null, settlementOffer: null, settlementDeadline: null, decision: null, overdueOverride: null, overdueMonths: null, plan: null, sortOrder: id, sourceRow: 16 + id, ...extra });
const fixture = () => {
  const m = seedToModel(initialData(today));
  m.months = [{ id: 1, year: 2026, month: 12, label: "Dic 2026", kind: "plan", sortOrder: 1 }];
  m.txns = []; m.plans = [];
  m.accounts = [
    { id: 1, name: "Cheques QA", kind: "banco", openingBalance: 100, sortOrder: 1 },
    { id: 2, name: "Visa QA", kind: "tarjeta", openingBalance: 300.5, sortOrder: 2 },
    { id: 3, name: "Master QA", kind: "tarjeta", openingBalance: 40, sortOrder: 3 },
  ];
  m.debts = [debt(1, "Visa QA deuda", "Tarjeta", 300.5), debt(2, "Master QA deuda", "Tarjeta", 40), debt(3, "Préstamo QA", "Personal", 1000)];
  return m;
};
const stateOf = m => ({ ...compute(m, today), settings: m.settings });

// 1. Árbol: la deuda ligada cuelga de su tarjeta y el grupo vuelve a tener total.
{
  const m = fixture();
  let tree = buildAccountTree(stateOf(m));
  let tarjetas = tree.groups.find(g => g.id === "tarjetas");
  assert.equal(tarjetas.total.cents, null, "sin ligas: dos copias posibles, sin total");
  assert.equal(tree.freeCards.length, 2);
  m.debts[0].accountId = 2; m.debts[1].accountId = 3;
  tree = buildAccountTree(stateOf(m));
  tarjetas = tree.groups.find(g => g.id === "tarjetas");
  const cards = tarjetas.banks.flatMap(b => b.accounts);
  assert.equal(cards.find(a => a.id === 2).debt.name, "Visa QA deuda");
  assert.equal(cards.find(a => a.id === 3).debt.minPayment, 25);
  assert.equal(tarjetas.items.length, 0, "las deudas ligadas no salen aparte");
  assert.equal(tarjetas.note, undefined);
  assert.equal(tarjetas.total.cents, 34050, "cada tarjeta se suma una sola vez");
  assert.equal(tree.freeCards.length, 0);
  assert.deepEqual(tree.groups.find(g => g.id === "deudas").items.map(i => i.name), ["Préstamo QA"]);
  assert.equal(cards.find(a => a.id === 2).debt.cuadre, null, "mismo saldo en Cuentas y Pasivos: cuadra");
  // Si Pasivos dice otra cosa, se dice cuánto difieren y el grupo lo avisa.
  m.debts[1].currentBalance = 25.5;
  tree = buildAccountTree(stateOf(m));
  tarjetas = tree.groups.find(g => g.id === "tarjetas");
  const master = tarjetas.banks.flatMap(b => b.accounts).find(a => a.id === 3);
  assert.deepEqual(master.debt.cuadre, { cuentasCents: 4000, pasivosCents: 2550, diffCents: 1450 });
  assert.match(tarjetas.note, /1 tarjeta no cuadra/);
  assert.equal(tarjetas.total.cents, 34050, "el total sigue con el saldo de Cuentas");
  m.debts[1].currentBalance = null;
  tree = buildAccountTree(stateOf(m));
  assert.equal(tree.groups.find(g => g.id === "tarjetas").banks.flatMap(b => b.accounts).find(a => a.id === 3).debt.cuadre, null, "sin saldo en Pasivos no se compara");
  m.debts[1].currentBalance = 40;
  // Todas las tarjetas de Cuentas ya tienen deuda: una deuda de tarjeta suelta es otra tarjeta,
  // no una copia. Se suma y no sale el aviso de «dos veces».
  m.debts.push(debt(4, "Amex QA deuda", "Tarjeta", 100));
  tree = buildAccountTree(stateOf(m));
  tarjetas = tree.groups.find(g => g.id === "tarjetas");
  assert.equal(tree.freeCards.length, 0);
  assert.deepEqual(tarjetas.items.map(i => i.name), ["Amex QA deuda"]);
  assert.equal(tarjetas.note, undefined, "sin tarjetas libres no hay riesgo de contar dos veces");
  assert.equal(tarjetas.total.cents, 44050, "34050 de las tarjetas + 10000 de la deuda suelta");
  m.debts.pop();
  // Una liga a una cuenta que no es tarjeta no se toma en cuenta: la deuda sale aparte, como antes.
  m.debts[0].accountId = 1;
  tree = buildAccountTree(stateOf(m));
  assert.equal(tree.groups.find(g => g.id === "tarjetas").items.some(i => i.name === "Visa QA deuda"), true);
}

// 2. Almacén del navegador: ligar, rechazar lo inválido, desligar y efectos al cambiar o borrar la tarjeta.
const store = new Map(), key = "panel-financiero-model-v1";
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
const saved = () => JSON.parse(store.get(key));
await clientApi.importModel(fixture(), { replace: true });
{
  const before = saved();
  assert.equal(before.debts.some(d => "accountId" in d && d.accountId != null), false, "el formato de antes no gana ligas solas");
  await clientApi.patchDebt(1, { accountId: 2 });
  assert.equal(saved().debts.find(d => d.id === 1).accountId, 2);
  const others = saved();
  for (const k of ["accounts", "txns", "plans"]) assert.deepEqual(others[k], before[k], `ligar no toca ${k}`);
  assert.deepEqual({ ...saved().debts.find(d => d.id === 1), accountId: undefined }, { ...before.debts.find(d => d.id === 1), accountId: undefined }, "solo cambia accountId");
  await assert.rejects(async () => clientApi.patchDebt(2, { accountId: 2 }), /ya está ligada/);
  await assert.rejects(async () => clientApi.patchDebt(3, { accountId: 1 }), /tipo tarjeta/);
  await assert.rejects(async () => clientApi.patchDebt(3, { accountId: 99 }), /No encontré/);
  await assert.rejects(async () => clientApi.patchDebt(3, { accountId: "x" }), /no válida/);
  await clientApi.patchDebt(2, { accountId: 3 });
  await clientApi.patchDebt(2, { accountId: null });
  assert.equal(saved().debts.find(d => d.id === 2).accountId, null);
  // Si la tarjeta deja de ser tarjeta, la deuda queda sin tarjeta.
  await clientApi.patchDebt(2, { accountId: 3 });
  const beforeKind = saved();
  await assert.rejects(async()=>clientApi.patchAccount(3,{kind:"banco"}),/confirma/i,"a linked account kind cannot be changed silently");
  assert.deepEqual(saved(),beforeKind);
  const kindProof=accountKindChangeEvidence(beforeKind.accounts.find(a=>a.id===3),"banco",beforeKind.debts);
  const stale=structuredClone(kindProof);stale.debtLinks[0][1]="Otro acreedor";
  await assert.rejects(async()=>clientApi.patchAccount(3,{kind:"banco",kindChangeConfirmation:stale}),/confirma/i);
  assert.deepEqual(saved(),beforeKind,"rejecting stale confirmation does not unlink anything");
  const changedKind=await clientApi.patchAccount(3,{kind:"banco",kindChangeConfirmation:kindProof});
  assert.equal(saved().debts.find(d=>d.id===2).accountId,null);
  assert.equal(saved().accounts.find(a=>a.id===3).kind,"banco");
  assert.equal(changedKind.undo?.alta,true);
  await clientApi.undo();
  assert.equal(saved().accounts.find(a=>a.id===3).kind,"tarjeta");
  assert.equal(saved().debts.find(d=>d.id===2).accountId,3,"undo restores the card type and its creditor link");
  // Borrar la tarjeta conserva la deuda, sin tarjeta.
  await clientApi.deleteAccount(2);
  const after = saved();
  assert.equal(after.debts.find(d => d.id === 1).accountId, null);
  assert.equal(after.debts.length, 3, "la deuda no se borra");
  await clientApi.undo();
  assert.equal(saved().debts.find(d => d.id === 1).accountId, 2, "deshacer devuelve la cuenta y la liga");
}

// 3. Limpieza al cargar: ligas a cuentas que no existen o repetidas se quitan; nada más cambia.
{
  const m = fixture();
  m.debts[0].accountId = 2; m.debts[1].accountId = 2; m.debts[2].accountId = 77;
  const copy = structuredClone(m.debts);
  migrateModel(m);
  assert.deepEqual(m.debts.map(d => d.accountId), [2, null, null], "gana la de id menor; la cuenta 77 no existe");
  assert.deepEqual(m.debts.map(d => ({ ...d, accountId: 0 })), copy.map(d => ({ ...d, accountId: 0 })));
  const legacy = fixture();
  const legacyCopy = structuredClone(legacy.debts);
  assert.equal(cleanDebtAccountLinks(legacy.debts, legacy.accounts), 0);
  assert.deepEqual(legacy.debts, legacyCopy, "deudas sin liga no se tocan ni ganan el campo");
}

// 4. Respaldo JSON: la liga viaja; una liga rota no detiene la restauración.
{
  const m = fixture();
  m.debts[0].accountId = 2; m.debts[1].accountId = 55;
  const imported = normalizeImportModel(structuredClone(m));
  assert.equal(imported.debts.find(d => d.id === 1).accountId, 2);
  assert.equal(imported.debts.find(d => d.id === 2).accountId, null);
  assert.equal("accountId" in imported.debts.find(d => d.id === 3), false, "sin liga, sin campo nuevo");
}

// 5. Dos aparatos: si la tarjeta cambia de id al unirse, la deuda la sigue.
{
  const base = fixture();
  const local = structuredClone(base);
  local.accounts.push({ id: 4, name: "Amex local QA", kind: "tarjeta", openingBalance: 10, sortOrder: 4 });
  const remote = structuredClone(base);
  remote.accounts.push({ id: 4, name: "Discover nube QA", kind: "tarjeta", openingBalance: 20, sortOrder: 4 });
  remote.debts[1].accountId = 4;
  const merged = mergeModels(base, local, remote);
  const discover = merged.accounts.find(a => a.name === "Discover nube QA");
  assert.notEqual(discover.id, 4, "la cuenta remota cambió de id");
  assert.equal(merged.debts.find(d => d.id === 2).accountId, discover.id);
}

// 6. Versión local (SQLite): mismo contrato por la API.
{
  const dir = mkdtempSync(path.join(os.tmpdir(), "deuda-tarjeta-qa-"));
  const dbPath = path.join(dir, "panel.db");
  const port = Number(process.env.VERIFY_PORT || 8797);
  const root = `http://127.0.0.1:${port}`;
  const db = openDb(dbPath); replaceModel(db, fixture()); db.close();
  const child = spawn(process.execPath, ["server/index.js"], { env: { ...process.env, DB_PATH: dbPath, PORT: String(port), PANEL_HOST: "127.0.0.1", PANEL_BACKUPS_DIR: dir }, stdio: ["ignore", "pipe", "pipe"] });
  let logs = ""; child.stdout.on("data", b => logs += b); child.stderr.on("data", b => logs += b);
  const call = async (method, route, body) => { const res = await fetch(root + route, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: res.status, data: await res.json() }; };
  try {
    let ready = false;
    for (let n = 0; n < 70; n++) { try { ready = (await fetch(root + "/api/health")).ok; } catch { /* aún arranca */ } if (ready) break; await new Promise(r => setTimeout(r, 100)); }
    assert.ok(ready, logs);
    const linked = await call("PATCH", "/api/debts/1", { accountId: 2 });
    assert.equal(linked.status, 200, JSON.stringify(linked.data));
    assert.equal(linked.data.debts.rows.find(d => d.id === 1).accountId, 2);
    assert.equal((await call("PATCH", "/api/debts/2", { accountId: 2 })).status, 400, "una tarjeta, una deuda");
    assert.equal((await call("PATCH", "/api/debts/3", { accountId: 1 })).status, 400, "solo tarjetas");
    const exported = await call("GET", "/api/export.json");
    assert.equal(exported.data.debts.find(d => d.id === 1).accountId, 2, "el respaldo lleva la liga");
    assert.equal((await call("PATCH","/api/accounts/2",{kind:"banco"})).status,400);
    assert.equal((await call("GET","/api/export.json")).data.debts.find(d=>d.id===1).accountId,2);
    const cardProof=accountKindChangeEvidence(exported.data.accounts.find(a=>a.id===2),"banco",exported.data.debts);
    const result=await call("PATCH","/api/accounts/2",{kind:"banco",kindChangeConfirmation:cardProof});
    assert.equal(result.status,200,JSON.stringify(result.data));
    assert.equal(result.data.undo?.alta,true);
    assert.equal((await call("GET","/api/export.json")).data.debts.find(d=>d.id===1).accountId,null);
    const restored=await call("POST","/api/undo");
    assert.equal(restored.status,200);
    assert.equal(restored.data.accounts.rows.find(a=>a.id===2).kind,"tarjeta");
    assert.equal(restored.data.debts.rows.find(d=>d.id===1).accountId,2);
    assert.equal((await call("PATCH","/api/accounts/2",{kind:"banco",kindChangeConfirmation:cardProof})).status,200);
    assert.equal((await call("PATCH","/api/accounts/2",{kind:"tarjeta"})).status,400);
    const afterCard=await call("GET","/api/export.json");
    const bankProof=accountKindChangeEvidence(afterCard.data.accounts.find(a=>a.id===2),"tarjeta",afterCard.data.debts);
    assert.equal((await call("PATCH","/api/accounts/2",{kind:"tarjeta",kindChangeConfirmation:bankProof})).status,200);
    await call("PATCH", "/api/debts/1", { accountId: 2 });
    const deleted = await call("DELETE", "/api/accounts/2");
    assert.equal(deleted.status, 200, JSON.stringify(deleted.data));
    assert.equal(deleted.data.debts.rows.find(d => d.id === 1).accountId, null);
  } finally {
    child.kill();
    await new Promise(r => child.once("exit", r));
    const check = openDb(dbPath); assert.equal(loadModel(check).debts.length, 3); check.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

console.log("verify-deuda-tarjeta: OK");

// Legacy typed/numeric aliases cannot select an arbitrary card or debt.
{
 const m=fixture();m.accounts.push({...m.accounts[1],id:"2",name:"Alias Visa QA"});
 store.set(key,JSON.stringify(m));const before=store.get(key);
 await assert.rejects(async()=>clientApi.patchDebt(1,{accountId:2}),/identidad.*tarjeta/i);
 assert.equal(store.get(key),before);
 const tree=buildAccountTree(stateOf(m));assert.equal(tree.freeCards.some(c=>String(c.id)==="2"),false);
 m.debts[0].accountId=2;const linkedTree=buildAccountTree(stateOf(m));
 assert.ok(linkedTree.groups.find(g=>g.id==="tarjetas").items.some(d=>d.name==="Visa QA deuda"));
 assert.ok(linkedTree.groups.find(g=>g.id==="tarjetas").banks.flatMap(b=>b.accounts).filter(c=>String(c.id)==="2").every(c=>!c.debt));
 store.set(key,JSON.stringify(m));const linkedBefore=store.get(key);
 await assert.rejects(async()=>clientApi.patchDebt(1,{accountId:null}),/identidad.*tarjeta/i);assert.equal(store.get(key),linkedBefore);
 const debtAlias=fixture();debtAlias.debts.push({...debtAlias.debts[0],id:"1",name:"Alias deuda QA"});
 store.set(key,JSON.stringify(debtAlias));const debtBefore=store.get(key);
 for(const accountId of [2,null])await assert.rejects(async()=>clientApi.patchDebt(1,{accountId}),/identidad.*deuda/i);
 assert.equal(store.get(key),debtBefore);
 await clientApi.patchDebt(2,{accountId:3});assert.equal(saved().debts.find(d=>d.id===2).accountId,3);
}

// The destination group must not certify a sum made from ambiguous debt IDs.
{
 const m=fixture();
 m.debts=[debt(1,"Préstamo vinculado QA","Personal",300,{accountId:2}),debt("1","Alias préstamo QA","Personal",300),debt(3,"Préstamo independiente QA","Personal",100.01)];
 const before=JSON.stringify(m),tree=buildAccountTree(stateOf(m)),other=tree.groups.find(g=>g.id==="deudas"),cards=tree.groups.find(g=>g.id==="tarjetas");
 assert.equal(other.total.cents,null,"ambiguous loans are retained but not certified");
 assert.match(other.note,/Identidad.*confirmar/);
 assert.deepEqual(other.items.map(d=>d.name),["Préstamo vinculado QA","Alias préstamo QA","Préstamo independiente QA"]);
 assert.equal(cards.total.cents,null,"linked card remains provisional");
 assert.equal(JSON.stringify(m),before);
 const standalone=fixture();standalone.accounts=standalone.accounts.filter(a=>a.kind!=="tarjeta");
 standalone.debts=[debt(1,"Tarjeta sin liga QA","Tarjeta",300),debt("01","Alias tarjeta deuda QA","Tarjeta",300),debt(3,"Préstamo sano QA","Personal",100.01)];
 const separate=buildAccountTree(stateOf(standalone));
 assert.equal(separate.groups.find(g=>g.id==="tarjetas").total.cents,null);
 assert.equal(separate.groups.find(g=>g.id==="deudas").total.cents,10001,"unrelated loans retain their exact total");
}
