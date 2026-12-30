import { ambiguousAccountLabels } from "../server/fieldParsers.js";
/** Read-only, cent-accurate institutional view over the effective ledger.
 * No name/amount matching, planned entries, inferred counterparties or extra
 * card balances. Transfers are one event with two verified stored legs.
 */
import { accountEffect } from "../server/finance.js";
import { FLOW_SECTIONS, isTransfer, isCardAccount } from "../server/ledgerRules.js";
import { reconciliationIndex } from "./reconciliation.js";
import { validDate } from "./financialMap.js";
import { exactTransferCents as cents, verifiedTransferPair, transferEvidenceGroups, transferIdentityKey, duplicateCreationIdentity } from "./transferEvidence.js";

const idKey = id => typeof id==="number"||typeof id==="string"?String(id):null;
const validId = id => Number.isSafeInteger(id)&&id>0;
const list = value => Array.isArray(value) ? value : [];
const missing = value => value == null || value === "";
const MAX = BigInt(Number.MAX_SAFE_INTEGER);

const emptyFlow = () => ({ inCents:0n,outCents:0n,transferInCents:0n,transferOutCents:0n,deltaCents:0n,events:new Set() });
function bucket() { return { actual:emptyFlow(),future:emptyFlow() }; }
function bump(flow,direction,amount,delta,event) {
  flow[direction] += BigInt(amount);
  flow.deltaCents += BigInt(delta);
  flow.events.add(event);
}
function addBuckets(dest,source) {
  for(const kind of ["actual","future"]){
    const d=dest[kind],s=source[kind];
    for(const key of ["inCents","outCents","transferInCents","transferOutCents","deltaCents"])d[key]+=s[key];
    for(const event of s.events)d.events.add(event);
  }
}

