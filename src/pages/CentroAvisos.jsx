import {useEffect,useMemo,useRef,useState} from "react";
import {useNoticeCenter} from "../noticeCenter.js";
import {amPm} from "../format.js";
import "./centro-avisos.css";

const LEVELS={critical:[0,"Crítico","danger"],error:[0,"Error","danger"],warn:[1,"Atención","warning"],warning:[1,"Atención","warning"],caution:[2,"Por revisar","warning"],info:[3,"Información","neutral"],neutral:[3,"Información","neutral"],ok:[4,"En orden","success"],success:[4,"En orden","success"]};
const levelOf=notice=>LEVELS[notice.level]||LEVELS.info;
const normalize=value=>String(value??"").normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase();
const plural=(n,one,many)=>`${n} ${n===1?one:many}`;
const protectedNotice=notice=>notice.policy==="never"||notice.level==="critical";
const temporarilyHidden=notice=>!protectedNotice(notice)&&Boolean(notice.hidden);
const canHide=notice=>!protectedNotice(notice)&&(notice.policy==="hide"||notice.policy==="compact");
const route=href=>typeof href==="string"&&href.startsWith("#/")?href:null;
const SOURCES={
 sync:"Sincronización",reconciliation:"Revisión de datos",accounts:"Cuentas",upcoming:"Obligaciones",paycheck:"Cheque",day:"Panel",
 "signal:plan":"Presupuesto","signal:payday":"Cheque","signal:semana":"Obligaciones","signal:atraso":"Deudas","signal:avalanche":"Deudas",
 "signal:buffer":"Metas","signal:liquidez":"Patrimonio","signal:etapa":"Metas","signal:racha":"Patrimonio","signal:fondeo":"Trading",
 "signal:evaluaciones":"Trading","signal:habit":"Presupuesto"
};
const sourceOf=n=>SOURCES[n.id]||SOURCES[String(n.id).split(":")[0]]||"Otras vistas";
const groupOf=(n,hidden)=>hidden?(n.policy==="compact"?"reduced":"hidden"):protectedNotice(n)?"protected":levelOf(n)[0]<=2?"review":"info";
const GROUPS={protected:"Protegidos",review:"Requieren atención",info:"Información",reduced:"Reducidos",hidden:"Ocultos"};
function remainingLabel(notice,now){
  if(notice.hiddenMode==="session"||!Number.isFinite(notice.hiddenUntil))return null;
  const min=Math.max(0,Math.ceil((notice.hiddenUntil-now)/60000));
  if(min===0)return "Venciendo";
  if(min<60)return `Quedan ${min} min`;
  const hours=Math.floor(min/60),rest=min%60;
  return `Quedan ${hours} h${rest?` ${rest} min`:""}`;
}
function untilLabel(notice){
  if(notice.hiddenMode==="session")return "Hasta cerrar esta sesión";
  const until=new Date(notice.hiddenUntil);
  if(!notice.hiddenUntil||!Number.isFinite(until.getTime()))return "Temporal";
  return `Hasta ${amPm(new Intl.DateTimeFormat("es",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit",hour12:true}).format(until))}`;
}
function StatusMark({level}) {
  return <span className={`nc-status-mark is-${level}`} aria-hidden="true">
    <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      {level==="danger"||level==="warning"?<><path d="M10 2.8 18 16.4H2z"/><path d="M10 7v4"/><circle cx="10" cy="13.4" r=".6" fill="currentColor"/></>:level==="success"?<><circle cx="10" cy="10" r="7.5"/><path d="m6.5 10 2.4 2.6 5-5.4"/></>:<><circle cx="10" cy="10" r="7.5"/><path d="M10 9v4.5"/><circle cx="10" cy="6.5" r=".6" fill="currentColor"/></>}
    </svg>
  </span>;
}

