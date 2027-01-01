/** One reconciliation index for review and account/health summaries.
 * Every candidate remains reviewable; only the visible page is materialized.
 * Candidate matches are hints, never authorization to modify a transaction. */
import { isTransfer, hasAmount, baseKey, eligible, hasKnownAccount, pairKey, activeReviewIndex, bankDistinct, bankManualPairs } from "../server/reconciliationReviews.js";
import { batchIdentityIndex } from "./batch.js";
import { accountEffect } from "../server/financeBalances.js";
import { money } from "./format.js";

const combinations = n => n * (n - 1) / 2;
const pairId = (a,b) => a.id < b.id ? a.id+":"+b.id : b.id+":"+a.id;
const preceding = (i,n) => i * (2*n-i-1)/2;
function withinAt(list,rank) {
  const n=list.length;
  let lo=0,hi=n-1;
  while(lo+1<hi){const mid=Math.floor((lo+hi)/2);if(preceding(mid,n)<=rank)lo=mid;else hi=mid;}
  return [list[lo],list[lo+1+rank-preceding(lo,n)]];
}


// Bank CSV provides a stable source ref. Two imported operations with distinct
// refs in the same actual account are not duplicate candidates, even when the
// visible date/concept/amount match. Retain the indexed order of all other pairs
// without enumerating the potentially quadratic set of imported transactions.
function lowerBound(list,value){
  let lo=0,hi=list.length;
  while(lo<hi){const mid=Math.floor((lo+hi)/2);if(list[mid]<value)lo=mid+1;else hi=mid;}
  return lo;
}
function withinIndex(list){
  const n=list.length;
  if(!list.some(t=>t.bank)) return {
    count:combinations(n),at:rank=>withinAt(list,rank),
    rankOf:(i,j)=>preceding(i,n)+j-i-1,degree:()=>n-1,
  };
  const banks=new Map(),membership=new Array(n);
  for(let i=0;i<n;i++){
    const t=list[i];if(!t.bank)continue;
    if(!banks.has(t.accountId))banks.set(t.accountId,{all:[],refs:new Map()});
    const group=banks.get(t.accountId);
    if(!group.refs.has(t.bank.ref))group.refs.set(t.bank.ref,[]);
    const same=group.refs.get(t.bank.ref);group.all.push(i);same.push(i);
    membership[i]={all:group.all,same};
  }
  const allowed=(i,end)=>{
    const bank=membership[i],start=i+1;
    if(!bank)return end-start;
    return end-start-(lowerBound(bank.all,end)-lowerBound(bank.all,start))
      +(lowerBound(bank.same,end)-lowerBound(bank.same,start));
  };
  const prefix=[0];
  for(let i=0;i<n;i++)prefix.push(prefix[i]+allowed(i,n));
  return {
    count:prefix[n],
    at(rank){
      let lo=0,hi=n;
      while(lo+1<hi){const mid=Math.floor((lo+hi)/2);if(prefix[mid]<=rank)lo=mid;else hi=mid;}
      const i=lo,relative=rank-prefix[i];lo=i+1;hi=n-1;
      while(lo<hi){const mid=Math.floor((lo+hi)/2);if(allowed(i,mid+1)>relative)hi=mid;else lo=mid+1;}
      return [list[i],list[lo]];
    },
    rankOf(i,j){return prefix[i]+allowed(i,j);},
    degree(i){const bank=membership[i];return bank?n-1-bank.all.length+bank.same.length:n-1;},
  };
}

