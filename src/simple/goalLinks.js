import { validDate } from "../financialMap.js";

const asRows = list => Array.isArray(list) ? list : Array.isArray(list?.rows) ? list.rows : [];
const validId = id => typeof id==="number"&&Number.isSafeInteger(id)&&id>0;
/** No name/category matching: only the explicitly stored and unambiguous
 * reference is a relationship. Numeric-string aliases are not evidence. */
export function explicitGoalForPlan(plan,goals) {
  const id=plan?.investmentGoalId;
  if(!validId(id))return null;
  const matches=asRows(goals).filter(row=>row&&String(row.id)===String(id));
  if(matches.length!==1||matches[0].id!==id)return null;
  return matches[0];
}
export function goalPlanRows(state,goalId,upcomingOnly=false) {
  const goals=state?.investments?.goals;
  const all=asRows(state?.plans);
  const pending=Array.isArray(state?.plans?.pending)?state.plans.pending:all.filter(row=>!row?.paid && row?.paidTxnId==null);
  const counts=new Map();
  for(const row of all)counts.set(String(row?.id),(counts.get(String(row?.id))||0)+1);
  const today=state?.today;
  const last=validDate(today)?new Date(Date.parse(today+"T00:00:00Z")+30*86400000).toISOString().slice(0,10):null;
  return pending.filter(row=>{
    if(!validId(row?.id)||(all.length&&counts.get(String(row.id))!==1)||explicitGoalForPlan(row,goals)?.id!==goalId)return false;
    return !upcomingOnly||(last&&validDate(row.dueDate)&&row.dueDate>=today&&row.dueDate<=last);
  }).sort((a,b)=>String(a.dueDate||"9999").localeCompare(String(b.dueDate||"9999"))||a.id-b.id);
}
export function unlinkedGoalPlans(state){
  const pending=Array.isArray(state?.plans?.pending)?state.plans.pending:[];
  const counts=new Map();
  for(const row of asRows(state?.plans))counts.set(String(row?.id),(counts.get(String(row?.id))||0)+1);
  return pending.filter(row=>validId(row?.id)&&(!counts.size||counts.get(String(row.id))===1)&&row.investmentGoalId==null);
}
