import {useState} from "react";
import {api} from "./api";
import {money,fecha,hora12} from "./format";
import {editablePlan,installmentKey} from "../server/installmentChanges.js";
import {splitRemaining,installmentHeads,conflictingInstallmentHeads} from "../server/installments.js";

export default function SinglePart({row,item,save,history}) {
  const [parts,setParts]=useState([{date:row.date,amount:row.remaining??"",note:row.note||""}]);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const plan=editablePlan(item,row);
  if(!plan || !row.remaining || !save) return null;
  const cycle=row.cycle;
  const heads=installmentHeads(history,row.source,row.id,cycle);
  const conflict=conflictingInstallmentHeads(heads);
  const first=cycle+"-01";
  const [year,month]=cycle.split("-").map(Number);
  const last=cycle+"-"+String(new Date(year,month,0).getDate()).padStart(2,"0");
  const total=row.source==="deuda"?item.minPayment:item.monthlyAmount;
  const cents=Math.round(row.remaining*100);
  const allocated=parts.reduce((sum,p)=>sum+Math.round(Number(p.amount)*100),0);
  const difference=cents-allocated;
  const change=(index,patch)=>{setError("");setParts(p=>p.map((r,i)=>i===index?{...r,...patch}:r));};
  function distribute(rows) {
    return rows.map((p,i)=>({...p,amount:(Math.floor(cents/rows.length)+(i<cents%rows.length?1:0))/100}));
  }
  let issue="";
  try {splitRemaining(plan,cycle,row.index,row.paid,parts,total);}
  catch(e){issue=e.message;}
  async function apply(){
    if(issue||busy||conflict)return;
    try {
      setError("");setBusy(true);
      await save(()=>api.editInstallment({source:row.source,id:row.id,cycle,index:row.index,expected:installmentKey(row),parts}));
    } catch(e){setError(e.message)} finally {setBusy(false)}
  }
  async function resolve(){
    if(busy||!confirm("¿Conservar el calendario visible? Se guardan ambas propuestas en el historial."))return;
    try {setError("");setBusy(true);await save(()=>api.editInstallment({action:"resolve",source:row.source,id:row.id,cycle,index:row.index,expected:installmentKey(row),expectedHeads:heads.map(h=>h.key)}));}
    catch(e){setError(e.message)}finally{setBusy(false);}
  }
  if(conflict) return <details className="pay-box" style={{padding:10}}><summary>Conflicto de calendario · revisar</summary>
    <p role="alert">Dos dispositivos guardaron propuestas distintas. No se perdió ninguna propuesta ni se modificó el importe total.</p>
    {heads.map(h=><div key={h.key}><strong>{h.at.slice(0,10)} {hora12(h.at.slice(11,16))} UTC</strong><p>{h.after.map(p=>fecha(p.date)+" · "+money(p.amount,{digits:2})).join(" / ")}</p></div>)}
    <button type="button" disabled={busy} onClick={resolve}>Conservar calendario visible</button>{error&&<p role="alert">{error}</p>}
  </details>;
  const late=!!row.contractualDate&&parts.some(p=>p.date>row.contractualDate);
  return <details className="pay-box" style={{padding:10,minWidth:0}}>
    <summary>Solo esta cuota · editar saldo</summary>
    <div className="pf-status" style={{marginBlock:8}} aria-live="polite">
      <strong>{money(row.remaining,{digits:2})} pendientes</strong>
      {!!row.paid&&<small>{money(row.paid,{digits:2})} ya abonados · no se modifican</small>}
      <small>Ciclo {cycle} · Fecha original {fecha(row.originalDate)}</small>
      <small>Vencimiento contractual: {row.contractualDate?fecha(row.contractualDate):"Sin definir"}</small>
    </div>
    {parts.map((part,i)=><div key={i} className="pf-part" style={{marginBlock:8,gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,120px),1fr))"}}>
      <label>Fecha prevista {i+1}<input className="edit" type="date" min={first} max={last} value={part.date} onChange={e=>change(i,{date:e.target.value})}/></label>
      <label>Saldo asignado ($)<input className="edit" type="number" min="0.01" step="0.01" value={part.amount} onChange={e=>change(i,{amount:e.target.value})}/></label>
      <label>Nota<input className="edit" maxLength={120} value={part.note} onChange={e=>change(i,{note:e.target.value})}/></label>
      {parts.length>1&&<button type="button" className="ghost" disabled={busy} onClick={()=>{setParts(distribute(parts.filter((_,j)=>j!==i)));setError("");}}>Quitar fecha</button>}
    </div>)}
    <div className="pf-tools">
      <button type="button" className="ghost" disabled={busy||parts.length>=31||cents<=parts.length} onClick={()=>{setParts(distribute([...parts,{date:parts.at(-1).date,amount:0,note:""}]));setError("");}}>+ Dividir saldo</button>
      <button type="button" className="ghost" disabled={busy||cents<parts.length} onClick={()=>setParts(distribute(parts))}>Repartir por igual</button>
    </div>
    <p className="hint">{money(allocated/100,{digits:2})} asignados · {difference===0?"Total conservado":money(Math.abs(difference)/100,{digits:2})+(difference>0?" sin asignar":" en exceso")}. No cambia la serie de otros meses.</p>
    {late && <p role="alert">Una fecha prevista supera el vencimiento contractual. No concede una prórroga.</p>}
    {issue&&<p role="status">{issue}</p>}
    {error&&<p role="alert">{error}</p>}
    <button type="button" disabled={busy||!!issue} onClick={apply}>{busy?"Guardando…":"Guardar solo este ciclo"}</button>
  </details>;
}
