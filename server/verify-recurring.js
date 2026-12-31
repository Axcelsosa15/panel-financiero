/**
 * Recurrentes y plantillas: cambio de mes, día 31 en meses cortos,
 * cadencia quincenal, borrador sin confirmar y round-trip JSON.
 * Golden de la semilla: total pagado $175 (AUD-032: los pagos del Carro en «fijo» ya no cuentan), libre de deudas Jul-2029.
 */
import assert from "node:assert/strict";
import { verifySubscriptionSchedule } from "./subscriptionScheduleCases.js";
import { verifySubscriptionBook } from "./subscriptionBookCases.js";
import { verifySubscriptionBookMerge } from "./subscriptionBookMergeCases.js";
import { verifySubscriptionActions } from "./subscriptionActionCases.js";
import { verifySubscriptionPlanBridge } from "./subscriptionPlanBridgeCases.js";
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
  repeatSuggestions,
  proposeDrafts,
  skipDraft,
  removeRecurring,
} from "./recurring.js";
import { mergeModels } from "../src/sync/merge.js";
import { migrateModel, seedToModel, renameUses } from "../src/clientModel.js";
import { initialData } from "./initial.js";
import { pendingTxns } from "../src/simple/simpleModel.js";

const today = new Date(2026, 11, 16);
const dbFile = path.join(os.tmpdir(), `panel-recurring-verify-${process.pid}.db`);
fs.rmSync(dbFile, { force: true });
const db = openDb(dbFile);
const seed = loadModel(db);
const golden = compute(seed, today);
assert.equal(golden.debts.totalPaid, 175, "semilla: total pagado");
assert.equal(golden.simulator.freeLabel, "Jul-2029", "semilla: libre de deudas");
console.log("ok  la semilla sigue en $175 (AUD-032: los pagos del Carro en «fijo» ya no cuentan) y Jul-2029");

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
  assert.equal(after.debts.totalPaid, 175);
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
    rename.debts[0].name="New QA card";renameUses(rename,"Old QA card","New QA card",{section:"deuda"});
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
  assert.equal(proposeDrafts({...model,...saved,txns:[...model.txns,txn]},jan.id),0,"no repropone la primera ocurrencia vinculada");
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
    for(const [key,field,value] of [["recurring","amount",12.345],["recurring","startDate","2026-12-32"],["recurringDrafts","amount","bad"],["recurringDrafts","date","2026-12-32"],["recurringDrafts","txnId",999999]]){
      const broken=structuredClone(after);broken[key].at(-1)[field]=value;
      assert.equal((await request("POST","/api/import",{model:broken,replace:true})).status,400);
      assert.deepEqual((await request("GET","/api/export.json")).data,after,"HTTP import rejects before writing any records");
    }
    assert.equal((await request("DELETE",`/api/txns/${record.id}`)).status,200);
    const deleted=(await request("GET","/api/export.json")).data;assert.equal(deleted.recurringDrafts.at(-1).txnId,null);assert.equal(deleted.recurringDrafts.at(-1).status,"skipped");
    assert.equal((await request("DELETE",`/api/accounts/${record.accountId}`)).status,200);
    const unlinked=(await request("GET","/api/export.json")).data;assert.equal(unlinked.recurring.at(-1).accountId,null);assert.equal(unlinked.recurringDrafts.at(-1).accountId,null);assert.doesNotThrow(()=>normalizeImportModel(unlinked));
    console.log("ok  captura HTTP SQLite atómica, cuenta inline y primer borrador vinculado");
  }finally{if(processServer.exitCode===null){processServer.kill();await new Promise(r=>processServer.once("exit",r));}fs.rmSync(dir,{recursive:true,force:true});}
}


