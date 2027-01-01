import {useState,useRef} from "react";
import {captureSavedView,restore,readViewRecovery,recoverView,discardViewRecovery,leerLedgerViews,leerLedgerFilter,ledgerViewAnchor,nextLedgerViewId,newLedgerViewCreationId} from "./views";
import {useMaster} from "./master/Master.jsx";
import {api} from "./api";
import {getHouseholdGeneration} from "./clientStore.js";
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
  function apply(view,resetAccountPresentation=false){
    if(!confirm("¿Reemplazar la presentación actual y recargar? Guarda primero tu vista si deseas conservarla."))return;
    try{restore(localStorage,view,scope,{resetAccountPresentation});location.reload()}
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
    try{discardViewRecovery(localStorage,scope);location.reload()}
    catch{setError("No se pudo descartar la copia anterior.")}
  }
  return <details className="pay-box"><summary>Vistas guardadas · {mobile?"Móvil":"Escritorio"}</summary>
    <p>En este navegador y diseño: paneles, columnas, colores, densidad y grupos de cuentas. Duplica una vista aplicándola y guardándola con otro nombre.</p>
    {recovery?<div className="hint" role="status">
      <p>{recovery.data?"Hay una copia de la presentación anterior. Recupérala antes de aplicar otra vista o conserva la actual.":"Hay una copia anterior que no se pudo leer. Puedes conservar la presentación actual y descartar esa copia."}</p>
      {recovery.data?<button type="button" onClick={recover}>Recuperar presentación anterior</button>:null}
      <button type="button" onClick={keepCurrent}>Conservar presentación actual</button>
    </div>:null}
    <input className="edit" aria-label="Nombre de la vista" maxLength={40} value={name} onChange={e=>setName(e.target.value)}/>
    <button disabled={!name.trim()} onClick={()=>{
      const rest=views.filter(v=>v.name!==name.trim());
      if(rest.length!==views.length&&!confirm("¿Reemplazar la vista guardada?"))return;
      try{update([...rest,{name:name.trim(),data:captureSavedView(localStorage,scope)}])}catch{setError("Almacenamiento inaccesible.")}
    }}>Guardar vista actual</button>
    {views.map(v=><p key={v.name}><button disabled={Boolean(recovery)} onClick={()=>apply(v.data)}>Aplicar · {v.name}</button>
      <button onClick={()=>{if(confirm("¿Quitar "+v.name+"?"))update(views.filter(t=>t!==v))}}>Quitar</button></p>)}
    <button disabled={Boolean(recovery)} onClick={()=>apply({},true)}>Restablecer presentación actual</button>
    {error && <p role="alert">{error}</p>}
  </details>;
}

/** Guardar, aplicar y quitar filtros de movimientos. El dato vive en settings. */
export function LedgerViews({ state, save, filter, onApply }) {
  const views = leerLedgerViews(state?.settings?.ledgerViews) || [];
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const saving = useRef(false);
  async function persist(mutation) {
    if (saving.current) return false;
    saving.current = true;
    const generation = api.isClientStore ? getHouseholdGeneration() : null;
    const assertCurrent = () => {
      if (api.isClientStore && getHouseholdGeneration() !== generation) throw new Error("El hogar cambió. Vuelve a abrir la vista.");
    };
    setPending(true);
    try {
      // Compute each write within App's save queue against the current
      // household, not the rendered snapshot from an earlier action.
      await save(async () => {
        assertCurrent();
        const current = leerLedgerViews((await api.state()).settings?.ledgerViews) || [];
        assertCurrent();
        const next = mutation(current);
        if (next === null) throw new Error("La vista cambió. Revisa las vistas e inténtalo de nuevo.");
        return api.patchSettings({ ledgerViews: next.length ? next : null });
      });
      setError("");
      return true;
    } catch (err) {
      setError(err?.message || "No se pudo guardar la vista.");
      return false;
    } finally {
      saving.current = false;
      setPending(false);
    }
  }
  return (
    <div className="ledger-saved-views" id="vistas-movimientos">
      <div className="ledger-filter-save">
        <input
          className="edit"
          aria-label="Nombre de la vista de movimientos"
          maxLength={40}
          placeholder="Tarjeta sin revisar"
          value={name}
          disabled={pending}
          onChange={(event) => setName(event.target.value)}
        />
        <button
          type="button"
          disabled={pending || !name.trim() || !leerLedgerFilter(filter)}
          onClick={() => {
            const trimmed = name.trim();
            const filterSnapshot = leerLedgerFilter(filter);
            if (!filterSnapshot || saving.current) return;
            const existing = views.find((view) => view.name.toLowerCase() === trimmed.toLowerCase());
            if (existing && !confirm("¿Reemplazar la vista guardada?")) return;
            persist(current => {
              const found = current.find(view => view.name.toLowerCase() === trimmed.toLowerCase());
              if (existing ? !found || JSON.stringify(found) !== JSON.stringify(existing) : Boolean(found)) return null;
              if (found) return current.map(view => view.id === found.id ? { ...view, name: trimmed, filter: filterSnapshot } : view);
              const creationId = newLedgerViewCreationId();
              return [...current,{id:nextLedgerViewId(current,creationId),creationId,name:trimmed,filter:filterSnapshot}];
            }).then(ok => { if (ok) setName(""); });
          }}
        >
          Guardar vista
        </button>
      </div>
      {views.length ? (
        <div className="filter-chips" role="group" aria-label="Vistas guardadas de movimientos">
          {views.map((view) => (
            <span key={view.id} id={ledgerViewAnchor(view.id)}>
              <button type="button" className="chip" onClick={() => onApply?.(view)}>
                {view.name}
              </button>
              <button
                type="button"
                className="ghost"
                disabled={pending}
                aria-label={`Quitar vista ${view.name}`}
                onClick={() => {
                  if (saving.current || !confirm(`¿Quitar ${view.name}?`)) return;
                  persist(current => {
                    const found = current.find(row => row.id === view.id);
                    if (found && JSON.stringify(found) !== JSON.stringify(view)) return null;
                    return current.filter(row => row.id !== view.id);
                  });
                }}
              >
                Quitar
              </button>
            </span>
          ))}
        </div>
      ) : (
        <p className="hint">Guarda un filtro con nombre para abrirlo después desde aquí o el buscador.</p>
      )}
      {error ? <p role="alert">{error}</p> : null}
    </div>
  );
}
