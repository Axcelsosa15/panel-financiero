import {PANEL_LAYOUT_PREFIX} from "./panelLayout.js";
import {TABLE_PREFS_PREFIX} from "./tableLayout.js";
import {DASHBOARD_LAYOUT_KEY} from "./dashboardLayout.js";
import {UI_PREFS_KEY} from "./uiPrefs.js";
import {presentationKey,PATRIMONIAL_PRESENTATION_PREFIX} from "./master/presentationStorage.js";

const allowed=k=>k===DASHBOARD_LAYOUT_KEY || k===UI_PREFS_KEY ||
  k.startsWith(PANEL_LAYOUT_PREFIX) || k.startsWith(TABLE_PREFS_PREFIX);
function keysInScope(store,scope){
  const prefix=scope==="patrimonial"?PATRIMONIAL_PRESENTATION_PREFIX:"";
  return Object.keys(store)
    .filter(key=>!prefix||key.startsWith(prefix))
    .map(key=>prefix?key.slice(prefix.length):key)
    .filter(allowed);
}
export function capture(store,scope="actual"){
  return Object.fromEntries(keysInScope(store,scope).map(k=>[k,store.getItem(presentationKey(k,scope))]));
}
export function restore(store,view,scope="actual"){
  const previous=capture(store,scope);
  function replace(data){
    for(const key of keysInScope(store,scope)) store.removeItem(presentationKey(key,scope));
    for(const [key,value] of Object.entries(data)) if(allowed(key)&&typeof value==="string")store.setItem(presentationKey(key,scope),value);
  }
  try {replace(view)} catch(error){replace(previous);throw error}
}
