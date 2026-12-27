import assert from "node:assert/strict";
import {presentationKey,presentationStorage,PATRIMONIAL_PRESENTATION_PREFIX} from "../src/master/presentationStorage.js";
import {loadPanelLayout,savePanelLayout,PANEL_LAYOUT_PREFIX} from "../src/panelLayout.js";
import {loadTableLayout,saveTableLayout,TABLE_PREFS_PREFIX} from "../src/tableLayout.js";
import {loadUiPrefs,saveUiPrefs,UI_PREFS_KEY} from "../src/uiPrefs.js";
import {capture,restore,readViewRecovery,recoverView,discardViewRecovery} from "../src/views.js";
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
// LocalStorage can reject every write (private mode/quota), or fail after
// one key was changed. Previously restore erased all current preferences
// first, and its rollback erased them again before failing a second time.
const safeKey=UI_PREFS_KEY,panelKey=PANEL_LAYOUT_PREFIX+"qa";
function faultStore(){
 const store={...memory};
 store.setItem(safeKey,"old-ui");store.setItem(panelKey,"old-panel");
 store.setItem(presentationKey(safeKey,"patrimonial"),"other-scope");
 return store;
}
{
 const store=faultStore(),before=capture(store),other=capture(store,"patrimonial");
 store.setItem=()=>{throw Error("quota");};
 assert.throws(()=>restore(store,{[safeKey]:"new-ui"}));
 assert.deepEqual(capture(store),before,"blocked journal cannot erase current preferences");
 assert.deepEqual(capture(store,"patrimonial"),other);
 assert.equal(readViewRecovery(store),null);
}
{
 const store=faultStore(),before=capture(store),other=capture(store,"patrimonial"),write=store.setItem;
 let writes=0;
 store.setItem=function(k,v){if((k===safeKey||k===panelKey)&&++writes>=2)throw Error("mid-apply fault");write.call(this,k,v);};
 assert.throws(()=>restore(store,{[safeKey]:"new-ui",[panelKey]:"new-panel"}));
 assert.notDeepEqual(capture(store),before,"fixture actually forces partial replacement");
 assert.deepEqual(readViewRecovery(store)?.data,before,"durable recovery survives failed rollback");
 assert.throws(()=>restore(store,{}),/anterior pendiente/);
 assert.deepEqual(capture(store,"patrimonial"),other);
 store.setItem=write;
 recoverView(store);assert.deepEqual(capture(store),before);assert.equal(readViewRecovery(store),null);
 assert.deepEqual(capture(store,"patrimonial"),other);
}
{
 const store=faultStore(),before=capture(store),write=store.setItem;
 store.setItem=function(k,v){if(k===safeKey)return;write.call(this,k,v);};
 assert.throws(()=>restore(store,{[safeKey]:"silent-new-value"}));
 assert.deepEqual(capture(store),before,"unconfirmed write is not a successful apply");
 assert.equal(readViewRecovery(store),null);
 assert.throws(()=>restore(store,null),/no válida/);
 assert.deepEqual(capture(store),before,"invalid view never mutates current preferences");
}
// A realistic byte budget: shrinking UI frees room for a new key,
// then a later write fails. Restoring the old UI must free that key first.
for(const scope of ["actual","patrimonial"]){
 const store=faultStore(),scoped=k=>presentationKey(k,scope),ui=scoped(safeKey);
 store.setItem(ui,"x".repeat(600));
 const before=capture(store,scope),other=capture(store,scope==="actual"?"patrimonial":"actual");
 const journal="panel-financiero-view-recovery-v1:"+scope;
 const fresh=PANEL_LAYOUT_PREFIX+"new-quota",tooBig=TABLE_PREFS_PREFIX+"quota-fail";
 const size=()=>Object.keys(store).filter(k=>typeof store[k]==="string").reduce((total,k)=>total+k.length+store[k].length,0);
 const limit=size()+journal.length+JSON.stringify(before).length+20;
 const write=store.setItem;
 store.setItem=function(k,v){
   const existing=this.getItem(k),next=size()+(existing===null?k.length: -existing.length)+String(v).length;
   if(next>limit)throw Error("quota");
   write.call(this,k,v);
 };
 assert.throws(()=>restore(store,{[safeKey]:"small",[fresh]:"y".repeat(400),[tooBig]:"z".repeat(900)},scope),/quota/);
 assert.deepEqual(capture(store,scope),before,"rollback restores complete snapshot at unchanged quota");
 assert.equal(readViewRecovery(store,scope),null);
 assert.deepEqual(capture(store,scope==="actual"?"patrimonial":"actual"),other);
}
console.log("PASS presentation scopes: independent panel, table, UI and saved views; preserves model and layout selection");
