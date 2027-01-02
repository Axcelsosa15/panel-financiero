/**
 * Versiones guardadas en la nube: la lista se lee en palabras y volver atrás
 * se frena cuando perdería algo.
 */
import assert from "node:assert/strict";
import { changedLabel, describeVersions, restoreBlocker, protectedCloudRestoreError, ProtectedCloudRestoreError } from "../src/sync/versions.js";
import fs from "node:fs";

const rows = describeVersions(
  [{ revision: 12, saved_at: "2026-12-17T18:34:22Z" }, { revision: 13, saved_at: "2026-12-19T01:29:14Z" }],
  [{ revision: 13, device: "móvil", changed_keys: ["accounts", "txns"] }],
  13,
);
assert.deepEqual(rows.map((r) => r.revision), [13, 12], "la más nueva primero");
assert.equal(rows[0].isCurrent, true);
assert.equal(rows[0].changed, "cuentas, movimientos");
assert.equal(rows[0].device, "móvil");
assert.equal(rows[1].changed, "", "sin bitácora no inventa qué cambió");
assert.equal(changedLabel(["txns", "txns", "desconocido"]), "movimientos");
console.log("ok  lista de versiones en palabras");

assert.match(restoreBlocker({ signedIn: false }), /Entra/);
assert.match(restoreBlocker({ signedIn: true, dirty: true }), /no subieron/);
assert.match(restoreBlocker({ signedIn: true, dirty: false, syncState: "offline" }), /internet/);
assert.match(restoreBlocker({ signedIn: true, dirty: false, syncState: "syncing" }), /sincronizando/);
assert.equal(restoreBlocker({ signedIn: true, dirty: false, syncState: "ok" }), null);
console.log("ok  no deja volver atrás con cambios sin subir ni sin internet");

const backend = fs.readFileSync(new URL("../src/sync/backend.js", import.meta.url), "utf8");
assert.match(backend, /panel_revisions[\s\S]*limit\(60\)/, "la lista pide hasta 60 versiones (20 + 30 días)");
const migration = fs.readFileSync(new URL("../supabase/migrations/20261219030000_panel_revisions_daily_retention.sql", import.meta.url), "utf8");
assert.match(migration, /offset 19/);
assert.match(migration, /30 days/);
console.log("ok  retención: 20 recientes + la última de cada día");

for(const [message,reason] of [
 ["panel_subscription_book_update_required","subscription-book"],
 ["panel_plan_evidence_update_required","plan-evidence"]
]){
 const failure=protectedCloudRestoreError({code:"23514",message},4);
 assert.ok(failure instanceof ProtectedCloudRestoreError);
 assert.equal(failure.revision,4);assert.equal(failure.reason,reason);
 assert.doesNotMatch(failure.message,/actualiza|panel_/i);
 for(const unrelated of [{code:"42501",message},{code:"23514",message:message+" extra"},{message}]){
   assert.equal(protectedCloudRestoreError(unrelated,4),null);
 }
 assert.equal(protectedCloudRestoreError({code:"23514",message},0),null);
}
console.log("ok AUD-057 exact protected restore classification, not a generic sync/push error");
