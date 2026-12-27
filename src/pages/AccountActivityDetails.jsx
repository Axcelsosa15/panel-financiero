import { useMemo, useState } from "react";
import { accountActivityDetails } from "../accountActivityDetails.js";
import { money, cuenta } from "../format";
import "./account-activity-details.css";

const fmt = n => n == null ? "—" : money(n,{digits:2});
const dateLabel = iso => iso ? iso.slice(5).split("-").reverse().join("/") : "Sin fecha";
const SOURCE_LABEL = {ledger:"En libro",plan:"Previsto",transfer:"Transferencia"};

function PeriodTotals({ title, totals }) {
  const known=totals.knownCount>0;
  return (
    <div className="aw-detail-totals">
      <div className="aw-detail-total-title"><strong>{title}</strong><small>{cuenta(totals.count,"registro","registros")}</small></div>
      <dl>
        <div><dt>Entradas</dt><dd>{fmt(known?totals.income:null)}</dd></div>
        <div><dt>Salidas</dt><dd>{fmt(known?totals.expense:null)}</dd></div>
        <div><dt>Flujo</dt><dd className={known&&totals.net<0?"aw-negative":""}>{fmt(known?totals.net:null)}</dd></div>
      </dl>
      {totals.unknownCount>0?<small>{cuenta(totals.unknownCount,"importe sin confirmar","importes sin confirmar")}</small>:null}
    </div>
  );
}

function ActivityRow({ row }) {
  const tag=SOURCE_LABEL[row.source]||"Registro";
  const type=row.source==="transfer"?(row.complete?"Entre cuentas":"Transferencia incompleta"):row.section==="ingreso"?"Entrada":row.section==="deuda"?"Pago de deuda":row.section==="ahorro"?"Ahorro":"Salida";
  const content=(
    <>
      <span className="aw-detail-date">{dateLabel(row.date)}{row.time?<small>{row.time.slice(0,5)}</small>:null}</span>
      <span className="aw-detail-name"><strong>{row.name||"Sin nombre"}</strong><small>{row.accountName||"Sin cuenta válida"} · {tag} · {type}</small>{row.possibleOverlap||row.possibleDuplicate?<small className="aw-detail-overlap">Posible coincidencia · revisar</small>:null}</span>
      <span className="aw-detail-amount">{row.amount == null?(row.source==="transfer"||row.possibleDuplicate?"Por confirmar":"Importe por confirmar"):fmt(row.amount)}{row.href?<span className="aw-detail-chevron" aria-hidden="true">›</span>:null}</span>
    </>
  );
  return (
    <li>{row.href?<a className="aw-detail-row" href={row.href} aria-label={`Abrir ${row.name||tag}`}>{content}</a>:<div className="aw-detail-row">{content}</div>}</li>
  );
}

