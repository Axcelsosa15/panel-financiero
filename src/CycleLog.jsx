import {api} from "./api";
import {partsFor} from "../server/installments.js";
import {useState} from "react";
export default function CycleLog({state,save}){
  const [filter,setFilter]=useState("");
  if(!api.changeCycle) return null;
  return <details className="pay-box" id="historial-cuotas"><summary>Últimos 30 cambios que hiciste a mano en pagos</summary>
    <p>Se guarda solo en este navegador. Si importas un archivo JSON, esta lista se reemplaza.</p>
    <input type="search" className="edit" placeholder="Mes, fecha o nombre" aria-label="Filtrar historial" value={filter} onChange={e=>setFilter(e.target.value)}/>
    {(state.cycleHistory||[]).map(({source,id,at,before,after,month},i)=>{
      const item=(source==="deuda"?state.debts.rows:state.budget.fijo.lines).find(t=>t.id===id);
      if(![month,at,item?.name].join(" ").toLowerCase().includes(filter.toLowerCase()))return null;
      const matches=JSON.stringify(item?.plan)===JSON.stringify(after);
      const describe=p=>partsFor(p,month).map(t=>t.date+" "+t.note).join(" · ");
      return <article key={i}><h3>{item?.name||source+" #"+id} · {new Date(at).toLocaleString()}</h3>
        <p>{describe(before)} → {describe(after)}</p>
        {matches?<button onClick={()=>{if(confirm("¿Restaurar las fechas y notas anteriores?"))save(()=>api.changeCycle(source,id,after,before,month)).catch(()=>{})}}>Revertir ajuste</button>:<p>Serie modificada o eliminada</p>}
      </article>;
    })}
  </details>;
}
