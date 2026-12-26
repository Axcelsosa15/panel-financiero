import assert from "node:assert/strict";
import { daysFrom, relativeDay, cushionNeeded, stepDay, dayChange, riskDays } from "../src/liquidezStats.js";

assert.equal(daysFrom("2026-12-17", "2026-12-20"), 3);
assert.equal(daysFrom("2026-12-31", "2027-01-01"), 1, "crosses the year");
assert.equal(daysFrom("", "2026-12-20"), null);
assert.equal(relativeDay("2026-12-17", "2026-12-17"), "hoy");
assert.equal(relativeDay("2026-12-17", "2026-12-18"), "mañana");
assert.equal(relativeDay("2026-12-17", "2026-12-16"), "ayer");
assert.equal(relativeDay("2026-12-17", "2026-12-27"), "en 10 días");
assert.equal(relativeDay("2026-12-17", "2026-12-10"), "hace 7 días");

const timeline = { minimum: -60.5, minimumDate: "2026-12-19", firstAccountDeficit: { date: "2026-12-17", accounts: [{ id: 1, name: "Checking", minimum: -20 }, { id: 2, name: "Otra", minimum: 0 }] } };
assert.deepEqual(cushionNeeded(timeline), { total: 60.5, date: "2026-12-19", accounts: [{ id: 1, name: "Checking", need: 20 }], accountDate: "2026-12-17" });
assert.deepEqual(cushionNeeded({ minimum: 40, minimumDate: "2026-12-18" }), { total: 0, date: null, accounts: [], accountDate: null });

const rows = [{ date: "a", opening: 100, closing: 80.1, minimum: 50, risks: [] }, { date: "b", opening: 80.1, closing: -5, minimum: -10, risks: [] }, { date: "c", opening: -5, closing: 10, minimum: 5, risks: [{ id: 1 }] }];
assert.equal(stepDay(rows, "a", -1), null);
assert.equal(stepDay(rows, "a", 1), "b");
assert.equal(stepDay(rows, "c", -1), "b");
assert.equal(stepDay(rows, "z", 1), null);
assert.equal(dayChange(rows[0]), -19.9);
assert.equal(dayChange(rows[1]), -85.1);
assert.equal(riskDays(rows), 2);
assert.equal(cushionNeeded({minimum:null}).total,null);
assert.equal(dayChange({opening:null,closing:null}),null);
assert.equal(dayChange({opening:0,closing:-0.01}),-0.01);
console.log("PASS liquidez");
