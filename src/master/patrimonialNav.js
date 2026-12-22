import {normalizePrefs,NAV_PREFS_KEY} from "../navPrefs.js";
import {presentationStorage} from "./presentationStorage.js";
export const LEGACY_PATRIMONIAL_NAV_KEY="panel-financiero-powerhouse-nav-prefs";
export const approvedOrder=["/hoy","/cheque","/mes","/detalle","/presupuesto","/deudas","/simulador","/etapas","/proximos","/anual","/panorama","/cuentas","/balance","/mapa-financiero","/equity","/prop-firms","/ajustes","/categorias","/ayuda"];
export function loadProNav(storage){
 const scoped=presentationStorage("patrimonial",storage);
 try{
  const saved=scoped.getItem(NAV_PREFS_KEY);
  if(saved!=null)return normalizePrefs(JSON.parse(saved));
  const legacy=(storage??globalThis.localStorage)?.getItem(LEGACY_PATRIMONIAL_NAV_KEY);
  if(legacy!=null)return saveProNav(JSON.parse(legacy),storage);
 }catch{/* Invalid/unavailable navigation preferences fall back to approved defaults. */}
 // Actual's custom order and hidden links do not hide the new design's navigation.
 return normalizePrefs({order:approvedOrder,hidden:[]});
}
export function saveProNav(raw,storage){
 const next=normalizePrefs(raw);
 try{presentationStorage("patrimonial",storage).setItem(NAV_PREFS_KEY,JSON.stringify(next));}
 catch{/* Current session remains usable even if storage is unavailable. */}
 return next;
}
