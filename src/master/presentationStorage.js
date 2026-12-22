import {PATRIMONIAL_PALETTE_ID} from "../colorPalettes.js";
import {loadUiPrefs,normalizeUiPrefs,UI_PREFS_KEY} from "../uiPrefs.js";
// The optional full-panel design owns its own presentation-only preferences.
// The daily mode and Actual continue reading their original keys unchanged.
export const PATRIMONIAL_PRESENTATION_PREFIX = "panel-financiero-patrimonial-prefs-v1:";
export const ACTUAL_SCOPE = "actual";
export const PATRIMONIAL_SCOPE = "patrimonial";

export function presentationKey(key, scope = ACTUAL_SCOPE) {
  return scope === PATRIMONIAL_SCOPE ? PATRIMONIAL_PRESENTATION_PREFIX + key : key;
}

/** Storage facade used only by UI preference readers/writers, never the finance engine. */
export function presentationStorage(scope = ACTUAL_SCOPE, storage) {
  return {
    getItem(key) { return (storage ?? globalThis.localStorage)?.getItem(presentationKey(key, scope)) ?? null; },
    setItem(key, value) { (storage ?? globalThis.localStorage)?.setItem(presentationKey(key, scope), value); },
    removeItem(key) { (storage ?? globalThis.localStorage)?.removeItem(presentationKey(key, scope)); },
  };
}

export function loadPresentationUiPrefs(scope = ACTUAL_SCOPE, storage) {
 const store=presentationStorage(scope,storage);
 if(scope===PATRIMONIAL_SCOPE){
   try{if(store.getItem(UI_PREFS_KEY)==null)return normalizeUiPrefs({paletteId:PATRIMONIAL_PALETTE_ID});}catch{return normalizeUiPrefs({paletteId:PATRIMONIAL_PALETTE_ID});}
 }
 return loadUiPrefs(store);
}
