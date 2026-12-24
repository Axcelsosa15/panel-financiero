import assert from "node:assert/strict";
import {
  ACCOUNT_WIDGETS, ACCOUNT_WIDGET_PREFS_KEY, normalizeAccountWidgetPrefs,
  isAccountWidgetEnabled, toggleAccountWidget, loadAccountWidgetPrefs, saveAccountWidgetPrefs,
} from "../src/accountWidgetPrefs.js";
import { presentationKey } from "../src/master/presentationStorage.js";
const memory = new Map();
const storage = { getItem: key => memory.get(key) ?? null, setItem: (key,value) => memory.set(key,value) };
const defaults = { hidden: [] };
assert.deepEqual(loadAccountWidgetPrefs("actual",storage),defaults);
assert.deepEqual(loadAccountWidgetPrefs("patrimonial",storage),defaults);
assert.equal(memory.size,0,"read is never a write");
assert.equal(ACCOUNT_WIDGETS.length,5);
assert.deepEqual(normalizeAccountWidgetPrefs({hidden:["distribution","distribution","metrics","unknown","activity-week"]}),{hidden:["distribution","activity-week"]});
for (const raw of [null,5,"bad",{}, {hidden:"distribution"}]) assert.deepEqual(normalizeAccountWidgetPrefs(raw),defaults);
const hidden = ACCOUNT_WIDGETS.reduce((p,widget)=>toggleAccountWidget(p,widget.id),defaults);
assert.equal(hidden.hidden.length,5);
for(const mandatory of ["metrics","accounts","transfer","history"]) {
  assert.equal(isAccountWidgetEnabled(hidden,mandatory),true);
  assert.deepEqual(toggleAccountWidget(hidden,mandatory),hidden);
}
const actual = toggleAccountWidget(defaults,"distribution");
const patrimonial = toggleAccountWidget(defaults,"account-quality");
const layoutKey = "panel-financiero-panel-layout-v2:cuentas";
memory.set(layoutKey,"existing layout");
memory.set(presentationKey(layoutKey,"patrimonial"),"existing patrimonial layout");
assert.equal(saveAccountWidgetPrefs("actual",actual,storage),true);
assert.equal(saveAccountWidgetPrefs("patrimonial",patrimonial,storage),true);
assert.deepEqual(loadAccountWidgetPrefs("actual",storage),actual);
assert.deepEqual(loadAccountWidgetPrefs("patrimonial",storage),patrimonial);
assert.equal(memory.get(layoutKey),"existing layout");
assert.equal(memory.get(presentationKey(layoutKey,"patrimonial")),"existing patrimonial layout");
assert.deepEqual(toggleAccountWidget(actual,"distribution"),defaults);
saveAccountWidgetPrefs("actual",defaults,storage);
assert.deepEqual(loadAccountWidgetPrefs("actual",storage),defaults);
assert.deepEqual(loadAccountWidgetPrefs("patrimonial",storage),patrimonial);
memory.set(ACCOUNT_WIDGET_PREFS_KEY,"invalid-json");
assert.deepEqual(loadAccountWidgetPrefs("actual",storage),defaults);
const broken = { getItem(){throw Error("unavailable");},setItem(){throw Error("quota");} };
assert.deepEqual(loadAccountWidgetPrefs("actual",broken),defaults);
assert.equal(saveAccountWidgetPrefs("actual",hidden,broken),false);
assert.equal(memory.size,4,"only dedicated preference keys were written");
console.log("PASS account widget preferences: defaults, validation, independent scopes, mandatory panels, reset, storage failure, existing layouts intact");
