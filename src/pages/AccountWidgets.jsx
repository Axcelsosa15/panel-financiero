import { ExpandableCard } from "../simple/PressableCard.jsx";
import { CardDetailRows,moneyRecorded } from "../simple/CardDetails.jsx";
import { accountActivityDetails } from "../accountActivityDetails.js";
import {noticeForUnassigned,useNoticeVisibility} from "../noticeCenter.js";
import NoticeControls,{hasNoticeControl} from "../NoticeControls.jsx";
import { money, cuenta } from "../format";
import "./account-widgets.css";

const display = value => value == null ? "—" : money(value, { digits: 2 });
const labelCount = (count, singular, plural) => cuenta(count, singular, plural);

export function CashWidget({ cash, distribution=[],accounts=[] }) {
  const available = cash.amount != null;
  const registeredRows=distribution.filter(row=>row.kind==="banco"||row.kind==="efectivo");
  const canCompare=available && registeredRows.length>0 && registeredRows.every(row=>!row.provisional && row.registered!=null);
  const book=canCompare ? registeredRows.reduce((sum,row)=>sum+Math.round(row.registered*100),0)/100 : null;
  const dateEffect=canCompare ? (Math.round(book*100)-Math.round(cash.amount*100))/100 : null;
  return (
    <ExpandableCard as="div" className="account-widget" label="efectivo y banco hoy" summary={<>
      <div className="aw-heading">
        <h2>Efectivo y banco hoy</h2>
        <span className={`aw-badge ${cash.provisional ? "is-caution" : ""}`}>
          {cash.count===0 || (!available && cash.registered==null) ? "Sin datos" : cash.provisional ? "Provisional" : "Registrado"}
        </span>
      </div>
      <strong className="aw-hero">{display(available ? cash.amount : cash.registered)}</strong>
      <p className="aw-description">{cash.count ? `${labelCount(cash.count,"cuenta","cuentas")} de banco y efectivo · excluye tarjetas, otros activos y movimientos futuros.` : "Agrega una cuenta de banco o efectivo para conocer el saldo de hoy."}</p>
      {canCompare ? <dl className="aw-cash-breakdown">
        <div><dt>Banco y efectivo en el libro</dt><dd>{display(book)}</dd></div>
        <div><dt>Efecto neto registrado de fechas futuras</dt><dd>{dateEffect>0?"+":""}{display(dateEffect)}</dd></div>
      </dl>:null}
      {cash.provisional && cash.reasons.length ? (
        <ul className="aw-reasons" aria-label="Datos pendientes del saldo">
          {cash.reasons.map(reason => <li key={reason}>{reason}</li>)}
        </ul>
      ) : null}
      <div className="aw-footer">
        <a className="aw-link" href={cash.count ? "#/cheque" : "#/cuentas#nueva-cuenta"}>{cash.count ? "Calcular cuánto puedes gastar hasta el próximo cobro →" : "Agregar cuenta →"}</a>
      </div>
    </>} details={<CardDetailRows rows={accounts.filter(a=>["banco","efectivo"].includes(a.kind)).map(a=>[a.name,moneyRecorded(Object.hasOwn(a,"balanceToday")?a.balanceToday:a.balance)])} note={cash.provisional?cash.reasons.join(" · "):"Saldo de hoy registrado en banco y efectivo."} href="#/cuentas#nueva-cuenta"/>}/>
  );
}

export function DistributionWidget({ distribution, cards }) {
  const rows = distribution.filter(row=>row.kind!=="tarjeta" && row.count>0);
  return (
    <div className="account-widget">
      <div className="aw-heading"><h2>Distribución por tipo</h2><span className="aw-badge">Saldo registrado</span></div>
      <p className="aw-description">Banco, efectivo y otros por separado. Incluye movimientos registrados en el libro, también futuros.</p>
      {rows.length ? (
        <ul className="aw-distribution">
          {rows.map(row=>(
            <li key={row.kind}>
              <div className="aw-row-title">
                <strong>{row.label} <small>{labelCount(row.count,"cuenta","cuentas")}{row.percentage!=null ? ` · ${row.percentage.toFixed(1)}%` : ""}</small></strong>
                <strong className={row.registered<0?"aw-negative":""}>{display(row.registered)}</strong>
              </div>
              {row.percentage != null ? (
                <div className="aw-bar" role="img" aria-label={`${row.label}: ${Math.round(row.percentage)}% del saldo registrado sin tarjetas`}>
                  <span style={{width:`${Math.max(0,Math.min(100,row.percentage))}%`}} />
                </div>
              ) : <small className="aw-muted">{row.provisional?"Saldo por confirmar":"Sin proporción válida"}</small>}
            </li>
          ))}
        </ul>
      ) : <p className="aw-empty">Todavía no hay cuentas sin tarjeta.</p>}
      {cards.count>0 ? (
        <div className="aw-card-debt">
          <div><strong>Tarjetas · {labelCount(cards.count,"cuenta","cuentas")}</strong><small>{cards.provisional?"Saldo provisional":"Saldo registrado por separado"} · no es dinero disponible</small></div>
          <strong>{display(cards.registered)}</strong>
        </div>
      ):null}
      <div className="aw-footer"><a className="aw-link" href="#/cuentas#nueva-cuenta">Ver y editar cuentas →</a></div>
    </div>
  );
}

