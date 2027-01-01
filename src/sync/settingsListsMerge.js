import { normalizeReglas, textoRegla, MAX_REGLAS } from "../../server/reglasSettings.js";
import { normalizeTopes, MAX_TOPES } from "../../server/topesSettings.js";

const fail=message=>{throw new Error(message);};

/** The exact natural identities used by each settings validator. */
export function settingListKey(kind,row){
  if(!row)return null;
  if(kind==="reglas")return `${row.seccion==="ingreso"?"+":"-"}${textoRegla(row.texto)}`;
  if(kind==="topes")return `${row.seccion}:${String(row.categoria).trim().toLocaleLowerCase("es")}`;
  return null;
}

/** Accept validated, bounded lists only. A legacy row with unknown fields
 * or an unusable amount is not silently erased during a concurrent merge. */
export function readSettingRows(kind,raw){
  if(raw==null)return [];
  if(!Array.isArray(raw))fail("Lista de ajustes por confirmar");
  const fields=kind==="reglas"?["texto","seccion","categoria"]:["categoria","seccion","dia","semana","cuentaId"];
  if(raw.some(row=>!row||typeof row!=="object"||Array.isArray(row)||Object.keys(row).some(k=>!fields.includes(k))))
    fail("Hay campos de ajustes cuya identidad no se puede confirmar");
  if(raw.some(row=>typeof row.categoria!=="string"||!row.categoria.trim()
      || (kind==="reglas" ? typeof row.texto!=="string" : !["fijo","variable"].includes(row.seccion))))
    fail("Hay una categoría o tipo de ajuste sin identidad válida");
  const rows=kind==="reglas"?normalizeReglas(raw,fail):normalizeTopes(raw,fail,{strict:true});
  if((rows?.length||0)!==raw.length)fail("Hay ajustes sin información suficiente");
  return rows||[];
}

function capBoth(base,local,remote,same){
  const merged={},alternate={};let conflict=false;
  for(const key of ["categoria","seccion","dia","semana","cuentaId"]){
    const b=base?.[key]??null,l=local[key]??null,r=remote[key]??null;
    if(same(l,r)||same(r,b))merged[key]=alternate[key]=l;
    else if(same(l,b))merged[key]=alternate[key]=r;
    else{merged[key]=l;alternate[key]=r;conflict=true;}
  }
  return {row:merged,alternate:conflict?alternate:undefined};
}

/** Three way union per key, not per list. Limits merge independent fields;
 * classification rules remain atomic so category and direction never mix. */
export function mergeSettingsList(kind,base,local,remote,same){
  if(same(local,remote)||same(local,base)||same(remote,base))return null; // preserve ordinary one-sided writes exactly
  try{
    const [b,l,r]=[base,local,remote].map(raw=>readSettingRows(kind,raw));
    const index=rows=>new Map(rows.map(row=>[settingListKey(kind,row),row]));
    const [baseBy,leftBy,rightBy]=[b,l,r].map(index);
    const keys=new Set([...leftBy.keys(),...rightBy.keys(),...baseBy.keys()]);
    const rows=[],notices=[];
    for(const key of keys){
      const before=baseBy.get(key)||null,left=leftBy.get(key)||null,right=rightBy.get(key)||null;
      let row,alternate;
      if(same(left,right)||same(right,before))row=left;
      else if(same(left,before))row=right;
      else if(!left||!right){row=left||right;alternate=null;} // retain changed dependent, allow explicit removal
      else if(kind==="topes"){({row,alternate}=capBoth(before,left,right,same));}
      else if(left.seccion===right.seccion&&left.categoria===right.categoria)row=left; // equivalent matching behavior
      else{row=left;alternate=right;}
      // Independent removals of the last day/week/account fields mean the
      // cap no longer carries any setting; represent that as a deleted row.
      const emptyCap=x=>kind==="topes"&&x&&x.dia==null&&x.semana==null&&x.cuentaId==null;
      if(emptyCap(row))row=null;
      if(emptyCap(alternate))alternate=null;
      if(row)rows.push(row);
      if(alternate!==undefined){
        const who=row||alternate||left||right||before;
        notices.push({lista:`settings.${kind}`,fila:null,nombre:kind==="reglas"?who.texto:who.categoria,ruta:[key],queda:row,descartado:alternate});
      }
    }
    if(rows.length>(kind==="reglas"?MAX_REGLAS:MAX_TOPES))fail("La unión supera el límite de filas");
    // A simultaneous field resolution must itself remain a valid list.
    const result=readSettingRows(kind,rows);
    // Validate alternatives independently; their natural key must remain stable.
    for(const notice of notices)if(notice.descartado){
      if(settingListKey(kind,notice.descartado)!==notice.ruta[0])fail("La identidad de un ajuste cambió");
      readSettingRows(kind,[notice.descartado]);
    }
    return {value:result.length?result:null,notices};
  }catch(error){
    throw Object.assign(new Error(`No se pudieron unir ${kind==="reglas"?"las reglas":"los topes"} sin perder información. Se conservaron ambas copias. ${error.message}`),{code:"PANEL_SETTINGS_LIST_MERGE"});
  }
}