export function reconciliationIndex(state) {
  const accountRows=state.accounts?.rows||[];
  const accounts=new Map([...batchIdentityIndex(accountRows)].filter(([,row])=>row!=null));
  const rows=(state.ledger||[]).flatMap(m=>(m.transactions||[]).map(t=>({...t,monthId:m.month.id,monthLabel:m.month.label,monthYear:m.month.year,monthNum:m.month.month})));
  // Retained ambiguous rows remain visible candidates; they cannot validate
  // a previous review or a plan-confirmation pair by winning a last-ID map.
  const byId=batchIdentityIndex(rows);
  const hasAccount=t=>hasKnownAccount(t,accounts);
  const withoutAccount=rows.filter(t=>!isTransfer(t)&&hasAmount(t)&&!hasAccount(t));
  const withoutDate=rows.filter(t=>hasAmount(t)&&!t.date);
  const buckets=new Map(),location=new Map(),degree=new Map();
  for(const t of rows){
    if(!eligible(t))continue;
    const key=baseKey(t),account=hasAccount(t)?t.accountId:null;
    if(!buckets.has(key))buckets.set(key,new Map());
    const bucket=buckets.get(key);
    if(!bucket.has(account))bucket.set(account,[]);
    const list=bucket.get(account);
    location.set(t.id,{key,account,list,index:list.length,within:null,cross:null});
    list.push(t);
  }
  const blocks=[],extras=new Map(),planConflictKeys=new Set();
  let total=0;
  function addBlock(count,at){
    const block={count,at,start:total,reviewed:[]};total+=count;blocks.push(block);return block;
  }
  function inc(t,n){if(n)degree.set(t.id,(degree.get(t.id)||0)+n);}
  for(const bucket of buckets.values()){
    const unassigned=bucket.get(null)||[];
    let knownCount=0;
    for(const [acc,list] of bucket){
      const n=list.length;
      if(n>1){
        const index=withinIndex(list);
        if(index.count){
          const block=addBlock(index.count,index.at);
          block.rankOf=index.rankOf;
          for(let i=0;i<n;i++){const t=list[i];location.get(t.id).within=block;inc(t,index.degree(i));}
        }
      }
      if(acc!=null)knownCount+=n;
    }
    for(const [acc,list] of bucket){
      if(acc==null||!unassigned.length)continue;
      const block=addBlock(list.length*unassigned.length,rank=>[list[Math.floor(rank/unassigned.length)],unassigned[rank%unassigned.length]]);
      for(const t of list){location.get(t.id).cross=block;inc(t,unassigned.length);}
    }
    for(const t of unassigned)inc(t,knownCount);
  }
  function findNormal(a,b){
    const x=location.get(a.id),y=location.get(b.id);
    if(!x||!y||x.key!==y.key||a.id===b.id||bankDistinct(a,b))return null;
    if(x.account===y.account&&x.within){
      const i=Math.min(x.index,y.index),j=Math.max(x.index,y.index);
      return {block:x.within,rank:x.within.rankOf(i,j)};
    }
    const known=x.account==null?y:x,unknown=x.account==null?x:y;
    if(known.account!=null&&unknown.account==null&&known.cross){
      return {block:known.cross,rank:known.index*unknown.list.length+unknown.index};
    }
    return null;
  }
  for(const event of Array.isArray(state.planConfirmationConflicts)?state.planConfirmationConflicts:[]){
    if(!Array.isArray(event?.ids)||event.ids.length!==2)continue;
    const [a,b]=event.ids.map(id=>byId.get(id));if(!a||!b||a.id===b.id)continue;
    planConflictKeys.add(pairKey(a,b));
    if(findNormal(a,b)||extras.has(pairId(a,b)))continue;
    const block=addBlock(1,()=>[a,b]);extras.set(pairId(a,b),{block,rank:0});inc(a,1);inc(b,1);
  }
  // Cargo del banco contra gasto anotado a mano, mismo importe y a pocos días
  // (PF-AUDIT-085): el banco asienta días después y con otro concepto, así que
  // la clave exacta no los junta. Se listan aparte, después de los demás.
  const bankManual=bankManualPairs(rows,accounts).filter(([a,b])=>!findNormal(a,b)&&!extras.has(pairId(a,b)));
  if(bankManual.length){
    const block=addBlock(bankManual.length,rank=>bankManual[rank]);
    bankManual.forEach(([a,b],rank)=>{extras.set(pairId(a,b),{block,rank});inc(a,1);inc(b,1);});
  }
  const active=activeReviewIndex(state.reconciliationReviews??state.settings?.reconciliationReviews);
  const conflicts=new Set(state.reconciliationConflictKeys||[]);
  const reviewed=[];
  for(const key of active.keys()){
    if(conflicts.has(key))continue;
    let ids;
    try{ids=JSON.parse(key).map(row=>row[0]);}catch{continue;}
    const a=byId.get(ids[0]),b=byId.get(ids[1]);
    if(!a||!b||pairKey(a,b)!==key)continue;
    const hit=findNormal(a,b)||extras.get(pairId(a,b));if(!hit)continue;
    hit.block.reviewed.push(hit.rank);reviewed.push({position:hit.block.start+hit.rank,pair:hit.block.at(hit.rank)});
    inc(a,-1);inc(b,-1);
  }
  reviewed.sort((a,b)=>a.position-b.position);
  for(const block of blocks)block.reviewed.sort((a,b)=>a-b);
  const duplicateCount=total-reviewed.length,reviewedCount=reviewed.length;
  const duplicateIds=new Set(rows.filter(t=>(degree.get(t.id)||0)>0).map(t=>t.id));
  function page(kind,offset=0,limit=30){
    offset=Math.max(0,Math.floor(offset));limit=Math.max(0,Math.floor(limit));
    if(kind==="reviewed")return reviewed.slice(offset,offset+limit).map(e=>e.pair);
    const result=[];
    for(const block of blocks){
      if(result.length>=limit)break;
      const available=block.count-block.reviewed.length;
      if(offset>=available){offset-=available;continue;}
      let rank=offset,ri=0;
      // Translate open-pair ordinal into the raw combinatorial index.
      while(ri<block.reviewed.length&&block.reviewed[ri]<=rank){rank++;ri++;}
      while(rank<block.count&&result.length<limit){
        if(block.reviewed[ri]===rank){ri++;rank++;continue;}
        result.push(block.at(rank++));
      }
      offset=0;
    }
    return result;
  }
  return {rows,accounts,accountRows,withoutAccount,withoutDate,duplicateCount,reviewedCount,duplicateIds,planConflictKeys,page};
}