function ActivityDetail({state,groups}) {
  const detail=accountActivityDetails(state);
  const rows=detail.rows.filter(row=>row.source==="ledger"&&groups.includes(row.section));
  return <CardDetailRows rows={rows.map(row=>[<a href={row.href}>{row.name} · {row.date}</a>,row.amount==null?"Por confirmar":moneyRecorded(row.amount)])} note={detail.provisional?"Registros provisionales: revisa coincidencias y datos incompletos.":"Registros de los últimos siete días; excluye transferencias."}/>;
}
export function ActivityWidget({ activity,state }) {
  const {count,income,expense,net} = activity;
  const show = activity.knownCount>0;
  const shortDate=s=>s?String(s).slice(5).split("-").reverse().join("/"):"—";
  return (
    <div className="account-widget">
      <div className="aw-heading"><h2>Actividad de 7 días</h2><span className="aw-badge">{shortDate(activity.from)} – {shortDate(activity.to)}</span></div>
      <p className="aw-description">Flujo del libro, no saldo bancario. No vuelve a contar transferencias entre cuentas.</p>
      <div className="aw-kpis">
        <ExpandableCard as="div" label="entradas" summary={<><span>Entradas</span><strong>{display(show?income:null)}</strong></>} details={<ActivityDetail state={state} groups={["ingreso"]}/>}/>
        <ExpandableCard as="div" label="salidas" summary={<><span>Salidas</span><strong>{display(show?expense:null)}</strong></>} details={<ActivityDetail state={state} groups={["fijo","variable","ahorro","deuda"]}/>}/>
        <ExpandableCard as="div" label="flujo registrado" summary={<><span>Flujo registrado</span><strong className={show && net<0?"aw-negative":""}>{display(show?net:null)}</strong></>} details={<ActivityDetail state={state} groups={["ingreso","fijo","variable","ahorro","deuda"]}/>}/>
      </div>
      <p className="aw-description">{count>0?labelCount(count,"movimiento registrado","movimientos registrados"):"Sin movimientos registrados en este período."}</p>
      {activity.provisional ? (
        <div className="aw-notice">
          <strong>Actividad provisional</strong>
          {activity.ambiguousAccountCount>0 ? <small>{labelCount(activity.ambiguousAccountCount,"identidad de cuenta","identidades de cuenta")} por confirmar.</small>:null}
          {activity.unassignedCount>0 ? <small>{labelCount(activity.unassignedCount,"movimiento","movimientos")} sin cuenta · {display(activity.unassignedAmount)} en importes registrados</small>:null}
          {activity.undatedCount>0 ? <small>{labelCount(activity.undatedCount,"movimiento","movimientos")} sin fecha; no se asignan a esta semana.</small>:null}
          {activity.unknownAmountCount>0 ? <small>{labelCount(activity.unknownAmountCount,"importe","importes")} por confirmar</small>:null}
          {activity.duplicateCount>0 ? <small>{labelCount(activity.duplicateCount,"coincidencia","coincidencias")} por revisar; no se descartan automáticamente.</small>:null}
        </div>
      ):null}
      <div className="aw-footer"><a className="aw-link" href="#/detalle">Ver Movimientos →</a></div>
    </div>
  );
}

function QualityAlert({alert,state}) {
  const notice=alert.id==="unassigned"?noticeForUnassigned(state):null,visibility=useNoticeVisibility(notice,state);
  return <li className={`is-${alert.level}${hasNoticeControl(notice)?" pf-has-notice":""}`}>
    <a className="aw-alert-link" href={alert.href}>
      <span><strong>{alert.label} · {alert.count}</strong><small>{visibility.hidden?"No se incluyen en saldos.":alert.detail}</small></span>
      <span aria-hidden="true">→</span>
    </a>
    <NoticeControls notice={notice} visibility={visibility}/>
  </li>;
}
export function QualityWidget({ alerts, count, state }) {
  return (
    <div className="account-widget">
      <div className="aw-heading"><h2>Salud de los registros</h2><span className={`aw-badge ${alerts.length?"is-caution":""}`}>{alerts.length?labelCount(alerts.length,"aviso","avisos"):"Sin avisos registrados"}</span></div>
      <p className="aw-description">Comprueba tus datos antes de utilizar un saldo para tomar decisiones.</p>
      {alerts.length ? (
        <ul className="aw-alerts">
          {alerts.map(alert=><QualityAlert key={alert.id} alert={alert} state={state}/>)}
        </ul>
      ): <p className="aw-empty">{count ? "No hay inconsistencias detectadas en los registros que existen. Confirma los saldos con tus instituciones." : "Agrega cuentas y movimientos para poder revisar su calidad."}</p>}
      <div className="aw-footer"><a className="aw-link" href="#/detalle#sin-cuenta">Abrir conciliación →</a></div>
    </div>
  );
}
