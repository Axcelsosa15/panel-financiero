/** Evidence that two offline devices confirmed the same expected event.
 * Both actual records remain. Only explicit reconciliation can exclude one. */
const id=value=>Number.isSafeInteger(value)&&value>0;
export function planConflictKey(planId,ids){return planId+":"+[...ids].sort((a,b)=>a-b).join("-");}
export function normalizePlanConfirmationConflicts(raw,fail=()=>{}){
 const clean={};
 if(raw==null)return clean;
 if(typeof raw!=="object"||Array.isArray(raw)){fail("Conflictos de confirmación no válidos");return clean;}
 for(const [key,event] of Object.entries(raw)){
  if(!event||!id(event.planId)||!Array.isArray(event.ids)||event.ids.length!==2||!event.ids.every(id)||event.ids[0]===event.ids[1]||key!==planConflictKey(event.planId,event.ids)){
   fail("Conflicto de confirmación no válido");continue;
  }
  clean[key]={planId:event.planId,ids:[...event.ids].sort((a,b)=>a-b)};
 }
 return clean;
}
export function isPlanConfirmationPair(raw,a,b){
 if(!a||!b)return false;
 return Object.values(normalizePlanConfirmationConflicts(raw)).some(e=>e.ids.includes(a.id)&&e.ids.includes(b.id));
}
export function remapPlanConfirmationConflicts(raw,moves,planMoves=new Map()){
 const clean={};
 for(const event of Object.values(normalizePlanConfirmationConflicts(raw))){
  const ids=event.ids.map(v=>moves.get(String(v))??v);
  const planId=planMoves.get(String(event.planId))??event.planId;
  if(ids[0]!==ids[1])clean[planConflictKey(planId,ids)]={planId,ids:ids.sort((a,b)=>a-b)};
 }
 return clean;
}
export function mergePlanConfirmationConflicts(common,local,remote,merged){
 const prior=new Map((common.plans||[]).map(p=>[p.id,p.paidTxnId]));
 const here=new Map((local.plans||[]).map(p=>[p.id,p.paidTxnId]));
 const live=new Set((merged.txns||[]).map(t=>t.id));
 const conflicts=normalizePlanConfirmationConflicts(merged.settings?.planConfirmationConflicts);
 for(const p of remote.plans||[]){
  const other=here.get(p.id),base=prior.get(p.id),incoming=p.paidTxnId;
  // Same plan existed in the shared base; different independent confirmations.
  // Distinct plans created offline with colliding IDs are not one plan.
  if(!prior.has(p.id)||!id(other)||!id(incoming)||other===incoming||other===base||incoming===base||!live.has(other)||!live.has(incoming))continue;
  const ids=[other,incoming].sort((a,b)=>a-b);conflicts[planConflictKey(p.id,ids)]={planId:p.id,ids};
 }
 // Never retain references to a transaction that both sides have deleted.
 for(const [key,event] of Object.entries(conflicts))if(event.ids.some(v=>!live.has(v)))delete conflicts[key];
 if(Object.keys(conflicts).length)merged.settings={...merged.settings,planConfirmationConflicts:conflicts};
 else if(merged.settings?.planConfirmationConflicts){merged.settings={...merged.settings};delete merged.settings.planConfirmationConflicts;}
 return merged;
}
