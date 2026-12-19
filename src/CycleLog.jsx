import {api} from "./api";
import {partsFor} from "../server/installments.js";
import {useState} from "react";
import {amPm} from "./format";
export default function CycleLog({state,save}){
  const [filter,setFilter]=useState("");
  if(!api.changeCycle) return null;
  const history=state.cycleHistory||[];
  const needle=filter.toLowerCase();
  const nameOf=({source,id})=>(source==="deuda"?state.debts.rows:state.budget.fijo.lines).find(t=>t.id===id)?.name;
  const visible=history.filter(h=>[h.month,h.at,nameOf(h)].join(" ").toLowerCase().includes(needle)).length;
  return <details className="pay-box" id="historial-cuotas"><summary>Últimos 30 cambios que hiciste a mano en pagos{history.length?` (${history.length})`:""}</summary>
    <p>Se guarda solo en este navegador. Si importas un archivo JSON, esta lista se reemplaza.</p>
    <input type="search" className="edit" placeholder="Mes, fecha o nombre" aria-label="Filtrar historial" value={filter} onChange={e=>setFilter(e.target.value)}/>
    {!history.length?<p className="hint">Todavía no has cambiado fechas ni notas de pagos a mano. Cuando lo hagas en Presupuesto o Pasivos, aparecen aquí para poder revertirlos.</p>
      :!visible?<p className="hint">Ningún cambio coincide con «{filter.trim()}».</p>:null}
    {(state.cycleHistory||[]).map(({source,id,at,before,after,month},i)=>{
      const item=(source==="deuda"?state.debts.rows:state.budget.fijo.lines).find(t=>t.id===id);
      if(![month,at,item?.name].join(" ").toLowerCase().includes(filter.toLowerCase()))return null;
      const matches=JSON.stringify(item?.plan)===JSON.stringify(after);
      const describe=p=>partsFor(p,month).map(t=>t.date+" "+t.note).join(" · ");
      return <article key={i}><h3>{item?.name||source+" #"+id} · {amPm(new Date(at).toLocaleString("es", { dateStyle: "medium", timeStyle: "short", hour12: true }))}</h3>
        <p>{describe(before)} → {describe(after)}</p>
        {matches?<button onClick={()=>{if(confirm("¿Restaurar las fechas y notas anteriores?"))save(()=>api.changeCycle(source,id,after,before,month)).catch(()=>{})}}>Revertir ajuste</button>:<p>Serie modificada o eliminada</p>}
      </article>;
    })}
  </details>;
}
