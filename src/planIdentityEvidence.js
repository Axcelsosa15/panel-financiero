/** Pending and full plan views describe the same underlying records. Count
 * possible identity conflicts within each view, and different raw identities
 * across views, without counting the same plan twice. Never re-key a plan. */
import { duplicateCreationIdentity, transferIdentityKey } from "./transferEvidence.js";
const creationKey=row=>typeof row?.creationId==="string"&&/^[a-f0-9]{32}$/i.test(row.creationId)?row.creationId.toLowerCase():null;
const rawKey=id=>typeof id+":"+String(id);

export function planIdentityEvidence(state) {
  const full=Array.isArray(state?.plans?.rows)?state.plans.rows:[];
  const pending=Array.isArray(state?.plans?.pending)?state.plans.pending:[];
  const maxCount=new Map(),rawById=new Map(),rawByCreation=new Map();
  for(const view of [full,pending]){
    const counts=new Map();
    for(const row of view){
      if(!row)continue;
      const key=transferIdentityKey(row.id),raw=rawKey(row.id),created=creationKey(row);
      if(key!=null){
        counts.set(key,(counts.get(key)||0)+1);
        if(!rawById.has(key))rawById.set(key,new Set());
        rawById.get(key).add(raw);
      }
      if(created!=null){
        if(!rawByCreation.has(created))rawByCreation.set(created,new Set());
        rawByCreation.get(created).add(raw);
      }
    }
    for(const [key,count] of counts)maxCount.set(key,Math.max(count,maxCount.get(key)||0));
  }
  const repeatFull=duplicateCreationIdentity(full),repeatPending=duplicateCreationIdentity(pending);
  return row=>!Number.isSafeInteger(row?.id)||row.id<=0||maxCount.get(transferIdentityKey(row.id))!==1||
    (rawById.get(transferIdentityKey(row.id))?.size||0)>1||
    (rawByCreation.get(creationKey(row))?.size||0)>1||repeatFull(row)||repeatPending(row)||row.paid_txn_id!=null;
}
