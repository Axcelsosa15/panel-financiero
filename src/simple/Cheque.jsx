import PaycheckGap from "../PaycheckGap.jsx";
import { ExpandableCard, PressableSurface } from "./PressableCard.jsx";
import UnassignedNotice from "../UnassignedNotice.jsx";
import { useMemo, useRef, useState } from "react";
import { Weekly, Purchase } from "../Weekly";
import { Audit, Emergency, ReserveProtectionHint } from "../FinancialHealth";
import PendingPlansNotice from "../PendingPlansNotice.jsx";
import DebtComparison from "../DebtComparison";
import { fechaCorta, fecha, money } from "../format";
import { paycheckDefaults, planPaycheck } from "../paycheck";
import { paycheckCashConfidence } from "../paycheckConfidence.js";
import { savedScenario, usePaycheckSuggestions, useAccionesEscenario, useSharedScenario } from "../paycheckScenario";
import { toSimpleHref } from "./links.js";
import Senales from "./Senales";
import { senalesCheque } from "./senales.js";
import { resumenCheque } from "./chequeResumen.js";
import "../paycheck.css";

/**
 * Cheque con el diseño nuevo. Hace lo mismo que la página vieja (#/cheque):
 * plan semanal, disponible hasta el cobro, reparto de cuatro cheques,
 * simulador de compra, auditoría, fondo de emergencia, comparador de deudas y
 * proyección de liquidez. Cambia el orden (primero lo que puedes gastar) y
 * recuerda en este navegador los datos que se repiten cada semana, para no
 * escribirlos otra vez cada vez que entras.
 */

const GROUPS = [
  {
    title: "Hoy",
    fields: [
      ["cash", "Banco y efectivo hoy", "Saldo real. Sin tarjetas. Si ya cobraste, inclúyelo."],
      ["payday", "Próximo cobro", ""],
      ["extra", "Pago extra hoy", ""],
    ],
  },
  {
    title: "Tu cheque",
    fields: [
      ["net", "Cheque neto habitual", ""],
      ["hours", "Horas extra del próximo cheque", "Solo se suman al próximo depósito."],
      ["hourlyNet", "Neto por hora extra", "Después de descuentos."],
    ],
  },
  {
    title: "Gastos",
    fields: [
      ["essentials", "Gastos hasta cobrar", "Comida, transporte y otros gastos aún sin registrar. Pagos fechados, fijos y mínimos se reservan aparte."],
      ["weekly", "Gastos por semana después", ""],
      ["floor", "Saldo mínimo protegido", ""],
    ],
  },
];

const usd = (value) => money(value, { digits: 2 });

function ChequeDueDetail({plan,payday,provisional}) {
  const dueRows=(plan.timeline || []).filter(row=>row.date<=payday).flatMap(row=>row.items.map(item=>({...item,date:row.date})));
  return <div className="pf-inline-trace">
    <p className="s-hero-foot">{provisional?"Vencimientos registrados provisionales":"Vencimientos del plan antes del cobro"}.</p>
    {dueRows.length?<dl>{dueRows.slice(0,12).map((row,i)=><div key={i}><dt>{row.name} · {fechaCorta(row.date)}</dt><dd>{usd(row.amount)}</dd></div>)}</dl>:<p className="s-hero-foot">No hay vencimientos conocidos para este período.</p>}
    {dueRows.length>12?<p className="s-hero-foot">Mostrando 12 de {dueRows.length}; consulta la proyección completa más abajo.</p>:null}
    <p className="s-hero-foot">Reservado en la proyección, no pagado todavía.</p>
  </div>;
}

