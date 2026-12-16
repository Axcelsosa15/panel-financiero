import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { batchSQLite, planBatch } from "./txnBatch.js";
import { clientApi, connectStore, currentRevision } from "../src/clientStore.js";

const db = new DatabaseSync(":memory:");
db.exec(`
  CREATE TABLE txn(id INTEGER PRIMARY KEY, household_id INTEGER, section TEXT, paid INTEGER, transfer_group_id INTEGER);
  INSERT INTO txn VALUES (1,1,'fijo',0,NULL),(2,1,'fijo',0,NULL),(3,2,'fijo',0,NULL),
                         (4,1,'transferencia',0,7),(5,1,'transferencia',0,7),(6,2,'transferencia',0,7);
  CREATE TRIGGER stop_second BEFORE UPDATE ON txn WHEN OLD.id = 2
    BEGIN SELECT RAISE(ABORT,'simulated failure'); END;
`);
const paid = () => db.prepare("SELECT sum(paid) AS total FROM txn").get().total;
assert.throws(()=>batchSQLite(db,1,[1,2],"paid"),/simulated failure/);
assert.equal(paid(),0);
db.exec("DROP TRIGGER stop_second");
assert.throws(()=>batchSQLite(db,1,[1,3],"paid"),/Faltan/);
assert.equal(paid(),0);
assert.throws(()=>batchSQLite(db,1,[1,4],"paid"),/fijos/);
batchSQLite(db,1,[1,2,2],"paid");
assert.equal(paid(),2);
batchSQLite(db,1,[4],"delete");
assert.deepEqual(db.prepare("SELECT id FROM txn ORDER BY id").all().map(t=>t.id),[1,2,3,6]);
db.close();
for (const ids of [[],null,[0],["1"],[1.1]]) assert.throws(()=>planBatch([],ids,"delete"),/válida/);
assert.throws(()=>planBatch([],[1],"unknown"),/válida/);

const writes = [];
let offline = false;
connectStore({async insert(revision, model) {
  if (offline) throw new Error("offline");
  writes.push({revision,model:structuredClone(model)});
}},null);
for (const name of ["A","B"]) await clientApi.createTxn({section:"fijo",week:1,monthId:1,name,amount:10});
await clientApi.batchTxns([1,2],"paid");
assert.equal(writes.length,3);
assert.deepEqual(writes[2].model.txns.map(t=>t.paid),[1,1]);
await assert.rejects(clientApi.batchTxns([1,99],"delete"),/Faltan/);
offline = true;
await assert.rejects(clientApi.batchTxns([1,2],"delete"),/offline/);
assert.equal(currentRevision(),3);
assert.deepEqual(clientApi.exportModel(),writes[2].model);
offline = false;
await clientApi.batchTxns([1,2],"delete");
assert.equal(writes.length,4);
assert.equal(writes[3].model.txns.length,0);
console.log("ok  SQLite rollback, household isolation, transfer pairs and single-revision cloud batches");
