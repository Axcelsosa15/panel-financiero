import assert from "node:assert/strict";
import {capture,captureSavedView,restore,readViewRecovery,recoverView} from "../src/views.js";
import {ACCOUNT_WIDGET_PREFS_KEY as WIDGET,loadAccountWidgetPrefs,saveAccountWidgetPrefs} from "../src/accountWidgetPrefs.js";
import {CERRADOS_KEY as CLOSED,leerCerrados,guardarCerrados} from "../src/pages/estructuraCuentas.js";
import {presentationKey} from "../src/master/presentationStorage.js";
const storage=()=>({getItem(k){return this[k]??null;},setItem(k,v){this[k]=String(v);},removeItem(k){delete this[k];}});
const s=storage();s.setItem("panel-financiero-model-v1","HOGAR QA");
saveAccountWidgetPrefs("actual",{hidden:["cash-today"]},s);guardarCerrados(["disponible"],s);
const a=captureSavedView(s,"actual");
assert.deepEqual(JSON.parse(a[WIDGET]),{hidden:["cash-today"]});assert.deepEqual(JSON.parse(a[CLOSED]),["disponible"]);
saveAccountWidgetPrefs("actual",{hidden:[]},s);guardarCerrados([],s);
const open=captureSavedView(s,"actual");assert.deepEqual(JSON.parse(open[WIDGET]),{hidden:[]});assert.deepEqual(JSON.parse(open[CLOSED]),[]);
restore(s,a,"actual");assert.deepEqual(loadAccountWidgetPrefs("actual",s),{hidden:["cash-today"]});assert.deepEqual(leerCerrados(s,"actual"),["disponible"]);
restore(s,{},"actual");assert.deepEqual(loadAccountWidgetPrefs("actual",s),{hidden:["cash-today"]});assert.deepEqual(leerCerrados(s,"actual"),["disponible"],"legacy does not silently reset previously absent preference");
const inherited=captureSavedView(s,"patrimonial");assert.deepEqual(JSON.parse(inherited[CLOSED]),["disponible"],"older global group folding stays visible initially");
saveAccountWidgetPrefs("patrimonial",{hidden:["account-activity-details"]},s);guardarCerrados(["tarjetas"],s,"patrimonial");
const p=captureSavedView(s,"patrimonial"),actual=capture(s,"actual");assert.deepEqual(JSON.parse(p[CLOSED]),["tarjetas"]);
restore(s,inherited,"patrimonial");assert.deepEqual(leerCerrados(s,"patrimonial"),["disponible"]);assert.deepEqual(capture(s,"actual"),actual);
restore(s,p,"patrimonial");assert.deepEqual(loadAccountWidgetPrefs("patrimonial",s),{hidden:["account-activity-details"]});assert.deepEqual(leerCerrados(s,"patrimonial"),["tarjetas"]);
restore(s,{},"patrimonial",{resetAccountPresentation:true});assert.deepEqual(loadAccountWidgetPrefs("patrimonial",s),{hidden:[]});assert.deepEqual(leerCerrados(s,"patrimonial"),[],"explicit reset overrides inherited old state");
restore(s,open,"actual");assert.deepEqual(loadAccountWidgetPrefs("actual",s),{hidden:[]});assert.deepEqual(leerCerrados(s,"actual"),[]);
assert.equal(s.getItem("panel-financiero-model-v1"),"HOGAR QA");
const before=capture(s,"patrimonial"),write=s.setItem;
let fail=true;s.setItem=function(k,v){if(k===presentationKey(CLOSED,"patrimonial")&&fail)throw Error("QA blocked");write.call(this,k,v);};
assert.throws(()=>restore(s,p,"patrimonial"));fail=false;
const pending=readViewRecovery(s,"patrimonial");if(pending)recoverView(s,"patrimonial");
assert.deepEqual(capture(s,"patrimonial"),before,"exact preferences rollback");assert.equal(s.getItem("panel-financiero-model-v1"),"HOGAR QA");
// A failed rollback must remove a newly created optional key when the
// original snapshot had none; a pre-upgrade journal must instead preserve
// existing account preferences which it did not know about.
{
 const store=storage(),originalWrite=store.setItem;
 store.setItem("panel-financiero-model-v1","HOGAR QA");
 const target={[WIDGET]:'{"hidden":["cash-today"]}',[CLOSED]:'["disponible"]'};
 let accountWrites=0;store.setItem=function(k,v){if([WIDGET,CLOSED].includes(k)&&++accountWrites>=2)throw Error("quota");originalWrite.call(this,k,v);};
 const oldRemove=store.removeItem;store.removeItem=function(k){if(k===WIDGET)throw Error("quota rollback");oldRemove.call(this,k);};
 assert.throws(()=>restore(store,target,"actual"));
 const pending=readViewRecovery(store,"actual");assert.deepEqual(pending?.data,{});assert.equal(pending?.completeAccountPresentation,true);
 assert.equal(JSON.parse(store.getItem("panel-financiero-view-recovery-v1:actual")).__accountPresentationV2,2);
 store.setItem=originalWrite;store.removeItem=oldRemove;recoverView(store,"actual");assert.deepEqual(capture(store,"actual"),{});
 saveAccountWidgetPrefs("actual",{hidden:["cash-today"]},store);store.setItem("panel-financiero-view-recovery-v1:actual","{}");
 recoverView(store,"actual");assert.deepEqual(loadAccountWidgetPrefs("actual",store),{hidden:["cash-today"]});
 assert.equal(store.getItem("panel-financiero-model-v1"),"HOGAR QA");
}
console.log("PASS saved account presentation, legacy preservation, scope isolation, reset and rollback");
