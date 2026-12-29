/**
 * Recurrentes y plantillas: cambio de mes, día 31 en meses cortos,
 * cadencia quincenal, borrador sin confirmar y round-trip JSON.
 * Golden de la semilla: total pagado $745, libre de deudas Jul-2029.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { compute } from "./finance.js";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { openDb, loadModel, replaceModel } from "./db.js";
import { normalizeImportModel } from "./importModel.js";
import {
  addRecurring,
  captureRecurring,
  confirmDraft,
  occurrencesInMonth,
  pendingDraftsForMonth,
  proposeDrafts,
  skipDraft,
  removeRecurring,
} from "./recurring.js";
import { mergeModels } from "../src/sync/merge.js";
import { migrateModel, seedToModel, renameUses } from "../src/clientModel.js";
import { initialData } from "./initial.js";

const today = new Date(2026, 11, 16);
const dbFile = path.join(os.tmpdir(), `panel-recurring-verify-${process.pid}.db`);
fs.rmSync(dbFile, { force: true });
const db = openDb(dbFile);
const seed = loadModel(db);
const golden = compute(seed, today);
assert.equal(golden.debts.totalPaid, 745, "semilla: total pagado");
assert.equal(golden.simulator.freeLabel, "Jul-2029", "semilla: libre de deudas");
console.log("ok  la semilla sigue en $745 y Jul-2029");

assert.deepEqual(normalizeImportModel(seed).recurring, [], "un respaldo viejo entra sin recurrentes");
assert.deepEqual(normalizeImportModel(seed).recurringDrafts, [], "un respaldo viejo entra sin borradores");
const migrated = migrateModel(seedToModel(initialData()));
assert.deepEqual(migrated.recurring, []);
assert.deepEqual(migrated.recurringDrafts, []);
console.log("ok  respaldos y hogares viejos aceptan las listas nuevas vacías");

const monthly = {
  id: 1, kind: "recurring", cadence: "monthly", name: "Renta", amount: 900,
  section: "fijo", category: "Renta", startDate: "2026-01-31", dayOfMonth: 31, active: true,
};
assert.deepEqual(occurrencesInMonth(monthly, 2026, 1), ["2026-01-31"]);
assert.deepEqual(occurrencesInMonth(monthly, 2026, 2), ["2026-02-28"], "día 31 en febrero cae el 28");
assert.deepEqual(occurrencesInMonth(monthly, 2028, 2), ["2028-02-29"], "día 31 en febrero bisiesto cae el 29");
assert.deepEqual(occurrencesInMonth(monthly, 2026, 4), ["2026-04-30"], "día 31 en abril cae el 30");
console.log("ok  el día 31 se ajusta en meses cortos");

const biweekly = {
  id: 2, kind: "recurring", cadence: "biweekly", name: "Sueldo", amount: 1200,
  section: "ingreso", category: "Sueldo", startDate: "2026-01-02", active: true,
};
assert.deepEqual(occurrencesInMonth(biweekly, 2026, 1), ["2026-01-02", "2026-01-16", "2026-01-30"]);
assert.deepEqual(occurrencesInMonth(biweekly, 2026, 2), ["2026-02-13", "2026-02-27"]);
console.log("ok  la recurrencia quincenal cruza el cambio de mes");

const weekly = {
  id: 3, kind: "recurring", cadence: "weekly", name: "Bus", amount: 20,
  section: "variable", category: "Transporte", startDate: "2026-01-28", active: true,
};
assert.deepEqual(occurrencesInMonth(weekly, 2026, 2), ["2026-02-04", "2026-02-11", "2026-02-18", "2026-02-25"]);
console.log("ok  la recurrencia semanal sigue al cambiar de mes");

function fixture() {
  const model = structuredClone(seed);
  model.recurring = [];
  model.recurringDrafts = [];
  const plan = model.months.filter((month) => month.kind === "plan").sort((a, b) => (a.year - b.year) || (a.month - b.month));
  return { model, jan: plan[0], feb: plan[1] };
}

{
  const { model, jan, feb } = fixture();
  assert.ok(jan, "hace falta un mes de plan");
  model.recurring = addRecurring([], {
    kind: "recurring", cadence: "monthly", name: "Renta", amount: 900,
    section: "fijo", category: "Renta", startDate: `${jan.year}-${String(jan.month).padStart(2, "0")}-28`,
  });
  const before = compute(model, today);
  const createdJan = proposeDrafts(model, jan.id);
  assert.ok(createdJan >= 1, "el mes abierto propone la renta");
  if (feb) {
    const createdFeb = proposeDrafts(model, feb.id);
    assert.ok(createdFeb >= 1, "el mes siguiente también propone");
    const febDraft = model.recurringDrafts.find((draft) => draft.monthId === feb.id);
    assert.equal(febDraft.date, `${feb.year}-${String(feb.month).padStart(2, "0")}-28`);
    assert.equal(febDraft.status, "pending");
  }
  const afterPropose = compute(model, today);
  assert.equal(afterPropose.debts.totalPaid, before.debts.totalPaid);
  assert.equal(afterPropose.simulator.freeLabel, before.simulator.freeLabel);
  const janLedger = afterPropose.ledger.find((row) => row.month.id === jan.id);
  const beforeLedger = before.ledger.find((row) => row.month.id === jan.id);
  assert.equal(janLedger?.fijo ?? 0, beforeLedger?.fijo ?? 0, "un borrador sin confirmar no cambia el total del mes");
  assert.equal(model.txns.length, seed.txns.length, "proponer no crea movimientos");
  const recorded = fixture();
  recorded.model.recurring = addRecurring([], {
    kind: "recurring", cadence: "monthly", name: "Renta", amount: 900,
    section: "fijo", category: "Renta", startDate: `${recorded.jan.year}-${String(recorded.jan.month).padStart(2, "0")}-28`,
  });
  recorded.model.txns = [...recorded.model.txns, {
    id: 999001, monthId: recorded.jan.id, week: 4, section: "fijo", name: "Renta",
    amount: 900, date: `${recorded.jan.year}-${String(recorded.jan.month).padStart(2, "0")}-28`,
  }];
  // Two independent same-name/same-amount obligations can share their date.
  // Similarity cannot prove an occurrence is paid; the draft stays read-only
  // with a warning until the user decides. An exact linked occurrence still
  // never duplicates itself (confirmed draft and stable txn identity cases).
  recorded.model.recurring=addRecurring(recorded.model.recurring,{kind:"recurring",cadence:"monthly",name:"Renta",category:"Renta",section:"fijo",amount:900,startDate:recorded.model.txns.at(-1).date});
  const recordedCount=recorded.model.txns.length;
  assert.equal(proposeDrafts(recorded.model, recorded.jan.id),2,"no inferir dos obligaciones pagadas a partir de una coincidencia");
  const proposed=pendingDraftsForMonth(recorded.model,recorded.jan.id);assert.equal(proposed.length,2);assert.ok(proposed.every(d=>d.possibleRecorded));
  assert.equal(recorded.model.txns.length,recordedCount,"advertir no duplica movimientos");
  const paid=confirmDraft(recorded.model,proposed[0].id);recorded.model.recurringDrafts=recorded.model.recurringDrafts.filter(d=>d.id!==proposed[0].id);
  assert.ok(paid.creationId);assert.equal(proposeDrafts(recorded.model,recorded.jan.id),0,"identidad estable registrada no se propone otra vez");
  console.log("ok  al abrir el mes salen borradores y ningún total cambia");

  const draft = model.recurringDrafts.find((row) => row.monthId === jan.id && row.status === "pending");
  const txn = confirmDraft(model, draft.id);
  assert.equal(txn.amount, 900);
  assert.equal(model.recurringDrafts.find((row) => row.id === draft.id).status, "confirmed");
  const afterConfirm = compute(model, today);
  const confirmedLedger = afterConfirm.ledger.find((row) => row.month.id === jan.id);
  assert.ok((confirmedLedger?.fijo ?? 0) >= (beforeLedger?.fijo ?? 0) + 900 - 0.001, "al confirmar sí entra al total");
  console.log("ok  confirmar el borrador crea el movimiento real");

  if (feb) {
    const febDraft = model.recurringDrafts.find((row) => row.monthId === feb.id && row.status === "pending");
    skipDraft(model, febDraft.id);
    const afterSkip = compute(model, today);
    assert.equal(afterSkip.ledger.find((row) => row.month.id === feb.id)?.fijo ?? 0, before.ledger.find((row) => row.month.id === feb.id)?.fijo ?? 0);
    console.log("ok  saltar un borrador tampoco mueve los totales");
  }
}

{
  const { model, jan } = fixture();
  model.recurring = addRecurring(addRecurring([], {
    kind: "template", name: "Gasolina", amount: 40, section: "variable", category: "Gasolina", startDate: "2026-01-10",
  }), {
    kind: "recurring", cadence: "biweekly", name: "Sueldo", amount: 1200,
    section: "ingreso", category: "Sueldo", startDate: `${jan.year}-${String(jan.month).padStart(2, "0")}-02`,
  });
  proposeDrafts(model, jan.id);
  const exported = structuredClone(model);
  const imported = normalizeImportModel(exported);
  assert.equal(imported.recurring.length, 2);
  assert.equal(imported.recurring[0].name, "Gasolina");
  assert.equal(imported.recurring[1].cadence, "biweekly");
  assert.ok(imported.recurringDrafts.length >= 1);
  replaceModel(db, imported);
  const roundTrip = loadModel(db);
  assert.equal(roundTrip.recurring.length, 2, "SQLite conserva las recurrencias");
  assert.equal(roundTrip.recurringDrafts.length, imported.recurringDrafts.length);
  const again = normalizeImportModel(roundTrip);
  assert.equal(again.recurring.length, 2);
  const after = compute(roundTrip, today);
  assert.equal(after.debts.totalPaid, 745);
  console.log("ok  exportar e importar JSON conserva las recurrencias");
}

{
  const base = { household: { name: "Casa" }, settings: {}, txns: [], recurring: [], recurringDrafts: [] };
  const local = structuredClone(base);
  local.recurring.push({ id: 1, kind: "template", name: "Café", amount: 4, creationId: "a".repeat(32) });
  const remote = structuredClone(base);
  remote.recurring.push({ id: 2, kind: "recurring", name: "Renta", amount: 900, cadence: "monthly", creationId: "b".repeat(32) });
  const merged = mergeModels(base, local, remote);
  assert.deepEqual(merged.recurring.map((row) => row.name).sort(), ["Café", "Renta"]);
  console.log("ok  la unión conserva recurrentes de cada aparato");
}

{
  const { model, jan } = fixture();
  const date = `${jan.year}-${String(jan.month).padStart(2,"0")}-08`;
  model.recurring = addRecurring([], { kind:"recurring", cadence:"monthly", name:"Cargo único QA", category:"Cargo único QA", section:"variable", amount:42, startDate:date });
  const base = structuredClone(model), local = structuredClone(model), remote = structuredClone(model);
  proposeDrafts(local, jan.id); proposeDrafts(remote, jan.id);
  const first = confirmDraft(local, local.recurringDrafts[0].id);
  // Otro movimiento creado antes en el segundo aparato cambia los IDs numéricos.
  remote.txns.push({...first, id:first.id, name:"Otro movimiento QA", amount:7, creationId:"f".repeat(32)});
  const second = confirmDraft(remote, remote.recurringDrafts[0].id);
  assert.notEqual(first.id, second.id);
  assert.equal(first.creationId, second.creationId);
  const merged = mergeModels(base, local, remote);
  assert.equal(merged.txns.filter(row=>row.name==="Cargo único QA").length, 1);
  assert.equal(merged.txns.filter(row=>row.name==="Otro movimiento QA").length, 1);
  assert.equal(merged.recurringDrafts.length,1);
  assert.equal(merged.txns.find(t=>t.id===merged.recurringDrafts[0].txnId).name,"Cargo único QA");
  // El movimiento real sobrevive al borrar la regla; su JSON sigue siendo importable.
  merged.recurring = removeRecurring(merged.recurring, merged.recurring[0].id);
  merged.recurringDrafts = merged.recurringDrafts.filter(d=>d.recurringId!==model.recurring[0].id);
  assert.equal(normalizeImportModel(merged).txns.filter(t=>t.name==="Cargo único QA").length, 1);
  console.log("ok  confirmación concurrente: una sola transacción y enlace correcto; backup tras borrar regla");
}
{
  const { model, jan } = fixture();
  const date = `${jan.year}-${String(jan.month).padStart(2,"0")}-08`;
  model.recurring = addRecurring([], {kind:"recurring", cadence:"monthly", name:"Antes QA", category:"Antes QA", section:"deuda", amount:10, startDate:date});
  proposeDrafts(model,jan.id);
  renameUses(model,"Antes QA","Después QA");
  assert.equal(model.recurring[0].category,"Después QA");
  assert.equal(confirmDraft(model,model.recurringDrafts[0].id).name,"Después QA");
  console.log("ok  renombrar conserva la relación al confirmar");
}

// A debt rename and confirmation on two devices must retain the linked
// payment. A separately edited amount/name is never overwritten by guessing.
{
  const now=new Date(2026,11,16,12),original=seedToModel(initialData(now));
  original.txns=[];original.manualPayments=[];
  original.debts=[{id:1,name:"Old QA card",currentBalance:1000,minPayment:20,apr:0,dueDay:15,sortOrder:1},{id:2,name:"Other QA card",currentBalance:200,minPayment:10,apr:0,dueDay:20,sortOrder:2}];
  original.recurring=addRecurring([],{kind:"recurring",cadence:"monthly",name:"Old QA card",category:"Old QA card",section:"deuda",amount:42.01,startDate:"2026-12-08"});
  original.recurringDrafts=[];
  const month=original.months.find(x=>x.kind==="plan"&&x.year===2026&&x.month===12);
  assert.ok(month);assert.equal(proposeDrafts(original,month.id),1);
  for(const variant of ["normal","amount","independent-name"]){
    const base=structuredClone(original),rename=structuredClone(base),confirm=structuredClone(base);
    rename.debts[0].name="New QA card";renameUses(rename,"Old QA card","New QA card","deuda");
    const captured=confirmDraft(confirm,confirm.recurringDrafts[0].id);
    if(variant==="amount")captured.amount=45.67;
    if(variant==="independent-name")captured.name="Other QA card";
    const expectedName=variant==="independent-name"?"Other QA card":"New QA card",expectedAmount=variant==="amount"?45.67:42.01;
    for(const [local,remote] of [[rename,confirm],[confirm,rename]]){
      const before=structuredClone({base,local,remote}),merged=mergeModels(base,local,remote);
      assert.deepEqual({base,local,remote},before,"merge is read only on source models");
      assert.equal(merged.txns.length,1);assert.equal(merged.txns[0].name,expectedName);assert.equal(merged.txns[0].amount,expectedAmount);
      assert.equal(merged.txns[0].creationId,captured.creationId);assert.equal(merged.recurringDrafts[0].txnId,merged.txns[0].id);
      assert.equal(compute(merged,now).debts.totalPaid,expectedAmount);
      assert.equal(compute(normalizeImportModel(merged),now).debts.totalPaid,expectedAmount);
    }
  }
  console.log("ok  renombrado concurrente y confirmación conservan identidad, total y ediciones independientes");
}

// The quick-capture API records the transaction, the newly created account and
// the rule together. An invalid cadence must leave no partial transaction.
{
  const {model,jan}=fixture();
  const date=`${jan.year}-${String(jan.month).padStart(2,"0")}-08`;
  const txn={id:123,monthId:jan.id,date,amount:10.01,section:"variable",name:"QA atómico",accountId:17};
  const saved=captureRecurring([],[],"monthly",txn);
  assert.equal(saved.recurring[0].accountId,17);
  assert.equal(saved.recurringDrafts[0].txnId,123);
  assert.equal(saved.recurringDrafts[0].status,"confirmed");
  assert.equal(proposeDrafts({...model,...saved},jan.id),0,"no repropone la primera ocurrencia vinculada");
  assert.throws(()=>captureRecurring([],[],"invalid",txn),/frecuencia/);
  const cache=new Map();globalThis.localStorage={getItem:k=>cache.get(k)??null,setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)};
  const {clientApi}=await import("../src/clientStore.js");
  await clientApi.applySyncedModel(model);
  const body={monthId:jan.id,section:"variable",date,amount:10.01,name:"QA atómico",newAccount:{name:"Banco nuevo QA",kind:"banco",openingBalance:100}};
  const before=clientApi.exportModel();
  await assert.rejects(async()=>clientApi.createTxn({...body,repeatMode:"invalid"}),/frecuencia/);
  assert.deepEqual(clientApi.exportModel(),before);
  await clientApi.createTxn({...body,repeatMode:"monthly"});
  const captured=clientApi.exportModel(),rule=captured.recurring.at(-1),record=captured.txns.at(-1),draft=captured.recurringDrafts.at(-1);
  assert.equal(rule.accountId,record.accountId);assert.ok(record.accountId);
  assert.equal(draft.txnId,record.id);assert.equal(draft.accountId,record.accountId);
  assert.equal(normalizeImportModel(captured).recurring.at(-1).accountId,record.accountId);
  await clientApi.deleteTxn(record.id);
  const deleted=clientApi.exportModel(),resolved=deleted.recurringDrafts.at(-1);
  assert.equal(resolved.txnId,null);assert.equal(resolved.status,"skipped");
  assert.equal(proposeDrafts(deleted,jan.id),0);
  await clientApi.deleteAccount(record.accountId);
  const unlinked=clientApi.exportModel();assert.equal(unlinked.recurring.at(-1).accountId,null);assert.equal(unlinked.recurringDrafts.at(-1).accountId,null);assert.doesNotThrow(()=>normalizeImportModel(unlinked));
  console.log("ok  captura client atómica, cuenta inline y primer borrador vinculado");
}
{
  const {model,jan}=fixture(),date=`${jan.year}-${String(jan.month).padStart(2,"0")}-08`;
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"recurring-http-"));
  const file=path.join(dir,"qa.db"),qadb=openDb(file);replaceModel(qadb,model);qadb.close();
  // Reserve an ephemeral loopback port, no real data or shared server.
  const {createServer}=await import("node:net");const sock=createServer();await new Promise(r=>sock.listen(0,"127.0.0.1",r));const address=sock.address();if(!address||typeof address==="string")throw Error("port unavailable");const port=address.port;await new Promise(r=>sock.close(r));
  const processServer=spawn(process.execPath,[fileURLToPath(new URL("./index.js",import.meta.url))],{env:{...process.env,DB_PATH:file,PANEL_BACKUPS_DIR:path.join(dir,"backup"),PORT:String(port),PANEL_HOST:"127.0.0.1"},stdio:"ignore"});
  const request=async(method,route,body)=>{const r=await fetch(`http://127.0.0.1:${port}${route}`,{method,headers:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()};};
  try{
    let ready=false;for(let i=0;i<50;i++){try{if((await request("GET","/api/export.json")).status===200){ready=true;break;}}catch{/* servidor iniciando */}await new Promise(r=>setTimeout(r,100));}assert.equal(ready,true);
    const before=(await request("GET","/api/export.json")).data;
    const body={monthId:jan.id,section:"variable",date,amount:10.01,name:"QA atómico",newAccount:{name:"Banco nuevo QA",kind:"banco",openingBalance:100}};
    assert.equal((await request("POST","/api/txns",{...body,repeatMode:"invalid"})).status,400);
    assert.deepEqual((await request("GET","/api/export.json")).data,before);
    assert.equal((await request("POST","/api/txns",{...body,repeatMode:"monthly"})).status,200);
    const after=(await request("GET","/api/export.json")).data,record=after.txns.find(r=>r.name==="QA atómico"),rule=after.recurring.at(-1),draft=after.recurringDrafts.at(-1);
    assert.ok(record.accountId);assert.equal(record.accountId,rule.accountId);assert.equal(draft.txnId,record.id);assert.equal(draft.accountId,record.accountId);
    assert.equal(normalizeImportModel(after).recurring.at(-1).accountId,record.accountId);
    assert.equal((await request("DELETE",`/api/txns/${record.id}`)).status,200);
    const deleted=(await request("GET","/api/export.json")).data;assert.equal(deleted.recurringDrafts.at(-1).txnId,null);assert.equal(deleted.recurringDrafts.at(-1).status,"skipped");
    assert.equal((await request("DELETE",`/api/accounts/${record.accountId}`)).status,200);
    const unlinked=(await request("GET","/api/export.json")).data;assert.equal(unlinked.recurring.at(-1).accountId,null);assert.equal(unlinked.recurringDrafts.at(-1).accountId,null);assert.doesNotThrow(()=>normalizeImportModel(unlinked));
    console.log("ok  captura HTTP SQLite atómica, cuenta inline y primer borrador vinculado");
  }finally{if(processServer.exitCode===null){processServer.kill();await new Promise(r=>processServer.once("exit",r));}fs.rmSync(dir,{recursive:true,force:true});}
}

replaceModel(db, seed);
const restored = compute(loadModel(db), today);
assert.equal(restored.debts.totalPaid, 745);
assert.equal(restored.simulator.freeLabel, "Jul-2029");
fs.rmSync(dbFile, { force: true });
console.log("PASS recurring");
