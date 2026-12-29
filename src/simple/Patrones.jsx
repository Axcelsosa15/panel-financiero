import { CardDetailRows } from "./CardDetails.jsx";
import { ExpandableCard } from "./PressableCard.jsx";
import { hrefOf } from "./routes.js";
import Senales from "./Senales";
import { senalesPatrones } from "./senales.js";
import { MIN_DIAS_PATRONES, habito, patrones, marcas, sumaDias } from "./conducta.js";
import { money } from "./simpleModel.js";

/**
 * Hoy › Patrones. Solo lee: tu diario (Cierre), tu libro y las señales de
 * Panorama. Para cambiar algo vas a la pestaña donde ese dato vive.
 */
export default function Patrones({ state }) {
  const h = habito(state);
  const p = patrones(state);
  const moodText={planeado:"Planeado",impulsivo:"Impulsivo",ambos:"Ambos"};
  const habitRows=[...marcas(state)].filter(([date])=>date>=sumaDias(state.today,-29)&&date<=state.today).sort(([a],[b])=>b.localeCompare(a)).map(([date,mood])=>[date,moodText[mood]]);
  const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);

  return (
    <div className="s-stack s-patrones">
      <div className="s-page-actions">
        <p className="s-muted">Lo que dicen tu cierre del día y tus gastos. Se llena solo cuando marcas cómo fue cada día en Cierre o anotas cómo te sentías al guardar un gasto.</p>
      </div>

      <section className="s-card" aria-labelledby="s-hab-title">
        <header className="s-card-head">
          <h2 id="s-hab-title">Hábito · últimos 30 días</h2>
          {h.racha ? <span className="s-muted">{h.racha} {h.racha === 1 ? "día seguido" : "días seguidos"} cerrando</span> : null}
        </header>
        <div className="s-stats">
          <ExpandableCard as="div" className="s-stat" label="días registrados" summary={<>
            <span>Días registrados</span>
            <strong>{h.registrados}</strong>
            <small>de 30</small>
          </>} details={<CardDetailRows rows={habitRows} empty="No hay cierres registrados en los últimos 30 días." href={hrefOf("/hoy/cierre")} link="Cerrar el día →"/>}/>
          <ExpandableCard as="div" className={h.impulsivos ? "s-stat is-warn" : "s-stat"} label="días con gasto impulsivo" summary={<>
            <span>Con gasto impulsivo</span>
            <strong>{h.impulsivos}</strong>
            <small>{h.registrados ? `${pct(h.impulsivos, h.registrados)}% de los registrados` : "Sin registros"}</small>
          </>} details={<CardDetailRows rows={habitRows.filter(([,mood])=>mood==="Impulsivo"||mood==="Ambos")} empty="No hay días marcados como impulsivos." href={hrefOf("/hoy/cierre")}/>}/>
          <ExpandableCard as="div" className="s-stat" label="días planeados" summary={<>
            <span>Planeados</span>
            <strong>{h.planeados}</strong>
            <small>{h.registrados ? `${pct(h.planeados, h.registrados)}% de los registrados` : "Sin registros"}</small>
          </>} details={<CardDetailRows rows={habitRows.filter(([,mood])=>mood==="Planeado")} empty="No hay días marcados como planeados." href={hrefOf("/hoy/cierre")}/>}/>
        </div>
        <a className="s-link" href={hrefOf("/hoy/cierre")}>Cerrar el día →</a>
      </section>

      <Senales state={state} title="Conexiones" signals={senalesPatrones(state)} here="#/hoy/patrones" />

      {p.gastosIncompletos ? (
        <section className="s-card" aria-label="Gastos por confirmar">
          <p className="s-muted">{p.gastosIncompletos} {p.gastosIncompletos===1?"gasto por confirmar":"gastos por confirmar"} en los últimos 90 días. Las cifras muestran solo registros confirmados; no prueban el patrón completo.</p>
          <a className="s-link" href={hrefOf("/plan/mes")}>Revisar movimientos →</a>
        </section>
      ) : null}

      {p.visible ? (
        <>
          <section className="s-card" aria-labelledby="s-pat-dia">
            <header className="s-card-head">
              <h2 id="s-pat-dia">Por día de la semana</h2>
              <span className="s-muted">{p.dias} días registrados</span>
            </header>
            {p.peorDia ? (
              <p>Los <strong>{p.peorDia.label.toLowerCase()}</strong> son tu día más flojo: {p.peorDia.impulsivos} de {p.peorDia.registrados} con gasto impulsivo.</p>
            ) : (
              <p className="s-muted">Ningún día de la semana se repite con gasto impulsivo.</p>
            )}
            <ul className="s-bars s-pat-bars">
              {p.porDia.map((slot) => (
                <li key={slot.index} className={p.peorDia?.label === slot.label ? "is-over" : ""}>
                  <span className="s-pat-label">{slot.label}</span>
                  <div className="s-bar is-thin" role="img" aria-label={`${slot.label}: ${slot.impulsivos} de ${slot.registrados} días impulsivos`}>
                    <span style={{ "--llena": `${pct(slot.impulsivos, slot.registrados)}%` }} />
                  </div>
                  <small>{slot.registrados ? `${slot.impulsivos}/${slot.registrados}` : "—"}</small>
                </li>
              ))}
            </ul>
          </section>

          <section className="s-card" aria-labelledby="s-pat-cat">
            <header className="s-card-head">
              <h2 id="s-pat-cat">En qué se va los días impulsivos</h2>
            </header>
            {!p.gastosIncompletos && p.promedio?.impulsivo != null && p.promedio?.planeado != null ? (
              <p>Un día impulsivo gastas en promedio <strong>{money(p.promedio.impulsivo)}</strong>; uno planeado, {money(p.promedio.planeado)}.</p>
            ) : null}
            {p.categorias.length ? (
              <ul className="s-list">
                {p.categorias.map((row) => (
                  <li key={`${row.section}:${row.name}`}>
                    <span className="s-list-main"><strong>{row.name}</strong><small>{row.count} {row.count === 1 ? "gasto" : "gastos"} · {row.section === "fijo" ? "Fijo" : "Variable"}</small></span>
                    <span className="s-amount-out">{money(row.total)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="s-empty">{p.gastosIncompletos ? "No hay gastos confirmados en tus días impulsivos." : "No hay gastos anotados en tus días impulsivos."}</p>
            )}
            {p.franjas.length ? (
              <>
                <h3 className="s-pat-sub">Por hora</h3>
                <ul className="s-list">
                  {p.franjas.map((slot) => (
                    <li key={slot.id}>
                      <span className="s-list-main"><strong>{slot.label}</strong><small>{slot.count} {slot.count === 1 ? "gasto" : "gastos"}</small></span>
                      <span className="s-amount-out">{money(slot.total)}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            <a className="s-link" href={hrefOf("/hoy/retos")}>Convertirlo en un reto →</a>
          </section>

          <section className="s-card" aria-labelledby="s-pat-emo">
            <header className="s-card-head">
              <h2 id="s-pat-emo">Por emoción</h2>
              {p.conEmocion ? <span className="s-muted">{p.conEmocion} {p.conEmocion === 1 ? "gasto" : "gastos"} con emoción</span> : null}
            </header>
            {p.emociones.length ? (
              <ul className="s-list">
                {p.emociones.map((row) => (
                  <li key={row.id}>
                    <span className="s-list-main"><strong>{row.label}</strong><small>{row.count} {row.count === 1 ? "gasto" : "gastos"} · promedio {money(row.promedio)}{!p.gastosIncompletos && row.categoria ? ` · más en ${row.categoria}` : ""}</small></span>
                    <span className="s-amount-out">{money(row.total)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="s-empty">{p.gastosIncompletos ? "No hay emociones asociadas a gastos confirmados." : "Todavía no anotas cómo te sentías en ningún gasto. Al guardar uno en Anotar, toca la emoción; es opcional."}</p>
            )}
            {p.porRespaldo ? (
              <p className="s-muted">{p.porRespaldo} {p.porRespaldo === 1 ? "gasto sin emoción cuenta" : "gastos sin emoción cuentan"} como impulso por la marca de su día en Cierre.</p>
            ) : null}
            <a className="s-link" href={hrefOf("/hoy/anotar")}>Anotar un gasto →</a>
          </section>
        </>
      ) : (
        <section className="s-card s-soft" aria-labelledby="s-pat-wait">
          <header className="s-card-head"><h2 id="s-pat-wait">Patrones</h2></header>
          <p>Faltan <strong>{p.faltan}</strong> {p.faltan === 1 ? "día" : "días"} con cierre o con la emoción anotada para enseñarte patrones. Con menos de {MIN_DIAS_PATRONES} días cualquier patrón sería casualidad.</p>
          <div className="s-bar" role="img" aria-label={`${p.dias} de ${MIN_DIAS_PATRONES} días registrados`}>
            <span style={{ "--llena": `${pct(p.dias, MIN_DIAS_PATRONES)}%` }} />
          </div>
        </section>
      )}
    </div>
  );
}
