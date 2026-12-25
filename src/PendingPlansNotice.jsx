import {money} from "./format.js";
import { noticeForPendingPlans, useNoticeVisibility } from "./noticeCenter.js";
import NoticeControls from "./NoticeControls.jsx";

/** A separate scenario, not a second reservation in the actual ledger. */
export default function PendingPlansNotice({plan,state,payday,showBalance=true}) {
  const p=plan?.pendingPlans;
  const notice=noticeForPendingPlans(state,plan,payday);
  const visibility=useNoticeVisibility(notice,state);
  if(!p?.count)return null;
  const fmt=value=>showBalance?money(value,{digits:2}):"••••";
  return <div className="pay-alert" aria-label="Previstos pendientes hasta el cobro">
    <div className="pf-notice-head">{visibility.hidden?<p><strong>{p.count} {p.count===1?"previsto pendiente":"previstos pendientes"}</strong> sin reserva por separado. El margen sigue provisional.{p.unknownAmountCount>0?` ${p.unknownAmountCount} ${p.unknownAmountCount===1?"importe por confirmar":"importes por confirmar"}.`:""}{p.conditionalMargin<0?" Si son adicionales, faltaría dinero.":""} <a href="#/metas">Revisar Próximos →</a></p>:<p><strong>{p.count} {p.count===1?"previsto pendiente":"previstos pendientes"}:</strong> {p.unknownAmountCount===p.count?"importe por confirmar":<>{p.unknownAmountCount?"Al menos ":""}{fmt(p.knownAmount)}</>} sin reserva por separado.</p>}<NoticeControls notice={notice} visibility={visibility}/></div>
    {!visibility.hidden?<>
      {p.unknownAmountCount>0?<p>{p.unknownAmountCount} {p.unknownAmountCount===1?"importe por confirmar":"importes por confirmar"}.</p>:null}
      {p.unknownAmountCount<p.count?<p>Si son adicionales a los gastos y pagos ya reservados, {p.conditionalMargin<0?"faltan ":"quedan "}<strong>{fmt(Math.abs(p.conditionalMargin))}</strong>{p.unknownAmountCount>0?" antes de los importes desconocidos":""}.</p>:null}
      <p>Confirma si ya están incluidos para no contarlos dos veces. <a href="#/metas">Revisar Próximos →</a></p>
    </>:null}
  </div>;
}