export default function Cheque({ state, save }) {
  const [input, setInput] = useState(() => ({ ...paycheckDefaults(state), ...savedScenario(state) }));
  const [weeks, setWeeks] = useState(4);
  const [days, setDays] = useState(30);
  const planFormRef = useRef(null);
  function openWeeklyPlan() {
    const form = planFormRef.current;
    if (!form) return;
    form.scrollIntoView({ block: "start", behavior: "instant" });
    form.focus({ preventScroll: true });
  }
  const { suggested, manualCash, accountCash } = usePaycheckSuggestions(state, input, setInput);

  // El escenario se guarda con el hogar: lo ven el panel clásico y el móvil.
  useSharedScenario(state, save, input, setInput);

  const { hayGuardado, actualizar, borrar } = useAccionesEscenario(state, input, setInput, suggested);

  const plan = useMemo(() => planPaycheck(state, input), [state, input]);
  const horizon = plan.horizons?.find((h) => h.days === days);
  const shortage = plan.shortfall > 0;
  const withoutAccount = state.accounts?.withoutAccount || 0;
  const cashConfidence=useMemo(()=>paycheckCashConfidence(state),[state]);
  const reviewArrears=Boolean(state.debts?.rows?.some(row=>row.overdueProvisional)||state.debts?.previousCycleUnconfirmedCount);
  const reviewMovements=cashConfidence.projectionReasons.some(reason=>!reason.endsWith("en Pasivos"));
  const incomplete = (plan.warnings?.length || 0) > 0 || withoutAccount > 0 || cashConfidence.provisional || cashConfidence.projectionProvisional;
  const rows = plan.timeline?.filter((row) => Date.parse(row.date) - Date.parse(state.today) < days * 86400000) || [];
  const heroLabel = manualCash ? (shortage ? "Falta en simulación manual" : "Margen de simulación manual") : shortage ? (cashConfidence.provisional?"Falta provisional para cubrir el plan":"Falta para cubrir el plan") : incomplete ? (plan.pendingPlans?.count ? "Margen provisional sin previstos" : "Margen provisional") : "Margen estimado";

  const resumen = resumenCheque(plan, input, usd, fechaCorta, {provisional:incomplete, manualCash});

  return (
    <div className="s-stack s-cheque">
      <header className="s-cheque-head">
        <h2>Este cheque va así</h2>
        {resumen ? <p>{resumen}</p> : null}
      </header>
      {plan.error ? (
        <PressableSurface className="s-hero is-compact" aria-label="Para gastar hasta el cobro" action={openWeeklyPlan}>
          <p className="s-eyebrow">Para gastar hasta el cobro</p>
          <p className="s-hero-number" aria-hidden="true">—</p>
          <p className="s-hero-foot" role="status">{plan.error}</p>
          <button type="button" className="s-ghost s-cheque-complete" onClick={openWeeklyPlan}>Completar plan semanal →</button>
        </PressableSurface>
      ) : (
        <ExpandableCard className={`s-hero s-cheque-hero${shortage ? " is-over" : ""}`} aria-label="Para gastar hasta el cobro" aria-live="polite"
          label="vencimientos hasta cobrar" summary={<>
          <div className="s-cheque-hero-top">
            <div>
              <p className="s-eyebrow">{heroLabel} · hasta el {fechaCorta(input.payday)}</p>
              <p className="s-hero-number">{usd(shortage ? plan.shortfall : plan.available)}</p>
              <p className="s-hero-foot">No descuenta pagos posteriores al cobro.</p>
              {manualCash ? <p className="s-hero-foot">Solo simulación. {accountCash === "" ? "Tus cuentas están sin saldo confirmado." : `Tus cuentas muestran ${usd(accountCash)}.`} No es dinero confirmado para gastar.</p> : null}
            </div>
            <button type="button" className="s-ghost" onClick={actualizar}>Actualizar saldo y fecha</button>
          </div>
          <dl className="s-cheque-lines">
            <div><dt>{manualCash ? "Saldo manual de simulación" : cashConfidence.provisional?"Banco y efectivo registrado · provisional":"Banco y efectivo"}</dt><dd>{usd(input.cash)}</dd></div>
            <div><dt>Pagos y vencimientos hasta cobrar</dt><dd>− {usd(plan.due)}</dd></div>
            <div><dt>Gastos y pago extra</dt><dd>− {usd(Number(input.essentials) + Number(input.extra))}</dd></div>
            <div><dt>Saldo protegido</dt><dd>− {usd(input.floor)}</dd></div>
            <div><dt>Próximo cheque{plan.overtime > 0 ? ` · incluye ${usd(plan.overtime)} de horas extra` : ""}</dt><dd>{usd(plan.nextDeposit)}</dd></div>
          </dl>
          <p className="s-hero-foot">Los pagos se reservan antes del depósito, por su fecha prevista o vencimiento si es anterior.</p>
          <PendingPlansNotice plan={plan} state={state} payday={input.payday}/>
          </>} details={<ChequeDueDetail plan={plan} payday={input.payday} provisional={incomplete||manualCash}/>}/>

      )}

      {cashConfidence.provisional?<p className="s-alert s-cheque-warn" data-paycheck-cash-provisional role="status">Saldo de banco y efectivo provisional: {cashConfidence.reasons.slice(0,3).join(" · ")}. <a className="s-link" href="#/patrimonio">Revisar cuentas antes de gastar →</a></p>:null}
      {cashConfidence.projectionProvisional?<p className="s-alert s-cheque-warn" data-paycheck-projection-provisional role="status">Proyección provisional: {cashConfidence.projectionReasons.join(" · ")}. {reviewArrears?<a className="s-link" href="#/plan/pasivos">Revisar Pasivos →</a>:null}{reviewMovements?<><span>{" "}</span><a className="s-link" href={toSimpleHref("#/detalle")}>Revisar movimientos futuros →</a></>:null}</p>:null}
      {plan.warnings?.length > 0 && (
        <div className="s-alert s-cheque-warn" role="alert">
          {/* Una línea primero; la lista completa se abre al tocarla. */}
          <details className="s-cheque-warn-list">
            <summary>
              Estimación incompleta: {plan.warnings.length === 1 ? "1 aviso" : `${plan.warnings.length} avisos`} sobre importes o fechas. Revísalos antes de gastar. <span className="s-cheque-warn-more">Ver lista</span>
            </summary>
            <ul>
              {plan.warnings.map((warning, index) => <li key={`${index}-${warning}`}>{warning}{/transferencias? por revisar/.test(warning)?<> <a className="s-link" href={toSimpleHref("#/cuentas#transferencia")}>Revisar transferencias →</a></>:null}</li>)}
            </ul>
          </details>
          <a className="s-link" href="#/plan/pasivos">Ver Pasivos →</a>
        </div>
      )}
      <UnassignedNotice state={state} className="s-alert s-cheque-warn" href={toSimpleHref("#/detalle#sin-cuenta")}>
        <span>{withoutAccount === 1 ? "1 movimiento sin cuenta. No cuenta" : `${withoutAccount} movimientos sin cuenta. No cuentan`} como pagos hasta que indiques la cuenta líquida.</span>
      </UnassignedNotice>
      {!plan.error && plan.margin30 < 0 && (
        <div className="s-alert s-cheque-warn" role="alert">
          <span>En 30 días podrías quedar {usd(-plan.margin30)} por debajo del saldo protegido. Primer cruce el {fecha(plan.horizons[1].gap)}.</span>
        </div>
      )}

      <Senales state={state} title="Antes de repartir el cheque" signals={senalesCheque(state, { incomplete: incomplete || Boolean(plan.error), floor: input.floor })} here="#/plan/cheque" />

      <section className="s-card s-cheque-plan-form" aria-label="Plan semanal" ref={planFormRef} tabIndex={-1}>
        <div className="s-card-head">
          <h2>Plan semanal</h2>
          <span className="s-muted">
            <a className="s-link" href="#/patrimonio">Revisar cuentas →</a> · <a className="s-link" href="#/plan/presupuesto">Presupuesto →</a>
          </span>
        </div>
        <div className="s-cheque-groups">
          {GROUPS.map((group) => (
            <fieldset key={group.title} className="s-cheque-group">
              <legend>{group.title}</legend>
              {group.fields.map(([key, title, hint]) => (
                <label key={key} className="s-field" id={key==="floor"?"saldo-protegido":undefined}>
                  <span>{title}</span>
                  <input
                    type={key === "payday" ? "date" : "number"}
                    inputMode={key === "payday" ? undefined : "decimal"}
                    step={key === "payday" ? 1 : "0.01"}
                    placeholder="0.00"
                    value={input[key]}
                    aria-label={key==="floor"?title:undefined}
                    onChange={(event) => setInput({ ...input, [key]: event.target.value })}
                  />
                  {hint ? <small className="s-hint">{hint}</small> : null}
                  {key==="floor"?<ReserveProtectionHint state={state} floor={input.floor} className="s-hint"/>:null}
                </label>
              ))}
            </fieldset>
          ))}
        </div>
        <p className="s-hint">
          Simulación: no registra movimientos. Tu cheque, tus gastos y el saldo protegido se guardan con tu hogar,
          así que los ves igual en el móvil y en el panel clásico. El saldo y la fecha se sugieren desde tus datos. Cambiar el saldo crea una simulación local, no modifica cuentas.
        </p>
        {hayGuardado ? <button type="button" className="s-ghost is-danger" onClick={borrar}>Borrar lo guardado</button> : null}
      </section>

      {!plan.error && (
        <section className="s-card" aria-label="Proyección de liquidez">
          <div className="s-card-head">
            <h2>Proyección de liquidez</h2>
          </div>
          <div className="s-seg" role="group" aria-label="Periodo de la proyección">
            {plan.horizons.map((h) => (
              <button key={h.days} type="button" className={h.days === days ? "is-on" : ""} aria-pressed={h.days === days} onClick={() => setDays(h.days)}>
                {h.days} días · {usd(h.balance)}
              </button>
            ))}
          </div>
          <p>
            Saldo más bajo <strong>{usd(horizon.low)}</strong> ·{" "}
            {horizon.gap ? `Bajo el mínimo el ${fecha(horizon.gap)}` : "Sin cruces del mínimo"}
          </p>
          <PaycheckGap gap={horizon.gapDetail} />
          <ol className="s-cheque-events" tabIndex={0} aria-label="Calendario de cobros y pagos">
            {rows.map((row) => (
              <li key={row.date}>
                <div className="s-cheque-event-head">
                  <b>{fecha(row.date)}</b>
                  <b className={row.balance < Number(input.floor) ? "is-low" : ""}>{usd(row.balance)}</b>
                </div>
                {row.items.map((item, i) => (
                  <div className="s-cheque-event-line" key={i}><span>{item.name}</span><span>− {usd(item.amount)}</span></div>
                ))}
                {row.payday && (
                  <>
                    <div className="s-cheque-event-line is-in"><span>Cheque neto</span><span>+ {usd(row.deposit)}</span></div>
                    <div className="s-cheque-event-line"><span>Reserva semanal</span><span>− {usd(input.weekly)}</span></div>
                  </>
                )}
              </li>
            ))}
            {!rows.length && <li className="s-empty">Sin eventos en este periodo.</li>}
          </ol>
          <p className="s-hint">
            Conserva los mínimos aunque el extra liquide una deuda; el comparador calcula ese efecto aparte. Se repiten
            el cheque, los gastos semanales, los fijos y los mínimos mensuales. Incluye salidas registradas futuras sin duplicar obligaciones. Los periodos incluyen hoy.
          </p>
          <a className="s-link" href="#/patrimonio/mapa-financiero">Liquidez día por día en el Mapa financiero →</a>
        </section>
      )}

      {!plan.error && (
        <div className="s-grid-2">
          <section className="s-card" aria-label="Reparto de cheques">
            <h2>Reparto y compras</h2>
            <div className="s-legacy s-legacy-inline s-cheque-tools">
              <Weekly plan={plan} input={input} provisional={incomplete||manualCash} />
              <Purchase plan={plan} input={input} today={state.today} provisional={incomplete||manualCash} />
            </div>
          </section>
          <section className="s-card" aria-label="Fondo de emergencia">
            <div className="s-legacy s-legacy-inline">
              <Emergency state={state} input={input} plan={plan} weeks={weeks} setWeeks={setWeeks} />
            </div>
          </section>
        </div>
      )}

      {!plan.error && (
        <section className="s-card" aria-label="Comparador de deudas">
          <div className="s-legacy s-legacy-inline">
            <DebtComparison state={state} payment={Number(input.extra)} margin={plan.margin30} incomplete={incomplete} />
          </div>
          <a className="s-link" href="#/plan/pasivos">Tu estrategia de deudas se elige en Deudas › Pasivos →</a>
        </section>
      )}

      <section className="s-card" aria-label="Auditoría de datos">
        <div className="s-legacy s-legacy-inline">
          <Audit state={state} />
        </div>
      </section>

      <p className="s-muted s-week-foot">
        <a className="s-link" href="#/cheque" data-salir-del-marco="">Vista clásica con paneles movibles →</a>
      </p>
    </div>
  );
}
