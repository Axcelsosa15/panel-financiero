import React,{createContext,useCallback,useContext,useEffect,useLayoutEffect,useMemo,useState,useSyncExternalStore} from "react";
import {createNoticeStore,makeNotice,noticeRevision,setActiveNoticeStore} from "./noticeStore.js";
import {getConfig,usuarioActualId} from "./sync/cloud.js";
import useSyncStatus from "./sync/useSyncStatus.js";
import {senalesHoy,senalesMetas,senalesCheque,senalesPatrones,senalesPresupuesto} from "./simple/senales.js";
import {pendingPressureRows} from "./panoramaSignals.js";
import {obligacionesIncompletas} from "./obligacionesIncompletas.js";
import {paycheckDefaults,planPaycheck} from "./paycheck.js";
import {validDate} from "./financialMap.js";
export {makeNotice,noticeRevision,createNoticeStore} from "./noticeStore.js";
const list=v=>Array.isArray(v)?v:[];
const byKey=rows=>[...rows].sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
const rowsOf=state=>list(state?.ledger).flatMap(m=>list(m.transactions));
const accounts=state=>byKey(list(state?.accounts?.rows).map(r=>[r.id,r.kind,r.openingBalance,r.balanceToday,r.name]));
const debts=state=>byKey(list(state?.debts?.rows).map(r=>[r.id,r.name,r.currentBalance,r.minPayment,r.overdue,r.overdueAmount,r.nextDue,r.monthsOverdue,r.plan]));
// Sin `days` ni `state.today` en la huella (AUD-043): cambian solos cada día y
// hacían volver a medianoche un aviso oculto «24 horas» con el mismo texto.
// Lo que el aviso dice ya va en label, value y status; la fecha es absoluta.
const upcoming=state=>byKey(list(state?.upcoming?.horizonRows||state?.upcoming?.rows).map(r=>[r.id??r.key,r.name,r.date,r.remaining,r.status,r.contractualLate]));
const budget=state=>Object.entries(state?.budget||{}).sort(([a],[b])=>a.localeCompare(b)).map(([key,group])=>[key,group?.total,byKey(list(group?.lines).map(r=>[r.id,r.name,r.monthlyAmount,r.spent,r.nextDue,r.dueDay,r.plan]))]);
export function noticeForSignal(signal,state){
 if(!signal||!["warn","caution"].includes(signal.level))return null;
 const evidence={level:signal.level,label:signal.label,value:signal.value,status:signal.status,items:signal.items,links:signal.links,
  source:state&&({plan:()=>[state.activeMonth,budget(state)],payday:()=>[accounts(state),upcoming(state),debts(state),budget(state),state.settings?.paycheck,byKey(pendingPressureRows(state).map(r=>[r.id,r.name,r.amount,r.dueDate,r.section,r.accountId,r.category,r.saved]))],
  semana:()=>[upcoming(state),debts(state),budget(state)],atraso:()=>debts(state),avalanche:()=>debts(state),
  buffer:()=>[state.settings?.emergencyFund,budget(state),accounts(state)],liquidez:()=>[accounts(state),upcoming(state),state.settings?.paycheck,rowsOf(state).map(t=>[t.id,t.accountId,t.date,t.amount,t.section,t.transferGroupId,t.transferLeg])],
  etapa:()=>[state.settings?.emergencyFund,accounts(state),debts(state),upcoming(state),state.weekly],racha:()=>[state.history,state.kpis],fondeo:()=>state.propFirms,evaluaciones:()=>state.propFirms,habit:()=>[budget(state),state.journal?.counts]}[signal.id]?.()??null)};
 const notice=makeNotice({id:"signal:"+signal.id,title:signal.label,detail:signal.status,href:signal.href,level:signal.level,policy:state?"compact":"never",evidence});
 return notice?{...notice,items:list(signal.items),value:signal.value}:null;
}
export function noticeForPendingPlans(state,plan,payday){
 const p=plan?.pendingPlans;if(!p||!(p.count||p.undatedCount))return null;
 const rows=byKey(list(state?.plans?.pending).filter(r=>r.paidTxnId==null&&!r.paid&&r.section!=="ingreso"&&(!validDate(r.dueDate)||r.dueDate<=payday)).map(r=>[r.id,r.name,r.amount,r.dueDate,r.section,r.accountId,r.category,r.saved]));
 const dated=p.count?`${p.count} ${p.count===1?"previsto pendiente":"previstos pendientes"} hasta el cobro.`:"";
 const undated=p.undatedCount?`${p.undatedCount} ${p.undatedCount===1?"previsto":"previstos"} sin fecha válida.`:"";
 return makeNotice({id:"paycheck:pending-plans",title:"Previstos pendientes hasta el cobro",detail:[dated,undated,"Revisa si ya están reservados; el margen sigue provisional."].filter(Boolean).join(" "),href:"#/metas",level:"warn",policy:"compact",evidence:[payday,p,rows]});
}
export function noticeForUnassigned(state){
 const count=state?.accounts?.withoutAccount||0;if(!count)return null;
 const ids=new Set(list(state.accounts?.rows).map(r=>r.id));
 const rows=byKey(rowsOf(state).filter(r=>r.section!=="transferencia"&&r.transferGroupId==null&&r.amount!=null&&!ids.has(r.accountId)).map(r=>[r.id,r.accountId,r.amount,r.date,r.section,r.name,r.monthId]));
 return makeNotice({id:"accounts:unassigned",title:"Movimientos sin cuenta",detail:`${count} ${count===1?"movimiento necesita":"movimientos necesitan"} una cuenta. Revisa antes de usar los saldos.`,href:"#/detalle#sin-cuenta",level:"caution",policy:"compact",evidence:[count,rows]});
}
export function noticeForUpcomingIncomplete(state,rows=obligacionesIncompletas(state)){
 if(!rows.length)return null;
 const raw=[...debts(state),...budget(state).filter(([key])=>key==="fijo")];
 return makeNotice({id:"upcoming:incomplete",title:"Obligaciones por completar",detail:`${rows.length} ${rows.length===1?"obligación necesita datos":"obligaciones necesitan datos"}; pueden faltar vencimientos.`,href:"#/metas",level:"warn",policy:"compact",evidence:[byKey(rows.map(r=>[r.key,r.id,r.name,r.amount,r.balance,r.missing])),raw]});
}
/** Canonical notices plus conditions explicitly known to be resolved.
 * Mere absence is not resolution: a surface may be unmounted or its
 * calculation may have failed. Ignore unknown/neutral results.
 */
