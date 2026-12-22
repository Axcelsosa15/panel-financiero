import assert from "node:assert/strict";
import {presentationKey,presentationStorage,PATRIMONIAL_PRESENTATION_PREFIX} from "../src/master/presentationStorage.js";
import {loadPanelLayout,savePanelLayout,PANEL_LAYOUT_PREFIX} from "../src/panelLayout.js";
import {loadTableLayout,saveTableLayout,TABLE_PREFS_PREFIX} from "../src/tableLayout.js";
import {loadUiPrefs,saveUiPrefs,UI_PREFS_KEY} from "../src/uiPrefs.js";
import {capture,restore} from "../src/views.js";
const memory={
 getItem(k){return Object.prototype.hasOwnProperty.call(this,k)?this[k]:null;},
 setItem(k,v){this[k]=String(v);},
 removeItem(k){delete this[k];},
};
const actual=presentationStorage("actual",memory),pat=presentationStorage("patrimonial",memory);
const specs=[{id:"a",span:4},{id:"b",span:8}],cols=[{id:"name",width:100,required:true},{id:"day",width:100}];
memory.setItem("panel-financiero-model-v1","HOGAR");memory.setItem("panel-financiero-layout-prefs-v1",'{"full":"patrimonial","daily":"v3"}');
savePanelLayout("panorama",specs,[{id:"b",span:8},{id:"a",span:4}],actual);
saveTableLayout("creditors",cols,[{id:"name",width:140,visible:true},{id:"day",width:100,visible:true}],actual);
saveUiPrefs({workspaceWidth:"focused",density:"compact"},actual);
const original=capture(memory);
assert.deepEqual(capture(memory,"patrimonial"),{},"fresh variant starts independently");
savePanelLayout("panorama",specs,[{id:"a",span:12},{id:"b",span:12}],pat);
saveTableLayout("creditors",cols,[{id:"name",width:180,visible:true},{id:"day",width:100,visible:false}],pat);
saveUiPrefs({workspaceWidth:"fluid",density:"comfortable"},pat);
const changed=capture(memory,"patrimonial");
assert.deepEqual(capture(memory),original,"Patrimonial edits cannot modify Actual");
assert.equal(loadPanelLayout("panorama",specs,actual)[0].id,"b");
assert.equal(loadPanelLayout("panorama",specs,pat)[0].span,12);
assert.equal(loadTableLayout("creditors",cols,actual).find(c=>c.id==="day").visible,true);
assert.equal(loadTableLayout("creditors",cols,pat).find(c=>c.id==="day").visible,false);
assert.equal(loadUiPrefs(actual).workspaceWidth,"focused");
assert.equal(loadUiPrefs(pat).workspaceWidth,"fluid");
restore(memory,{},"patrimonial");
assert.deepEqual(capture(memory,"patrimonial"),{});assert.deepEqual(capture(memory),original);
restore(memory,{...changed,"panel-financiero-model-v1":"bad"},"patrimonial");
assert.deepEqual(capture(memory,"patrimonial"),changed);assert.deepEqual(capture(memory),original);
restore(memory,{});assert.deepEqual(capture(memory),{});assert.deepEqual(capture(memory,"patrimonial"),changed);
assert.equal(memory.getItem("panel-financiero-model-v1"),"HOGAR");
assert.equal(memory.getItem("panel-financiero-layout-prefs-v1"),'{"full":"patrimonial","daily":"v3"}');
assert.equal(presentationKey(UI_PREFS_KEY,"patrimonial"),PATRIMONIAL_PRESENTATION_PREFIX+UI_PREFS_KEY);
console.log("PASS presentation scopes: independent panel, table, UI and saved views; preserves model and layout selection");
