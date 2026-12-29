import { money, fechaCorta } from "../format.js";
import { ledgerAmountCents } from "../ledgerFilter.js";
import { validDate } from "../financialMap.js";
import { isTransfer } from "../../server/ledgerRules.js";

const sections={ingreso:"Ingreso",fijo:"Fijo",variable:"Variable",ahorro:"Ahorro",deuda:"Deuda",transferencia:"Transferencia"};
const usd=value=>value==null||value===""||typeof value!=="number"||!Number.isFinite(value)?"Por confirmar":money(value,{digits:2});
const ITEMS=12;

/** Read-only presentation of the source rows. No new total or financial write.
 * Callers choose the exact source scope before rendering. */
export function CardDetailRows({rows=[],empty="No hay datos registrados para este indicador.",note=null,href=null,link="Ver origen →"}) {
  return <div className="pf-inline-trace">
    {note?<p className="pf-detail-note">{note}</p>:null}
    {rows.length?<dl>{rows.slice(0,ITEMS).map(([label,value],i)=><div key={i}><dt>{label}</dt><dd>{value==null?"Por confirmar":value}</dd></div>)}</dl>:<p className="pf-detail-note">{empty}</p>}
    {rows.length>ITEMS?<p className="pf-detail-note">Mostrando {ITEMS} de {rows.length}. El indicador conserva todos los registros.</p>:null}
    {href?<a href={href}>{link}</a>:null}
  </div>;
}

/** Canonical section/date selection is passed by each caller. Show legacy
 * missing/invalid amounts as unknown, not invented zero. */
export function LedgerCardDetail({rows=[],groups=null,all=false,note=null,href=null}) {
  const matched=rows.filter(row=>row&&(all||(!isTransfer(row)&&row.transferLeg==null&&row.transfer_leg==null&&(groups==null||groups.includes(row.section)))));
  const mapped=matched.map(row=>{
    const amount=ledgerAmountCents(row);
    const kind=isTransfer(row)?"Transferencia":sections[row.section]||"Sección por confirmar";
    return [`${row.name||row.notes||"Sin categoría"} · ${kind} · ${validDate(row.date)?fechaCorta(row.date):"Fecha por confirmar"}`,amount==null?"Importe por confirmar":usd(amount/100)];
  });
  return <CardDetailRows rows={mapped} empty="No hay movimientos registrados para esta selección." note={note||"Detalle de registros del mismo período; no incluye importes sin confirmar en una nueva suma."} href={href} />;
}
export function moneyRecorded(value){return usd(value);}

/** Reuse the canonical trace rows; retain uncertainty and discrepancy labels.
 * The existing full trace button continues to provide nested source links. */
export function CanonicalCardDetail({trace,href}) {
  let t;
  try {t=trace();} catch {return <CardDetailRows empty="Desglose por revisar. Consulta el origen." href={href}/>;}
  if(!t)return <CardDetailRows empty="No hay desglose disponible todavía." href={href}/>;
  const rows=t.filas.flatMap(row=>[[row.label,usd(row.monto)],...(row.hijos||[]).map(child=>[
    `${child.label}${child.nota?` · ${child.nota}`:""}`,child.ilegible||child.nota?.includes("Monto sin confirmar")?"Por confirmar":usd(child.monto)
  ])]);
  return <CardDetailRows rows={rows} note={(t.provisional||[]).join(" · ")||(!t.cuadra?"Desglose por revisar.":null)} href={href}/>;
}
