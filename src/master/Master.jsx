import { createContext, useContext, useState } from "react";
import {immersiveHref} from "./immersiveRoutes.js";
import flowMap from "./flowMap.json";
export {approvedOrder,loadProNav,saveProNav} from "./patrimonialNav.js";
import {loadLayoutPrefs,saveLayoutPrefs} from "./layoutPrefs.js";
const FLOW="panel-financiero-workflow";
export const approvedLabels={"/hoy":"Modo diario","/cheque":"Cheque y distribución","/mes":"Mes · registrar","/detalle":"Movimientos · revisión","/presupuesto":"Límites por semana","/deudas":"Acreedores y pagos","/simulador":"Simulador de deuda","/etapas":"Etapas del plan","/proximos":"Próximos pagos","/anual":"Resumen anual","/panorama":"Panorama","/cuentas":"Cuentas","/mapa-bancario":"Mapa bancario","/balance":"Balance patrimonial","/mapa-financiero":"Mapa financiero","/equity":"Capital","/prop-firms":"Fondeo","/ajustes":"Ajustes","/categorias":"Categorías","/ayuda":"Guía y respaldo"};
export const tabOrder={hoy:["resumen","anotar","cierre","rutina","patrones","retos"],plan:["cheque","presupuesto","pendientes","varios","mes","movimientos"],deudas:["pasivos","pagos-fijos","simulador"],metas:["resumen-metas","etapas","proximos","apartar","ideas","anual"],patrimonio:["panorama","cuentas","balance","capital","fondeo"],herramientas:["todas","ajustes","categorias","guia"]};
export function getMasterPref(key,fallback="actual"){try{return localStorage.getItem(key)||fallback;}catch{return fallback;}}
export function setMasterPref(key,value){try{localStorage.setItem(key,value)}catch{/* Preference remains local to session if storage is unavailable. */}}
export function useMasterPrefs(){
 const [prefs,setPrefs]=useState(loadLayoutPrefs);
 return {powerhouse:prefs.full==="patrimonial",daily:prefs.daily==="v3",
   setPowerhouse:(value)=>setPrefs(prev=>saveLayoutPrefs({...prev,full:value?"patrimonial":"actual"})),
   setDaily:(value)=>setPrefs(prev=>saveLayoutPrefs({...prev,daily:value?"v3":"actual"}))};
}
const Context=createContext({powerhouse:false,daily:false,route:"",setPowerhouse:()=>{},setDaily:()=>{}});
export const MasterContext=Context;
export const useMaster=()=>useContext(Context);
const routeBase=route=>route?.startsWith("/mes/")?"/mes":route?.startsWith("/presupuesto/")?"/presupuesto":route||"";
function flowKey(route){const keys=Object.entries(flowMap).filter(([,f])=>f.steps.some(s=>s[0]===route)).map(([k])=>k);return {keys,selected:keys.includes(getMasterPref(FLOW,""))?getMasterPref(FLOW,""):keys[0]};}
function flowLink(key,path){setMasterPref(FLOW,key);return "#"+path;}
export function WorkflowBar(){
 const {powerhouse,route}=useMaster();const current=routeBase(route);
 const [local,setLocal]=useState(null);if(!powerhouse)return null;
 if(current==="/panorama")return <section className="ph-workflow ph-workflow-hub" aria-label="Recorridos de trabajo"><div className="ph-flow-header"><div><b>Recorridos de trabajo</b><small>Elige una tarea; todos los módulos siguen disponibles.</small></div></div><div className="ph-flow-hub-list">{Object.entries(flowMap).filter(([k])=>k!=="tools").map(([k,f],i)=><a key={k} href={"#"+f.steps[0][0]} onClick={()=>flowLink(k,f.steps[0][0])}><span className="ph-step-number">{String(i+1).padStart(2,"0")}</span><span><b>{f.title}</b><small>{f.steps[0][1]} → {f.steps.at(-1)[1]}</small></span><strong>→</strong></a>)}</div></section>;
 const {keys,selected}=flowKey(current);if(!keys.length)return null;
 const key=keys.includes(local)?local:selected;const f=flowMap[key],active=f.steps.findIndex(s=>s[0]===current);
 const content=<><div className="ph-flow-header"><div><b>{f.title}</b><small>{f.intro}</small></div>{keys.length>1?<label className="ph-flow-context"><span>Recorrido</span><select aria-label="Recorrido de trabajo" value={key} onChange={e=>{setLocal(e.target.value);setMasterPref(FLOW,e.target.value)}}>{keys.map(k=><option key={k} value={k}>{flowMap[k].short}</option>)}</select></label>:<span className="ph-flow-counter">Vista {active+1} / {f.steps.length}</span>}</div><nav className="ph-steps" aria-label="Pasos del recorrido">{f.steps.map((s,i)=><a key={s[0]} href={"#"+s[0]} aria-current={i===active?"step":undefined} onClick={()=>flowLink(key,s[0])}><span className="ph-step-number">{String(i+1).padStart(2,"0")}</span><span><b>{s[1]}</b><small>{s[2]}</small></span></a>)}</nav></>;
 return <section className="ph-workflow" aria-label="Recorridos de trabajo"><div className="ph-desktop-flow">{content}</div><details className="ph-mobile-flow"><summary>{f.title} · ver recorrido <span>⌄</span></summary>{content}</details></section>
}
export function MasterPickers({simple=false}){
 const p=useMaster();const cls=simple?"s-card pf-master-appearance":"panel ph-master-appearance";const group=(title,value,set,alt)=><div><strong>{title}</strong><div className={simple?"s-seg":"ph-master-version"} role="group" aria-label={title}><button type="button" className={simple?(!value?"is-on":""):(!value?"":"ghost")} aria-pressed={!value} onClick={()=>set(false)}>Actual</button><button type="button" className={simple?(value?"is-on":""):(value?"":"ghost")} aria-pressed={value} onClick={()=>set(true)}>{alt}</button></div></div>;
 return <section className={cls}><h2>Experiencia de uso</h2><p className="hint">Preferencias independientes de este dispositivo. No cambian tus datos, funciones ni rutas.</p><div className="ph-master-appearance-grid">{group("Diseño del modo diario",p.daily,p.setDaily,"V3 compacta")}{group("Diseño del Panel completo",(p.actualPowerhouse??p.powerhouse),p.setPowerhouse,"Patrimonial")}</div></section>;
}

// Only the optional full-panel layout exposes links into the daily planning module.
export function PatrimonialPlanningLinks(){
 const {powerhouse}=useMaster();
 if(!powerhouse)return null;
 return <nav className="pat-related-views" aria-label="Planificación relacionada"><span>Planificación</span><a href={immersiveHref("#/metas")}>Ingresos y gastos previstos ↗</a><a href={immersiveHref("#/metas/apartar")}>Apartados ↗</a><a href={immersiveHref("#/metas/ideas")}>Ideas sin fecha ↗</a></nav>;
}