/** Existing exact-materialization API for explicit evidence operations/tests. */
export function reconciliationFindings(state) {
  const index=reconciliationIndex(state);
  const duplicatePairs=index.page("duplicate",0,index.duplicateCount);
  return {...index,duplicatePairs,reviewedPairs:index.page("reviewed",0,index.reviewedCount),duplicateIds:new Set(duplicatePairs.flatMap(pair=>pair.map(t=>t.id)))};
}

/** Conteos y filas de Conciliación para la lista de salud. No modifica nada. */
export function reconciliationHealth(state) {
  const findings = reconciliationFindings(state);
  return {
    duplicateCount: findings.duplicateCount,
    duplicatePairs: findings.duplicatePairs,
    withoutAccount: findings.withoutAccount,
    withoutDate: findings.withoutDate,
  };
}

/**
 * Lo que los movimientos sin cuenta cambiarían en el disponible (banco o
 * efectivo) cuando les asignes una: un ingreso entra, un gasto, ahorro o pago
 * de deuda sale. Antes se sumaban todos los importes como si fueran lo mismo
 * (PF-AUDIT-108). En dólares.
 */
export function efectoSinCuenta(rows) {
  let entran = 0, salen = 0;
  for (const t of rows || []) {
    const c = accountEffect(t, false);
    if (c > 0) entran += c;
    else if (c < 0) salen -= c;
  }
  return { entran: entran / 100, salen: salen / 100, neto: (entran - salen) / 100 };
}

/** El paréntesis del aviso «El disponible es provisional…»: «entran $X · salen $Y». */
export function textoSinCuenta(rows) {
  const { entran, salen } = efectoSinCuenta(rows);
  return [entran ? `entran ${money(entran)}` : null, salen ? `salen ${money(salen)}` : null].filter(Boolean).join(" · ");
}