// Never round, fabricate, or quietly drop material in a recurring backup.
{
 const {model,jan}=fixture();model.recurring=[];model.recurringDrafts=[];model.txns=[];
 const date=`${jan.year}-${String(jan.month).padStart(2,"0")}-08`;
 model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1}];
 model.recurring=addRecurring([],{kind:"recurring",cadence:"monthly",name:"QA integridad",amount:42.01,section:"variable",category:"QA",startDate:date,accountId:1});
 proposeDrafts(model,jan.id);
 for(const [key,field,value] of [["recurring","amount",42.015],["recurring","amount","bad"],["recurring","startDate",date.slice(0,-2)+"32"],["recurring","cadence","invalid"],["recurring","section","invalid"],["recurringDrafts","amount",42.015],["recurringDrafts","amount","bad"],["recurringDrafts","date",date.slice(0,-2)+"32"],["recurringDrafts","status","bad"],["recurringDrafts","section","bad"]]){
  const broken=structuredClone(model);broken[key][0][field]=value;
  const before=structuredClone(broken);
  assert.throws(()=>normalizeImportModel(broken),/recurrente|borrador/i,`${key} ${field} rejects raw value`);
  assert.deepEqual(broken,before);
  if(key==="recurring"){
   broken.recurringDrafts=[];
   assert.throws(()=>proposeDrafts(broken,jan.id),/recurrente/i);
   assert.deepEqual(broken.recurringDrafts,[]);assert.deepEqual(broken.txns,[]);
  }else{
   assert.throws(()=>confirmDraft(broken,broken.recurringDrafts[0].id),/recurrente|borrador/i);
   assert.deepEqual(broken,before);
   broken.recurring=addRecurring(broken.recurring,{kind:"recurring",cadence:"monthly",name:"Otra QA",amount:20.01,section:"variable",category:"Otra QA",startDate:date,accountId:1});
   const snapshot=structuredClone(broken);
   assert.throws(()=>proposeDrafts(broken,jan.id),/recurrente|borrador/i);
   assert.deepEqual(broken,snapshot,"validation precedes all proposals");
  }
 }
 const valid=structuredClone(model);valid.recurring[0].amount="42.01";valid.recurringDrafts[0].amount="42.01";
 const round=normalizeImportModel(valid);assert.equal(round.recurring[0].amount,42.01);assert.equal(round.recurringDrafts[0].amount,42.01);
 const formatted=structuredClone(model);formatted.recurring[0].amount="1,234.50";formatted.recurringDrafts[0].amount="1,234.50";
 const formattedResult=normalizeImportModel(formatted);assert.equal(formattedResult.recurring[0].amount,1234.5);assert.equal(formattedResult.recurringDrafts[0].amount,1234.5);
 const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 const {clientApi}=await import("../src/clientStore.js");
 await clientApi.importModel(model,{replace:true});const persisted=clientApi.exportModel();
 for(const [key,field,value] of [["recurring","amount",12.345],["recurring","startDate","2026-12-32"],["recurringDrafts","amount","bad"],["recurringDrafts","date","2026-12-32"],["recurringDrafts","status","bad"]]){
  const corrupted=structuredClone(persisted);corrupted[key][0][field]=value;
  await assert.rejects(async()=>clientApi.importModel(corrupted,{replace:true}),/recurrente|borrador/i);
  assert.deepEqual(clientApi.exportModel(),persisted);
 }
 // A real txn, once confirmed, cannot be relabeled skipped by a competing device.
 const base=structuredClone(model),skip=structuredClone(base),confirmed=structuredClone(base);
 skipDraft(skip,skip.recurringDrafts[0].id);const txn=confirmDraft(confirmed,confirmed.recurringDrafts[0].id);
 for(const edited of [false,true]){
  const c=structuredClone(confirmed);if(edited){c.txns[0].amount=45.67;c.txns[0].notes="QA edición independiente";}
  for(const [l,r] of [[skip,c],[c,skip]]){
   const conflicts=[],merged=mergeModels(base,l,r,conflicts);
   const draft=merged.recurringDrafts[0],actual=merged.txns[0];
   assert.equal(merged.txns.length,1);assert.equal(actual.creationId,txn.creationId);
   assert.equal(draft.status,"confirmed");assert.equal(draft.txnId,actual.id);
   assert.equal(actual.amount,edited?45.67:42.01);assert.equal(actual.notes,edited?"QA edición independiente":txn.notes);
   assert.equal(normalizeImportModel(merged).recurringDrafts[0].status,"confirmed");
   assert.equal(compute(merged,today).accounts.rows.find(a=>a.id===1).balanceToday,edited?54.33:57.99);
   assert.ok(!conflicts.some(c=>c.lista==="recurringDrafts"&&c.ruta?.includes("status")),"do not offer an impossible skipped status on a linked txn");
  }
 }
 const badLink=structuredClone(confirmed);badLink.recurringDrafts[0].txnId=999999;
 assert.throws(()=>normalizeImportModel(badLink),/borrador recurrente/i);
 const skippedLink=structuredClone(confirmed);skippedLink.recurringDrafts[0].status="skipped";
 assert.throws(()=>normalizeImportModel(skippedLink),/borrador recurrente/i);
 console.log("PASS raw recurring import/operations and confirmed-vs-skipped merge");
}


