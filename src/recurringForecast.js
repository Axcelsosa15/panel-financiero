/** Read-only recurring exposure. A rule/date is not a transaction, a plan, or
 * an editable fixed bill. Keep source identity and cash reservation separate.
 * The caller may pass existing canonical reserves (one row per exposure);
 * an exact overlap reserves only once but does NOT certify payment. */
import { occurrencesInMonth, occurrenceIdentity, RECURRING_CADENCES } from "../server/recurring.js";
import { AMOUNT_MAX, SECTIONS } from "../server/fieldParsers.js";
import { isLiquidAccount, isTransfer } from "../server/ledgerRules.js";
import { shiftDay, validDate } from "./financialMap.js";
import { duplicateCreationIdentity, exactTransferCents, transferEvidenceLookups, transferIdentityKey } from "./transferEvidence.js";

const OUT = new Set(["fijo","variable","deuda","ahorro"]);
const COVERAGE = new Set(["fixed","debt","plan","booked"]);
const validId = id => Number.isSafeInteger(id) && id > 0;
const validCreation = value => typeof value === "string" && /^[a-f0-9]{32}$/.test(value);
const nameOf = value => typeof value === "string" ? value.trim() : "";
const positiveCents = value => {
  const cents = exactTransferCents(value);
  return cents != null && cents > 0 && cents <= AMOUNT_MAX*100 ? cents : null;
};
const validAccountRef = id => id == null || validId(id);
function countsBy(rows, keyOf) {
  const counts = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    counts.set(key, (counts.get(key)||0)+1);
  }
  return counts;
}
const exactKey = row => JSON.stringify([row.section,row.name,row.date,row.cents]);

/**
 * @param {any} state - compute state, with recurring and recurringDrafts from the payload.
 * @param {number} [days]
 * @param {any[]} [coverage] - Existing canonical, independently validated exposure rows:
 *   {key, source:fixed|debt|plan|booked, section, name, date, amount, accountId?}.
 *   Each key is one exposure, not each copy of it (e.g. a plan already matched
 *   to a fixed bill must not be submitted as a second independent reserve).
 * @returns {{rows:any[], issues:any[], excluded:any[], reserveCents:number, provisional:boolean, readOnly:boolean}}
 */