function NoticeRow({notice,showHidden,onHide,onRestore,now}){
  const [,label,tone]=levelOf(notice),protectedRow=protectedNotice(notice),compact=notice.policy==="compact";
  const href=route(notice.href);
  return <li className={`nc-notice is-${tone}`} data-policy={notice.policy} data-notice-id={notice.id}>
    <div className="nc-notice-main">
      <StatusMark level={tone}/>
      <div className="nc-notice-copy">
        <div className="nc-notice-meta"><span>{sourceOf(notice)}</span><span className={`nc-chip is-${tone}`}>{label}</span></div><div className="nc-notice-title"><strong>{notice.title}</strong></div>
        {notice.detail?<p>{notice.detail}</p>:null}
        {protectedRow?<small className="nc-protected">Protegido · permanece visible</small>:null}
        {showHidden?<small className="nc-hidden-line"><strong>{compact?"Reducido":"Oculto"}</strong> · {untilLabel(notice)}{remainingLabel(notice,now)?<span className="nc-remaining">{remainingLabel(notice,now)}</span>:null}</small>:compact?<small className="nc-protected">Puede reducirse, no desaparecer.</small>:null}
      </div>
    </div>
    <div className="nc-notice-actions">
      {href?<a className="nc-origin" href={href} aria-label={`Abrir origen de ${notice.title}`}>Ver origen <span aria-hidden="true">↗</span></a>:null}
      {showHidden?<button type="button" className="ghost nc-button nc-restore" onClick={()=>onRestore(notice.id)} aria-label={`Restaurar ${notice.title}`}>Restaurar</button>:canHide(notice)?<button type="button" className="ghost nc-button" onClick={()=>onHide(notice)} aria-label={`${compact?"Reducir":"Ocultar"} temporalmente ${notice.title}`}>{compact?"Reducir":"Ocultar"}</button>:null}
    </div>
  </li>;
}

