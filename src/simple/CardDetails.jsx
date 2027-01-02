import { useContext, useState } from "react";
import { DetailHistoryContext } from "./detailHistory.js";
import { money, fechaCorta } from "../format.js";
import { ledgerAmountCents } from "../ledgerFilter.js";
import { validDate } from "../financialMap.js";
import { isTransfer } from "../../server/ledgerRules.js";

const sections={ingreso:"Ingreso",fijo:"Fijo",variable:"Variable",ahorro:"Ahorro",deuda:"Deuda",transferencia:"Transferencia"};
const usd=value=>value==null||value===""||typeof value!=="number"||!Number.isFinite(value)?"Por confirmar":money(value,{digits:2});
const ITEMS=12;

/** Read-only window onto all of the existing evidence. A 12-row page stays
 * bounded even for very large histories, but nothing is permanently hidden. */
export function PagedRows({rows,label="Desglose",linked=false}){
  const memory=useContext(DetailHistoryContext);
  const [page,setPage]=useState(()=>memory?.page(label)??0);
  const last=Math.max(0,Math.ceil(rows.length/ITEMS)-1),current=Math.min(page,last);
  const start=current*ITEMS,end=Math.min(start+ITEMS,rows.length);
  const go=delta=>{
    const next=Math.max(0,Math.min(last,current+delta));
    memory?.setPage(label,next);setPage(next);
  };
  // A live refresh can remove or reorder records while a link has focus.
  // Never reuse that link's DOM for a different financial source. Duplicate
  // links to the *same* source still get separate, stable sibling keys.
  const occurrences=new Map(),sourceCounts=new Map();
  if(linked)for(const [, ,target] of rows)if(target)sourceCounts.set(target,(sourceCounts.get(target)||0)+1);
  const rowKey=(target,i)=>{
    if(!linked||!target)return `row:${start+i}`;
    const count=occurrences.get(target)||0;occurrences.set(target,count+1);
    return `source:${target}:${count}`;
  };
  return <>
    <dl>{rows.slice(start,end).map(([name,value,target],i)=><div key={rowKey(target,i)}><dt>{linked&&target?<a className="pf-detail-source-link" href={target} data-detail-source-ambiguous={sourceCounts.get(target)>1?true:undefined}>{name}<span aria-hidden="true">↗</span></a>:name}</dt><dd>{value==null?"Por confirmar":value}</dd></div>)}</dl>
    {last>0?<div className="pf-detail-pager" role="group" aria-label={`Páginas de ${label.toLowerCase()}`}>
      <p aria-live="polite" className="pf-detail-note">Mostrando {start+1}–{end} de {rows.length}</p>
      <button type="button" aria-label={`${label}: página anterior`} aria-disabled={current===0} onClick={()=>{if(current>0)go(-1);}}>Anterior</button>
      <button type="button" aria-label={`${label}: página siguiente`} aria-disabled={current===last} onClick={()=>{if(current<last)go(1);}}>Siguiente</button>
    </div>:null}
  </>;
}

function SourceDetails({rows}){
  const memory=useContext(DetailHistoryContext);
  const [open,setOpen]=useState(()=>memory?.sources()??false);
  return <details className="pf-detail-sources" open={memory?open:undefined} onToggle={memory?event=>{
    const next=event.currentTarget.open;
    if(next!==open){setOpen(next);memory.setSources(next);}
  }:undefined}>
    <summary aria-label={`Ver registros ${rows.length}`}>Registros <span>{rows.length}</span></summary>
    <PagedRows rows={rows} label="Registros" linked/>
  </details>;
}

/** Read-only presentation of the source rows. No new total or financial write.
 * Callers choose the exact source scope before rendering. */
export function CardDetailRows({rows=[],empty="No hay datos registrados para este indicador.",note=null,href=null,link="Ver origen →",sourceRows=[]}) {
  return <div className="pf-inline-trace">
    {note?<p className="pf-detail-note">{note}</p>:null}
    {rows.length?<PagedRows rows={rows}/>:<p className="pf-detail-note">{empty}</p>}
    {sourceRows.length?<SourceDetails rows={sourceRows}/>:null}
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
  // Put high-level composition first, paginated only if needed. A busy
  // first group must not consume the visible rows and hide other totals.
  const rows=t.filas.map(row=>[row.label,usd(row.monto)]);
  const sourceRows=t.filas.flatMap(row=>(row.hijos||[]).map(child=>[
    `${row.label} · ${child.label}${child.nota?` · ${child.nota}`:""}`,child.ilegible||child.nota?.includes("Monto sin confirmar")?"Por confirmar":usd(child.monto), child.href||null
  ]));
  return <CardDetailRows rows={rows} sourceRows={sourceRows} note={(t.provisional||[]).join(" · ")||(!t.cuadra?"Desglose por revisar.":null)} href={href}/>;
}
