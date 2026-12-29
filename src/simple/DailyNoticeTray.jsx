import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useNoticeCenter } from "../noticeCenter.js";
import { hasNoticeControl } from "../NoticeControls.jsx";
import { listaEspera } from "./conducta.js";
import { tarjetaCierre } from "./cierreDia.js";
import { hasAssistedDraft } from "./plannerDraftStorage.js";
import { simpleRoute } from "./routes.js";
import { horaCierrePorDia } from "../../supabase/functions/ritmo-push/horarioCierre.js";
import "./daily-notices.css";

const urgent = n => n.level === "warn" || n.level === "critical";
const priority = n => n.level === "critical" ? 0 : urgent(n) ? 1 : 2;
const sort = list => [...list].sort((a,b) => priority(a)-priority(b) || a.title.localeCompare(b.title,"es"));
const countLabel = rows => {
  const n=rows.filter(urgent).length;
  return [n && `${n} ${n===1?"urgente":"urgentes"}`,rows.length-n && `${rows.length-n} por revisar`].filter(Boolean).join(" · ");
};
const shortDate=iso=>{const m=String(iso||"").match(/^(\d{4})-(\d{2})-(\d{2})$/);return m?`${Number(m[3])} ${["ene","feb","mar","abr","may","jun","jul","ago","sept","oct","nov","dic"][Number(m[2])-1]||m[2]} ${m[1]}`:String(iso||"");};
const actionLabel = notice => {
  if (/(deudas|pasivos)/.test(notice.href||"")) return "Ver deudas";
  if (/(cheque|proximos|metas$)/.test(notice.href||"")) return "Revisar pagos";
  if (/(presupuesto)/.test(notice.href||"")) return "Revisar presupuesto";
  if (/(detalle|cuentas)/.test(notice.href||"")) return "Revisar movimientos";
  if (notice.id.startsWith("sync:")) return "Revisar conexión";
  return "Ver origen";
};
// Header previews never include amounts. The expanded view uses a device
// preference and masks monetary literals instead of treating a missing value as zero.
const privateDetail = text => String(text||"").replace(/[-+−]?\s*(?:US\$|\$|USD\s+)[\s−-]*\d[\d,.]*/gi," importe oculto");
function NoticeIcon(){return <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 7h16v12H4zM4 7l4-4h8l4 4M4 13h5l2 2h2l2-2h5" strokeLinejoin="round"/></svg>;}

function NoticeRow({notice, hidden, showAmounts, today, center, onChange, onNavigate}){
  return <li className="pf-daily-notice" data-notice-id={notice.id} data-level={notice.level}>
    <div className="pf-daily-notice-copy">
      <div className="pf-daily-notice-meta"><span>{notice.level==="critical"?"Protegido":urgent(notice)?"Urgente":"Por revisar"}</span><span>{hidden?"Oculto temporalmente":notice.read?"Leído":"Sin leer"}</span></div>
      <strong>{notice.title}</strong>
      {notice.detail?<p>{showAmounts?notice.detail:privateDetail(notice.detail)}</p>:null}
      {showAmounts&&notice.value&&notice.value!=="—"&&!String(notice.detail||"").includes(notice.value)?<strong className="pf-daily-num">{notice.value}</strong>:null}
      {Array.isArray(notice.items)&&notice.items.length?<ul className="pf-daily-subitems">{notice.items.map((item,index)=><li key={index}>{item.label}{item.value?<span>{showAmounts?item.value:privateDetail(item.value)}</span>:null}</li>)}</ul>:null}
      {today?<small>Datos del {shortDate(today)}</small>:null}
      {!hasNoticeControl(notice)?<small>Este aviso protege datos y permanece visible.</small>:null}
      {hidden?<button className="pf-daily-small" type="button" onClick={()=>onChange("restore",notice)} aria-label={`Restaurar ${notice.title}`}>Restaurar</button>:<div className="pf-daily-actions">
        {notice.href?<a className="pf-daily-small" href={notice.href} onClick={onNavigate} aria-label={`${actionLabel(notice)}: ${notice.title}`}>{actionLabel(notice)} <span aria-hidden="true">→</span></a>:null}
        {!notice.read&&center.markRead?<button type="button" className="pf-daily-small" onClick={()=>onChange("read",notice)}>Marcar leído</button>:null}
      </div>}
    </div>
    {!hidden&&hasNoticeControl(notice)?<button type="button" title="Ocultar durante 24 horas" className="pf-daily-close" aria-label={`Ocultar ${notice.title}`} onClick={()=>onChange("hide",notice)}>×</button>:null}
  </li>;
}

function NoticeList({rows,center,today,forcePrivate=false,suggestion=null,onNavigate=undefined}){
  const [hidden,setHidden]=useState(false),[feedback,setFeedback]=useState(null);
  const tab=useRef(null);
  const visible=sort(rows.filter(n=>!n.hidden)),ocultas=sort(rows.filter(n=>n.hidden)),list=hidden?ocultas:visible;
  const showAmounts=Boolean(center.displayPrefs?.showAmounts)&&!forcePrivate;
  const focusTab=()=>tab.current?.focus({preventScroll:true});
  const change=(action,notice)=>{
    let ok=false;
    if(action==="hide"){ok=center.hide(notice,"24h");}
    else if(action==="restore"){ok=center.restore(notice.id);}
    else if(action==="read")ok=center.markRead?.(notice);
    setFeedback(ok?{text:action==="hide"?"Aviso oculto durante 24 horas. El origen no cambió.":action==="restore"?"Aviso restaurado.":"Marcado como leído. Sigue activo hasta resolverse.",ok:true}:{text:"No se pudo guardar la preferencia de este aparato.",ok:false});
    focusTab();
  };
  const undo=rows.find(n=>n.id===center.lastHidden?.id&&n.revision===center.lastHidden?.revision&&n.hidden);
  return <div className="pf-daily-tray-content">
    <div className="pf-daily-tray-tabs" role="group" aria-label="Mostrar avisos">
      <button ref={!hidden?tab:null} type="button" aria-pressed={!hidden} onClick={()=>setHidden(false)}>Activas <b>{visible.length}</b></button>
      <button ref={hidden?tab:null} type="button" aria-pressed={hidden} onClick={()=>setHidden(true)}>Ocultas <b>{ocultas.length}</b></button>
    </div>
    {feedback||undo?<div className="pf-daily-feedback" role={feedback?.ok===false?"alert":"status"}><span>{feedback?.text||"Último aviso oculto."}</span>{undo?<button type="button" className="pf-daily-small" onClick={()=>change("restore",undo)}>Deshacer</button>:null}</div>:null}
    {list.length?[
      ["Urgentes",list.filter(urgent)],
      ["Por revisar",list.filter(n=>!urgent(n))]
    ].map(([name,group])=>group.length?<section key={name} className="pf-daily-notice-group" aria-label={name}><h3>{name} · {group.length}</h3><ul>{group.map(notice=><NoticeRow key={notice.id} notice={notice} center={center} hidden={hidden} showAmounts={showAmounts} today={today} onChange={change} onNavigate={onNavigate}/>)}</ul></section>:null):<p className="pf-daily-empty">{hidden?"No hay avisos ocultos.":"No tienes avisos activos en esta vista."}</p>}
    {!hidden&&suggestion?<p className="pf-daily-context"><strong>Ahora</strong> <a href={suggestion.href} onClick={onNavigate}>{suggestion.title} →</a></p>:null}
    <p className="pf-daily-foot">Ocultar o leer no resuelve el origen. Los avisos vuelven si cambia la información o vence la pausa.</p>
  </div>;
}

/** Inline details stay above Para gastar. The lower widget retains the
 * contextual financial facts; this list controls only presentation. */
export function HoyNoticeTray({signals,state,showBalance,showUrgent}){
  const center=useNoticeCenter(state);
  const [open,setOpen]=useState(false),id=useId(),button=useRef(null);
  const ids=new Set(signals.filter(s=>urgent(s)||s.level==="caution").map(s=>"signal:"+s.id));
  const rows=center.notices.filter(n=>ids.has(n.id));
  const visible=sort(rows.filter(n=>!n.hidden)),hidden=rows.filter(n=>n.hidden).length;
  // Preserve the existing non-interruptive rule for informational/caution-only Hoy.
  // Hidden notices remain reachable even when every urgent item is dismissed.
  if(!showUrgent&&!hidden&&!open)return null;
  return <section className="pf-hoy-notices" aria-label="Avisos de Hoy">
    <button ref={button} className="s-aviso-urgente pf-hoy-notice-trigger" type="button" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(v=>!v)}>
      <span className="pf-hoy-notice-count">{countLabel(visible)||"Sin activos"}{hidden?` · ${hidden} ${hidden===1?"oculto":"ocultos"}`:""}</span>
      <span className="pf-hoy-notice-copy">{visible.map(n=>n.title).join(" · ")||"Puedes recuperar los avisos ocultos"}</span>
      <span className="s-aviso-ver">{open?"Ocultar":"Ver"} <span aria-hidden="true">{open?"↑":"↓"}</span></span>
    </button>
    {open?<div id={id} className="pf-hoy-notice-panel" onKeyDown={e=>{if(e.key==="Escape"){e.stopPropagation();setOpen(false);button.current?.focus({preventScroll:true});}}}>
      <NoticeList key={center.store?.scope||"inactive"} rows={rows} center={center} today={state.today} forcePrivate={!showBalance}/>
    </div>:null}
  </section>;
}

