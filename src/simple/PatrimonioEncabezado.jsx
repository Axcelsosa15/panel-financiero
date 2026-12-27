import { hrefOf } from "./routes.js";
import { money } from "./simpleModel.js";
import { resumenPatrimonio } from "./patrimonioResumen.js";
import CifraTraza from "../CifraTraza.jsx";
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
export default function PatrimonioEncabezado({ state }) {
  const cards = resumenPatrimonio(state);
  return (
    <section className="s-patrimonio-head" aria-label="Tu patrimonio en cifras">
      <div className="s-stats">
        {cards.map((card) => (
          <div key={card.id} className={`s-stat is-${card.id}${card.warn ? " is-warn" : ""}`}>
            <span>{card.label}</span>
            <strong>{TRAZAS[card.id] && (card.value != null || card.inspectable)
              ? <CifraTraza traza={() => TRAZAS[card.id][0](state, card)} nombre={TRAZAS[card.id][1]}>{card.value == null ? "Sin datos" : money(card.value)}</CifraTraza>
              : card.value == null ? "Sin datos" : money(card.value)}</strong>
            <small>
              {card.note}
              {card.link ? (
                <>
                  {" · "}
                  <a className="s-link" href={hrefOf(card.link)}>{card.linkLabel} →</a>
                </>
              ) : null}
            </small>
          </div>
        ))}
      </div>
    </section>
  );
}
