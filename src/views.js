import {PANEL_LAYOUT_PREFIX} from "./panelLayout.js";
import {TABLE_PREFS_PREFIX} from "./tableLayout.js";
import {DASHBOARD_LAYOUT_KEY} from "./dashboardLayout.js";
import {UI_PREFS_KEY} from "./uiPrefs.js";

const allowed=k=>k===DASHBOARD_LAYOUT_KEY || k===UI_PREFS_KEY ||
  k.startsWith(PANEL_LAYOUT_PREFIX) || k.startsWith(TABLE_PREFS_PREFIX);
export function capture(store){
  return Object.fromEntries(Object.keys(store).filter(allowed).map(k=>[k,store.getItem(k)]));
}
export function restore(store,view){
  const previous=capture(store);
  function replace(data){
    for(const key of Object.keys(store).filter(allowed)) store.removeItem(key);
    for(const [key,value] of Object.entries(data)) if(allowed(key)&&typeof value==="string")store.setItem(key,value);
  }
  try {replace(view)} catch(error){replace(previous);throw error}
}