export function buildFinancialNoticeSnapshot(state){
 const resolvedIds=new Set();
 if(!state)return {notices:[],resolvedIds,hasState:false};
 const notices=new Map(),add=n=>{if(n&&!notices.has(n.id))notices.set(n.id,n)};
 const completeSnapshot=Array.isArray(state.ledger)&&Array.isArray(state.accounts?.rows)&&Array.isArray(state.debts?.rows)&&Array.isArray(state.budget?.fijo?.lines)&&Array.isArray(state.upcoming?.horizonRows||state.upcoming?.rows)&&Array.isArray(state.plans?.pending);
 for(const fn of [senalesHoy,senalesMetas,senalesCheque,senalesPatrones,senalesPresupuesto]){
  try{
   for(const signal of fn(state)){
    // Multiple screens share signals; hash evidence only for the first one.
    if(!notices.has("signal:"+signal.id))add(noticeForSignal(signal,state));
    if(completeSnapshot&&signal.level==="ok")resolvedIds.add("signal:"+signal.id);
   }
  }catch{/* partial state: never hide unverified alert */}
 }
 add(noticeForUnassigned(state));
 if(Array.isArray(state.accounts?.rows)&&Array.isArray(state.ledger)&&state.accounts.withoutAccount===0)resolvedIds.add("accounts:unassigned");
 const incomplete=obligacionesIncompletas(state);
 add(noticeForUpcomingIncomplete(state,incomplete));
 if(Array.isArray(state.debts?.rows)&&Array.isArray(state.budget?.fijo?.lines)&&incomplete.length===0)resolvedIds.add("upcoming:incomplete");
 try{
  const input={...paycheckDefaults(state),...Object.fromEntries(Object.entries(state.settings?.paycheck||{}).filter(([,v])=>v!=null).map(([k,v])=>[k,String(v)]))};
  const plan=planPaycheck(state,input);
  add(noticeForPendingPlans(state,plan,input.payday));
  if(Array.isArray(state.plans?.pending)&&!plan.error&&plan.pendingPlans?.count===0&&plan.pendingPlans?.undatedCount===0)resolvedIds.add("paycheck:pending-plans");
 }catch{/* incomplete forecast */}
 const conflicts=list(state.settings?.syncConflicts);
 if(conflicts.length)add(makeNotice({id:"sync:conflicts",title:"Cambios que chocaron",detail:"Hay cambios entre dispositivos por revisar. No se pueden ocultar.",href:"#/mas",level:"critical",policy:"never",evidence:conflicts.length}));
 const simultaneous=list(state.planConfirmationConflicts).filter(r=>r.pending);
 if(simultaneous.length)add(makeNotice({id:"reconciliation:confirmations",title:"Confirmaciones simultáneas",detail:"Hay movimientos vinculados que requieren una decisión explícita.",href:"#/detalle#duplicados",level:"critical",policy:"never",evidence:simultaneous.length}));
 return {notices:[...notices.values()],resolvedIds,hasState:true};
}
/** Cloud connectivity can change several times without a new financial
 * snapshot. This cheap overlay keeps protections live without recomputing
 * forecasts or hashing the ledger again. */
