import {noticeForSignal,useNoticeVisibility} from "../noticeCenter.js";
import NoticeControls from "../NoticeControls.jsx";
import "./senales-neutral.css";
/**
 * Lista de conexiones de solo lectura (src/simple/senales.js). Cada fila dice
 * lo que pasa y lleva a la pestaña donde ese dato vive y se cambia. No escribe
 * nada; las señales ya llegan revisadas por normaliza().
 */
export default function Senales({ title, signals: todas, here = "", solo = "", state }) {
  // solo="alertas": solo lo que pide atención, en tarjeta roja (va arriba en Hoy).
  // solo="enOrden": lo que está bien, plegado en una línea que se abre al tocarla.
  const signals = !Array.isArray(todas) ? [] : solo === "alertas"
    ? todas.filter((signal) => signal.level === "warn" || signal.level === "caution")
    : solo === "enOrden" ? todas.filter((signal) => signal.level === "ok" || signal.level === "neutral") : todas;
  const plegada = solo === "enOrden";
  const okCount = signals.filter(signal=>signal.level==="ok").length;
  const neutralCount = signals.filter(signal=>signal.level==="neutral").length;
  const resumen = [okCount ? `${okCount} en orden` : "",neutralCount ? `${neutralCount} ${neutralCount===1 ? "informativa" : "informativas"}` : ""].filter(Boolean).join(" · ");
  const tono = solo === "alertas" ? "alerta" : "";
  if (signals.length === 0) return null;
  const list = (
    <ul className="s-list">
      {signals.map((signal) => <Fila key={signal.id} signal={signal} here={here} state={state} />)}
    </ul>
  );
  // Plegada: lo que está en orden se resume en una línea y se abre al tocarla.
  // La lista completa sigue en la página (solo cambia lo que se ve primero).
  if (plegada) {
    return (
      <details className="s-card s-senales is-plegada" aria-label={title}>
        <summary className="s-card-head">
          <h2>{title}</h2>
          <span className="s-muted">{resumen}</span>
        </summary>
        {list}
      </details>
    );
  }
  return (
    <section className={`s-card s-senales${tono ? ` is-${tono}` : ""}`} aria-label={title}>
      <header className="s-card-head">
        <h2>{title}</h2>
        <span className="s-muted">Se cambia en su pestaña</span>
      </header>
      {list}
    </section>
  );
}

function Fila({ signal, here, state }) {
  const notice=["warn","caution"].includes(signal.level)?noticeForSignal(signal,state):null;
  const visibility=useNoticeVisibility(notice,state);
  return (
    <li className={`s-senal is-${signal.level}`}>
      <span className="s-senal-dot" aria-hidden="true" />
      <div className="s-list-main">
        <strong>{signal.label}</strong>
        <small>{signal.status}</small>
        {!visibility.hidden && signal.items.length ? (
          <ul className="s-senal-items">
            {signal.items.map((item, index) => (
              <li key={`${item.label}-${index}`}>{item.label}{item.value ? ` · ${item.value}` : ""}</li>
            ))}
          </ul>
        ) : null}
        {signal.links.length ? (
          <span className="s-senal-links">
            {signal.links.map((link) => <a key={link.href} href={link.href}>{link.label}</a>)}
          </span>
        ) : null}
      </div>
      <span className="s-senal-value">{signal.value}</span>
      {signal.href && signal.href !== here ? (
        <a className="s-senal-go" href={signal.href} aria-label={`Abrir ${signal.label}`}>→</a>
      ) : null}
      <NoticeControls notice={notice} visibility={visibility}/>
    </li>
  );
}
