import {noticeForSignal,useNoticeVisibility} from "../noticeCenter.js";
import NoticeControls,{hasNoticeControl} from "../NoticeControls.jsx";
import { simpleRoute } from "./routes.js";
import "./senales-neutral.css";
import "./senales-alerta.css";
/**
 * Lista de conexiones de solo lectura (src/simple/senales.js). Cada fila dice
 * lo que pasa y lleva a la pestaña donde ese dato vive y se cambia. No escribe
 * nada; las señales ya llegan revisadas por normaliza().
 */
export default function Senales({ title, signals: todas, here = "", solo = "", state }) {
  // solo="alertas": solo lo que pide atención, con su urgencia en palabras (cierra Hoy).
  // solo="enOrden": lo que está bien, plegado en una línea que se abre al tocarla.
  const signals = !Array.isArray(todas) ? [] : solo === "alertas"
    ? todas.filter((signal) => signal.level === "warn" || signal.level === "caution")
    : solo === "enOrden" ? todas.filter((signal) => signal.level === "ok" || signal.level === "neutral") : todas;
  const plegada = solo === "enOrden";
  const okCount = signals.filter(signal=>signal.level==="ok").length;
  const neutralCount = signals.filter(signal=>signal.level==="neutral").length;
  const resumen = [okCount ? `${okCount} en orden` : "",neutralCount ? `${neutralCount} ${neutralCount===1 ? "informativa" : "informativas"}` : ""].filter(Boolean).join(" · ");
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
  if (solo === "alertas") return <Alertas title={title} signals={signals} here={here} state={state} />;
  return (
    <section className="s-card s-senales" aria-label={title}>
      <header className="s-card-head">
        <h2>{title}</h2>
        <span className="s-muted">Cada dato se edita en su pestaña</span>
      </header>
      {list}
    </section>
  );
}

/** A este título baja la línea «1 urgente · Ver» de Hoy. */
export const ATENCION_TITULO = "s-atencion-title";
const URGENCIA = { warn: "Urgente", caution: "Por revisar" };

/** «1 urgente · 2 por revisar»: cuánto hay antes de leer la lista. */
function resumenAlertas(signals) {
  const urgentes = signals.filter((signal) => signal.level === "warn").length;
  const revisar = signals.length - urgentes;
  return [
    urgentes ? `${urgentes} ${urgentes === 1 ? "urgente" : "urgentes"}` : "",
    revisar ? `${revisar} por revisar` : "",
  ].filter(Boolean).join(" · ");
}

/** Nombre de la pestaña a la que lleva una señal («Cheque», «Pasivos»). */
function pestanaDe(href) {
  return simpleRoute(href.slice(1).split(/[?#]/)[0])?.tab?.label || "detalle";
}

/** Lo que pide atención. En rojo solo si algo es urgente; si no, en ámbar. */
function Alertas({ title, signals, here, state }) {
  const urgente = signals.some((signal) => signal.level === "warn");
  return (
    <section className={`s-card s-senales is-alerta ${urgente ? "is-urgente" : "is-revisar"}`} aria-label={title}>
      <header className="s-card-head">
        <h2 id={ATENCION_TITULO} tabIndex={-1}>{title}</h2>
        <span className="s-alerta-cuenta">{resumenAlertas(signals)}</span>
      </header>
      <ul className="s-list">
        {signals.map((signal) => <Alerta key={signal.id} signal={signal} here={here} state={state} />)}
      </ul>
    </section>
  );
}

function Alerta({ signal, here, state }) {
  const notice = noticeForSignal(signal, state);
  const visibility = useNoticeVisibility(notice, state);
  const conCifra = signal.value !== "—";
  return (
    <li className={`s-senal s-alerta is-${signal.level}`}>
      <span className={`s-urgencia is-${signal.level}`}>{URGENCIA[signal.level]}</span>
      {conCifra ? <span className="s-senal-value">{signal.value}</span> : null}
      <div className="s-list-main">
        <strong>{signal.label}</strong>
        <small>{signal.status}</small>
        {!visibility.hidden && signal.items.length ? (
          <ul className="s-senal-items">
            {signal.items.map((item, index) => (
              <li key={`${item.label}-${index}`}><span>{item.label}</span>{item.value ? <span>{item.value}</span> : null}</li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="s-alerta-pie">
        {signal.href && signal.href !== here ? (
          <a className="s-link" href={signal.href} aria-label={`Ver ${pestanaDe(signal.href)}: ${signal.label}`}>Ver {pestanaDe(signal.href)} →</a>
        ) : null}
        <NoticeControls notice={notice} visibility={visibility} />
      </div>
    </li>
  );
}

function Fila({ signal, here, state }) {
  const notice=["warn","caution"].includes(signal.level)?noticeForSignal(signal,state):null;
  const visibility=useNoticeVisibility(notice,state);
  const compact=hasNoticeControl(notice);
  const go=signal.href&&signal.href!==here?<a className="s-senal-go" href={signal.href} aria-label={`Abrir ${signal.label}`}>→</a>:null;
  return (
    <li className={`s-senal is-${signal.level}${compact?" pf-has-notice":""}`}>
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
      {compact?<div className="pf-senal-tail"><span className="s-senal-value">{signal.value}</span><div className="pf-senal-actions">{go}<NoticeControls notice={notice} visibility={visibility}/></div></div>:<><span className="s-senal-value">{signal.value}</span>{go}</>}
    </li>
  );
}
