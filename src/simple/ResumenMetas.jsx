import { useEffect,useState } from "react";
import { ExpandableCard } from "./PressableCard.jsx";
import GoalHistoryPanel from "./GoalHistoryPanel.jsx";
import { anchorRecordId } from "../hashRoute.js";
import { hasNavigationDrafts } from "../draftGuard.js";
import { api } from "../api";
import { Edit } from "../ui";
import { hrefOf } from "./routes.js";
import { money, shortDate } from "./simpleModel.js";
import { FONDO_SEMANAS, resumenMetas } from "./metasResumen.js";
import Senales from "./Senales";
import { senalesMetas } from "./senales.js";
import { financialStages } from "../etapas.js";
import { toSimpleHref } from "./links.js";
import "./resumen-metas-criteria.css";
import "./resumen-fondo.css";
import "./habits-preview19.css";

/**
 * A dónde se arregla cada criterio. Etapas ya lo trae en cada uno; el resumen
 * solo pasa el nombre, así que aquí se busca por ese nombre. Nunca lanza: sin
 * enlace, el criterio se ve como antes.
 */
function enlacesDeCriterios(state) {
  try {
    return new Map(financialStages(state).stages.flatMap((stage) => stage.criteria.filter((c) => c.href).map((c) => [c.label, toSimpleHref(c.href)])));
  } catch {
    return new Map();
  }
}

/** Una reserva manual no es un bloqueo bancario. Su importe es la entrada
 * de edición: el formulario aparece en el mismo panel, sin duplicar el dato. */
function ReserveHero({fondo,value,save}) {
  const status=fondo.reserve == null ? fondo.reserveInvalid ? "uncertain" : "unknown" : fondo.reserve > 0 ? "recorded" : "empty";
  const contents=<>
    <span className="s-reserve-value">
      {fondo.reserve > 0 ? <svg className="s-reserve-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>
      </svg> : null}
      <span className="s-reserve-amount">
        <span>{fondo.reserve == null ? "Estado" : fondo.reserve > 0 ? "Reserva registrada" : "Fondo registrado"}</span>
        <strong>{fondo.reserve == null ? fondo.reserveInvalid ? "Por confirmar" : "Sin registrar" : money(fondo.reserve,{cents:true})}</strong>
      </span>
    </span>
    {fondo.reserve != null ? <small>Registro manual · sin bloqueo bancario</small> : null}
  </>;
  if(!save)return <div className="s-reserve-hero" data-reserve-state={status}>{contents}</div>;
  return <details className="s-reserve-editor">
    <summary className="s-reserve-hero" data-reserve-state={status}>
      <span className="s-reserve-content">{contents}</span>
      <svg className="s-reserve-edit-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="m15 5 4 4M4 20l5-1 11-11-4-4L5 15l-1 5ZM15 20h5"/>
      </svg>
      <span className="sr-only">Editar importe del fondo</span>
    </summary>
    <label className="s-field s-rm-fondo-edit">
      <span>Actualizar importe</span>
      <Edit kind="number" label="Fondo de emergencia" placeholder="Vacío" value={value}
        onSave={(next) => save(() => api.patchSettings({emergencyFund:next}))}/>
      <small className="s-muted">Mismo importe en Cheque y Etapas.</small>
    </label>
  </details>;
}

/**
 * Metas › Resumen de metas. Solo muestra y enlaza: cada tarjeta lleva a la
 * página donde ese dato vive y se edita (ver src/simple/metasResumen.js).
 */
