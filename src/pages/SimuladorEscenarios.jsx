import { ExpandableCard } from "../simple/PressableCard.jsx";
import { CardDetailRows } from "../simple/CardDetails.jsx";
/**
 * «Escenarios lado a lado»: qué quieres probar y qué le pasa a tu dinero.
 *
 * Tu plan de hoy es siempre la primera columna. A y B son listas de cambios que
 * se mueven con el dedo o se escriben; la respuesta sale de Cheque y del
 * Simulador (simuladorEscenarios.js), aquí no se suma nada. Se guardan en este
 * aparato. «Llevar al plan» solo llena el escenario de arriba: el plan real
 * cambia únicamente con «Aplicar cambios al plan».
 */
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { cuenta, fecha, fechaCorta, money } from "../format";
import { sumCents } from "../../server/finance.js";
import { paycheckDefaults } from "../paycheck.js";
import { savedScenario } from "../paycheckScenario.js";
import { themeColors } from "../themeColors";
import { Legend, LineChart } from "../ui";
import CifraTraza from "../CifraTraza.jsx";
import { weeklySpendDeviation, volatilityScenarios } from "../simulatorVolatility.js";
import {
  MAX_CAMBIOS, MAX_ESCENARIOS, MAX_SEMANAS, cambioNuevo, evaluar, extraDelPlan, guardarEscenarios, leerEscenarios, limitesFecha, montoDe, problemaDe, salidasPosibles, trazaFalta,
} from "../simuladorEscenarios.js";

/** Lo que se puede probar. `tope` y `paso` son del deslizador; escribiendo se puede más. */
const PRUEBAS = {
  deuda: { boton: "Pagar más", titulo: "Pagar más a deudas", monto: "Extra al mes", tope: 1000, paso: 10 },
  compra: { boton: "Comprar algo", titulo: "Comprar algo", monto: "Cuánto cuesta", fecha: "Qué día", tope: 5000, paso: 10 },
  sinCobro: { boton: "Dejar de cobrar", titulo: "Dejar de cobrar", fecha: "Desde", tope: 12, paso: 1 },
  gasto: { boton: "Cambia un gasto", titulo: "Cambia un gasto", monto: "Cuánto al mes", fecha: "Primer pago", tope: 1000, paso: 5 },
  entra: { boton: "Entra dinero", titulo: "Entra dinero", monto: "Cuánto entra", fecha: "Qué día", tope: 5000, paso: 10 },
};
const LETRAS = ["A", "B"];

