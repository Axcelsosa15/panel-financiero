import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { applyDuplicateReview, invalidateDeletedReviews, pairKey } from "./reconciliationReviews.js";
import { normalizeImportModel } from "./importModel.js";
import { openDb, loadModel, replaceModel } from "./db.js";
import { clientApi, setPersistListener } from "../src/clientStore.js";
import { compute } from "./finance.js";
import { reconciliationFindings } from "../src/reconciliation.js";
import { mergeModels } from "../src/sync/merge.js";

const row = (id, patch={}) => ({ id, monthId: 1, week: 2, section: "variable", name: "Demo",
  date: "2026-12-10", amount: 25, accountId: 1, sortOrder: id, ...patch });
const base = normalizeImportModel({
  household: { id: 1, name: "Test only" }, settings: {},
  months: [{ id: 1, label: "Dic-2026", year: 2026, month: 12, kind: "plan", sortOrder: 1 }],
  accounts: [{ id: 1, name: "Demo", kind: "banco", openingBalance: 100, sortOrder: 1 }],
  txns: [row(1), row(2), row(3)]
});
const today = new Date(2026,11,17);
const findings = m => reconciliationFindings(compute(m,today));
const fail = message => { throw Error(message); };
const request = (m, action, a=1,b=2) => ({ action, ids:[a,b], key:pairKey(m.txns.find(t=>t.id===a),m.txns.find(t=>t.id===b)) });
const mark = (m, action, a,b) => applyDuplicateReview(m, request(m,action,a,b), fail);
const model = structuredClone(base);
const statePrior = compute(model,today);
assert.equal(findings(model).duplicatePairs.length, 3);
mark(model,"distinct");
assert.equal(findings(model).duplicatePairs.length, 2);
assert.equal(findings(model).reviewedPairs.length, 1);
assert.deepEqual(compute(model,today).dashboard, statePrior.dashboard);
assert.deepEqual(compute(model,today).accounts, statePrior.accounts);
assert.deepEqual(model.txns,base.txns);
mark(model,"distinct",2,1); // mirrored duplicate request is idempotent
assert.equal(Object.keys(model.settings.reconciliationReviews).length,1);
const backup = normalizeImportModel(JSON.parse(JSON.stringify(model)));
assert.deepEqual(backup.settings.reconciliationReviews,model.settings.reconciliationReviews);
assert.equal(findings(backup).reviewedPairs.length,1);
const expired = request(model,"reopen");
model.txns[0].notes = "Edited later";
assert.equal(findings(model).duplicatePairs.length,3);
assert.throws(()=>applyDuplicateReview(model,expired,fail),/cambió/);
model.txns[0].notes = base.txns[0].notes;
mark(model,"reopen");
assert.equal(findings(model).duplicatePairs.length,3);
assert.equal(Object.keys(model.settings.reconciliationReviews).length,2);
mark(model,"distinct");
invalidateDeletedReviews(model,[1]);
model.txns[0] = { ...base.txns[0] }; // exact recreation reusing the ID
assert.equal(findings(model).duplicatePairs.length,3);
assert.throws(()=>normalizeImportModel({...base,settings:{...base.settings,reconciliationReviews:{bad:{}}}}),/Evento/);

// Independent offline decisions survive a three-way merge.
const left=structuredClone(base), right=structuredClone(base);
mark(left,"distinct",1,2); mark(right,"distinct",2,3);
const merged=mergeModels(base,left,right);
assert.equal(findings(merged).reviewedPairs.length,2);
const local=structuredClone(merged), remote=structuredClone(merged);
mark(local,"reopen",1,2); mark(remote,"distinct",1,3);
const concurrent=mergeModels(merged,local,remote);
assert.equal(findings(concurrent).reviewedPairs.length,2);
assert.deepEqual(findings(concurrent).duplicatePairs.map(p=>p.map(t=>t.id)),[[1,2]]);

// Browser storage: the real client mutation and fresh read, without any real data.
const mem = new Map();
globalThis.localStorage = { getItem:k=>mem.get(k)??null, setItem:(k,v)=>mem.set(k,String(v)), removeItem:k=>mem.delete(k) };
let saves=0;
setPersistListener(()=>saves++);
await clientApi.importModel(base,{replace:true});
const clientModelBefore=clientApi.exportModel();
const clientMarked = await clientApi.reviewDuplicate(request(clientModelBefore,"distinct"));
assert.equal(reconciliationFindings(clientMarked).reviewedPairs.length,1);
assert.equal(findings(clientApi.exportModel()).reviewedPairs.length,1);
assert.equal(saves,2);
const current=clientApi.exportModel();
await clientApi.reviewDuplicate(request(current,"reopen"));
assert.equal(findings(clientApi.exportModel()).duplicatePairs.length,3);
setPersistListener(null);
delete globalThis.localStorage;

// SQLite round-trip through the existing backup/restore path.
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"panel-reviews-"));
const file=path.join(dir,"test.db");
try {
  let db=openDb(file);
  try { replaceModel(db,backup); } finally { db.close(); }
  db=openDb(file);
  try {
    const restored=loadModel(db);
    assert.deepEqual(restored.settings.reconciliationReviews,backup.settings.reconciliationReviews);
    assert.equal(findings(restored).reviewedPairs.length,1);
    mark(restored,"reopen");
    replaceModel(db,restored);
    assert.equal(findings(loadModel(db)).duplicatePairs.length,3);
  } finally { db.close(); }
} finally { fs.rmSync(dir,{recursive:true,force:true}); }
// An old "distinct" review must not hide a possible duplicate when the
// numerical identity becomes ambiguous only through a retained alias.
{
 const m=structuredClone(base);mark(m,"distinct",1,2);
 m.txns.push(row("01",{name:"Independiente QA",amount:.01}));
 const before=JSON.stringify(m),review=findings(m);
 assert.equal(review.reviewedPairs.length,0,"stale identity cannot keep the pair hidden");
 assert.equal(review.duplicatePairs.length,3);
 assert.equal(JSON.stringify(m),before);
 const aliasAccount=structuredClone(base);aliasAccount.accounts.push({...aliasAccount.accounts[0],id:"01",name:"Cuenta alias"});
 const f=findings(aliasAccount);
 assert.equal(f.withoutAccount.length,3,"canonical account is not trustworthy while its numeric alias exists");
}
console.log("PASS persistent reconciliation: unchanged balances, stale review guard, reversal, deletion, concurrent sync, import and SQLite restart");