export function buildBankFlow(state = {}, directory = {}, range = {}) {
  const today=state.today;
  const {from,to}=range;
  if(!validDate(today)||!validDate(from)||!validDate(to)||from>to)
    throw new RangeError("Elige un intervalo de fechas válido.");
  const exceptions=[], exceptionCounts={};
  const accounts=new Map(), institutions=new Map(), assignmentGroups=new Map(), duplicateAccountIds=new Set(), invalidAccountIds=new Set(), ambiguousInstitutions=new Set();
  const unknown=bucket(),unattributedTransactions=[],unattributedFutureTransactions=[];
  const edges=new Map(),futureEdges=new Map();
  const rows=[], txnIdCounts=new Map();
  const issue=(type,scope,{txn=null,groupId=null,accountId=txn?.accountId??null,institutionId=null,cardId=null,amountCents=txn?cents(txn.amount):null,blocking=true,txnIds=null,detail=null}={})=>{
    exceptions.push({type,scope,blocking,txnId:txn?.id??null,groupId,accountId,institutionId,cardId,date:txn?.date??null,name:txn?.name??txn?.notes??null,amountCents,txnIds,detail});
    exceptionCounts[type]=(exceptionCounts[type]||0)+1;
    if(blocking&&accounts.has(idKey(accountId)))accounts.get(idKey(accountId)).incomplete=true;
  };
  const number=(value,detail,accountId=null)=>{
    if(value>MAX||value< -MAX){issue("overflow","balance",{accountId,detail});return null;}
    return Number(value);
  };
  const scopeOf=t=>!validDate(t?.date)?"undated":t.date<from||t.date>to?"balance":t.date>today?"future":"actual";
  const periodOf=t=> validDate(t.date)&&t.date>=from&&t.date<=to ? (t.date>today?"future":"actual") : null;

  const duplicateAccountCreation=duplicateCreationIdentity(list(state.accounts?.rows));
  const accountIdentityCounts=new Map();
  for(const a of list(state.accounts?.rows)){const key=transferIdentityKey(a.id);if(key!=null)accountIdentityCounts.set(key,(accountIdentityCounts.get(key)||0)+1);}
  for(const a of list(state.accounts?.rows)){
    const key=idKey(a.id);
    if(key==null||accounts.has(key)){duplicateAccountIds.add(key);issue("duplicate-account-id","directory",{accountId:a.id});continue;}
    accounts.set(key,{id:a.id,name:a.name||"Cuenta sin nombre",kind:a.kind||"otro",institutionId:null,cardIds:[],cards:[],openingBalanceCents:cents(a.openingBalance),balanceTodayCents:cents(a.balanceToday),balanceKnown:false,incomplete:false,flows:bucket(),transactions:[],futureTransactions:[],balanceTransactions:[],futureBalanceTransactions:[],todayDelta:0n,recordedFutureDelta:0n,undatedDelta:0n,periodUnclassifiedDelta:0n,balanceEvidence:true});
    if(accountIdentityCounts.get(transferIdentityKey(a.id))>1&&!duplicateAccountIds.has(key)){duplicateAccountIds.add(key);issue("duplicate-account-id","directory",{accountId:a.id});}
    if((a.identityUncertain===true||duplicateAccountCreation(a))&&!duplicateAccountIds.has(key)){
      duplicateAccountIds.add(key);issue("duplicate-account-id","directory",{accountId:a.id,detail:"Identidad de creación de cuenta repetida"});
      accounts.get(key).balanceEvidence=false;
    }
    if(!validId(a.id)){invalidAccountIds.add(key);issue("invalid-account-id","directory",{accountId:a.id});accounts.get(key).balanceEvidence=false;}
  }
  for(const id of ambiguousAccountLabels(state.accounts?.rows||[])){
    issue("duplicate-account-label","directory",{accountId:id,detail:"Confirma si son cuentas distintas; ambos registros se conservan"});
    const account=accounts.get(idKey(id));if(account)account.balanceEvidence=false;
  }
  for(const inst of list(directory.institutions)){
    const key=idKey(inst.id);
    if(key==null||institutions.has(key)) {ambiguousInstitutions.add(key);issue("invalid-institution","directory",{institutionId:inst.id});continue;}
    institutions.set(key,{id:inst.id,name:inst.name||"Institución sin nombre",accountIds:[],flows:bucket()});
  }
  for(const assignment of list(directory.assignments)){
    const key=idKey(assignment.accountId),bank=idKey(assignment.institutionId);
    if(!accounts.has(key)||invalidAccountIds.has(key)||!institutions.has(bank)||ambiguousInstitutions.has(bank)){
      issue("orphan-assignment","directory",{accountId:assignment.accountId,institutionId:assignment.institutionId});
      // Ignore every conflicting mapping for the same account, not just bad ones.
      if(accounts.has(key)){
        const group=assignmentGroups.get(key)||[];group.push(null);assignmentGroups.set(key,group);
      }
      continue;
    }
    const group=assignmentGroups.get(key)||[];group.push(bank);assignmentGroups.set(key,group);
  }
  for(const [key,account] of accounts){
    const mappings=assignmentGroups.get(key)||[];
    if(mappings.length>1)issue("duplicate-assignment","directory",{accountId:account.id});
    if(mappings.length===1&&mappings[0]!=null&&!duplicateAccountIds.has(key)&&!invalidAccountIds.has(key)){
      const inst=institutions.get(mappings[0]);account.institutionId=inst.id;inst.accountIds.push(account.id);
    }else{
      // Cash and other accounts may legitimately have no bank; report that
      // explicitly, but don't claim they are held by an unknown bank.
      issue("unassigned-institution","directory",{accountId:account.id,blocking:account.kind==="banco"||account.kind==="tarjeta"});
    }
  }
  const seenCards=new Set();
  for(const card of list(directory.cards)){
    const key=idKey(card.id),account=accounts.get(idKey(card.accountId));
    if(key==null||seenCards.has(key)||!account||duplicateAccountIds.has(idKey(card.accountId))||invalidAccountIds.has(idKey(card.accountId))){
      issue("orphan-card","directory",{accountId:card.accountId,cardId:card.id});continue;
    }
    seenCards.add(key);account.cardIds.push(card.id);account.cards.push({id:card.id,name:card.name||"Tarjeta sin nombre",accountId:account.id});
  }

  const linkableMonths=new Set([...list(state.months?.plan),...list(state.months?.history)].map(m=>idKey(m.id)));
  // state.ledger already omits active duplicate exclusions. Keep history as
  // evidence only, never add it back to a balance or a period.
  for(const month of list(state.ledger))for(const t of list(month.transactions)){
    const row={...t,monthId:t.monthId??month.month?.id};
    row.monthLinkAvailable=idKey(row.monthId)===idKey(month.month?.id)&&linkableMonths.has(idKey(row.monthId));
    rows.push(row);const key=transferIdentityKey(row.id);txnIdCounts.set(key,(txnIdCounts.get(key)||0)+1);
  }
  const duplicateNumericTxn = t=>transferIdentityKey(t.id)==null || txnIdCounts.get(transferIdentityKey(t.id))!==1;
  const duplicateCreation=duplicateCreationIdentity(rows);
  const duplicateTxn=t=>duplicateNumericTxn(t)||duplicateCreation(t);
  const invalidTxn=t=>!validId(t.id);
  const accountFor=t=>{
    const key=idKey(t.accountId),account=accounts.get(key);
    return account&&account.id===t.accountId&&!duplicateAccountIds.has(key)&&!invalidAccountIds.has(key)?account:null;
  };
  const deltaOf=(a,t,amount)=>{
    if(amount==null)return null;
    const result=accountEffect(t,isCardAccount(a));
    return Number.isSafeInteger(result)?result:null;
  };
  for(const t of rows){
    const scope=scopeOf(t),a=accountFor(t),amount=cents(t.amount),valid=validDate(t.date);
    if(duplicateTxn(t))issue("duplicate-transaction-id",scope,{txn:t});
    else if(invalidTxn(t))issue("invalid-transaction-id",scope,{txn:t});
    if(t.accountId==null)issue("unassigned-account",scope,{txn:t});
    else if(!a)issue("orphan-account",scope,{txn:t});
    if(amount==null)issue(missing(t.amount)?"missing-amount":"invalid-amount",scope,{txn:t});
    if(!valid)issue(missing(t.date)?"missing-date":"invalid-date","undated",{txn:t});
    if(!isTransfer(t)&&!FLOW_SECTIONS.has(t.section))issue("unknown-section",scope,{txn:t});
    if(a){
      const delta=deltaOf(a,t,amount);
      // Arithmetic agreement does not establish that an undated effect
      // belongs to today, or that an unclassified current row has no effect.
      if(!valid||(t.date<=today&&!isTransfer(t)&&!FLOW_SECTIONS.has(t.section)))a.balanceEvidence=false;
      if(duplicateCreation(t))a.balanceEvidence=false;
      // Distinct numerical rows remain in recorded balance arithmetic and
      // trace even when immutable operation identity is unconfirmed.
      if(delta==null||duplicateNumericTxn(t)||invalidTxn(t)){a.balanceEvidence=false;}
      else{
        // Same calendar convention as buildAccounts: undated entries affect
        // today's *recorded* balance; they can't be assigned a period date.
        const future = Boolean(t.date&&t.date>today);
        if(future)a.recordedFutureDelta+=BigInt(delta);
        else a.todayDelta+=BigInt(delta);
        // Evidence only: same unique rows and exact effects already included in
        // the recorded balance. Undated and unverified transfer legs are not
        // thereby promoted to verified period movements.
        (future?a.futureBalanceTransactions:a.balanceTransactions).push({
          id:t.id,monthId:t.monthId,monthLinkAvailable:t.monthLinkAvailable&&!duplicateCreation(t),accountId:a.id,date:t.date??null,name:t.name??"Sin concepto",
          notes:t.notes??null,section:t.section,groupId:t.transferGroupId??null,deltaCents:delta,
          dateKnown:valid,transfer:isTransfer(t),
        });
        if(!valid)a.undatedDelta+=BigInt(delta);
      }
    }
  }
  const txnView=(t,a,amount,kind,direction,delta)=>({
    id:t.id,monthId:t.monthId,monthLinkAvailable:t.monthLinkAvailable,accountId:a?.id??t.accountId??null,date:t.date,time:t.time??null,name:t.name??"Sin concepto",notes:t.notes??null,
    section:t.section,amountCents:amount,signedAmountCents:cents(t.amount),kind,direction,groupId:t.transferGroupId??null,deltaCents:delta,
  });
  const attach=(a,t,amount,kind,direction,delta,event,field)=>{
    bump(a.flows[kind],field,amount,delta,event);
    (kind==="actual"?a.transactions:a.futureTransactions).push(txnView(t,a,amount,kind,direction,delta));
  };
  for(const t of rows){
    if(isTransfer(t)||duplicateTxn(t)||invalidTxn(t))continue;
    const kind=periodOf(t),amount=cents(t.amount),a=accountFor(t);
    if(!kind||amount==null||!FLOW_SECTIONS.has(t.section))continue;
    // A negative historical amount reverses the section's direction rather
    // than producing a negative gross total. Balance effect retains sign.
    const inbound=(t.section==="ingreso")===(amount>=0),abs=Math.abs(amount);
    const field=inbound?"inCents":"outCents",direction=inbound?"in":"out",event="t:"+t.id;
    if(a){
      const delta=deltaOf(a,t,amount);
      if(delta!=null)attach(a,t,abs,kind,direction,delta,event,field);
    }else{
      bump(unknown[kind],field,abs,0,event);
      (kind==="actual"?unattributedTransactions:unattributedFutureTransactions).push(txnView(t,null,abs,kind,direction,null));
    }
  }
  const addEdge=(map,out,inn,value)=>{
    const a=accountFor(out),b=accountFor(inn),key=JSON.stringify([idKey(a.id),idKey(b.id)]);
    let edge=map.get(key);
    if(!edge){edge={id:key,fromAccountId:a.id,toAccountId:b.id,fromInstitutionId:a.institutionId,toInstitutionId:b.institutionId,cents:0n,count:0,latest:out.date};map.set(key,edge);}
    edge.cents+=BigInt(value);edge.count++;if(out.date>edge.latest)edge.latest=out.date;
  };
  const invalidGroup=legs=>{
    const scope=legs.some(t=>periodOf(t)==="actual")?"actual":legs.some(t=>periodOf(t)==="future")?"future":legs.some(t=>!validDate(t.date))?"undated":"balance";
    issue("invalid-transfer",scope,{groupId:legs[0]?.transferGroupId??null,txnIds:legs.map(t=>t.id),detail:"Faltan patas o no coinciden fecha, monto, origen/destino."});
    for(const t of legs){
      const a=accountFor(t),delta=a?deltaOf(a,t,cents(t.amount)):null;
      if(a){a.incomplete=true;a.balanceEvidence=false;if(periodOf(t)==="actual"&&delta!=null)a.periodUnclassifiedDelta+=BigInt(delta);}
    }
  };
  const verifiedGroups=new Set();
  for(const legs of transferEvidenceGroups(rows,isTransfer).values()){
    const pair=verifiedTransferPair(legs,{accountFor,duplicateTxn,validDate});
    if(!pair){invalidGroup(legs);continue;}
    const {out,inn,a,b,amount}=pair;
    verifiedGroups.add(out.transferGroupId);
    const kind=periodOf(out);if(!kind)continue;
    const event="g:"+out.transferGroupId;
    attach(a,out,amount,kind,"transfer-out",deltaOf(a,out,amount),event,"transferOutCents");
    attach(b,inn,amount,kind,"transfer-in",deltaOf(b,inn,amount),event,"transferInCents");
    addEdge(kind==="actual"?edges:futureEdges,out,inn,amount);
  }

  const index=reconciliationIndex(state);
  for(const t of index.rows)if(index.duplicateIds.has(t.id)){
    issue("possible-duplicate",scopeOf(t),{txn:t});
    const a=accountFor(t);if(a)a.balanceEvidence=false;
  }
  for(const pair of index.page("reviewed",0,index.reviewedCount)){
    issue("reviewed-duplicate",scopeOf(pair[0]),{txn:pair[0],txnIds:pair.map(t=>t.id),blocking:false});
  }
  for(const record of list(state.reconciliationExclusions)){
    const t=record.exclude||record.keep||null;
    issue(record.status==="active"?"excluded-duplicate":"stale-exclusion",scopeOf(t),{txn:t,txnIds:[record.keepId,record.excludeId].filter(id=>id!=null),blocking:record.status!=="active"});
    if(record.status!=="active")for(const row of [record.keep,record.exclude])if(row&&accountFor(row))accountFor(row).balanceEvidence=false;
  }
  const known=bucket(),unassigned=bucket(),unassignedAccounts=[];
  function flowOutput(flow,detail,accountId=null){
    const out={};
    for(const key of ["inCents","outCents","transferInCents","transferOutCents","deltaCents"])out[key]=number(flow[key],detail+":"+key,accountId);
    out.netCents=number(flow.inCents-flow.outCents+flow.transferInCents-flow.transferOutCents,detail+":net",accountId);
    out.count=flow.events.size;return out;
  }
  const newestFirst=(a,b)=>String(b.date??"").localeCompare(String(a.date??""))||String(b.time??"").localeCompare(String(a.time??""))||String(b.id).localeCompare(String(a.id),undefined,{numeric:true});
  const bankRows=[];
  for(const a of accounts.values()){
    if(a.openingBalanceCents==null){issue(missing(list(state.accounts?.rows).find(row=>idKey(row.id)===idKey(a.id))?.openingBalance)?"unknown-opening-balance":"invalid-opening-balance","balance",{accountId:a.id});a.balanceEvidence=false;}
    const expected=a.openingBalanceCents==null?null:number(BigInt(a.openingBalanceCents)+a.todayDelta,"calculated balance",a.id);
    const reconciled=expected!=null&&a.balanceTodayCents!=null&&expected===a.balanceTodayCents;
    if(expected!=null&&!reconciled){issue("balance-mismatch","balance",{accountId:a.id,detail:"El saldo de hoy no coincide con saldo inicial + efectos del libro."});a.balanceEvidence=false;}
    if(a.balanceTodayCents==null){issue("balance-mismatch","balance",{accountId:a.id,detail:"Saldo de hoy ausente o no válido."});a.balanceEvidence=false;}
    a.balanceKnown=reconciled&&a.balanceEvidence&&!duplicateAccountIds.has(idKey(a.id));
    addBuckets(known,a.flows);
    const inst=institutions.get(idKey(a.institutionId));
    if(inst)addBuckets(inst.flows,a.flows);else{addBuckets(unassigned,a.flows);unassignedAccounts.push(a.id);}
    const actual=flowOutput(a.flows.actual,"account actual",a.id),future=flowOutput(a.flows.future,"account future",a.id);
    bankRows.push({id:a.id,name:a.name,kind:a.kind,institutionId:a.institutionId,cardIds:a.cardIds,cards:a.cards,
      ...actual,future,transactions:a.transactions.sort(newestFirst),futureTransactions:a.futureTransactions.sort(newestFirst),
      balanceTransactions:a.balanceTransactions.map(t=>({...t,verifiedTransfer:t.transfer&&verifiedGroups.has(t.groupId)})).sort(newestFirst),
      futureBalanceTransactions:a.futureBalanceTransactions.map(t=>({...t,verifiedTransfer:t.transfer&&verifiedGroups.has(t.groupId)})).sort(newestFirst),
      openingBalanceCents:a.openingBalanceCents,balanceTodayCents:a.balanceTodayCents,balanceKnown:a.balanceKnown,incomplete:a.incomplete,
      reconciliation:{calculatedTodayCents:expected,reconciled,todayDeltaCents:number(a.todayDelta,"today delta",a.id),
        recordedFutureDeltaCents:number(a.recordedFutureDelta,"future delta",a.id),undatedDeltaCents:number(a.undatedDelta,"undated delta",a.id),
        periodUnclassifiedDeltaCents:number(a.periodUnclassifiedDelta,"period unclassified",a.id)}});
  }
  const rowById=new Map(bankRows.map(a=>[idKey(a.id),a]));
  function balanceSummary(ids,label){
    const sums={liquid:0n,liability:0n,bank:0n,cash:0n,other:0n};
    let incomplete=false,unknownBalanceCount=0;
    for(const id of ids){
      const a=rowById.get(idKey(id));if(!a)continue;
      incomplete||=a.incomplete||!a.balanceKnown;
      if(!a.balanceKnown)unknownBalanceCount++;
      if(a.balanceTodayCents==null)continue;
      const value=BigInt(a.balanceTodayCents);
      if(isCardAccount(a))sums.liability+=value;else{sums.liquid+=value;sums[a.kind==="banco"?"bank":a.kind==="efectivo"?"cash":"other"]+=value;}
    }
    return {balanceLiquidTodayCents:number(sums.liquid,label+":liquid"),liabilityTodayCents:number(sums.liability,label+":liability"),
      balanceBankTodayCents:number(sums.bank,label+":bank"),balanceCashTodayCents:number(sums.cash,label+":cash"),balanceOtherTodayCents:number(sums.other,label+":other"),unknownBalanceCount,incomplete};
  }
  const bankInstitutions=[...institutions.values()].map(inst=>({id:inst.id,name:inst.name,accountIds:inst.accountIds,
    ...flowOutput(inst.flows.actual,"institution actual"),future:flowOutput(inst.flows.future,"institution future"),...balanceSummary(inst.accountIds,"institution balance")}));
  const unknownActual=flowOutput(unknown.actual,"unattributed actual"),unknownFuture=flowOutput(unknown.future,"unattributed future");
  if(unknownActual.count)unknownActual.deltaCents=null;
  if(unknownFuture.count)unknownFuture.deltaCents=null;
  const all=bucket();addBuckets(all,known);addBuckets(all,unknown);
  const totals={...flowOutput(known.actual,"total actual"),future:flowOutput(known.future,"total future"),...balanceSummary(bankRows.map(a=>a.id),"all balances")};
  const allLedgerExternal={inCents:number(all.actual.inCents,"external in"),outCents:number(all.actual.outCents,"external out"),netCents:number(all.actual.inCents-all.actual.outCents,"external net"),future:{inCents:number(all.future.inCents,"future external in"),outCents:number(all.future.outCents,"future external out"),netCents:number(all.future.inCents-all.future.outCents,"future external net")}};
  const edgeOutput=(map,label)=>[...map.values()].map(e=>({...e,cents:number(e.cents,label)})).sort((a,b)=>(b.cents??0)-(a.cents??0)||a.id.localeCompare(b.id));
  const actualEdges=edgeOutput(edges,"transfer edge"),recordedFutureEdges=edgeOutput(futureEdges,"future transfer edge");
  // Institution edges are available only when both accounts have explicit
  // directory associations. Null institution is not a fabricated bank.
  const institutionEdges=map=>{
    const grouped=new Map();
    for(const edge of map.values()){
      if(edge.fromInstitutionId==null||edge.toInstitutionId==null)continue;
      const id=JSON.stringify([idKey(edge.fromInstitutionId),idKey(edge.toInstitutionId)]);
      let row=grouped.get(id);
      if(!row){row={id,fromInstitutionId:edge.fromInstitutionId,toInstitutionId:edge.toInstitutionId,cents:0n,count:0,latest:edge.latest};grouped.set(id,row);}
      row.cents+=edge.cents;row.count+=edge.count;if(edge.latest>row.latest)row.latest=edge.latest;
    }
    return edgeOutput(grouped,"institution transfer edge");
  };
  const unassignedInstitution={id:null,name:"Sin institución",accountIds:unassignedAccounts,...flowOutput(unassigned.actual,"unassigned institution"),future:flowOutput(unassigned.future,"future unassigned institution"),...balanceSummary(unassignedAccounts,"unassigned balance")};
  return {period:{from,to,today},accounts:bankRows,institutions:bankInstitutions,edges:actualEdges,futureEdges:recordedFutureEdges,institutionEdges:institutionEdges(edges),futureInstitutionEdges:institutionEdges(futureEdges),totals,
    unattributed:{...unknownActual,future:unknownFuture,transactions:unattributedTransactions.sort(newestFirst),futureTransactions:unattributedFutureTransactions.sort(newestFirst)},allLedgerExternal,
    unassignedAccounts,unassignedInstitution,exceptions,exceptionCounts,incomplete:exceptions.some(e=>e.blocking),
    duplicateCounts:{possiblePairs:index.duplicateCount,reviewedPairs:index.reviewedCount}};
}
