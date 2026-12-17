import assert from "node:assert/strict";
import {partsFor,revisePart,validatePlan} from "./installments.js";
const base=validatePlan({repeat:true,parts:[{date:"2026-12-10",amount:40},{date:"2026-12-31",amount:60}]},100);
const next=revisePart(base,1,{date:"2027-02-24",note:"Ajuste"},100);
assert.equal(partsFor(next,"2027-02")[1].date,"2027-02-24");
assert.equal(partsFor(next,"2027-03")[1].date,"2027-03-31");
assert.equal(partsFor(base,"2027-02")[1].date,"2027-02-28");
assert.throws(()=>revisePart(base,1,{date:"2027-02-03"},100));
assert.throws(()=>revisePart(base,1,{date:"2027-02-31"},100));
