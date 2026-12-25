import {noticeForUpcomingIncomplete,useNoticeVisibility} from "./noticeCenter.js";
import NoticeControls,{hasNoticeControl} from "./NoticeControls.jsx";
import { obligacionesIncompletas } from "./obligacionesIncompletas.js";
import "./obligaciones-incompletas.css";

function ownerLink(row, inFrame) {
  if (row.source === "deuda") return `#${inFrame ? "/plan/pasivos" : "/deudas"}#deuda-${row.id}`;
  return `#${inFrame ? "/plan/presupuesto/completo" : "/presupuesto"}#budget-line-${row.id}`;
}

export default function ObligacionesIncompletas({ state, inFrame = false, rows = obligacionesIncompletas(state) }) {
  const notice=noticeForUpcomingIncomplete(state,rows),visibility=useNoticeVisibility(notice,state);
  if (!rows.length) return null;
  return <section className={`obligaciones-incompletas${hasNoticeControl(notice)?" pf-has-notice":""}`} aria-label="Obligaciones por completar">
    {visibility.hidden?<div className="pf-incomplete-summary"><strong>Por completar · {rows.length} {rows.length===1?"obligación necesita datos":"obligaciones necesitan datos"}</strong><p>Los vencimientos pueden estar incompletos.</p></div>:<details open={rows.length <= 3}>
      <summary>
        <strong>Por completar</strong>
        <span>{rows.length} {rows.length === 1 ? "obligación necesita datos" : "obligaciones necesitan datos"}</span>
      </summary>
      <p>Las obligaciones sin datos completos pueden no aparecer en los vencimientos. Completa sus datos en el origen para revisar el plan; no se añade ningún pago automáticamente.</p>
      <ul>
        {rows.map(row => <li key={row.key}>
          <div><strong>{row.name}</strong><small>{row.missing.join(" · ")}</small></div>
          <a className="ghost" href={ownerLink(row, inFrame)} aria-label={`Completar ${row.name} en ${row.source === "deuda" ? "Pasivos" : "Presupuesto"}`}>
            {row.source === "deuda" ? "Completar en Pasivos" : "Completar en Presupuesto"} →
          </a>
        </li>)}
      </ul>
    </details>}
    <NoticeControls notice={notice} visibility={visibility}/>
  </section>;
}