export default function AccountActivityDetails({state,accounts}) {
  const [selected,setSelected]=useState("all");
  const [period,setPeriod]=useState("recent");
  const [shown,setShown]=useState(3);
  const active=selected;
  const accountCounts=new Map();
  for(const a of accounts){const k=String(a.id);accountCounts.set(k,(accountCounts.get(k)||0)+1);}
  const validAccounts=accounts.filter(a=>Number.isSafeInteger(a.id)&&a.id>0&&accountCounts.get(String(a.id))===1);
  const missingSelection=active!=="all"&&active!=="unassigned"&&!validAccounts.some(a=>String(a.id)===active);
  const accountId=active==="all"?null:active==="unassigned"?"unassigned":validAccounts.find(a=>String(a.id)===active)?.id??active;
  const detail=useMemo(()=>accountActivityDetails(state,{accountId,period}),[state,accountId,period]);
  const future=period==="future";
  const selectedCard=validAccounts.some(a=>String(a.id)===active&&a.kind==="tarjeta");
  const issueCount=[detail.invalidAccount,detail.ambiguousAccountCount,detail.unassignedCount,detail.unknownCount,detail.undatedCount,detail.duplicateCount,detail.overlapCount].filter(Boolean).length;
  const visibleRows=detail.rows.slice(0,shown);
  return (
    <div className="account-widget aw-detail">
      <div className="aw-heading"><h2>Actividad por cuenta</h2><span className={`aw-badge ${detail.provisional?"is-caution":""}`}>{`${dateLabel(detail.from)} – ${dateLabel(detail.to)}`}</span></div>
      <div className="aw-detail-controls">
        <div className="aw-detail-period" role="group" aria-label="Período de actividad por cuenta">
          <button type="button" className="ghost" aria-pressed={!future} onClick={()=>{setPeriod("recent");setShown(3);}}>Últimos 7 días</button>
          <button type="button" className="ghost" aria-pressed={future} onClick={()=>{setPeriod("future");setShown(3);}}>Próximos 14 días</button>
        </div>
        <label className="aw-detail-filter"><span>Cuenta</span><select className="edit" aria-label="Filtrar actividad por cuenta" value={active} onChange={e=>{setSelected(e.target.value);setShown(3);}}>
          <option value="all">Todas las cuentas</option>
          {validAccounts.map(a=><option key={a.id} value={String(a.id)}>{a.name}{a.kind==="tarjeta"?" · tarjeta":""}</option>)}
          <option value="unassigned">Sin cuenta válida</option>
          {missingSelection?<option value={active}>Cuenta no disponible · elige otra</option>:null}
        </select></label>
      </div>
      <p className="aw-description">{future ? "Libro y previstos por separado; no es saldo proyectado. Vencimientos en Cheque y Próximos." : selectedCard ? "Actividad registrada de la tarjeta, no efectivo disponible." : "Registros del período. Transferencias fuera del flujo."}</p>
      <div className={`aw-detail-summaries ${future?"is-future":""}`} aria-label="Totales del período">
        <PeriodTotals title={future?"En el libro":"Flujo registrado"} totals={detail.totals.ledger} />
        {future?<PeriodTotals title="Previstos pendientes" totals={detail.totals.plans} />:null}
      </div>
      {detail.totals.transfers.count>0?<p className="aw-description">{cuenta(detail.totals.transfers.count,"transferencia","transferencias")} · {fmt(detail.totals.transfers.knownCount>0?detail.totals.transfers.amount:null)} en importes registrados, sin sumarlas al flujo{detail.totals.transfers.unknownCount>0?" · importes por confirmar":""}.</p>:null}
      {detail.provisional?<details className="aw-notice aw-detail-notice">
        <summary><strong>Lectura provisional</strong><span>{issueCount?cuenta(issueCount,"aviso","avisos"):"Datos por revisar"} <span aria-hidden="true">›</span></span></summary>
        <div className="aw-detail-notice-body">
        {detail.invalidAccount?<small>La cuenta seleccionada ya no está disponible o tiene identidad ambigua. Elige otra.</small>:null}
        {detail.ambiguousAccountCount>0?<small>{cuenta(detail.ambiguousAccountCount,"identidad de cuenta por confirmar","identidades de cuenta por confirmar")}. No se asignan movimientos por coincidencia.</small>:null}
        {detail.unassignedCount>0?<small>{cuenta(detail.unassignedCount,"registro sin cuenta válida","registros sin cuenta válida")}</small>:null}
        {detail.unknownCount>0?<small>{cuenta(detail.unknownCount,"importe pendiente de confirmar","importes pendientes de confirmar")}</small>:null}
        {detail.undatedCount>0?<small>{cuenta(detail.undatedCount,"registro sin fecha","registros sin fecha")} fuera del período.</small>:null}
        {detail.duplicateCount>0?<small>{cuenta(detail.duplicateCount,"coincidencia","coincidencias")} por revisar.</small>:null}
        {detail.overlapCount>0?<small>{cuenta(detail.overlapCount,"previsto posiblemente repetido en libro","previstos posiblemente repetidos en libro")}. No se suman ambas fuentes.</small>:null}
      </div></details>:null}
      {detail.rows.length?<ul className="aw-detail-list" aria-label="Detalle de movimientos por cuenta">
        {visibleRows.map(row=><ActivityRow key={`${row.source}-${row.id}`} row={row} />)}
      </ul>:<p className="aw-empty">No hay registros de esta cuenta en el período seleccionado.</p>}
      <div className="aw-detail-foot">
        <small aria-live="polite">{detail.count? `Mostrando ${visibleRows.length} de ${detail.count} registros`:"0 registros"}</small>
        {detail.rows.length>3?(shown<detail.rows.length?<button type="button" className="ghost aw-detail-more" aria-expanded={false} onClick={()=>setShown(value=>value+6)}>{`Ver ${Math.min(6,detail.rows.length-shown)} más`}</button>:<button type="button" className="ghost aw-detail-more" aria-expanded={true} onClick={()=>setShown(3)}>Mostrar menos</button>):null}
        <a className="aw-link" href={future?"#/metas":"#/detalle"}>{future?"Ver Próximos →":"Ver Movimientos →"}</a>
      </div>
    </div>
  );
}
