import { ExpandableCard } from "./PressableCard.jsx";
import { CardDetailRows,moneyRecorded } from "./CardDetails.jsx";
import { hrefOf } from "./routes.js";
import { money, monthName } from "./simpleModel.js";
import { nivelBarra, semanaDe, topesDe, totalDe } from "./topes.js";
import { colorCategoria, topeDestacado } from "./hoyResumen.js";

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
 * Lo gastado sin categoría en el periodo: no baja ningún tope, así que se dice
 * aparte y con el enlace para asignarlo. No cambia ningún total.
 */
export function SinCategoria({ monto, cuando = "" }) {
  if (!(monto > 0)) return null;
  return (
    <p className="s-topes-sin">
      <span>+ {money(monto)} sin categoría{cuando ? ` ${cuando}` : ""} (no entra en ningún tope)</span>
      {" "}<a className="s-link" href={hrefOf("/plan/pendientes")}>Asignar →</a>
    </p>
  );
}

/**
 * Un widget de Hoy · Mi día: lo que te queda en cada categoría con tope en el
 * periodo (día, semana o mes). Solo lee; los topes se cambian en Presupuesto.
 */
export default function TopesWidget({ periodo, rows, today, sinCategoria = 0 }) {
  const list = topesDe(rows, periodo);
  const total = totalDe(rows, periodo);
  const id = `s-topes-${periodo}`;
  const semana = periodo === "semana" ? semanaDe(today) : null;
  // La categoría más cerca de su límite se destaca; el resto va igual.
  const limitProvisional = list.some(row => row[periodo].limitProvisional);
  const spendProvisional = list.some(row => row[periodo].spendProvisional);
  const provisional = limitProvisional || spendProvisional;
  const destacado = topeDestacado(list.filter(row => !row[periodo].limitProvisional && !row[periodo].spendProvisional), periodo);
  const editar = <a className="s-link" href={hrefOf("/plan/presupuesto")}>{list.length ? "Cambiar topes →" : "Poner topes →"}</a>;

  return (
    <ExpandableCard className={`s-card s-topes s-widget s-widget-topes${total.over ? " is-over" : ""}`} aria-labelledby={id} label={TITULO[periodo]} summary={<>
      <header className="s-card-head">
        <h2 id={id}>{TITULO[periodo]}</h2>
        {list.length ? (
          <span className={total.over ? "s-problem-text" : "s-muted"}>
            {periodo==="mes" && spendProvisional ? "Margen por confirmar" : provisional ? `Margen conocido ${money(total.queda)}` : total.over ? `Pasado por ${money(-total.queda)}` : `Quedan ${money(total.queda)}`}
          </span>
        ) : null}
      </header>
      {provisional ? <p className="s-hint">Total provisional · {limitProvisional && spendProvisional ? "hay límites y movimientos por confirmar" : limitProvisional ? "hay límites por confirmar" : "hay movimientos por confirmar"}.</p> : null}
      {semana ? <p className="s-hint">Lunes {corto(semana.desde)} a domingo {corto(semana.hasta)}</p> : null}
      {list.length ? (
        <ul className="s-bars">
          {list.map((row) => {
            const m = row[periodo];
            const esDestacado = !m.limitProvisional && !m.spendProvisional && destacado === `${row.seccion}:${row.categoria}`;
            const nivel = nivelBarra({ group: row.seccion, limit: m.tope, pct: m.pct, over: m.over }) || "bien";
            return (
              <li key={row.nameProvisional ? `sin-categoria:${row.seccion}` : `${row.seccion}:${row.categoria}`} className={`${m.over ? "is-over " : ""}${esDestacado ? "is-destacado" : ""}`}>
                <div className="s-bars-head">
                  <strong>
                    <span className="s-cat-dot" style={{ background: colorCategoria(row.categoria) }} aria-hidden="true" />
                    {row.categoria}{row.seccion === "fijo" ? <small> · fijo</small> : null}
                    {esDestacado ? <span className={`s-tope-badge is-${nivel}`}>{m.over ? "Pasado" : "Más cerca del límite"}</span> : null}
                  </strong>
                  <span>
                    {m.limitProvisional ? <>Gastado {money(m.gastado)} <span className="s-muted">· Límite por confirmar</span></> : m.spendProvisional ? <>Registrado {money(m.gastado)} <span className="s-muted">· Movimientos por confirmar</span></> : <>
                      {m.over ? <span className="s-problem-text">Pasado {money(-m.queda)}</span> : `Quedan ${money(m.queda)}`}
                      {" "}<span className="s-muted">de {money(m.tope)}</span>
                    </>}
                  </span>
                </div>
                {!m.limitProvisional && !m.spendProvisional ? <div className={`s-bar is-thin is-${nivel}`} role="img" aria-label={`${row.categoria}: usaste ${m.pct}% del tope`}>
                  <span style={{ "--llena": `${m.pct}%` }} />
                </div> : null}
                {m.futureRegistered > 0 ? <small className="s-muted">Incluye {money(m.futureRegistered)} con fecha futura.</small> : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="s-empty">{VACIO[periodo]} {editar}</p>
      )}
      <SinCategoria monto={sinCategoria} />
      {list.length ? <p className="s-hero-foot s-topes-foot">{editar}</p> : null}
    </>} details={<CardDetailRows rows={list.map(row=>{const m=row[periodo];return [row.categoria,`Gastado: ${moneyRecorded(m.gastado)} · Límite: ${m.limitProvisional?"Por confirmar":moneyRecorded(m.tope)} · Margen: ${m.spendProvisional||m.limitProvisional?"Por confirmar":moneyRecorded(m.queda)}`];})} empty={VACIO[periodo]} note={provisional?"Límites o movimientos por confirmar.":"Misma selección de categoría y período."} href={hrefOf("/plan/presupuesto")} link="Cambiar topes →"/>}/>
  );
}
