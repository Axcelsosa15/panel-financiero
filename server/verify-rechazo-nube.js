/**
 * Cuando la nube rechaza un movimiento (supabase/migrations/20261224180000), el
 * mensaje dice cuál es y qué corregir. La regla en sí se prueba en PostgreSQL:
 * supabase/verify_reject_invalid_txns.sql.
 */
import assert from "node:assert/strict";
import fs from "node:fs";

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
const { clientApi } = await import("../src/clientStore.js");
const { syncErrorMessage } = await import("../src/sync/cloud.js");

const estado = await clientApi.state();
await clientApi.createTxn({ monthId: estado.activeMonth.id, week: 1, section: "variable", name: "Farmacia", amount: 8 });
const { id } = clientApi.exportModel().txns.at(-1);
const rechazo = (campo, fila) => syncErrorMessage({ code: "23514", message: `panel_txn_invalid:${campo}:${fila}` });
assert.match(rechazo("amount", id), /«Farmacia».*monto no es válido.*Corrígelo/);
assert.match(rechazo("date", id), /«Farmacia».*fecha no es válida/);
assert.match(rechazo("amount", 987654), /número 987654/);

const sql = fs.readFileSync(new URL("../supabase/migrations/20261224180000_panel_reject_invalid_txns.sql", import.meta.url), "utf8");
assert.ok(sql.includes("'panel_txn_invalid:%:%'"), "la migración y la app usan el mismo código");

const evidenceMessage=syncErrorMessage({code:"23514",message:"panel_plan_evidence_update_required"});
const subscriptionMessage=syncErrorMessage({code:"23514",message:"panel_subscription_book_update_required"});
assert.match(subscriptionMessage,/protegió el historial de Suscripciones.*cambios locales se conservan/);
assert.match(evidenceMessage,/pagos vinculados/);assert.match(evidenceMessage,/Actualiza P. Finance/);assert.match(evidenceMessage,/cambios locales se conservan/);
console.log("verify-rechazo-nube: ok");
process.exit(0);