/** A single suggestion, only when its source is currently actionable. */
function contextSuggestion(state,route,now){
  if(!state)return null;
  if(simpleRoute(route)?.flow?.id==="plan"&&hasAssistedDraft(state)&&Number.isSafeInteger(state.activeMonth?.id))return {title:"Continuar borrador del presupuesto",href:`#/plan/mes/${state.activeMonth.id}#planificador`};
  if(route?.startsWith("/hoy/retos")&&listaEspera(state,now).items.some(row=>row.estado==="decide"&&Number.isFinite(Date.parse(row.item.creado))&&now.getTime()-Date.parse(row.item.creado)>=48*3600000))return {title:"Ya puedes revisar tu compra en espera",href:"#/hoy/retos#s-espera-title"};
  const localDate=[now.getFullYear(),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");
  if(state.today!==localDate||!Array.isArray(state.journal?.week))return null;
  const c=tarjetaCierre(state.journal,state.today,now),hour=horaCierrePorDia(state.settings?.cierrePorDia,state.today);
  if(!c.closed&&c.date&&(c.noche||(Number.isInteger(hour)&&now.getHours()>=hour)))return {title:"Cierre pendiente",href:"#/hoy/cierre"};
  return null;
}

/** A stable layout slot; only its contents animate. The panel is anchored but
 * not in normal document flow, so expanding cannot move or scroll the page. */
export function DailyNoticeIsland({state,route}){
  const center=useNoticeCenter(state),trigger=useRef(null),wrap=useRef(null),id=useId();
  const [open,setOpen]=useState(false),[arrival,setArrival]=useState(null),[now,setNow]=useState(()=>new Date());
  const rows=center.notices,visible=useMemo(()=>sort(rows.filter(n=>!n.hidden)),[rows]),hidden=rows.filter(n=>n.hidden).length;
  const prev=useRef({scope:null,seen:new Set()}),start=useRef(null),stop=useRef(null);
  const scope=center.store?.scope||null,hasState=Boolean(state);
  const pulse=arrival?.scope===scope?arrival.text:"";
  const suggestion=visible.some(urgent)?null:contextSuggestion(state,route,now);
  useEffect(()=>{
    if(!hasState)return;
    const timer=setInterval(()=>setNow(new Date()),60000);return ()=>clearInterval(timer);
  },[hasState]);
  useEffect(()=>{
    const before=prev.current,keys=visible.map(n=>n.id+":"+n.revision);
    if(before.scope!==scope){clearTimeout(start.current);clearTimeout(stop.current);prev.current={scope,seen:new Set(keys)};start.current=setTimeout(()=>setArrival(null),0);return;}
    if(!scope)return;
    const arrivals=visible.filter(n=>!n.read&&!before.seen.has(n.id+":"+n.revision));
    // A restore is not a new arrival; remember every revision seen on this
    // mounted scope. Aggregate simultaneous changes into one announcement.
    for(const k of keys)before.seen.add(k);
    if(before.seen.size>320)before.seen=new Set([...before.seen].slice(-320));
    if(!arrivals.length)return;
    clearTimeout(start.current);clearTimeout(stop.current);
    start.current=setTimeout(()=>setArrival({scope,text:arrivals.length===1?arrivals[0].title:`${arrivals.length} avisos · ${arrivals[0].title}`}),0);
    stop.current=setTimeout(()=>setArrival(null),3200);
  },[scope,visible]);
  useEffect(()=>()=>{clearTimeout(start.current);clearTimeout(stop.current);},[]);
  useEffect(()=>{
    if(!open)return;
    const outside=e=>{if(!wrap.current?.contains(e.target))setOpen(false);};
    const escape=e=>{if(e.key==="Escape"){e.stopPropagation();setOpen(false);trigger.current?.focus({preventScroll:true});}};
    document.addEventListener("pointerdown",outside,true);
    document.addEventListener("keydown",escape);
    return ()=>{document.removeEventListener("pointerdown",outside,true);document.removeEventListener("keydown",escape);};
  },[open]);
  // The visible count is all active notices; no duplicate bell elsewhere.
  return <div ref={wrap} className="pf-island-wrap">
    <button className={`pf-island-trigger${visible.some(urgent)?" is-urgent":""}${pulse&&!open?" is-pulse":""}${!visible.length&&!hidden&&!suggestion?" is-idle":""}`} ref={trigger} type="button" aria-label={`Avisos del panel: ${visible.length} activos, ${hidden} ocultos`} aria-expanded={open} aria-controls={id} onClick={()=>setOpen(v=>!v)}>
      <NoticeIcon/><span className="pf-island-text">{pulse&&!open?pulse:visible.some(urgent)?`${visible.filter(urgent).length} urgente${visible.filter(urgent).length===1?"":"s"}`:visible.length?"Por revisar":suggestion?"Ahora":hidden?"Ocultas":"Modo diario"}</span>
      {visible.length?<b className="pf-island-badge">{visible.length}</b>:hidden?<b className="pf-island-badge">{hidden}</b>:null}
    </button>
    {pulse&&!open?<span className="pf-island-preview" aria-hidden="true">{pulse}</span>:null}
    <span className="pf-daily-sr" aria-live="polite">{pulse}</span>
    {open?<div id={id} className="pf-island-popup" role="region" aria-label="Avisos del panel">
      <div className="pf-island-head"><strong>Avisos del panel</strong><button type="button" className="pf-daily-close" aria-label="Cerrar avisos" onClick={()=>{setOpen(false);trigger.current?.focus({preventScroll:true});}}>×</button></div>
      <NoticeList key={scope||"inactive"} rows={rows} center={center} today={state?.today} suggestion={suggestion} onNavigate={event=>{if(!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey)setOpen(false);}}/>
    </div>:null}
  </div>;
}