export function recurringForecastExposure(state, days = 90, coverage = []) {
  const rows=[],issues=[],excluded=[];
  const result = () => ({rows,issues,excluded,
    reserveCents:rows.reduce((sum,row)=>sum+(row.reserveCents??0),0),
    provisional:issues.length>0||rows.some(row=>row.provisional),readOnly:true});
  if (!validDate(state?.today)) { issues.push({reason:"invalid-window"}); return result(); }
  // Read-only lists can cover the existing Próximos maximum (366 days
  // after today). Cash forecast still passes its original 1–90-day window.
  const from=state.today,length=Math.min(367,Math.max(1,Number.isFinite(Number(days))?Math.round(Number(days)):90)),to=shiftDay(from,length-1);
  const rules=Array.isArray(state.recurring)?state.recurring:[];
  const drafts=Array.isArray(state.recurringDrafts)?state.recurringDrafts:[];
  const txns=(state.ledger||[]).flatMap(block=>block.transactions||[]);
  const evidence=transferEvidenceLookups(state.accounts?.rows||[],txns);
  const ruleIds=countsBy(rules,row=>transferIdentityKey(row?.id));
  const duplicateRuleCreation=duplicateCreationIdentity(rules);
  const draftIds=countsBy(drafts,row=>transferIdentityKey(row?.id));
  const duplicateDraftCreation=duplicateCreationIdentity(drafts);
  const linkedTxnCounts=countsBy(drafts.filter(d=>d?.status==="confirmed"&&d.txnId!=null),row=>transferIdentityKey(row.txnId));
  const coverageIds=countsBy(coverage,row=>row?.key);
  const covered=new Map();
  for(const raw of coverage){
    const cents=positiveCents(raw?.amount),name=nameOf(raw?.name);
    if(!raw||typeof raw.key!=="string"||!raw.key||coverageIds.get(raw.key)!==1||
       !COVERAGE.has(raw.source)||!OUT.has(raw.section)||!name||cents==null||
       !validDate(raw.date)||raw.date<from||raw.date>to||!validAccountRef(raw.accountId))continue;
    const normalized={key:raw.key,source:raw.source,section:raw.section,name,date:raw.date,cents,accountId:raw.accountId??null,
      ...(validId(raw.matchedPlanId)?{matchedPlanId:raw.matchedPlanId}:{})};
    const key=exactKey(normalized);
    if(!covered.has(key))covered.set(key,[]);
    covered.get(key).push(normalized);
  }
  const consumed=new Set();
  const recurring = rules.filter(rule=>rule?.active!==false&&rule?.active!==0&&rule?.kind==="recurring");
  for(const rule of recurring){
    const ruleId=rule.id, amountCents=positiveCents(rule.amount);
    const ruleName=nameOf(rule.category)||nameOf(rule.name);
    const validRule=validId(ruleId)&&ruleIds.get(transferIdentityKey(ruleId))===1&&!duplicateRuleCreation(rule)&&
      (rule.creationId==null||validCreation(rule.creationId))&&RECURRING_CADENCES.has(rule.cadence)&&
      validDate(rule.startDate)&&Number(rule.startDate.slice(0,4))>=100&&nameOf(rule.name)&&ruleName&&
      amountCents!=null&&SECTIONS.has(rule.section)&&validAccountRef(rule.accountId)&&
      (rule.cadence!=="monthly"||rule.dayOfMonth==null||Number.isInteger(rule.dayOfMonth)&&rule.dayOfMonth>=1&&rule.dayOfMonth<=31);
    if(!validRule){issues.push({reason:"invalid-rule",ruleId});continue;}
    const dates=[];
    // Only the months touched by the bounded forecast window; no need for a
    // stored future month, no proposal or creation of persistent draft rows.
    let [year,month]=from.slice(0,7).split("-").map(Number);
    const [endYear,endMonth]=to.slice(0,7).split("-").map(Number);
    for(;year*12+month<=endYear*12+endMonth;month++){
      if(month===13){month=1;year++;}
      for(const date of occurrencesInMonth(rule,year,month))if(date>=from&&date<=to)dates.push(date);
    }
    for(const date of dates){
      if(!OUT.has(rule.section)) { excluded.push({ruleId,date,reason:"income-unconfirmed"});continue; }
      const draftIdentity=occurrenceIdentity(rule,date,"draft");
      const txnIdentity=occurrenceIdentity(rule,date,"txn");
      const key=draftIdentity||"legacy:"+ruleId+":"+date;
      const matches=drafts.filter(d=>transferIdentityKey(d?.recurringId)===transferIdentityKey(ruleId)&&d?.date===date ||
        draftIdentity&&typeof d?.creationId==="string"&&d.creationId.toLowerCase()===draftIdentity);
      const draft=matches.length===1?matches[0]:null;
      const draftValid=!!draft&&validId(draft.id)&&draftIds.get(transferIdentityKey(draft.id))===1&&
        draft.recurringId===ruleId&&draft.date===date&&!duplicateDraftCreation(draft)&&
        (draft.creationId==null||draft.creationId===draftIdentity)&&
        positiveCents(draft.amount)!=null&&SECTIONS.has(draft.section)&&validAccountRef(draft.accountId);
      if(matches.length&&!draftValid)issues.push({reason:"draft-identity",ruleId,date});
      const stableTxns=txnIdentity?txns.filter(t=>typeof t?.creationId==="string"&&t.creationId.toLowerCase()===txnIdentity):[];
      const stable=stableTxns.length===1?stableTxns[0]:null;
      const actualValid=t=>!!t&&!evidence.duplicateTxn(t)&&!isTransfer(t)&&t.date===date&&positiveCents(t.amount)!=null&&OUT.has(t.section);
      const exactBooked=stable&&stable.creationId===txnIdentity&&actualValid(stable);
      if(stableTxns.length&&!exactBooked)issues.push({reason:"booked-identity",ruleId,date});
      if(exactBooked){
        if(draftValid&&draft.status==="skipped")issues.push({reason:"skip-booked-conflict",ruleId,date});
        excluded.push({ruleId,date,reason:"booked",txnId:stable.id});continue;
      }
      if(draftValid&&draft.status==="confirmed"){
        const linked=txns.filter(t=>transferIdentityKey(t?.id)===transferIdentityKey(draft.txnId));
        const txn=linked.length===1?linked[0]:null;
        if(validId(draft.txnId)&&linkedTxnCounts.get(transferIdentityKey(draft.txnId))===1&&txn?.id===draft.txnId&&actualValid(txn)&&
           txn.section===draft.section&&txn.amount===draft.amount){
          excluded.push({ruleId,date,reason:"confirmed",txnId:txn.id});continue;
        }
        issues.push({reason:"confirmed-without-evidence",ruleId,date});
      }
      if(draftValid&&draft.status==="skipped"&&draft.txnId==null){
        excluded.push({ruleId,date,reason:"skipped"});continue;
      }
      const pending=draftValid&&draft.status==="pending"&&draft.txnId==null;
      if(draftValid&&!pending&&draft.status!=="confirmed")issues.push({reason:"draft-status",ruleId,date});
      // A valid pending snapshot is the actual amount/section confirmDraft
      // would book. Do not silently invent the amount/section from the rule.
      const source=pending?draft:rule;
      const section=source.section,cents=positiveCents(source.amount),name=pending?nameOf(draft.name)||ruleName:ruleName;
      const accountId=source.accountId??null;
      if(!OUT.has(section)){issues.push({reason:"draft-section-conflict",ruleId,date});continue;}
      const account=evidence.accountFor({accountId});
      const row={key,ruleId,date,name,section,cents,accountId,draftId:pending?draft.id:null,
        status:"por-confirmar",reserveCents:null,overlap:null,provisional:true};
      if(!account){
        issues.push({reason:"unknown-account",ruleId,date});
      }else if(!isLiquidAccount(account)){
        row.reserveCents=0;
        excluded.push({ruleId,date,reason:"non-liquid"});
      }else{
        // Prefer an exact explicit account to a source without one. One
        // existing reserve can cover at most one independent rule occurrence.
        const options=(covered.get(exactKey(row))||[]).filter(candidate=>!consumed.has(candidate.key)&&
          (candidate.accountId==null||candidate.accountId===accountId));
        const match=options.find(candidate=>candidate.accountId===accountId)||options[0];
        row.reserveCents=match?0:cents;
        if(match){consumed.add(match.key);row.overlap=match;issues.push({reason:"possible-overlap",ruleId,date,coverageKey:match.key});}
      }
      rows.push(row);
    }
  }
  rows.sort((a,b)=>a.date.localeCompare(b.date)||a.key.localeCompare(b.key));
  return result();
}
