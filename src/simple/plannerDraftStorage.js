import { getConfig, getStatus, usuarioBorradorId } from "../sync/cloud.js";
import { HOUSEHOLD_GENERATION_KEY } from "../clientStore.js";
import { noticeRevision } from "../noticeStore.js";
import { hasPlannerContent, paycheckPeriods } from "../../server/assistedPlanning.js";

const PREFIX="panel-financiero-assistant-plan-v1:";
export const draftStorage=()=>{try{return globalThis.localStorage||null;}catch{return null;}};
export function plannerScope(state) {
  const storage=draftStorage();if(!state?.household||!storage)return null;
  try {
    const generation=storage.getItem(HOUSEHOLD_GENERATION_KEY),config=getConfig();
    if(config){
      const owner=usuarioBorradorId();
      if(!owner)return null;
      return noticeRevision(["cloud",config.url,owner,generation]);
    }
    if(!["off","needs-config"].includes(getStatus()?.state))return null;
    return noticeRevision(["local",state.household.id,state.household.name,generation]);
  }catch{return null;}
}
export const plannerDraftKey=(scope,monthId,week)=>scope&&Number.isSafeInteger(monthId)&&(["all",1,2,3,4].includes(week)||typeof week==="string"&&/^pay:\d{4}-\d{2}-\d{2}$/.test(week))?PREFIX+scope+":"+monthId+":"+week:null;
const templateKey=scope=>scope?PREFIX+scope+":templates":null;
const blank=()=>({version:1,rows:[],input:"",opening:""});
const field=(v,max=300)=>typeof v==="string"?v.slice(0,max):"";
function cleanRow(r) {
  if(!r||typeof r.id!=="string"||!/^[a-f0-9]{32}$/.test(r.id))return null;
  return {id:r.id,section:field(r.section,30),name:field(r.name),amount:field(r.amount,30),date:field(r.date,10),cadence:field(r.cadence,10),future:r.future===true,category:field(r.category),accountId:Number.isSafeInteger(r.accountId)?r.accountId:null,toAccountId:Number.isSafeInteger(r.toAccountId)?r.toAccountId:null,source:field(r.source),sourceKey:field(r.sourceKey)};
}
export function readPlannerDraft(key,storage=draftStorage()){
  if(!key||!storage)return {document:blank(),raw:null,error:"No se pudo identificar el perfil para recuperar el borrador."};
  try{
    const raw=storage.getItem(key);
    if(raw==null)return {document:blank(),raw,error:""};
    const doc=JSON.parse(raw);
    if(doc?.version!==1||!Array.isArray(doc.rows)||doc.rows.length>200)return {document:blank(),raw,error:"Borrador anterior no reconocido. No se sobrescribió."};
    const rows=doc.rows.map(cleanRow);if(rows.some(r=>r==null)||new Set(rows.map(r=>r.id)).size!==rows.length)return {document:blank(),raw,error:"Identidades de borrador no válidas. No se sobrescribió."};
    return {document:{version:1,rows,input:field(doc.input,10000),opening:field(doc.opening,30)},raw,error:""};
  }catch{return {document:blank(),raw:null,error:"No se pudo leer el borrador."};}
}
export function writePlannerDraft(key,doc,expectedRaw,storage=draftStorage()) {
  if(!key||!storage)return {ok:false,raw:expectedRaw};
  try{
    if(storage.getItem(key)!==expectedRaw)return {ok:false,raw:expectedRaw};
    if(doc===null)storage.removeItem(key);else storage.setItem(key,JSON.stringify(doc));
    const raw=doc===null?null:JSON.stringify(doc);
    return {ok:storage.getItem(key)===raw,raw};
  }catch{return {ok:false,raw:expectedRaw};}
}
export function readPlannerTemplates(scope) {
  return readPlannerDraft(templateKey(scope));
}
export function savePlannerTemplates(scope,rows) {
  const key=templateKey(scope),prior=readPlannerDraft(key);
  if(!key||prior.error)return false;
  const merged=new Map(prior.document.rows.map(row=>[row.id,row]));
  for(const row of rows.filter(row=>row.future&&hasPlannerContent(row)))merged.set(row.id,row);
  if(merged.size>200)return false;
  return writePlannerDraft(key,{...blank(),rows:[...merged.values()]},prior.raw).ok;
}
export function removePlannerTemplate(scope,id) {
  const key=templateKey(scope),prior=readPlannerDraft(key);
  if(!key||prior.error)return false;
  return writePlannerDraft(key,{...blank(),rows:prior.document.rows.filter(r=>r.id!==id)},prior.raw).ok;
}
export function hasAssistedDraft(state){
  const scope=plannerScope(state),month=state?.activeMonth;
  if(!scope||!month)return false;
  return assistedDraftWeek(state,month.id)!=null;
}
export function assistedDraftWeek(state,monthId=state?.activeMonth?.id){
  const scope=plannerScope(state);
  const month=[...(state?.months?.plan||[]),...(state?.months?.history||[]),state?.activeMonth].find(item=>item?.id===monthId);
  const periods=month?paycheckPeriods(month).map(row=>row.key):[];
  return ["all",1,2,3,4,...periods].find(week=>{
    const doc=readPlannerDraft(plannerDraftKey(scope,monthId,week)).document;
    return doc.rows.some(hasPlannerContent)||Boolean(doc.input.trim()||doc.opening.trim());
  })??null;
}