export default function ResumenMetas({ state, save }) {
  const { etapa, fondo, metas, deuda, links } = resumenMetas(state, state?.today || undefined);
  // Lo que se enseña es el plan exacto en centavos (weeklyRecommended): el
  // promedio teórico (weekly) puede quedarse corto por centavos al multiplicar
  // por las semanas. No sustituir un plan sin confirmar por un promedio.
  const semanalTotal = metas.sharedOpenScope ? null : metas.weeklyRecommendedTotal;
  const enlaces = enlacesDeCriterios(state);
  const [expanded,setExpanded]=useState(()=>anchorRecordId("goal-summary"));
  const toggleGoal=id=>{
    if(expanded!==null&&hasNavigationDrafts()&&!window.confirm("Hay un aporte sin guardar. ¿Descartarlo?"))return;
    setExpanded(current=>current===id?null:id);
  };
  useEffect(()=>{
    const fromAnchor=()=>{
      const id=anchorRecordId("goal-summary");
      if(id==null)return;
      setExpanded(id);
      requestAnimationFrame(()=>document.getElementById(`goal-summary-${id}`)?.scrollIntoView({block:"nearest"}));
    };
    fromAnchor();window.addEventListener("hashchange",fromAnchor);
    return ()=>window.removeEventListener("hashchange",fromAnchor);
  },[]);
  const fullDate=value=>value?`${shortDate(value)} ${value.slice(0,4)}`:"Sin fecha";
  const pct = (fraction) => `${Math.round((fraction ?? 0) * 100)}%`;
  const goalPct = (goal) => `${goal.done ? 100 : Math.min(99.99, Math.round(goal.progress * 10000) / 100)}%`;
  const nextHito = goal => {
    const target = Math.round(goal.target*100), current = Math.round(goal.current*100);
    const percent = [25,50,75,100].find(p=>BigInt(current)*100n<BigInt(target)*BigInt(p))||100;
    const amount = Number((BigInt(target)*BigInt(percent)+99n)/100n)/100;
    return `${percent}% · ${money(amount,{cents:true})}`;
  };

  return (
    <div className="s-stack s-resumen-metas">
      <div className="s-page-actions">
        <p className="s-hint">Lo que vive en Etapas, Capital y Cheque, junto en una pantalla. Cada dato se cambia en su página.</p>
      </div>

      <div className="s-stats s-stats-main">
        <ExpandableCard as="div" label="etapa actual" className="s-stat is-main" summary={<>
          <span>Etapa actual</span>
          <strong>{etapa.known ? etapa.name : "Sin datos"}</strong>
          <small>{etapa.known && etapa.total ? `${etapa.done} de ${etapa.total} criterios cumplidos` : "Revisa Etapas"}</small>
        </>} details={<><p>{etapa.known?etapa.action:"No se pudo confirmar la etapa con los datos actuales."}</p><a className="s-link" href={hrefOf(links.etapas)}>Ver criterios en Etapas →</a></>}/>
        <ExpandableCard as="div" label="fondo de emergencia" className={fondo.firstStep === false || fondo.unverified > 0 || fondo.reserveInvalid ? "s-stat is-warn" : "s-stat"} summary={<>
          <span>Fondo de emergencia</span>
          <strong>{fondo.reserve == null ? fondo.reserveInvalid ? "Por confirmar" : "Sin anotar" : money(fondo.reserve)}</strong>
          <small>{fondo.weeks == null ? fondo.reserveInvalid ? "Revisa el importe registrado" : fondo.unverified > 0 ? "Importes de semanas cerradas por revisar" : "Faltan semanas de gasto para medirlo" : `Cubre ${fondo.days} ${fondo.days === 1 ? "día" : "días"} de gasto (${fondo.weeks.toFixed(1)} semanas)`}</small>
        </>} details={<><p>{fondo.target==null?"La cobertura necesita gasto confirmado de cuatro semanas completas.":`Meta de cobertura: ${money(fondo.target,{cents:true})}${fondo.missing==null?" · saldo pendiente por confirmar":` · faltan ${money(fondo.missing,{cents:true})}`}.`}</p><a className="s-link" href={hrefOf(links.cheque)}>Ver en Cheque →</a></>}/>
        <ExpandableCard as="div" label="metas de inversión" className={metas.late ? "s-stat is-warn" : "s-stat"} summary={<>
          <span>Metas de inversión</span>
          <strong>{metas.count ? `${metas.done} de ${metas.count}` : "Ninguna"}</strong>
          <small>
            {metas.count ? (
              metas.sharedOpenScope ? "Hay metas que comparten inversiones; no sumes sus aportes." : metas.missingUnknown ? (
                metas.count - metas.done === metas.missingUnknown ? "Sin monto pendiente confirmado" : `Faltan al menos ${money(metas.confirmedMissing)}`
              ) : `Faltan ${money(metas.confirmedMissing)}`
            ) : "Se crean en Capital"}
            {metas.missingUnknown > 0 ? ` · ${metas.missingUnknown} ${metas.missingUnknown === 1 ? "meta sin saldo confirmado" : "metas sin saldo confirmado"}` : ""}
            {semanalTotal > 0 ? ` · aparta ${money(semanalTotal)} por semana` : ""}
            {metas.pausedCount ? ` · ${metas.pausedCount} pausada(s)` : ""}
          </small>
        </>} details={<><p>{metas.count? `${metas.done} cumplidas · ${metas.pausedCount} pausadas. El saldo corresponde a valoraciones, no aportes sumados.`:"Crea una meta con importe y alcance en Capital."}</p><a className="s-link" href={hrefOf(links.capital)}>Abrir Capital →</a></>}/>
      </div>

      <section className="s-card" aria-labelledby="s-rm-metas">
        <header className="s-card-head">
          <h2 id="s-rm-metas">Metas de inversión</h2>
          {metas.count ? <strong>{metas.sharedScope ? "Objetivos individuales" : metas.targetUnknown === metas.count ? "Sin monto" : `${metas.targetUnknown ? "Al menos " : ""}${money(metas.totalTarget)}`}</strong> : null}
        </header>
        {metas.count ? (
          <ul className="s-list">
            {metas.rows.map((goal) => (
              <li key={goal.id} id={`goal-summary-${goal.id}`} className="s-meta19-row">
                <button type="button" className="s-meta19-button" aria-expanded={expanded===goal.id} aria-controls={`s-meta19-${goal.id}`} onClick={()=>toggleGoal(goal.id)}>
                  <span className="s-meta19-title"><strong>{goal.name}</strong><small>{goal.done ? goal.current>goal.target ? "Superada" : "Cumplida" : goal.paused ? "Pausada" : goal.pauseUnknown ? "Pausa por confirmar" : goal.late ? "Fecha objetivo vencida" : goal.date ? `Objetivo: ${fullDate(goal.date)}` : "Sin fecha objetivo"} {expanded===goal.id?"⌃":"⌄"}</small></span>
                  <span className="s-meta19-figures">
                    <span><small>Actual registrado</small><strong>{goal.current == null || goal.scopeIncomplete ? "Por confirmar" : money(goal.current,{cents:true})}</strong></span>
                    <span><small>Objetivo</small><strong>{goal.target == null ? "Sin monto" : money(goal.target,{cents:true})}</strong></span>
                    <span><small>Pendiente</small><strong>{goal.remaining == null ? "Por confirmar" : `Faltan ${money(goal.remaining)}`}</strong></span>
                  </span>
                  {goal.targetInvalid || goal.scopeIncomplete?<small>Provisional · {goal.targetInvalid?"objetivo por confirmar":"inversión sin valorar"}</small>:null}
                  {goal.progress != null && !goal.scopeIncomplete ? <>
                    <span className="s-meta19-title"><small>{goalPct(goal)} alcanzado</small><small>{goal.done ? "Objetivo alcanzado" : `Próximo hito: ${nextHito(goal)}`}</small></span>
                    <span className="s-bar is-thin" role="img" aria-label={`Progreso de ${goal.name}: ${goalPct(goal)}`}>
                      <span style={{ "--llena": goalPct(goal) }} />
                    </span>
                  </>:null}
                  {goal.history.estimate?<small className="s-meta19-estimate">Fecha estimada: {fullDate(goal.history.estimate.date)} · ritmo de aportes registrados</small>:null}
                  {goal.date&&(goal.done||goal.paused||goal.pauseUnknown||goal.late)?<small>Fecha objetivo: {fullDate(goal.date)}</small>:null}
                  {goal.weeklyRecommended != null ? (
                    <small className="s-rm-semana">Aparta {money(goal.weeklyRecommended)} por semana{goal.weeksLeft > 1 ? ` durante ${goal.weeksLeft} semanas` : " esta semana"} para llegar a la fecha.</small>
                  ) : !goal.scopeIncomplete && !goal.done && !goal.paused && !goal.pauseUnknown && !goal.date && goal.remaining > 0 ? (
                    <small className="s-rm-semana">Ponle fecha en Capital para saber cuánto apartar por semana.</small>
                  ) : null}
                </button>
                {expanded===goal.id?<GoalHistoryPanel key={goal.id} goal={goal} state={state} save={save}/>:null}
                <a className="s-rm-ir" href={`${hrefOf(links.capital)}#goal-${goal.id}`} aria-label={`Editar ${goal.name} en Capital`}>Editar en Capital →</a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="s-empty">No tienes metas de inversión todavía. Una meta pone objetivo y fecha a lo que apartas, y aquí verás cuánto falta por semana.</p>
        )}
        {metas.sharedOpenScope ? <p className="s-muted">Una misma inversión puede acercarte a varias metas. Revisa los aportes por separado antes de decidir cuánto reservar.</p> : null}
        <p className="s-rm-links">
          <a className="s-link s-rm-main" href={hrefOf(links.capital)}>{metas.count ? "Cambiar metas en Capital →" : "Crear una meta en Capital →"}</a>
          <a className="s-link" href={hrefOf(links.balance)}>Ver en Balance →</a>
          <a className="s-link" href={hrefOf("/metas/proximos")}>Calendario de próximos movimientos →</a>
        </p>
      </section>


      <Senales state={state} title="Cómo vas" signals={senalesMetas(state)} here="#/metas/resumen" />

      <section className="s-card" aria-labelledby="s-rm-etapa">
        <header className="s-card-head">
          <h2 id="s-rm-etapa">Etapa del plan</h2>
          {etapa.known && etapa.stages ? <span className="s-muted">{etapa.complete} de {etapa.stages} etapas cumplidas</span> : null}
        </header>
        {etapa.known ? (
          <>
            {etapa.action ? <p>{etapa.action}</p> : null}
            {etapa.total ? (
              <div className="s-bar" role="img" aria-label={`Criterios cumplidos: ${etapa.done} de ${etapa.total}`}>
                <span style={{ "--llena": pct(etapa.total ? etapa.done / etapa.total : 0) }} />
              </div>
            ) : null}
            {etapa.missing.length ? (
              <div className="s-rm-criteria">
                <p className="s-rm-missing-title" id="s-rm-missing"><span>Te falta cumplir:</span> {etapa.missing.length} {etapa.missing.length === 1 ? "criterio por resolver" : "criterios por resolver"}</p>
                <ul className="s-rm-missing" aria-labelledby="s-rm-missing">
                  {etapa.missing.map((criterion) => (
                    <li key={criterion.label}>
                      <span className={`s-rm-criterion-status is-${criterion.status}`}>{criterion.status === "pending" ? "Pendiente" : "Sin datos"}</span>
                      {enlaces.has(criterion.label) ? (
                        <a className="s-rm-ir" href={enlaces.get(criterion.label)}><strong>{criterion.label} <span aria-hidden="true">→</span></strong><small>{criterion.detail}</small></a>
                      ) : <span><strong>{criterion.label}</strong><small>{criterion.detail}</small></span>}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        ) : (
          <p className="s-empty">No se pudo calcular la etapa con los datos de hoy.</p>
        )}
        <a className="s-link" href={hrefOf(links.etapas)}>Ver Etapas →</a>
      </section>

      <section className="s-card s-reserve-card" aria-labelledby="s-rm-fondo">
        <header className="s-card-head">
          <h2 id="s-rm-fondo">Fondo de emergencia</h2>
        </header>
        <ReserveHero fondo={fondo} value={state?.settings?.emergencyFund} save={save} />
        {fondo.reserve == null ? (
          <p className="s-hint">{fondo.reserveInvalid ? "Revisa el importe del fondo antes de estimar su cobertura." : "Anota cuánto tienes para estimar tu cobertura."}</p>
        ) : fondo.target == null ? (
          <p className="s-muted">{fondo.unverified > 0 ? "Revisa " + (fondo.unverified === 1 ? "1 movimiento" : fondo.unverified + " movimientos") + " con importe sin confirmar antes de estimar la cobertura." : "Cobertura pendiente · 4 semanas completas con ingreso y gastos."}</p>
        ) : (
          <div className="s-reserve-progress">
            <dl>
              {fondo.days != null ? <div><dt>Cobertura estimada</dt><dd>{fondo.days} {fondo.days === 1 ? "día" : "días"}</dd></div> : null}
              <div><dt>Meta · {FONDO_SEMANAS.completa} sem.</dt><dd>{money(fondo.target,{cents:true})}</dd></div>
              <div><dt>{fondo.missing > 0 ? "Faltan" : "Meta cubierta"}</dt><dd>{money(fondo.missing,{cents:true})}</dd></div>
            </dl>
            <div className="s-bar" role="img" aria-label={`Fondo de emergencia: ${pct(fondo.progress)} de la meta`}>
              <span style={{ "--llena": pct(fondo.progress) }} />
            </div>
          </div>
        )}
        <footer className="s-rm-links s-reserve-links">
          <a className="s-link" aria-label="Revisar fondo en Cheque" href={hrefOf(links.cheque)}>Cheque →</a>
          <a className="s-link" aria-label="Revisar fondo en Etapas" href={hrefOf(links.etapas)}>Etapas →</a>
        </footer>
      </section>


      {deuda.count ? (
        <p className="s-muted s-rm-deuda">
          Mientras debas {deuda.total != null ? money(deuda.total) : "algo"} en {deuda.count} {deuda.count === 1 ? "deuda" : "deudas"}, las metas compiten con tus pagos.
          {" "}<a className="s-link" href={hrefOf(links.simulador)}>Probar en el Simulador →</a>
        </p>
      ) : null}
    </div>
  );
}