/** One center for layout preferences, not a second financial/notification store. */
export default function CentroAvisos({state}){
  const {notices=[],hide,hideAll,restore,restoreAll}=useNoticeCenter(state);
  const [tab,setTab]=useState("active"),[mode,setMode]=useState("day"),[query,setQuery]=useState(""),[feedback,setFeedback]=useState(null),[source,setSource]=useState(""),[priority,setPriority]=useState(""),[now,setNow]=useState(()=>Date.now());
  const listHeading=useRef(null),search=useRef(null),focusFrame=useRef(0);
  useEffect(()=>()=>cancelAnimationFrame(focusFrame.current),[]);
  const active=notices.filter(notice=>!temporarilyHidden(notice)),hidden=notices.filter(temporarilyHidden);
  const protectedCount=active.filter(protectedNotice).length;
  const sorted=useMemo(()=>[...notices].sort((a,b)=>Number(protectedNotice(b))-Number(protectedNotice(a))||levelOf(a)[0]-levelOf(b)[0]||String(a.title).localeCompare(String(b.title),"es")),[notices]);
  const showingHidden=tab==="hidden",q=normalize(query.trim());
  const subset=showingHidden?hidden:active;
  const sources=[...new Set(subset.map(sourceOf))].sort((a,b)=>a.localeCompare(b,"es"));
  const groups=(showingHidden?["reduced","hidden"]:["protected","review","info"]);
  const groupCount=key=>subset.filter(n=>groupOf(n,showingHidden)===key).length;
  const rows=sorted.filter(notice=>(showingHidden?temporarilyHidden(notice):!temporarilyHidden(notice))&&(!source||sourceOf(notice)===source)&&(!priority||groupOf(notice,showingHidden)===priority)&&(!q||normalize(`${notice.title} ${notice.detail??""} ${levelOf(notice)[1]} ${sourceOf(notice)}`).includes(q)));
  const nextExpiry=hidden.filter(n=>Number.isFinite(n.hiddenUntil)&&n.hiddenUntil>now).sort((a,b)=>a.hiddenUntil-b.hiddenUntil)[0];
  const hasTimed=hidden.some(n=>Number.isFinite(n.hiddenUntil));
  useEffect(()=>{if(!hasTimed)return;setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),60000);return ()=>clearInterval(timer);},[hasTimed]);
  const switchTab=next=>{setTab(next);setSource("");setPriority("");setFeedback(null);};
  const filtered=Boolean(q||source||priority);
  const eligibleRows=(filtered?rows:active).filter(canHide),eligibleCount=eligibleRows.length;
  const restoreCount=filtered?rows.length:hidden.length;
  const focusList=()=>{
    cancelAnimationFrame(focusFrame.current);
    const origin=document.activeElement;
    focusFrame.current=requestAnimationFrame(()=>{
      const heading=listHeading.current;
      if(!heading)return;
      const focused=document.activeElement;
      // The user may have reached another control while a slow frame was
      // pending. Restore list focus only if the action still owns it or
      // removing its row reset the browser to the document body.
      if(focused!==origin&&focused!==document.body&&focused!==document.documentElement&&focused!==heading)return;
      // Native focus may start a smooth scroll that survives a rapid Back.
      // Move focus without scrolling, then reveal it immediately if needed.
      heading.focus({preventScroll:true});
      const rect=heading.getBoundingClientRect();
      const top=document.querySelector(".s-top,.shell-top")?.getBoundingClientRect().bottom||0;
      const dock=document.querySelector(".s-flows-bottom,.im-mobile-dock")?.getBoundingClientRect();
      const bottom=dock?.height?dock.top:innerHeight;
      if(rect.top<top||rect.bottom>bottom)heading.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"});
    });
  };
  const inform=(ok,message)=>setFeedback({ok,message});
  const hideOne=notice=>{const ok=hide(notice,mode);inform(ok,ok?(notice.policy==="compact"?"Aviso reducido temporalmente.":"Aviso oculto temporalmente."):"No se pudo guardar la preferencia. El aviso sigue visible.");focusList();};
  const restoreOne=id=>{const ok=restore(id);inform(ok,ok?"Aviso restaurado.":"No se pudo eliminar la preferencia guardada. Revisa el almacenamiento del navegador.");focusList();};
  const hideAvailable=()=>{const n=hideAll(mode,filtered?new Set(eligibleRows.map(n=>n.id)):null);inform(n===eligibleCount,n===eligibleCount?`${plural(n,"aviso reducido u oculto","avisos reducidos u ocultos")} temporalmente.`:`Solo se cambiaron ${n} de ${eligibleCount} avisos. Revisa el almacenamiento del navegador.`);focusList();};
  const restoreEverything=()=>{
    if(filtered){
      const n=rows.reduce((total,notice)=>total+Number(restore(notice.id)),0);
      inform(n===restoreCount,n===restoreCount?"Preferencias temporales restauradas.":`Solo se restauraron ${n} de ${restoreCount} avisos. Revisa el almacenamiento del navegador.`);
    }else{
      const ok=restoreAll();inform(ok,ok?"Preferencias temporales restauradas.":"No se pudieron eliminar todas las preferencias guardadas.");
    }
    focusList();
  };
  return <main className="notice-center" aria-labelledby="nc-title">
    <section className="nc-card nc-overview">
      <div><p className="nc-eyebrow">Control de presentación</p><h1 id="nc-title" tabIndex={-1} data-notice-center-heading>Centro de avisos</h1><p>Oculta o reduce avisos por un tiempo y restáuralos aquí.</p></div>
      <div className="nc-counts" role="status">
        <div><strong>{active.length}</strong><span>Activos</span></div>
        <div><strong>{hidden.length}</strong><span>Temporales</span></div>
        <div><strong>{protectedCount}</strong><span>Protegidos</span></div>
      </div>
      {nextExpiry?<p className="nc-next-expiry"><strong>Próximo regreso</strong><span>{untilLabel(nextExpiry)} · {remainingLabel(nextExpiry,now)}</span></p>:null}
      <p className="nc-safety"><svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M10 2.5 3.5 5v4.8c0 3.7 2.7 6.3 6.5 8 3.8-1.7 6.5-4.3 6.5-8V5z"/><path d="m7 10 2 2 4-4"/></svg><span>Preferencia de este aparato. Los datos, avisos protegidos, errores de guardado y notificaciones del sistema siguen intactos.</span></p>
    </section>

    <section className="nc-card nc-preferences" aria-labelledby="nc-list-title">
      <div className="nc-tabs" role="group" aria-label="Mostrar avisos">
        <button type="button" className="ghost nc-tab" aria-pressed={!showingHidden} onClick={()=>switchTab("active")}>Activos <span>{active.length}</span></button>
        <button type="button" className="ghost nc-tab" aria-pressed={showingHidden} onClick={()=>switchTab("hidden")}>Temporales <span>{hidden.length}</span></button>
      </div>
      <div className="nc-tools">
        <div className="nc-search"><label htmlFor="nc-search">Buscar avisos</label><div><input id="nc-search" ref={search} type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Título o detalle" />{query?<button type="button" className="ghost nc-button" onClick={()=>{setQuery("");search.current?.focus();}}>Limpiar</button>:null}</div></div>
        <label>Origen<select aria-label="Origen" value={source} onChange={event=>setSource(event.target.value)}><option value="">Todos los orígenes</option>{source&&!sources.includes(source)?<option value={source}>{source} (0)</option>:null}{sources.map(s=><option key={s} value={s}>{s}</option>)}</select></label>
        <label>Prioridad / estado<select aria-label="Prioridad / estado" value={priority} onChange={event=>setPriority(event.target.value)}><option value="">Todos los estados</option>{groups.map(g=><option key={g} value={g}>{GROUPS[g]} ({groupCount(g)})</option>)}</select></label>
        {!showingHidden?<label className="nc-duration">Duración al ocultar o reducir<select value={mode} onChange={event=>setMode(event.target.value)}><option value="session">Esta sesión</option><option value="day">Hasta mañana</option><option value="24h">24 horas</option></select></label>:null}
      </div>
      {!showingHidden?<div className="nc-bulk">
        <p>{eligibleCount?plural(eligibleCount,filtered?"aviso disponible en los resultados":"aviso disponible en todo el centro",filtered?"avisos disponibles en los resultados":"avisos disponibles en todo el centro"):"No hay avisos que se puedan ocultar o reducir."}</p>
        <button type="button" className="ghost nc-button" disabled={!eligibleCount} onClick={hideAvailable}>{filtered?"Ocultar o reducir resultados":"Ocultar o reducir disponibles"} ({eligibleCount})</button>
      </div>:<div className="nc-bulk">
        <p>{filtered?"Restaura solo los avisos de estos resultados. Quita los filtros para restaurar todos.":"Restaurar todos incluye otras vistas. El aviso vuelve al vencer el plazo o cambiar información importante."}</p>
        <button type="button" className="ghost nc-button nc-restore" disabled={filtered&&!restoreCount} onClick={restoreEverything}>{filtered?"Restaurar resultados":"Restaurar todos"} ({restoreCount})</button>
      </div>}
      {feedback?<p className={`nc-feedback ${feedback.ok?"is-ok":"is-error"}`} role={feedback.ok?"status":"alert"}>{feedback.message}</p>:null}
      <header className="nc-list-head"><h2 tabIndex={-1} ref={listHeading} id="nc-list-title">{showingHidden?"Avisos temporales":"Avisos activos"}</h2><span aria-live="polite">{rows.length} de {subset.length}</span>{filtered?<button type="button" className="ghost nc-button" onClick={()=>{setQuery("");setPriority("");setSource("");search.current?.focus();}}>Quitar filtros</button>:null}</header>
      {rows.length?<div className="nc-groups">{groups.map(group=>{const items=rows.filter(n=>groupOf(n,showingHidden)===group);return items.length?<section key={group} className="nc-group" data-notice-group={group} aria-label={GROUPS[group]}><h3>{GROUPS[group]} <span>{items.length}</span></h3><ul className="nc-list">{items.map(notice=><NoticeRow key={notice.id} notice={notice} showHidden={showingHidden} onHide={hideOne} onRestore={restoreOne} now={now}/>)}</ul></section>:null;})}</div>:<div className="nc-empty"><strong>{filtered?"No hay coincidencias":showingHidden?"No tienes avisos temporales":"No hay avisos activos"}</strong><p>{filtered?"Cambia la búsqueda o limpia los filtros.":showingHidden?"Los avisos que ocultes o reduzcas aparecerán aquí.":"Los avisos nuevos aparecerán cuando correspondan. Ocultar avisos no indica que tus finanzas estén en orden."}</p></div>}
    </section>
  </main>;
}