export function overlaySyncNotice(financial,state,bankReview){
 const {notices,resolvedIds,hasState}=financial;
 if(!hasState||(!bankReview&&state!=="error"&&state!=="choose"))return {notices,resolvedIds};
 const blocked=makeNotice({id:"sync:blocked",title:"Sincronización por revisar",detail:"Revisa la conexión del hogar. Este aviso no se oculta.",href:"#/mas",level:"critical",policy:"never",evidence:[state,Boolean(bankReview)]});
 // Preserve the historical order of the catalog, including protected items.
 const index=notices.findIndex(n=>n.id==="reconciliation:confirmations");
 return {notices:index===-1?[...notices,blocked]:[...notices.slice(0,index),blocked,...notices.slice(index)],resolvedIds};
}
export function buildNoticeSnapshot(state,status=null){
 return overlaySyncNotice(buildFinancialNoticeSnapshot(state),status?.state,Boolean(status?.bankReview));
}
export function buildNoticeCatalog(state,status=null){
 return buildNoticeSnapshot(state,status).notices;
}
const Context=createContext(null),disabled=createNoticeStore({scope:null});
const browserStorage=key=>{try{return globalThis[key]||null;}catch{return null;}};
function memory(){const values=new Map();return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};}
function scopeFor(state,status,demo){
 if(!state?.household||demo)return null;
 const user=usuarioActualId();if(user&&typeof user==="string")return "cloud:"+noticeRevision(user);
 if(getConfig()||!["off","needs-config"].includes(status?.state))return null;
 const {id,name}=state.household;return id!=null&&typeof name==="string"?"local:"+noticeRevision([id,name]):null;
}
export function NoticeProvider({state,demo=false,children}){
 const sync=useSyncStatus(),scope=scopeFor(state,sync,demo);
 const store=useMemo(()=>demo?createNoticeStore({scope:"preview",local:memory(),session:memory()}):scope?createNoticeStore({scope,local:browserStorage("localStorage"),session:browserStorage("sessionStorage")}):disabled,[scope,demo]);
 useLayoutEffect(()=>scope&&!demo?setActiveNoticeStore(store):undefined,[scope,demo,store]);
 const version=useSyncExternalStore(store.subscribe,store.snapshot,store.snapshot);
 // Registry scoped by store identity. On account switch old mounted page
 // descriptors cannot be admitted to the new household's catalog.
 const [registry,setRegistry]=useState(()=>new Map());
 const register=useCallback((notice)=>{
  if(!notice)return ()=>{};
  const token={};setRegistry(previous=>{const next=new Map(previous);next.set(token,{store,notice});return next});
  return ()=>setRegistry(previous=>{const next=new Map(previous);next.delete(token);return next;});
 },[store]);
 // App installs a new computed payload on reload, save, cloud data changes
 // and day rollover. Connection/pending stamps alone are not model changes.
 const financial=useMemo(()=>buildFinancialNoticeSnapshot(state),[state]);
 const syncState=sync?.state,bankReview=Boolean(sync?.bankReview);
 const {notices:catalog,resolvedIds}=useMemo(()=>overlaySyncNotice(financial,syncState,bankReview),[financial,syncState,bankReview]);
 const descriptors=useMemo(()=>{const merged=new Map(catalog.map(n=>[n.id,n]));for(const item of registry.values())if(item.store===store)merged.set(item.notice.id,item.notice);return [...merged.values()];},[catalog,registry,store]);
 useEffect(()=>{store.reconcile(descriptors,resolvedIds)},[store,descriptors,resolvedIds]);
 const notices=useMemo(()=>descriptors.map(n=>({...n,...store.visibility(n),read:store.isRead(n)})),[store,descriptors,version]);
 const api=useMemo(()=>({notices,hide:store.hide,restore:store.restore,restoreAll:store.restoreAll,hideAll:(mode,ids)=>store.hideAll(ids?descriptors.filter(n=>ids.has(n.id)):descriptors,mode),activeCount:notices.filter(n=>!n.hidden).length,hiddenCount:notices.filter(n=>n.hidden).length,store,register,lastHidden:store.lastHidden(),displayPrefs:store.displayPrefs(),saveDisplayPrefs:store.saveDisplayPrefs,markRead:store.markRead}),[notices,store,register,descriptors]);
 return React.createElement(Context.Provider,{value:api},children);
}
export function useNoticeCenter(state){
 const center=useContext(Context);return center||{notices:[],activeCount:0,hiddenCount:0,hide:()=>false,hideAll:()=>0,restore:()=>false,restoreAll:()=>false};
}
export function useNoticeVisibility(notice,state){
 const center=useContext(Context),register=center?.register;
 const id=notice?.id,revision=notice?.revision,title=notice?.title,detail=notice?.detail,href=notice?.href,level=notice?.level,policy=notice?.policy;
 useEffect(()=>register&&notice?register(notice):undefined,[register,id,revision,title,detail,href,level,policy]);
 return {...(center?.store.visibility(notice)||{hidden:false,hiddenUntil:null,hiddenMode:null}),hide:mode=>center?.store.hide(notice,mode)??false,restore:()=>center?.store.restore(id)??false};
}
