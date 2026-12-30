import {useCallback,useEffect,useId,useLayoutEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import "./notice-surfaces.css";

const durations=[["session","Esta sesión"],["day","Hasta mañana"],["24h","24 horas"]];
export const hasNoticeControl=notice=>Boolean(notice&&notice.level!=="critical"&&["hide","compact"].includes(notice.policy));

/** A small, deliberately requested menu; never hides a financial fact or writes a model. */
export default function NoticeControls({notice,visibility}){
  const [open,setOpen]=useState(false),[error,setError]=useState("");
  const trigger=useRef(null),menu=useRef(null),id=useId();
  const eligible=hasNoticeControl(notice),name=notice?`Opciones de aviso: ${notice.title}`:"Opciones de aviso";
  // Restore while the current menu owns focus. A delayed frame can take
  // focus away from the control/next dialog the user has already reached.
  const focusTrigger=useCallback(()=>trigger.current?.focus({preventScroll:true}),[]);
  const close=useCallback((focus=false)=>{setOpen(false);setError("");if(focus)focusTrigger();},[focusTrigger]);
  const revision=notice?.revision,hidden=Boolean(visibility?.hidden);

  // A new notice must not reuse a menu written for old evidence. A failed
  // operation can itself change effective visibility (fail-open storage);
  // keep the requested control and its error visible in that case.
  useEffect(()=>{setOpen(false);setError("");},[revision,eligible]);
  useEffect(()=>{if(!error)setOpen(false);},[hidden,error]);
  useLayoutEffect(()=>{
    if(!open||!eligible||!trigger.current||!menu.current)return;
    const anchor=trigger.current,popup=menu.current;
    const style=getComputedStyle(anchor);
    const token=(simple,classic,fallback)=>style.getPropertyValue(simple).trim()||style.getPropertyValue(classic).trim()||fallback;
    popup.style.setProperty("--pf-menu-bg",token("--s-card","--surface","#fff"));
    popup.style.setProperty("--pf-menu-ink",token("--s-ink","--text-primary","#17231f"));
    popup.style.setProperty("--pf-menu-muted",token("--s-muted","--text-secondary","#58645e"));
    popup.style.setProperty("--pf-menu-line",token("--s-line","--border","#d8dfd9"));
    popup.style.setProperty("--pf-menu-accent",token("--s-green-2","--primary","#285344"));
    const position=()=>{
      const rect=anchor.getBoundingClientRect(),viewport=window.visualViewport;
      const left=viewport?.offsetLeft??0,top=viewport?.offsetTop??0,width=viewport?.width??innerWidth,height=viewport?.height??innerHeight;
      if(rect.bottom<=top||rect.top>=top+height||rect.right<=left||rect.left>=left+width){close(false);return;}
      const w=Math.max(0,Math.min(264,width-16)),maxHeight=Math.max(44,height-16);
      popup.style.width=w+"px";popup.style.maxHeight=maxHeight+"px";
      const h=popup.offsetHeight;
      popup.style.left=Math.max(left+8,Math.min(rect.right-w,left+width-w-8))+"px";
      const below=rect.bottom+5,above=rect.top-h-5;
      popup.style.top=Math.max(top+8,Math.min(below+h<=top+height-8?below:above,top+height-h-8))+"px";
      popup.style.visibility="visible";
    };
    position();popup.querySelector("[role=menuitem]")?.focus({preventScroll:true});
    const outside=event=>{if(!anchor.contains(event.target)&&!popup.contains(event.target))close(false);};
    document.addEventListener("pointerdown",outside,true);
    document.addEventListener("focusin",outside);
    window.addEventListener("resize",position);
    window.addEventListener("scroll",position,true);
    window.visualViewport?.addEventListener("resize",position);
    window.visualViewport?.addEventListener("scroll",position);
    return()=>{
      document.removeEventListener("pointerdown",outside,true);document.removeEventListener("focusin",outside);
      window.removeEventListener("resize",position);window.removeEventListener("scroll",position,true);
      window.visualViewport?.removeEventListener("resize",position);window.visualViewport?.removeEventListener("scroll",position);
    };
  },[open,eligible,close,hidden]);

  if(!eligible)return null;
  const choose=mode=>{
    const ok=mode==="restore"?visibility.restore():visibility.hide(mode);
    if(ok===false){
      setError(mode==="restore"?"No se pudo eliminar la preferencia guardada. Revisa el almacenamiento del navegador.":"No se pudo guardar la preferencia. Revisa el almacenamiento del navegador.");
      return;
    }
    close(true);
  };
  const keys=event=>{
    if(event.key==="Escape"){event.preventDefault();event.stopPropagation();close(true);return;}
    if(event.key==="Tab"){
      // This menu is portaled to document.body. Restore the sequential
      // starting point synchronously, then let the browser move forward or
      // backward naturally instead of requiring a second Tab.
      trigger.current?.focus({preventScroll:true});
      close(false);
      return;
    }
    if(!["ArrowDown","ArrowUp","Home","End"].includes(event.key))return;
    event.preventDefault();
    const items=[...menu.current.querySelectorAll("[role=menuitem]")],at=items.indexOf(document.activeElement);
    const next=event.key==="Home"?0:event.key==="End"?items.length-1:event.key==="ArrowDown"?(at+1)%items.length:(at-1+items.length)%items.length;
    items[next]?.focus({preventScroll:true});
  };
  return <div className="pf-notice-controls">
    <button ref={trigger} type="button" className="pf-notice-trigger" data-hidden={hidden?"true":"false"} aria-label={name}
      aria-haspopup="menu" aria-expanded={open} aria-controls={open?id:undefined}
      aria-describedby={hidden?`${id}-hidden`:undefined} title={hidden?"Detalle oculto temporalmente · opciones":name}
      onClick={()=>open?close(true):setOpen(true)}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.75"/><circle cx="12" cy="12" r="1.75"/><circle cx="19" cy="12" r="1.75"/></svg>
      {hidden?<span className="pf-notice-dot" aria-hidden="true"/>:null}
    </button>
    {hidden?<span id={`${id}-hidden`} className="pf-notice-sr">Detalle oculto temporalmente.</span>:null}
    {open?createPortal(<div ref={menu} id={id} className="pf-notice-menu" role="menu" aria-label={name} onKeyDown={keys}>
      <div className="pf-notice-menu-title" role="presentation">{hidden?"Detalle oculto temporalmente":notice.policy==="compact"?"Ocultar detalle por…":"Ocultar aviso por…"}</div>
      {hidden?<button type="button" role="menuitem" tabIndex={-1} onClick={()=>choose("restore")}>Mostrar aviso</button>:
        durations.map(([mode,label])=><button key={mode} type="button" role="menuitem" tabIndex={-1} onClick={()=>choose(mode)}>{label}</button>)}
      {error?<p className="pf-notice-menu-error" role="alert">{error}</p>:null}
    </div>,document.body):null}
  </div>;
}
