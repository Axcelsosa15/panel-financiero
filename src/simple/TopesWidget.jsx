import { hrefOf } from "./routes.js";
import { money, monthName } from "./simpleModel.js";
import { semanaDe, topesDe, totalDe } from "./topes.js";

const TITULO = { dia: "Topes de hoy", semana: "Topes de la semana", mes: "Topes del mes" };
const VACIO = {
  dia: "Aún no tienes topes de día.",
  semana: "Aún no tienes topes de semana.",
  mes: "Aún no tienes límites por categoría.",
};

function corto(iso) {
  const [, m, d] = String(iso).split("-").map(Number);
  return `${d} ${monthName(m).slice(0, 3)}`;
}

/**
 * Un widget de Hoy · Mi día: lo que te queda en cada categoría con tope en el
 * periodo (día, semana o mes). Solo lee; los topes se cambian en Presupuesto.
 */
export default function TopesWidget({ periodo, rows, today }) {
  const list = topesDe(rows, periodo);
  const total = totalDe(rows, periodo);
  const id = `s-topes-${periodo}`;
  const semana = periodo === "semana" ? semanaDe(today) : null;
  const editar = <a className="s-link" href={hrefOf("/plan/presupuesto")}>{list.length ? "Cambiar topes →" : "Poner topes →"}</a>;

  return (
    <section className={`s-card s-topes${total.over ? " is-over" : ""}`} aria-labelledby={id}>
      <header className="s-card-head">
        <h2 id={id}>{TITULO[periodo]}</h2>
        {list.length ? (
          <span className={total.over ? "s-problem-text" : "s-muted"}>
            {total.over ? `Pasado por ${money(-total.queda)}` : `Quedan ${money(total.queda)}`}
          </span>
        ) : null}
      </header>
      {semana ? <p className="s-hint">Lunes {corto(semana.desde)} a domingo {corto(semana.hasta)}</p> : null}
      {list.length ? (
        <ul className="s-bars">
          {list.map((row) => {
            const m = row[periodo];
            return (
              <li key={`${row.seccion}:${row.categoria}`} className={m.over ? "is-over" : ""}>
                <div className="s-bars-head">
                  <strong>{row.categoria}{row.seccion === "fijo" ? <small> · fijo</small> : null}</strong>
                  <span>
                    {m.over ? <span className="s-problem-text">Pasado {money(-m.queda)}</span> : `Quedan ${money(m.queda)}`}
                    {" "}<span className="s-muted">de {money(m.tope)}</span>
                  </span>
                </div>
                <div className="s-bar is-thin" role="img" aria-label={`${row.categoria}: usaste ${m.pct}% del tope`}>
                  <span style={{ width: `${m.pct}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="s-empty">{VACIO[periodo]} {editar}</p>
      )}
      {list.length ? <p className="s-hero-foot s-topes-foot">{editar}</p> : null}
    </section>
  );
}
