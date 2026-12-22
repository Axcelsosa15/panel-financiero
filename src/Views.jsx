import {useState} from "react";
import {capture,restore} from "./views";
import {useMaster} from "./master/Master.jsx";
export default function Views(){
  const {powerhouse}=useMaster();
  const scope=powerhouse?"patrimonial":"actual";
  return <SavedViews key={scope} scope={scope}/>;
}
function SavedViews({scope}){
  const [mobile]=useState(()=>globalThis.matchMedia?.("(max-width: 760px)").matches??false);
  const key="pf-views-v1-"+(scope==="patrimonial"?"patrimonial-":"")+(mobile?"mobile":"desktop");
  const [name,setName]=useState(mobile?"Viernes":"Revisión");
  const [error,setError]=useState("");
  const [views,setViews]=useState(()=>{
    try{const v=JSON.parse(localStorage.getItem(key)||"[]");return Array.isArray(v)?v:[]}
    catch{return []}
  });
  function update(next){
    try{localStorage.setItem(key,JSON.stringify(next));setViews(next);setError("")}
    catch{setError("No se pudo guardar la vista.")}
  }
  function apply(view){
    if(!confirm("¿Reemplazar la presentación actual y recargar? Guarda primero tu vista si deseas conservarla."))return;
    try{restore(localStorage,view,scope);location.reload()}catch{setError("No se pudo aplicar la vista.")}
  }
  return <details className="pay-box"><summary>Vistas guardadas · {mobile?"Móvil":"Escritorio"}</summary>
    <p>En este navegador y diseño. Incluye paneles, columnas, colores y densidad. Para duplicar, aplica una vista y guárdala con otro nombre.</p>
    <input className="edit" aria-label="Nombre de la vista" maxLength={40} value={name} onChange={e=>setName(e.target.value)}/>
    <button disabled={!name.trim()} onClick={()=>{
      const rest=views.filter(v=>v.name!==name.trim());
      if(rest.length!==views.length&&!confirm("¿Reemplazar la vista guardada?"))return;
      try{update([...rest,{name:name.trim(),data:capture(localStorage,scope)}])}catch{setError("Almacenamiento inaccesible.")}
    }}>Guardar vista actual</button>
    {views.map(v=><p key={v.name}><button onClick={()=>apply(v.data)}>Aplicar · {v.name}</button>
      <button onClick={()=>{if(confirm("¿Quitar "+v.name+"?"))update(views.filter(t=>t!==v))}}>Quitar</button></p>)}
    <button onClick={()=>apply({})}>Restablecer presentación actual</button>
    {error && <p role="alert">{error}</p>}
  </details>;
}
