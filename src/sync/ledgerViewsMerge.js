/** Saved views use an immutable creation identity and an atomic filter.
 * Legacy views have no token; their numeric id remains valid as long as a
 * token-bearing replacement does not claim it. A legacy reader may omit the
 * token of an existing view, so an untagged row at its shared id inherits it.
 */
import { normalizeLedgerViews,reconcileMergedLedgerViews } from "../../server/ledgerViewsSettings.js";

export function mergeSavedLedgerViews(baseRaw,localRaw,remoteRaw,sameValue) {
  const read=raw=>normalizeLedgerViews(raw)||[];
  const base=read(baseRaw),local=read(localRaw),remote=read(remoteRaw);
  const baseIds=new Map(base.map(row=>[row.id,row]));
  const tokenKey=token=>`creation:${token}`;
  const keyOf=row=>row.creationId?tokenKey(row.creationId):baseIds.get(row.id)?.creationId?tokenKey(baseIds.get(row.id).creationId):`legacy:${row.id}`;
  const toMap=list=>{
    const explicit=new Set(list.map(row=>row.creationId).filter(Boolean));
    return new Map(list.map(row=>{
      // If this side already carries the explicit rekeyed view somewhere
      // else, an untagged row at its former id is a separate legacy row.
      const key=!row.creationId&&explicit.has(baseIds.get(row.id)?.creationId)?`legacy:${row.id}`:keyOf(row);
      const token=key.startsWith("creation:")?key.slice(9):null;
      return [key,token?{...row,creationId:token}:row];
    }));
  };
  const b=toMap(base),l=toMap(local),r=toMap(remote);
  // Two independently added legacy rows can share a numeric id but have no
  // operation token. Retain both rather than combining their fields.
  for(const [key,row] of r) {
    if(key.startsWith("legacy:")&&!b.has(key)&&l.has(key)&&!sameValue(l.get(key),row)){
      r.delete(key);r.set(`new-remote:${row.id}`,row);
    }
  }
  const keys=new Set([...l.keys(),...r.keys()]);
  const candidates=[];
  const content=row=>row?{name:row.name,filter:row.filter,creationId:row.creationId}:null;
  for(const key of keys){
    const old=b.get(key),here=l.get(key),there=r.get(key);
    if(!here||!there){
      const remaining=here||there;
      if(old&&sameValue(content(old),content(remaining)))continue; // genuine deletion
      candidates.push({key,row:remaining,notices:[]}); // edited after deletion
      continue;
    }
    const notices=[];
    const choose=(field)=>{
      const prior=old?.[field],a=here[field],z=there[field];
      if(sameValue(a,z)||sameValue(z,prior))return a;
      if(sameValue(a,prior))return z;
      notices.push({ruta:[field],queda:a,descartado:z});
      return a;
    };
    // Never create a third, possibly invalid filter by combining fields of
    // two valid alternatives. Preserve the complete alternative in a notice.
    const row={...here,name:choose("name"),filter:choose("filter")};
    candidates.push({key,row,notices});
  }
  // Reserve every shared id, including a deleted view's id, for its original
  // identity. New replacements never acquire old links; collisions rekey the
  // replacement rather than the still-existing old record.
  const baseKeys=new Map(base.map(row=>[row.id,keyOf(row)]));
  const desired=new Set(candidates.map(c=>c.row.id));
  const used=new Set();
  let next=Math.max(0,...baseKeys.keys(),...desired);
  const free=()=>{
    do {next=next<Number.MAX_SAFE_INTEGER?next+1:1;}
    while(used.has(next)||desired.has(next)||baseKeys.has(next));
    return next;
  };
  for(const c of [...candidates].sort((x,y)=>Number(b.has(y.key))-Number(b.has(x.key)))){
    const id=c.row.id;
    if(used.has(id)||(baseKeys.has(id)&&baseKeys.get(id)!==c.key))c.row={...c.row,id:free()};
    used.add(c.row.id);
  }
  const views=reconcileMergedLedgerViews(candidates.map(c=>c.row));
  const byId=new Map((views||[]).map(view=>[view.id,view]));
  const notices=candidates.flatMap(c=>{
    const final=byId.get(c.row.id);
    return c.notices.map(n=>({
      ...n,lista:"settings.ledgerViews",fila:final.id,nombre:final.name,
      ...(final.creationId?{viewCreationId:final.creationId}:{}),
      ...(n.ruta[0]==="name"?{queda:final.name}:{}),
    }));
  });
  return {views,notices};
}
