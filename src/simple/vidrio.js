/**
 * Vidrio flotante: capa visual opcional sobre todas las apariencias (modo
 * diario y panel completo). Es independiente de la versión del diseño: solo marca <html data-vidrio="on"> y
 * vidrio.css hace el resto. Preferencia de este dispositivo; nunca toca el hogar.
 */
export const VIDRIO_KEY = "panel-financiero-vidrio";

function leerVidrio(storage) {
  try {
    const store=storage ?? globalThis.localStorage;
    if(!store)return {activo:false,conocido:false};
    const value=store.getItem(VIDRIO_KEY);
    return {activo:value==="on",conocido:value==null||value==="on"||value==="off"};
  }catch{return {activo:false,conocido:false};}
}
export function vidrioActivo(storage) {
  return leerVidrio(storage).activo;
}

export function aplicarVidrio(activo, root = globalThis.document?.documentElement) {
  if (!root) return;
  if (activo) root.dataset.vidrio = "on";
  else delete root.dataset.vidrio;
}

/** The HTML state is the current session, not necessarily the stored choice. */
export function estadoVidrio(storage, root=globalThis.document?.documentElement) {
  const saved=leerVidrio(storage);
  const activo=root?root.dataset.vidrio==="on":saved.activo;
  return {activo,guardado:saved.conocido&&saved.activo===activo};
}

/** Only adopt another document's confirmed choice; don't reset a temporary
 * session just because reading storage is unavailable. */
export function sincronizarVidrio(storage,root=globalThis.document?.documentElement){
  const saved=leerVidrio(storage);
  if(saved.conocido)aplicarVidrio(saved.activo,root);
}

export function guardarVidrio(activo, storage, root = globalThis.document?.documentElement) {
  aplicarVidrio(activo, root);
  try {
    const store=storage??globalThis.localStorage,value=activo?"on":"off";
    if(!store)return false;
    store.setItem(VIDRIO_KEY,value);
    return store.getItem(VIDRIO_KEY)===value;
  }catch{return false;/* Sin almacenamiento: dura solo esta visita. */}
}