// A display name is not a transaction category. Unassigned expenses stay
// in Pendientes, both the captured original and the following occurrence.
{
 const {model,jan,feb}=fixture();assert.ok(feb);model.txns=[];model.recurring=[];model.recurringDrafts=[];
 const date=`${jan.year}-${String(jan.month).padStart(2,"0")}-08`;
 const txn={id:123,monthId:jan.id,date,amount:42.01,section:"variable",name:null,notes:"Netflix QA",accountId:null,sortOrder:1,week:2};
 model.txns=[txn];Object.assign(model,captureRecurring([],[],"monthly",txn));
 assert.equal(model.recurring[0].name,"Netflix QA");assert.equal(model.recurring[0].category,null);
 assert.equal(proposeDrafts(model,feb.id),1);
 const proposed=pendingDraftsForMonth(model,feb.id)[0];
 assert.equal(proposed.name,null);assert.equal(proposed.displayName,"Netflix QA");
 const actual=confirmDraft(model,proposed.id);
 assert.equal(actual.name,null);assert.equal(actual.notes,"Netflix QA");assert.equal(actual.amount,42.01);
 const state=compute(model,today);
 assert.equal(pendingTxns(state).filter(t=>t.notes==="Netflix QA").length,2);
 assert.equal(normalizeImportModel(model).txns.find(t=>t.id===actual.id).name,null);
 console.log("PASS uncategorized recurring remains pending after later confirmation");
}

// Never suggest a rounded or impossible historical movement as a fresh payment.
{
 const valid={id:1,date:"2026-12-09",section:"variable",name:"QA exacto",amount:42.01};
 const rows=[valid,{...valid,id:2,name:"QA subcent",amount:42.015},{...valid,id:3,name:"QA fecha",date:"2026-11-31"},{...valid,id:4,name:"QA transferencia",transfer_group_id:123},{...valid,id:5,name:"QA grupo",section:"unknown"}];
 assert.deepEqual(repeatSuggestions({txns:rows},{today:"2026-12-16"}).map(x=>[x.name,x.amount]),[["QA exacto",42.01]]);
 console.log("PASS only valid historical evidence offered as repeat");
}

// Two devices can propose the same occurrence independently before one
// confirms it. Establish identity from the shared rule, not a shared draft.
{
 const {model,jan}=fixture();model.txns=[];model.recurring=[];model.recurringDrafts=[];
 const date=`${jan.year}-${String(jan.month).padStart(2,"0")}-08`;
 model.recurring=addRecurring([],{kind:"recurring",cadence:"monthly",name:"QA independiente",amount:42.01,section:"fijo",category:"QA independiente",startDate:date});
 const pending=structuredClone(model),confirmed=structuredClone(model);
 proposeDrafts(pending,jan.id);proposeDrafts(confirmed,jan.id);
 confirmed.recurringDrafts[0].id+=100; // different device-local numeric identity
 const actual=confirmDraft(confirmed,confirmed.recurringDrafts[0].id);
 for(const status of ["pending","skipped"]){
  const other=structuredClone(pending);if(status==="skipped")skipDraft(other,other.recurringDrafts[0].id);
  for(const [l,r] of [[other,confirmed],[confirmed,other]]){
   const conflicts=[],merged=mergeModels(model,l,r,conflicts);
   const [draft]=merged.recurringDrafts;assert.equal(merged.txns.length,1);
   assert.equal(merged.txns[0].creationId,actual.creationId);
   assert.equal(draft.status,"confirmed");assert.equal(draft.txnId,merged.txns[0].id);
   assert.equal(pendingDraftsForMonth(merged,jan.id).length,0);
   assert.equal(proposeDrafts(merged,jan.id),0);
   assert.equal(normalizeImportModel(merged).recurringDrafts[0].txnId,merged.txns[0].id);
   assert.ok(!conflicts.some(c=>c.lista==="recurringDrafts"&&["status","txnId"].includes(c.ruta?.[0])));
  }
 }
 console.log("PASS independently proposed drafts resolve exact occurrence in both directions");
}

