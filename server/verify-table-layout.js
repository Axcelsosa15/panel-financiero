import assert from "node:assert/strict";
import { TABLE_PREFS_PREFIX, normalizeTableLayout, loadTableLayout, saveTableLayout, moveTableColumn, updateTableColumn, MIN_COLUMN_WIDTH, MAX_COLUMN_WIDTH } from "../src/tableLayout.js";
const columns = [
  { id: "name", width: 180, pin: "start", required: true },
  { id: "amount", width: 130 },
  { id: "apr", width: 110 },
  { id: "actions", width: 100, pin: "end", required: true },
];
const ids = p => p.map(row => row.id);
const defaults = normalizeTableLayout(columns, null);
assert.deepEqual(ids(defaults), ["name", "amount", "apr", "actions"]);
assert.ok(defaults.every(row => row.visible));
const repaired = normalizeTableLayout(columns, [
  { id: "actions", width: 1, visible: false }, { id: "apr", width: 9999, visible: false },
  { id: "apr", width: 125 }, { id: "deleted" }, { id: "name", width: "bad", visible: false },
]);
assert.deepEqual(ids(repaired), ["name", "apr", "amount", "actions"]);
assert.equal(repaired[0].width, 180);
assert.equal(repaired[0].visible, true);
assert.equal(repaired[1].width, MAX_COLUMN_WIDTH);
assert.equal(repaired[1].visible, false);
assert.equal(repaired[3].width, MIN_COLUMN_WIDTH);
assert.equal(repaired[3].visible, true);
const moved = moveTableColumn(columns, defaults, "amount", "apr");
assert.deepEqual(ids(moved), ["name", "apr", "amount", "actions"]);
assert.deepEqual(moveTableColumn(columns, defaults, "name", "apr"), defaults);
assert.deepEqual(moveTableColumn(columns, defaults, "amount", "actions"), defaults);
assert.deepEqual(moveTableColumn(columns, defaults, "unknown", "apr"), defaults);
const patched = updateTableColumn(columns, moved, "apr", { visible: false, width: 201 });
assert.equal(patched[1].visible, false);
assert.equal(patched[1].width, 201);
assert.equal(defaults[2].visible, true);
const data = new Map([["panel-financiero-model-v1", "financial data"]]);
const storage = { getItem: key => data.get(key), setItem: (key,value) => data.set(key,value) };
saveTableLayout("creditors", columns, patched, storage);
assert.deepEqual(loadTableLayout("creditors", columns, storage), patched);
assert.deepEqual(loadTableLayout("weeks", columns, storage), defaults);
assert.equal(data.get("panel-financiero-model-v1"), "financial data");
data.set(TABLE_PREFS_PREFIX + "creditors", "bad json");
assert.deepEqual(loadTableLayout("creditors", columns, storage), defaults);
const blocked = { getItem(){ throw Error("blocked"); }, setItem(){ throw Error("blocked"); } };
assert.deepEqual(loadTableLayout("creditors", columns, blocked), defaults);
assert.deepEqual(saveTableLayout("creditors", columns, patched, blocked), patched);
console.log("PASS table layout: normalization, boundaries, pinned columns, movement, visibility, isolation, storage failure");
