import {useState} from "react";
import {api} from "./api";
import {revisePart,partsFor} from "../server/installments.js";

export default function SinglePart({row,item,save}) {
  const [date,setDate]=useState(row.date);
  const [note,setNote]=useState(row.note||"");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const month=row.date.slice(0,7);
  if(!item?.plan || !partsFor(item.plan,month) || row.paid || !row.remaining) return null;
  const debt=row.source==="deuda";
  async function apply(){
    try {
      if(!date.startsWith(month+"-")) throw Error("Elige una fecha del mismo mes.");
      const plan=revisePart(item.plan,row.index,{date,note},debt?item.minPayment:item.monthlyAmount);
      if(!confirm(row.name+" · "+row.date+" → "+date+" · Solo esta cuota. ¿Guardar?")) return;
      setBusy(true);
      await save(()=>api.changeCycle?api.changeCycle(row.source,item.id,item.plan,plan,month):debt?api.patchDebt(item.id,{plan}):api.patchBudget(item.id,{plan}));
    } catch(e){setError(e.message)} finally {setBusy(false)}
  }
  return <details><summary>Solo esta cuota</summary>
    <label>Fecha prevista<input className="edit" type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
    <label>Nota<input className="edit" maxLength={120} value={note} onChange={e=>setNote(e.target.value)}/></label>
    <p>Original {partsFor({...item.plan,cycles:null},month)[row.index].date} · Día contractual {item.dueDay||"sin definir"}</p>
    {item.dueDay && Number(date.slice(-2))>item.dueDay ? <p role="alert">Después del vencimiento. No concede prórroga.</p>:null}
    <button disabled={busy} onClick={apply}>Revisar cambio</button>
    {error && <p role="alert">{error}</p>}
  </details>;
}