// Bank import can dedupe the independently recorded identical row. The
// confirmed draft follows the surviving exact bank identity.
{
 const {model,jan}=fixture();model.txns=[];model.recurring=[];model.recurringDrafts=[];
 const date=`${jan.year}-${String(jan.month).padStart(2,"0")}-08`;
 model.accounts=[{id:1,name:"QA Banco",kind:"banco",openingBalance:100,sortOrder:1}];
 model.recurring=addRecurring([],{kind:"recurring",cadence:"monthly",name:"QA Banco cargo",amount:42.01,section:"fijo",category:"QA Banco cargo",notes:"QA Banco cargo",startDate:date,accountId:1});
 proposeDrafts(model,jan.id);
 const confirmed=structuredClone(model),imported=structuredClone(model);
 const actual=confirmDraft(confirmed,confirmed.recurringDrafts[0].id);
 const row={fecha:date,centavos:-4201,ref:"b1:123abc:1",texto:"QA Banco cargo"};
 const fail=m=>{throw new Error(m)};
 const {aplicarImportacion}=await import("../src/banco/aplicar.js");
 aplicarImportacion(confirmed,{accountId:1,rows:[{...row,accion:`enlazar:${actual.id}`}]},{today:date,fail});
 aplicarImportacion(imported,{accountId:1,rows:[{...row,accion:"nuevo:fijo:QA Banco cargo"}]},{today:date,fail});
 // Exact financial fields; only generated operation evidence/ID differs.
 imported.txns[0].id=actual.id+100;confirmed.txns[0].paid=1;
 assert.equal(imported.txns[0].bank.ref,confirmed.txns[0].bank.ref);
 for(const [l,r] of [[imported,confirmed],[confirmed,imported]]){
  const merged=mergeModels(model,l,r,[]);
  assert.equal(merged.txns.length,1);
  assert.equal(merged.recurringDrafts[0].status,"confirmed");
  assert.equal(merged.recurringDrafts[0].txnId,merged.txns[0].id);
  assert.equal(merged.txns[0].amount,42.01);
  assert.equal(normalizeImportModel(merged).recurringDrafts[0].txnId,merged.txns[0].id);
  assert.equal(proposeDrafts(merged,jan.id),0);
  // A third device was offline and confirmed the same occurrence without CSV.
  const third=structuredClone(model),thirdTxn=confirmDraft(third,third.recurringDrafts[0].id);
  thirdTxn.paid=1;
  assert.equal(thirdTxn.creationId,actual.creationId);
  // Backups must also preserve the adopted operation identity.
  const reloaded=normalizeImportModel(merged);
  for(const [a,b] of [[reloaded,third],[third,reloaded]]){
   const joined=mergeModels(model,a,b,[]);
   assert.equal(joined.txns.length,1,"third device confirmation must not duplicate exact occurrence");
   assert.equal(joined.txns[0].creationId,actual.creationId);
   assert.equal(joined.txns[0].bank.ref,row.ref);
   assert.equal(joined.recurringDrafts[0].txnId,joined.txns[0].id);
   assert.equal(joined.txns[0].amount,42.01);
   assert.equal(compute(joined,today).accounts.rows.find(a=>a.id===1).balanceToday,57.99);
   assert.equal(proposeDrafts(joined,jan.id),0);
   assert.equal(mergeModels(model,joined,third,[]).txns.length,1,"retry remains idempotent");
  }
 }
 // If the same bank entry already has another non-empty operation identity,
 // neither direction may erase it or silently confirm two independent rules.
 const alternate=structuredClone(imported);alternate.txns[0].creationId="a".repeat(32);
 for(const [l,r] of [[alternate,confirmed],[confirmed,alternate]]){
  const before=JSON.stringify([l,r]);
  assert.throws(()=>mergeModels(model,l,r,[]),e=>e.code==="BANK_IMPORT_CONFLICT"&&e.bankReview?.reason==="recurring");
  assert.equal(JSON.stringify([l,r]),before);
 }
 const other=structuredClone(model);other.recurring=addRecurring(other.recurring,{kind:"recurring",cadence:"monthly",name:"QA Banco cargo",amount:42.01,section:"fijo",category:"QA Banco cargo",notes:"QA Banco cargo",startDate:date,accountId:1});
 proposeDrafts(other,jan.id);
 const second=confirmDraft(other,other.recurringDrafts.at(-1).id);second.paid=1;
 aplicarImportacion(other,{accountId:1,rows:[{...row,accion:`enlazar:${second.id}`}]},{today:date,fail});
 for(const [l,r] of [[other,confirmed],[confirmed,other]]){
  assert.throws(()=>mergeModels(model,l,r,[]),e=>e.code==="BANK_IMPORT_CONFLICT"&&e.bankReview?.reason==="recurring","one bank ref must not confirm two independent occurrences");
 }
 console.log("PASS bank deduplication preserves confirmed recurring links and identity across third offline device; distinct identities block atomically");
}

replaceModel(db, seed);
const restored = compute(loadModel(db), today);
assert.equal(restored.debts.totalPaid, 175);
assert.equal(restored.simulator.freeLabel, "Jul-2029");
fs.rmSync(dbFile, { force: true });
verifySubscriptionSchedule();
await verifySubscriptionBook();
verifySubscriptionBookMerge();
await verifySubscriptionActions();
await verifySubscriptionPlanBridge();
console.log("PASS recurring");
