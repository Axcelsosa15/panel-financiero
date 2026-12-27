import {useState} from "react";
import {capture,restore,readViewRecovery,recoverView,discardViewRecovery} from "./views";
import {useMaster} from "./master/Master.jsx";
export default function Views(){
  const {powerhouse}=useMaster();
  const scope=powerhouse?"patrimonial":"actual";
  return <SavedViews key={scope} scope={scope}/>;
}
function recoveryFor(scope){
  try{return readViewRecovery(localStorage,scope)}catch{return null}
}
function SavedViews({scope}){
  const [mobile]=useState(()=>globalThis.matchMedia?.("(max-width: 760px)").matches??false);
  const key="pf-views-v1-"+(scope==="patrimonial"?"patrimonial-":"")+(mobile?"mobile":"desktop");
  const [name,setName]=useState(mobile?"Viernes":"Revisión");
  const [error,setError]=useState("");
  const [recovery,setRecovery]=useState(()=>recoveryFor(scope));
  const [views,setViews]=useState(()=>{
    try{const v=JSON.parse(localStorage.getItem(key)||"[]");return Array.isArray(v)?v:[]}
    catch{return []}
  });
  function update(next){
    try{const text=JSON.stringify(next);localStorage.setItem(key,text);if(localStorage.getItem(key)!==text)throw Error("No confirmado");setViews(next);setError("")}
    catch{setError("No se pudo guardar la vista.")}
  }
  function apply(view){
    if(!confirm("¿Reemplazar la presentación actual y recargar? Guarda primero tu vista si deseas conservarla."))return;
    try{restore(localStorage,view,scope);location.reload()}
    catch{
      const pending=recoveryFor(scope);setRecovery(pending);
      setError(pending?"No se pudo completar el cambio. Conservamos una copia de la presentación anterior para recuperarla.":"No se pudo aplicar la vista. Revisa el almacenamiento del navegador.");
    }
  }
  function recover(){
    try{recoverView(localStorage,scope);location.reload()}
    catch{setError("No se pudo recuperar la presentación. La copia anterior sigue guardada.")}
  }
  function keepCurrent(){
    if(!confirm("¿Conservar la presentación actual y descartar la copia anterior?"))return;
    try{discardViewRecovery(localStorage,scope);setRecovery(null);setError("")}
    catch{setError("No se pudo descartar la copia anterior.")}
  }
  return <details className="pay-box"><summary>Vistas guardadas · {mobile?"Móvil":"Escritorio"}</summary>
    <p>En este navegador y diseño. Incluye paneles, columnas, colores y densidad. Para duplicar, aplica una vista y guárdala con otro nombre.</p>
    {recovery?<div className="hint" role="status">
      <p>{recovery.data?"Hay una copia de la presentación anterior. Recupérala antes de aplicar otra vista o conserva la actual.":"Hay una copia anterior que no se pudo leer. Puedes conservar la presentación actual y descartar esa copia."}</p>
      {recovery.data?<button type="button" onClick={recover}>Recuperar presentación anterior</button>:null}
      <button type="button" onClick={keepCurrent}>Conservar presentación actual</button>
    </div>:null}
    <input className="edit" aria-label="Nombre de la vista" maxLength={40} value={name} onChange={e=>setName(e.target.value)}/>
    <button disabled={!name.trim()} onClick={()=>{
      const rest=views.filter(v=>v.name!==name.trim());
      if(rest.length!==views.length&&!confirm("¿Reemplazar la vista guardada?"))return;
      try{update([...rest,{name:name.trim(),data:capture(localStorage,scope)}])}catch{setError("Almacenamiento inaccesible.")}
    }}>Guardar vista actual</button>
    {views.map(v=><p key={v.name}><button disabled={Boolean(recovery)} onClick={()=>apply(v.data)}>Aplicar · {v.name}</button>
      <button onClick={()=>{if(confirm("¿Quitar "+v.name+"?"))update(views.filter(t=>t!==v))}}>Quitar</button></p>)}
    <button disabled={Boolean(recovery)} onClick={()=>apply({})}>Restablecer presentación actual</button>
    {error && <p role="alert">{error}</p>}
  </details>;
}
