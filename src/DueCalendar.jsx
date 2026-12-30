import SinglePart from "./SinglePart";
import {money} from "./format";
export default function DueCalendar({state,save,current,week}){
  const month=current.year+"-"+String(current.month).padStart(2,"0");
  const rows=(state.upcoming?.dueRows||state.upcoming?.rows||[]).filter(r=>r.date.startsWith(month) && (!week || (r.date>=week.from && r.date<=week.to)));
  return <details className="pay-box"><summary>Vencimientos de Próximos ({rows.length})</summary>
    <p>Solo incluye la ventana de <a href="#/proximos">Próximos</a> y atrasos visibles. Puedes mover o dividir el saldo pendiente dentro de su ciclo sin cambiar el vencimiento contractual.</p>
    {rows.map(r=>{
      const item=(r.source==="deuda"?state.debts.rows:state.budget.fijo.lines).find(t=>t.id===r.id);
      return <article key={r.key}><strong>{r.date} · {r.name}</strong>
        <p>{r.remaining==null?"Sin monto":r.remaining===0?"Pagada":r.paid?"Parcial":"Pendiente"} {r.remaining>0&&r.days<0?"· Vencida":""} · {money(r.remaining,{digits:2})}</p>
        <SinglePart key={r.key+":"+r.date+":"+r.paid+":"+r.remaining} row={r} item={item} save={save} history={state.settings?.installmentHistory}/>
      </article>;
    })}
  </details>;
}
