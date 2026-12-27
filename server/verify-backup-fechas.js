/** Una fecha inválida nunca hace desaparecer el recordatorio de respaldo. */
import assert from "node:assert/strict";
import { DOWNLOAD_KEY, readLastDownload, rememberDownload, backupReminder } from "../src/backupHistory.js";

const data = new Map();
const storage = {
  getItem: (key) => data.get(key) ?? null,
  setItem: (key, value) => data.set(key, value),
  removeItem: (key) => data.delete(key),
};
const now = new Date("2026-03-03T12:00:00.000Z");
const recent = "2026-02-28T12:00:00.000Z";
assert.equal(rememberDownload(new Date(recent), {storage}), true);
assert.equal(readLastDownload({storage}), recent);
assert.equal(backupReminder({lastDownload: recent, now}), null);
const legacy = "2026-02-28T12:00:00Z";
storage.setItem(DOWNLOAD_KEY, legacy);
assert.equal(readLastDownload({storage}), recent);
assert.equal(backupReminder({lastDownload: legacy, now}), null);

for (const impossible of [
  "2026-02-30T12:00:00.000Z",
  "2026-02-29T12:00:00Z",
  "2026-03-01T24:00:00.000Z",
  "2026-03-01",
  "2 march 2026",
  1772366400000,
  null,
  {},
]) {
  storage.setItem(DOWNLOAD_KEY, impossible);
  assert.equal(readLastDownload({storage}), null, JSON.stringify(impossible));
  assert.equal(backupReminder({lastDownload: impossible, now}).never, true, JSON.stringify(impossible));
}
const old = "2026-02-20T12:00:00.000Z";
assert.equal(backupReminder({lastDownload: old, now}).days, 11);
const syncStatus = {state:"ok",pending:false,lastSync:"2026-03-03T10:00:00.000Z"};
assert.equal(backupReminder({lastDownload: old, now,syncStatus}), null);
assert.equal(backupReminder({lastDownload: recent, now:new Date("invalid")}).due, true);
assert.equal(backupReminder({lastDownload:"2026-03-04T12:00:00.000Z",now}).never,true);
assert.equal(backupReminder({hasData:false,lastDownload:"invalid",now}),null);
console.log("PASS respaldo: solo descargas con fecha real y no futura quitan el aviso");