const lista = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} y ${items.at(-1)}`);
const dolares = (monto) => { const c = montoDe(monto); return c == null ? "—" : money(c / 100); };
/** Un cambio en pocas palabras, para la cabecera de su columna. */
function resumen(cambio) {
  const dia = cambio.fecha ? fechaCorta(cambio.fecha) : "sin fecha";
  if (cambio.tipo === "deuda") return `${dolares(cambio.monto)} extra al mes`;
  if (cambio.tipo === "compra") return `compra de ${dolares(cambio.monto)} el ${dia}`;
  if (cambio.tipo === "sinCobro") return `${cuenta(cambio.semanas, "semana", "semanas")} sin cobrar desde el ${dia}`;
  if (cambio.tipo === "gasto") return `un gasto ${cambio.sentido} ${dolares(cambio.monto)} al mes`;
  return `entran ${dolares(cambio.monto)} el ${dia}`;
}
function textoSalida({ clase, cambio }) {
  if (clase === "fecha") return `Comprar desde el ${fechaCorta(cambio.fecha)}`;
  if (clase === "semanas") return `Hasta ${cuenta(cambio.semanas, "semana", "semanas")} sin cobrar`;
  if (cambio.tipo === "deuda") return `Pagar ${dolares(cambio.monto)} extra al mes`;
  return cambio.tipo === "compra" ? `Gastar hasta ${dolares(cambio.monto)}` : `Que suba hasta ${dolares(cambio.monto)}`;
}

export default function SimuladorEscenarios({ state, busy = false, onProbar }) {
  const [escenarios, setEscenarios] = useState(() => leerEscenarios(state));
  // Ref only for event handlers: state updates can be pending while the old
  // recommendation is still on screen. An older action must never edit a new draft.
  const vigentes = useRef(escenarios);
  const [activo, setActivo] = useState(0);
  const [sinGuardar, setSinGuardar] = useState(false);
  const primera = useRef(true);
  useEffect(() => {
    if (primera.current) { primera.current = false; return; }
    setSinGuardar(!guardarEscenarios(escenarios));
  }, [escenarios]);

  const cheque = useMemo(() => ({ ...paycheckDefaults(state), ...savedScenario(state) }), [state]);
  // El control se mueve ya; la respuesta lo sigue en cuanto hay un respiro.
  const calculados = useDeferredValue(escenarios);
  // Mover A no vuelve a calcular B ni tu plan.
  const memoria = useMemo(() => ({ state, cheque, hechos: new WeakMap() }), [state, cheque]);
  const plan = useMemo(() => intentar(() => evaluar(state, cheque)), [state, cheque]);
  const resultados = new Map(calculados.map(({ cambios }) => {
    if (!memoria.hechos.has(cambios)) memoria.hechos.set(cambios, intentar(() => ({ ...evaluar(state, cheque, cambios), salidas: salidasPosibles(state, cheque, cambios) })));
    return [cambios, memoria.hechos.get(cambios)];
  }));

  function actualizar(fn) {
    const next = fn(vigentes.current);
    if (next === vigentes.current) return;
    vigentes.current = next;
    setEscenarios(next);
  }
  const editar = (index, fn) => actualizar((rows) => rows.map((row, i) => (i === index ? { cambios: fn(row.cambios) } : row)));
  const ponerCambio = (index, i, parcial) => editar(index, (cambios) => cambios.map((row, n) => (n === i ? { ...row, ...parcial } : row)));
  const vigente = (index, cambios) => vigentes.current[index]?.cambios === cambios;
  const actual = Math.min(activo, escenarios.length - 1);
  const { cambios } = escenarios[actual];
  const hayDeuda = Boolean(plan?.deuda);
  // Use the current draft to select results. An unchanged B can still be read
  // while A calculates; old A is never displayed as the new A (or as B).
  const columnas = [{ letra: null, r: plan }, ...escenarios.map((row, i) => ({ letra: LETRAS[i], r: resultados.get(row.cambios), pendiente: !resultados.has(row.cambios), cambios: row.cambios })).filter((col) => col.cambios.length)];
  const conLinea = columnas.filter(({ r }) => r?.linea);

  return (
    <div className="sim-esc">
      <h2>Escenarios lado a lado</h2>
      <p className="hint">Prueba una idea y mira si algún día de los próximos 12 meses tu cuenta bajaría de lo que proteges en Cheque. Probar no cambia tu plan real; se guarda solo en este aparato.</p>
      {plan?.warnings?.length ? (
        <details className="sim-esc-avisos">
          <summary>Estimación incompleta: {cuenta(plan.warnings.length, "aviso", "avisos")} de Cheque. El saldo total no garantiza el de cada cuenta.</summary>
          <ul>{plan.warnings.map((aviso, i) => <li key={`${i}-${aviso}`}>{aviso}</li>)}</ul>
          <a href="#/cheque">Revisar en Cheque →</a>
        </details>
      ) : null}
      <VolatilidadSemanal state={state} cheque={cheque} />
      {sinGuardar ? <p className="hint warn-text" role="status">No se pudo guardar en este aparato. Sigue aquí mientras la pantalla esté abierta.</p> : null}

      <div className="sim-esc-cual" role="group" aria-label="Escenario que editas">
        {escenarios.map((_, i) => (
          <button key={LETRAS[i]} type="button" className="ghost" aria-pressed={actual === i} onClick={() => setActivo(i)}>Escenario {LETRAS[i]}</button>
        ))}
        {escenarios.length < MAX_ESCENARIOS && cambios.length ? (
          <button type="button" className="ghost" onClick={() => { actualizar((rows) => rows.length < MAX_ESCENARIOS && rows[0].cambios.length ? [...rows, { cambios: rows[0].cambios.map((row) => ({ ...row })) }] : rows); setActivo(1); }}>Comparar con otro</button>
        ) : null}
        {escenarios.length > 1 ? (
          <button type="button" className="ghost" onClick={() => { if (!vigente(actual, cambios)) return; actualizar((rows) => rows.length > 1 ? rows.filter((_, i) => i !== actual) : rows); setActivo(0); }}>Quitar {LETRAS[actual]}</button>
        ) : null}
      </div>

      <section className="sim-esc-editor" aria-label={`Escenario ${LETRAS[actual]}`}>
        <h3>{cambios.length ? "¿Qué más quieres probar?" : "¿Qué quieres probar?"}</h3>
        <div className="sim-esc-pruebas">
          {Object.entries(PRUEBAS).filter(([tipo]) => tipo !== "deuda" || hayDeuda).map(([tipo, prueba]) => (
            <button key={tipo} type="button" className="ghost" disabled={cambios.length >= MAX_CAMBIOS || (tipo === "deuda" && cambios.some((row) => row.tipo === "deuda"))}
              onClick={() => editar(actual, (rows) => rows.length >= MAX_CAMBIOS || (tipo === "deuda" && rows.some((row) => row.tipo === "deuda")) ? rows : [...rows, cambioNuevo(state, tipo)])}>{prueba.boton}</button>
          ))}
        </div>
        {cambios.map((cambio, i) => (
          <Cambio key={`${actual}-${i}-${cambio.tipo}`} state={state} cambio={cambio}
            onCambio={(parcial) => ponerCambio(actual, i, parcial)}
            onQuitar={() => { if (vigente(actual, cambios)) editar(actual, (rows) => rows.filter((_, n) => n !== i)); }} />
        ))}
      </section>

      <div className="sim-esc-respuestas" aria-live="polite">
        {columnas.slice(1).map((col) => {
          const index = LETRAS.indexOf(col.letra);
          return <Respuesta key={col.letra} letra={escenarios.length > 1 ? col.letra : null} r={col.r} pendiente={col.pendiente} plan={plan}
            onSalida={(salida) => { if (!vigente(index, col.cambios)) return; setActivo(index); ponerCambio(index, salida.index, salida.cambio); }} />;
        })}
      </div>
      {plan?.faltan?.length ? <p className="hint warn-text">Para decirte el día en que te faltaría dinero, falta {lista(plan.faltan)}. <a href="#/cheque">Completar en Cheque</a></p> : null}
      {plan?.error ? <p className="hint warn-text">{plan.error} <a href="#/cheque">Revisar en Cheque</a></p> : null}

      <div className={`sim-esc-tabla${columnas.length > 2 ? " son-tres" : ""}`} role="group" aria-label="Comparación de escenarios" tabIndex={columnas.length > 2 ? 0 : undefined}>
        {columnas.map((col) => (
          <Columna key={col.letra || "plan"} {...col} state={state} cheque={cheque} plan={plan} hayDeuda={hayDeuda} busy={busy} onProbar={(params) => { if (col.letra && vigente(LETRAS.indexOf(col.letra), col.cambios)) onProbar?.(params); }} />
        ))}
      </div>

      {conLinea.length ? <Grafico columnas={conLinea} /> : null}
      <p className="hint">Supone que tu cheque, tus gastos por semana y tus pagos siguen iguales. Cuanto más lejos, menos seguro.</p>
    </div>
  );
}

const NOMBRES_SIGMA = { "-1": "Menor gasto (−1σ)", 0: "Plan actual", 1: "Más gasto (+1σ)", 2: "Gasto exigente (+2σ)" };
const montoCentavos = (cents) => cents == null ? "—" : money(cents / 100, { digits: 2 });
const montoSaldo = (value) => money(value, { digits: 2 });

/** Sensibilidad del plan, no una predicción. El motor sólo lee el estado. */
function VolatilidadSemanal({ state, cheque }) {
  const sample = useMemo(() => weeklySpendDeviation(state), [state]);
  const result = useMemo(() => intentar(() => volatilityScenarios(state, cheque, sample)), [state, cheque, sample]);
  const title = useId();
  const missing = sample.status !== "ready";
  const quality = sample.invalidRows + sample.duplicateRows + sample.invalidWeeks;
  return (
    <section className="sim-vol" aria-labelledby={title}>
      <header className="sim-vol-head">
        <div>
          <h3 id={title}>Variación del gasto semanal</h3>
          <p className="hint">Gastos variables registrados · últimas 12 semanas cerradas (lunes a domingo).</p>
        </div>
        <span className="sim-vol-status" data-quality={missing ? "insufficient" : sample.provisional ? "provisional" : "ready"}>
          {missing ? "Muestra insuficiente" : sample.provisional ? "Datos provisionales" : "Muestra disponible"}
        </span>
      </header>
      <div role="group" aria-label="Indicadores de variación semanal" className="sim-vol-metrics">
        <ExpandableCard as="div" label="media semanal" summary={<dl><dt>Media semanal</dt><dd data-vol="mean">{montoCentavos(sample.meanCents)}</dd></dl>} details={<CardDetailRows rows={sample.weeks.map(week=>[fecha(week.start)+" – "+fecha(week.end),week.status==="observed"?montoCentavos(week.cents):week.status==="invalid"?"Datos inválidos":"Sin evidencia"])} note="Misma muestra de semanas cerradas; no se convierte ausencia de evidencia en cero."/>}/>
        <ExpandableCard as="div" label="desviación estándar" summary={<dl><dt>Desviación estándar (σ)</dt><dd data-vol="sigma">{montoCentavos(sample.sigmaCents)}</dd></dl>} details={<CardDetailRows rows={sample.weeks.map(week=>[fecha(week.start)+" – "+fecha(week.end),week.status==="observed"?montoCentavos(week.cents):week.status==="invalid"?"Datos inválidos":"Sin evidencia"])} note="Misma muestra de semanas cerradas; no se convierte ausencia de evidencia en cero."/>}/>
        <ExpandableCard as="div" label="semanas observadas" summary={<dl><dt>Semanas observadas</dt><dd data-vol="sample">{sample.n}/12</dd></dl>} details={<CardDetailRows rows={sample.weeks.map(week=>[fecha(week.start)+" – "+fecha(week.end),week.status==="observed"?montoCentavos(week.cents):week.status==="invalid"?"Datos inválidos":"Sin evidencia"])} note="Misma muestra de semanas cerradas; no se convierte ausencia de evidencia en cero."/>}/>
      </div>
      {missing ? <p className="hint">Se necesitan al menos 4 semanas válidas para estimar la dispersión. No se reemplazan semanas desconocidas por cero.</p> : null}
      {sample.sigmaCents === 0 ? <p className="hint">En la muestra, todos los gastos semanales observados son iguales; eso no garantiza que sigan así.</p> : null}
      {sample.provisional ? (
        <p className="hint">Muestra parcial: {cuenta(sample.unobservedWeeks, "semana sin evidencia", "semanas sin evidencia")}, {cuenta(sample.invalidWeeks, "semana con datos inválidos", "semanas con datos inválidos")}.
          {quality > 0 ? ` Revisa también ${cuenta(sample.invalidRows, "movimiento inválido", "movimientos inválidos")} y ${cuenta(sample.duplicateRows, "registro duplicado", "registros duplicados")}.` : ""}
          {(state.reconciliationConflictKeys || []).length ? " Hay conflictos de conciliación sin resolver." : ""}</p>
      ) : null}
      <details className="sim-vol-weeks">
        <summary>Ver detalle por semana</summary>
        <ul>
          {sample.weeks.map((week) => (
            <li key={week.start} data-week-status={week.status}>
              <span><time dateTime={week.start}>{fecha(week.start)}</time> – <time dateTime={week.end}>{fecha(week.end)}</time></span>
              <strong>{week.status === "observed" ? montoCentavos(week.cents) : week.status === "invalid" ? "Datos inválidos" : "Sin evidencia"}</strong>
            </li>
          ))}
        </ul>
        {!sample.weeks.length ? <p className="hint">Fecha de referencia no disponible.</p> : null}
        <p className="hint">Excluye transferencias, gastos futuros e importes inválidos. Una semana de $0.00 implica evidencia registrada, no una semana vacía.</p>
      </details>
      <h4>Prueba de sensibilidad · próximos 12 meses</h4>
      <p className="hint">Se modifica solo el gasto semanal de Cheque; el resto del plan queda igual. Son escenarios hipotéticos, no probabilidades ni intervalos de confianza. No se cambia tu plan.</p>
      {result.status === "ready" ? (
        <div className="sim-vol-scenarios">
          {result.scenarios.map((scenario) => (
            <article className="sim-vol-scenario" data-sigma={scenario.sigmaMultiple} key={scenario.sigmaMultiple} aria-label={NOMBRES_SIGMA[scenario.sigmaMultiple]}>
              <h4>{NOMBRES_SIGMA[scenario.sigmaMultiple]}</h4>
              <dl>
                <div><dt>Gasto semanal</dt><dd data-vol-value="weekly">{montoCentavos(scenario.weeklyCents)}</dd></div>
                <div><dt>Saldo más bajo</dt><dd data-vol-value="low">{montoSaldo(scenario.low)} <small>{fecha(scenario.lowDate)}</small></dd></div>
                <div><dt>Bajo saldo protegido</dt><dd data-vol-value="shortfall" className={scenario.shortfallDate ? "warn-text" : ""}>{scenario.shortfallDate ? montoSaldo(scenario.shortfall) : "Sin faltante"}{scenario.shortfallDate ? <small>Desde {fecha(scenario.shortfallDate)}</small> : null}</dd></div>
              </dl>
            </article>
          ))}
        </div>
      ) : (
        <p className="hint" role="status">{result.status === "missing-plan" ? "Completa los datos de Cheque para calcular los escenarios." : result.status === "out-of-range" ? "El gasto semanal supera el límite de cálculo." : result.fallo ? "No fue posible calcular los escenarios." : "Escenarios pendientes hasta tener suficientes semanas."}</p>
      )}
    </section>
  );
}

/** Un escenario que no se puede calcular lo dice; los demás siguen. */
function intentar(fn) {
  try { return fn(); } catch { return { fallo: true }; }
}

function Cambio({ state, cambio, onCambio, onQuitar }) {
  const prueba = PRUEBAS[cambio.tipo];
  const problema = problemaDe(state, cambio);
  const aviso = useId();
  const { min, max } = limitesFecha(state);
  const semanas = cambio.tipo === "sinCobro";
  const valor = semanas ? cambio.semanas : (montoDe(cambio.monto) ?? 0) / 100;
  const poner = (value) => onCambio(semanas ? { semanas: Number(value) } : { monto: String(value) });
  const fechaMala = Boolean(problema) && /fecha/i.test(problema);
  return (
    <fieldset className="sim-esc-cambio" data-cambio={cambio.tipo}>
      <legend>{prueba.titulo}</legend>
      <div className="sim-esc-campos">
        {cambio.tipo === "gasto" ? (
          <label className="herramientas-field">
            <span className="muted">El gasto</span>
            <select className="edit" value={cambio.sentido} onChange={(event) => onCambio({ sentido: event.target.value })}>
              <option value="sube">Sube</option>
              <option value="baja">Baja</option>
            </select>
          </label>
        ) : null}
        {semanas ? (
          <label className="herramientas-field">
            <span className="muted">Cuántas semanas</span>
            <select className="edit" value={cambio.semanas} onChange={(event) => poner(event.target.value)}>
              {Array.from({ length: MAX_SEMANAS }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select>
          </label>
        ) : (
          <label className="herramientas-field">
            <span className="muted">{prueba.monto} ($)</span>
            <input className="edit herramientas-input" inputMode="decimal" value={cambio.monto} placeholder="0" aria-invalid={Boolean(problema) && !fechaMala} aria-describedby={problema ? aviso : undefined}
              onChange={(event) => onCambio({ monto: event.target.value })} />
          </label>
        )}
        {prueba.fecha ? (
          <label className="herramientas-field">
            <span className="muted">{prueba.fecha}</span>
            <input className="edit" type="date" min={min} max={max} value={cambio.fecha} aria-invalid={fechaMala} aria-describedby={problema ? aviso : undefined} onChange={(event) => onCambio({ fecha: event.target.value })} />
          </label>
        ) : null}
        {cambio.tipo === "deuda" ? (
          <label className="herramientas-field">
            <span className="muted">Estrategia del escenario</span>
            <select className="edit" value={cambio.estrategia} onChange={(event) => onCambio({ estrategia: event.target.value })}>
              <option>Avalancha</option>
              <option>Bola de nieve</option>
              <option>Híbrida</option>
            </select>
          </label>
        ) : null}
      </div>
      <input type="range" className="sim-esc-mover" aria-label={semanas ? "Mover semanas" : `Mover ${prueba.monto.toLowerCase()}`} aria-valuetext={semanas ? cuenta(valor, "semana", "semanas") : money(valor)}
        min={semanas ? 1 : 0} max={prueba.tope} step={prueba.paso} value={Math.min(valor, prueba.tope)} onChange={(event) => poner(event.target.value)} />
      {problema ? <p className="hint warn-text" id={aviso} role="alert">{problema}</p>
        : cambio.tipo === "deuda" ? <p className="hint">Hoy tu plan paga {money(extraDelPlan(state))} extra.</p> : null}
      <button type="button" className="ghost sim-esc-quitar" aria-label={`Quitar: ${prueba.titulo}`} onClick={onQuitar}>Quitar</button>
    </fieldset>
  );
}

// El plazo de deuda determina cuántos meses se reserva el pago extra en
// liquidez. Si parte de supuestos, tampoco es un margen confirmado.
const deudaProvisional = deuda => Boolean(deuda?.calidad?.provisional || deuda?.centPrecisionLimited);
const liquidezProvisional = r => Boolean(r?.warnings?.length || (r?.deuda?.extra > 0 && deudaProvisional(r.deuda)));

/** La respuesta en una frase, y qué la cambiaría. */
function Respuesta({ letra, r, pendiente, plan, onSalida }) {
  if (pendiente) return <p className="hint">{letra ? `${letra}: ` : ""}Recalculando escenario…</p>;
  if (!r) return null;
  const quien = letra ? `${letra}: ` : "";
  if (r.fallo) return <p className="hint warn-text">{quien}No pude calcular este escenario. Revisa tus datos en Pasivos y Cheque.</p>;
  if (r.problema) return <p className="hint warn-text">{quien}Corrige el dato marcado para ver la respuesta.</p>;
  if (r.faltan?.length || r.error) return null;
  if (!r.falta) return <p className={`sim-esc-frase ${liquidezProvisional(r) ? "is-provisional" : "is-bien"}`} data-respuesta="aguanta">{quien}{liquidezProvisional(r) ? "No se proyecta un faltante total en 12 meses, pero quedan avisos por revisar." : plan?.falta ? "Con esto ya no te quedas corto en los próximos 12 meses." : "Aguanta los próximos 12 meses."}</p>;
  const peor = `En el peor día te faltarían ${money(r.cuanto)}.`;
  return (
    <div className="sim-esc-frase is-mal" data-respuesta="falta">
      <p>{quien}{plan?.falta ? `Tu plan de hoy ya se queda corto el ${fechaCorta(plan.falta)}. Con esto, el ${fechaCorta(r.falta)}.` : `Te deja corto el ${fechaCorta(r.falta)}.`} {peor}</p>
      {r.salidas?.length ? (
        <>
          <p>{liquidezProvisional(r) ? "Estos cambios evitan el faltante total proyectado; revisa los avisos:" : r.salidas.length > 1 ? "Con cualquiera de estos cambios sí aguanta:" : "Con este cambio sí aguanta:"}</p>
          <div className="sim-esc-salidas">{r.salidas.map((salida) => <button key={`${salida.index}-${salida.clase}`} type="button" className="ghost" onClick={() => onSalida(salida)}>{textoSalida(salida)}</button>)}</div>
        </>
      ) : plan?.falta ? null : <p>Cambiar una sola cosa no lo arregla.</p>}
    </div>
  );
}

function Columna({ letra, r, pendiente, cambios, state, cheque, plan, hayDeuda, busy, onProbar }) {
  const calculado = r && !r.problema && !r.fallo;
  const efectivo = calculado && !r.faltan?.length && !r.error;
  const pago = cambios?.find((row) => row.tipo === "deuda");
  const deuda = calculado ? r.deuda : null;
  const antes = letra && deuda?.meses != null && plan?.deuda?.meses != null ? plan.deuda.meses - deuda.meses : 0;
  const ahorro = letra && deuda?.interes != null && plan?.deuda?.interes != null ? sumCents([plan.deuda.interes, -deuda.interes], value => value) : 0;
  return (
    <section className={`sim-esc-col${letra ? "" : " es-plan"}`} aria-label={letra ? `Escenario ${letra}, resultado` : "Tu plan de hoy, resultado"} data-col={letra || "plan"} aria-busy={pendiente || undefined}>
      <header>
        <h3>{letra ? `Escenario ${letra}` : "Tu plan de hoy"}</h3>
        <p>{letra ? lista(cambios.map(resumen)) : "Sin cambios"}</p>
        {pendiente ? <p>Recalculando…</p> : null}
        {deuda?.centPrecisionLimited ? <p className="warn-text">Importes extremos: precisión limitada.</p> : null}
        {deuda?.calidad?.provisional ? <p className="warn-text">
          Proyección de deuda provisional.
          {deuda.calidad.noApr.length ? ` APR sin anotar: ${lista(deuda.calidad.noApr)} (supuesto 0%).` : ""}
          {deuda.calidad.unknownBalance.length ? ` Saldos sin confirmar (excluidos): ${lista(deuda.calidad.unknownBalance)}.` : ""}
          {deuda.calidad.unconfirmedBalance?.length ? ` Saldos registrados por confirmar: ${lista(deuda.calidad.unconfirmedBalance)}.` : ""}
          {deuda.calidad.noMinimum.length ? ` Mínimos sin confirmar o en cero: ${lista(deuda.calidad.noMinimum)}.` : ""}
        </p> : null}
        {deuda?.extra > 0 && deudaProvisional(deuda) ? <p className="warn-text">Puede cambiar la duración del pago extra y el saldo proyectado.</p> : null}
      </header>
      <dl>
        <div>
          <dt>Te falta dinero</dt>
          <dd className={efectivo && r.falta ? "warn-text" : undefined} data-dato="falta">
            {!efectivo ? "—" : r.falta ? <CifraTraza traza={() => trazaFalta(state, cheque, r)} nombre="el día en que te falta dinero">{fechaCorta(r.falta)}</CifraTraza> : liquidezProvisional(r) ? "Sin faltante total proyectado" : "Nunca, en 12 meses"}
          </dd>
        </div>
        <div>
          <dt>Punto más bajo</dt>
          <dd data-dato="bajo">{efectivo ? <>{money(r.bajo)} <small>el {fechaCorta(r.fechaBajo)}</small></> : "—"}</dd>
        </div>
        {hayDeuda ? (
          <>
            <div>
              <dt>{deudaProvisional(deuda) ? "Sin deudas (provisional)" : "Sin deudas"}</dt>
              <dd data-dato="deuda">{!deuda ? "—" : deuda.meses == null ? "Más de 30 años" : <>{deuda.libre} <small>{antes ? `${cuenta(Math.abs(antes), "mes", "meses")} ${antes > 0 ? "antes" : "después"}` : cuenta(deuda.meses, "mes", "meses")}</small></>}</dd>
            </div>
            <div>
              <dt>{deudaProvisional(deuda) ? "Interés total provisional" : "Interés total"}</dt>
              <dd data-dato="interes">{deuda?.interes == null ? "—" : <>{money(deuda.interes)}{Math.abs(ahorro) >= 0.01 ? <small> {money(Math.abs(ahorro))} {ahorro > 0 ? "menos" : "más"}</small> : null}</>}</dd>
            </div>
          </>
        ) : null}
      </dl>
      {pago && calculado ? <button type="button" className="ghost" disabled={busy} onClick={() => onProbar?.({ extra: montoDe(pago.monto) / 100, estrategia: pago.estrategia })}>Llevar el pago extra al plan</button> : null}
    </section>
  );
}

function Grafico({ columnas }) {
  const piso = columnas[0].r.piso / 100;
  const estilo = { plan: [themeColors.primary, undefined], A: [themeColors.warning, "7 4"], B: [themeColors.savings, "2 4"] };
  const series = columnas.map(({ letra, r }) => ({ name: letra ? `Escenario ${letra}` : "Tu plan de hoy", color: estilo[letra || "plan"][0], dash: estilo[letra || "plan"][1], values: r.linea.map((punto) => punto.monto) }));
  if (piso > 0) series.push({ name: "Lo que proteges", color: themeColors.negative, dash: "1 3", values: columnas[0].r.linea.map(() => piso) });
  const texto = columnas.map(({ letra, r }) => `${letra ? `Escenario ${letra}` : "Tu plan"}: ${r.falta ? `falta dinero el ${fechaCorta(r.falta)}` : liquidezProvisional(r) ? "no se proyecta faltante total, quedan avisos" : "no falta dinero"}`).join(". ");
  return (
    <figure className="sim-esc-grafico">
      <figcaption>Tu saldo más bajo de cada semana</figcaption>
      <LineChart label={`Saldo de los próximos 12 meses. ${texto}.`} series={series} labels={columnas[0].r.linea.map((punto) => fechaCorta(punto.date))} labelEvery={8} />
      <Legend series={series} />
    </figure>
  );
}
