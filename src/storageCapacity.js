/** Approximate local UTF-16 use and JSONB wire size. No storage writes. */
export const LOCAL_ESTIMATE_BYTES = 5 * 1024 * 1024;
export const CLOUD_LIMIT_BYTES = 4000000;
export const PANEL_MODEL_KEY = "panel-financiero-model-v1";

function selectedStorage(storage) {
  try { return storage === undefined ? globalThis.localStorage ?? null : storage; }
  catch { return null; }
}

/** JSONB renders commas and colons outside strings with one following space.
 * The exact server is the authority (numeric normalization, UTF-8, etc.).
 * Separately report compact UTF-8 bytes as a conservative preflight bound. */
export function cloudModelSize(text) {
  if (typeof text !== "string") return null;
  let encoded;
  try { encoded=new TextEncoder().encode(text).byteLength; } catch { return null; }
  let separators=0,inString=false,escaped=false;
  for(const char of text) {
    if(inString){
      if(escaped)escaped=false;
      else if(char==="\\")escaped=true;
      else if(char==='"')inString=false;
    }else if(char==='"')inString=true;
    else if(char===","||char===":")separators++;
  }
  return {bytes:encoded,estimatedJsonbBytes:encoded+separators,limit:CLOUD_LIMIT_BYTES,
    definitelyOversized:encoded>CLOUD_LIMIT_BYTES,nearLimit:encoded+separators>=CLOUD_LIMIT_BYTES*.8};
}

/** Only lengths of this app's keys are measured. Do not retain values or
 * include other origins/prefixes. Browsers have different quota accounting;
 * five MiB is a familiar approximation, never actual free capacity. */
export function panelStorageCapacity(storage) {
  const store=selectedStorage(storage);
  if(!store)return null;
  try{
    let bytes=0;const keys=new Set();
    for(let i=0;i<store.length;i++){
      const key=store.key(i);
      if(typeof key!=="string"||!key.startsWith("panel-financiero")||keys.has(key))continue;
      keys.add(key);
      const value=store.getItem(key);
      if(typeof value==="string")bytes+=2*(key.length+value.length);
    }
    const model=store.getItem(PANEL_MODEL_KEY);
    return {bytes,estimatedLimit:LOCAL_ESTIMATE_BYTES,nearLimit:bytes>=LOCAL_ESTIMATE_BYTES*.7,
      cloud:typeof model==="string"?cloudModelSize(model):null};
  }catch{return null;}
}
