import { hrefOf } from "./routes.js";
import { money } from "./simpleModel.js";
import { resumenPatrimonio } from "./patrimonioResumen.js";
import "./patrimonio.css";

/**
 * Patrimonio › Cuentas: cinco tarjetas arriba de la página de siempre.
 * Solo muestra y enlaza (ver src/simple/patrimonioResumen.js).
 */
export default function PatrimonioEncabezado({ state }) {
  const cards = resumenPatrimonio(state);
  return (
    <section className="s-patrimonio-head" aria-label="Tu patrimonio en cifras">
      <div className="s-stats">
        {cards.map((card) => (
          <div key={card.id} className={`s-stat is-${card.id}${card.warn ? " is-warn" : ""}`}>
            <span>{card.label}</span>
            <strong>{card.value == null ? "Sin datos" : money(card.value)}</strong>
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
