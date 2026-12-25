import {useEffect,useRef} from 'react';
import './notice-surfaces.css';
/** Local presentation control only. A compact notice keeps its factual status/link. */
export default function NoticeControls({notice,visibility}) {
  const control=useRef(null),requested=useRef(false);
  useEffect(()=>{if(requested.current){requested.current=false;control.current?.focus({preventScroll:true});}},[visibility.hidden]);
  if(!notice || notice.policy==='never')return null;
  if(visibility.hidden)return <div className="pf-notice-controls is-compact"><small>Detalle oculto temporalmente.</small><button ref={control} type="button" aria-label={`Mostrar aviso: ${notice.title}`} onClick={()=>{requested.current=true;if(visibility.restore()===false)requested.current=false;}}>Mostrar aviso</button></div>;
  return <div className="pf-notice-controls"><select ref={control} aria-label={`Ocultar aviso temporalmente: ${notice.title}`} value="" onChange={event=>{if(event.target.value){requested.current=true;if(visibility.hide(event.target.value)===false)requested.current=false;}}}>
    <option value="">Ocultar detalle por…</option><option value="session">Esta sesión</option><option value="day">Hasta mañana</option><option value="24h">24 horas</option>
  </select></div>;
}
