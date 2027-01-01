import { hrefOf } from "./routes.js";
import { money } from "./simpleModel.js";
import { resumenPatrimonio } from "./patrimonioResumen.js";
import CifraTraza from "../CifraTraza.jsx";
import { ExpandableCard } from "./PressableCard.jsx";
import { propCashEvidence, propEvidenceReason } from "../propFirmsStats.js";
import { trazaCapital, trazaDeudas, trazaLiquido, trazaPatrimonio } from "../trazaCuentas.js";
import "./patrimonio.css";

/**
 * Patrimonio › Cuentas: cinco tarjetas arriba de la página de siempre.
 * Solo muestra y enlaza (ver src/simple/patrimonioResumen.js). El neto y el
 * saldo sin tarjetas se tocan y dicen de dónde salen (src/trazaCuentas.js).
 */
const TRAZAS = {
  neto: [(state, card) => trazaPatrimonio(state, card.value), "tu patrimonio neto"],
  efectivo: [(state, card) => trazaLiquido(state, card.value), "tu saldo sin tarjetas"],
  capital: [(state, card) => trazaCapital(state, card.value), "tus inversiones y ahorro"],
  deudas: [(state, card) => trazaDeudas(state, card.value), "tus deudas"],
};
/** Top-level trace rows use the same exact recorded model as the existing
 * complete trace sheet; no new sums. Render only while the card is open. */
function DesglosePatrimonio({ state, card }) {
  if (card.id === "fondeo") {
    const rows=state?.propFirms?.rows || [];
    if(!rows.length)return <p className="s-muted">No hay evaluaciones de fondeo registradas.</p>;
    const evidence=propCashEvidence(rows,state?.today);
    return <div className="pf-inline-trace">
      <dl><div><dt>Pagos registrados</dt><dd>{evidence.payoutsKnown ? money(evidence.payouts) : "Sin confirmar"}</dd></div>
      <div><dt>Costos registrados</dt><dd>{evidence.spentKnown ? money(evidence.spent) : "Sin confirmar"}</dd></div></dl>
      {evidence.provisional ? <p className="s-muted">Parcial: {propEvidenceReason(evidence)}.</p> : null}
      <p className="s-muted">El fondeo no se incluye en el patrimonio neto.</p>
    </div>;
  }
  let trace = null;
  try { trace = TRAZAS[card.id]?.[0](state,card) || null; } catch { /* The main card and its original trace control remain unchanged. */ }
  if (!trace || trace.sinDatos) return <div className="pf-inline-trace"><p className="s-muted">{card.note||"Sin datos suficientes para confirmar un desglose."}</p>{trace?.provisional?.map(reason=><p key={reason} className="s-muted">{reason}</p>)}</div>;
  return <div className="pf-inline-trace">
    {card.note&&card.note!==card.compactNote?<p className="pf-detail-note">{card.note}</p>:null}
    <dl>{(trace.filas || []).map(row=><div key={row.clave}><dt>{row.label}</dt><dd>{row.monto == null ? "Sin confirmar" : money(row.monto)}</dd></div>)}</dl>
    {trace.provisional?.length ? <ul>{trace.provisional.map(reason=><li key={reason}>{reason}</li>)}</ul> : null}
    <p className="s-muted">{trace.cuadra && trace.partesCompletas !== false ? "Cuadra al centavo." : "Desglose registrado por confirmar."} Toca el importe para ver sus partes completas.</p>
  </div>;
}

export default function PatrimonioEncabezado({ state }) {
  const cards = resumenPatrimonio(state);
  return (
    <section className="s-patrimonio-head" aria-label="Tu patrimonio en cifras">
      <div className="s-stats">
        {cards.map((card) => (
          <ExpandableCard as="div" key={card.id} className={`s-stat is-${card.id}${card.warn ? " is-warn" : ""}`} label={card.label} summary={<>
            <span>{card.label}</span>
            <strong>{TRAZAS[card.id] && (card.value != null || card.inspectable)
              ? <CifraTraza traza={() => TRAZAS[card.id][0](state, card)} nombre={TRAZAS[card.id][1]}>{card.value == null ? "Sin datos" : money(card.value)}</CifraTraza>
              : card.value == null ? "Sin datos" : money(card.value)}</strong>
            {(card.compactNote||card.link)?<small>
              {card.compactNote}
              {card.link ? (
                <>
                  {card.compactNote?" · ":null}
                  <a className="s-link" href={hrefOf(card.link)} aria-label={card.linkLabel}>{card.linkLabel.replace(/^Ver /,"")} →</a>
                </>
              ) : null}
            </small>:null}
          </>} details={<DesglosePatrimonio state={state} card={card} />}/>
        ))}
      </div>
    </section>
  );
}
