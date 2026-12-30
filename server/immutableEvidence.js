/** Merge append-only evidence without synthesizing a record from partial
 * fields. Absence is compatibility, not a revocation; tombstones are sticky.
 * Reference IDs may be reassigned by the existing numeric-ID rekey pass. */
export function mergeEvidenceRow(base, local, remote, sameValue, {refs=[], flags=[], nested=[]}={}) {
  const versions=[base,local,remote].filter(Boolean);
  if(!versions.length)return null;
  const stripped=row=>Object.fromEntries(Object.entries(row).filter(([key])=>!refs.includes(key)&&!flags.includes(key)&&!nested.includes(key)));
  if(versions.some(row=>!sameValue(stripped(row),stripped(versions[0]))))throw Error("Identidad de evidencia con datos distintos entre dispositivos; revisa antes de sincronizar.");
  const result={...stripped(versions[0])};
  for(const key of refs){
    const b=base?.[key],l=local?.[key],r=remote?.[key];
    let value;
    if(!local)value=remote&&Object.hasOwn(remote,key)?r:b;
    else if(!remote)value=local&&Object.hasOwn(local,key)?l:b;
    else if(sameValue(l,r))value=l;
    else if(base&&sameValue(l,b))value=r;
    else if(base&&sameValue(r,b))value=l;
    else throw Error("Referencia de evidencia en conflicto; revisa antes de sincronizar.");
    if(value!==undefined)result[key]=value;
  }
  for(const key of flags){
    if(versions.some(row=>row[key]===true))result[key]=true;
    else if(versions.some(row=>row[key]===false))result[key]=false;
  }
  return result;
}
export function mergeEvidenceMap(base,local,remote,mergeRow){
  const b=base||{},l=local||{},r=remote||{};
  return Object.fromEntries([...new Set([...Object.keys(b),...Object.keys(l),...Object.keys(r)])].map(id=>[id,mergeRow(b[id],l[id],r[id])]));
}
