import { ExpandableCard } from "./PressableCard.jsx";
import { CardDetailRows,moneyRecorded } from "./CardDetails.jsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import { Edit } from "../ui";
import { activeDebtSummary, asDate, simulate } from "../../server/finance.js";
import { projectionDebtRows } from "../simuladorScenarios.js";
import { hrefOf } from "./routes.js";
import { money } from "./simpleModel.js";
import { encabezadoDeudas, ESTRATEGIAS } from "./deudasEncabezado.js";
import { TarjetaIntereses } from "../DeudaSaldoSugerido.jsx";
import "./deudas.css";

/**
 * Encabezado de Deudas › Pasivos: total, mínimo del mes y fecha libre con la
 * estrategia elegida; debajo, las tres estrategias con el mismo pago extra.
 * La página de Pasivos completa sigue debajo, sin cambios.
 *
 * Desde el 19 dic (arquitectura de información, cambio C) tu estrategia y tu
 * pago extra se cambian también aquí, junto a lo que mueven. Son el MISMO ajuste
 * del hogar que cambia el Simulador (`settings.strategy`, `settings.extraPayment`):
 * otra entrada, no una copia.
 *
 * 26 dic: más vivo sin quitar ninguna cifra. Las tarjetas de Avalancha y Bola
 * de nieve también eligen la estrategia (el selector sigue), cada una lleva una
 * barra con su plazo comparado y lo que ganas o pierdes frente a la tuya, y el
 * pago extra trae atajos y una línea que dice cuánto te adelanta. El movimiento
 * sigue las reglas del 24 dic: solo transform y opacity, 200 ms o menos, nada
 * con «reducir movimiento», y las cifras nunca «cuentan» hasta el total.
 */

/** Atajos del pago extra. 0 es «sin extra». */
export const ATAJOS_EXTRA = [0, 50, 100, 200];
/** Lo que se prueba en la línea de impacto cuando aún no pagas extra. */
const EXTRA_DE_PRUEBA = 50;

const meses = (n) => (n === 1 ? "1 mes" : `${n} meses`);

/**
 * Cuánto te adelanta el pago extra, con el mismo simulate() del Simulador.
 * Con extra: frente a la misma estrategia sin extra (los mínimos que se liberan
 * siguen pasando a la próxima deuda; no es «solo el mínimo» del Simulador).
 * Sin extra: lo que harían $50 al mes.
 * Solo lee; con datos raros devuelve null y no se enseña nada.
 */
export function impactoExtra(state, h) {
  if (!h || h.vacio || !h.meses || !h.opciones.length) return null;
  try {
    const rows = Array.isArray(state?.debts?.rows) ? state.debts.rows : [];
    const debts = activeDebtSummary(rows).rows;
    const hoy = asDate(state?.today);
    if (!(hoy instanceof Date) || Number.isNaN(hoy.getTime())) return null;
    const start = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 1);
    const elegida = h.opciones.find((o) => o.elegida);
    const prueba = h.extra > 0 ? 0 : EXTRA_DE_PRUEBA;
    const otra = simulate({ debts: projectionDebtRows(debts), strategy: h.estrategia, extra: prueba, start });
    if (!otra.months || !Number.isFinite(otra.interest) || elegida?.interes == null) return null;
    if (h.extra > 0) {
      const adelanto = otra.months - h.meses;
      const ahorro = Math.round((otra.interest - elegida.interes) * 100) / 100;
      return adelanto > 0 || ahorro >= 1 ? { tipo: "actual", extra: h.extra, adelanto, ahorro } : null;
    }
    const adelanto = h.meses - otra.months;
    const ahorro = Math.round((elegida.interes - otra.interest) * 100) / 100;
    return adelanto > 0 || ahorro >= 1 ? { tipo: "prueba", extra: prueba, adelanto, ahorro, libre: otra.freeLabel } : null;
  } catch {
    return null;
  }
}

/** Frente a la tuya: «2 meses antes · $410 menos de interés», o «igual que la tuya». */
export function frenteATuya(o, tuya) {
  if (!tuya || o.elegida || o.meses == null || tuya.meses == null) return "";
  const partes = [];
  const dm = tuya.meses - o.meses;
  if (dm) partes.push(`${meses(Math.abs(dm))} ${dm > 0 ? "antes" : "después"}`);
  if (o.interes != null && tuya.interes != null) {
    const di = Math.round((tuya.interes - o.interes) * 100) / 100;
    if (Math.abs(di) >= 1) partes.push(`${money(Math.abs(di))} ${di > 0 ? "menos" : "más"} de interés`);
  }
  return partes.length ? partes.join(" · ") : "igual que la tuya";
}

/**
 * Una cifra que, cuando cambia, se asienta en su sitio (sin contar hasta el
 * total). La primera vez se enseña quieta.
 */
function Cifra({ valor, children }) {
  const [previo, setPrevio] = useState(valor);
  const [vuelta, setVuelta] = useState(0);
  if (previo !== valor) {
    setPrevio(valor);
    setVuelta(vuelta + 1);
  }
  return <dd key={vuelta} className={`s-deudas-num${vuelta ? " is-cambio" : ""}`}>{children}</dd>;
}

/** Make the inline undo action reachable above fixed mobile navigation.
 * It runs only after an intentional save; never focuses the action. */
export function debtUndoScrollDelta(rect, top, bottom, margin = 12) {
  if (!rect || bottom <= top + margin * 2) return 0;
  if (rect.bottom > bottom - margin) return rect.bottom - bottom + margin;
  if (rect.top < top + margin) return rect.top - top - margin;
  return 0;
}

export default function DeudasEncabezado({ state, save, explainHybrid = true }) {
  const h = useMemo(() => encabezadoDeudas(state), [state]);
  const impacto = useMemo(() => (save ? impactoExtra(state, h) : null), [save, state, h]);

  // Lo que había antes del último cambio hecho aquí, para compararlo y volver.
  const [cambio, setCambio] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const undoRef = useRef(null);
  useEffect(() => {
    if (!cambio || ocupado || !window.matchMedia("(max-width: 760px)").matches) return;
    // The status appears after the saved model re-renders. Wait for layout,
    // then only scroll the amount required to clear the sticky chrome.
    const frame = requestAnimationFrame(() => {
      const button = undoRef.current;
      if (!button) return;
      const header = document.querySelector(".s-top")?.getBoundingClientRect();
      const footer = document.querySelector(".s-flows-bottom")?.getBoundingClientRect();
      const top = header?.height ? Math.max(0,header.bottom) : 0;
      const bottom = footer?.height ? Math.min(window.innerHeight,footer.top) : window.innerHeight;
      const delta = debtUndoScrollDelta(button.getBoundingClientRect(),top,bottom);
      if (delta) window.scrollBy({top:delta,behavior:"instant"});
    });
    return () => cancelAnimationFrame(frame);
  }, [cambio, ocupado]);
  const guardado = (campo) => (campo === "strategy" ? h.estrategia : h.extra);
  const cambiar = async (campo, valor) => {
    const antes = { campo, crudo: campo === "strategy" ? h.estrategia : state?.settings?.extraPayment ?? null, valor: guardado(campo), libre: h.libre };
    setCambio(null);
    setOcupado(true);
    try {
      await save(() => api.patchSettings({ [campo]: valor }));
      setCambio(antes);
    } finally {
      setOcupado(false);
    }
  };
  const deshacer = async () => {
    const { campo, crudo } = cambio;
    setOcupado(true);
    try {
      await save(() => api.patchSettings({ [campo]: crudo }));
      setCambio(null);
    } catch {
      // save() enseña el error; Deshacer sigue a la vista.
    } finally {
      setOcupado(false);
    }
  };
  const plazo = (libre) => libre || "más de 30 años";

  if (h.vacio) {
    return (
      <section className="s-hero is-compact s-deudas-hero" aria-label="Resumen de deudas">
        <p className="s-eyebrow">Deudas</p>
        <p className="s-big">{h.saldosDesconocidos.length?"Saldos por completar":"Sin deudas con saldo positivo"}</p>
        <p className="s-hero-foot">{h.saldosDesconocidos.length?`No entran en el cálculo: ${h.saldosDesconocidos.join(", ")}. Completa sus saldos abajo.`:"Cuando agregues una abajo, verás el total registrado, el mínimo y el plazo estimado."}</p>
      </section>
    );
  }

  const tuya = h.opciones.find((o) => o.elegida);
  // La barra de cada estrategia: su plazo frente al más largo de las tres.
  const masLargo = Math.max(0, ...h.opciones.map((o) => o.meses || 0));
  const largo = (o) => (o.meses && masLargo ? Math.max(0.06, o.meses / masLargo) : 1);
  const elegible = Boolean(save);

  return (
    <>
    <section className="s-hero s-deudas-hero" aria-label="Resumen de deudas">
      <ExpandableCard as="div" label="resumen de deudas" summary={<dl className="s-deudas-cifras">
        <div className="is-total">
          <dt className="s-eyebrow">{h.saldoProvisional?"Deuda provisional":"Deuda registrada"}</dt>
          <Cifra valor={h.total}>{money(h.total)}</Cifra>
          <dd className="s-deudas-sub">{h.count === 1 ? "1 deuda" : `${h.count} deudas`}</dd>
        </div>
        <div>
          <dt className="s-eyebrow">Mínimo del mes</dt>
          <Cifra valor={h.minimo}>{money(h.minimo)}</Cifra>
          <dd className="s-deudas-sub">{h.extra > 0 ? `+ ${money(h.extra)} de extra` : "sin pago extra"}</dd>
        </div>
        <div>
          <dt className="s-eyebrow">{h.provisional?"Plazo provisional":"Plazo estimado"}</dt>
          <Cifra valor={h.libre}>{h.libre || "—"}</Cifra>
          <dd className="s-deudas-sub">{h.estrategia}{h.meses ? ` · ${h.meses} meses` : ""}</dd>
        </div>
      </dl>} details={<CardDetailRows rows={(state.debts?.rows||[]).filter(row=>row.currentBalance>0||row.currentBalance==null).map(row=>[row.name,`Saldo: ${moneyRecorded(row.owedAfterPayments ?? row.currentBalance)}${row.balanceProvisional?" · Por confirmar":""} · Mínimo: ${moneyRecorded(row.minPayment)}`])} note={h.provisional?"Saldos o plazo por confirmar; el plazo es estimado.":"Deudas del escenario, con plazo estimado de la estrategia elegida."}/>}/>

      {h.opciones.length && h.libre == null ? (
        <p className="s-hero-foot">Con los datos y pagos introducidos, el escenario no termina dentro de 30 años. Compara otros pagos en el Simulador.</p>
      ) : null}

      {h.estrategia === "Híbrida" && explainHybrid ? <p className="s-hero-foot">Con los saldos actuales, Híbrida empieza por la deuda más pequeña y luego prioriza el APR. El orden se vuelve a calcular si cambian los saldos.</p> : null}
      {h.opciones.length ? (
        <ul className="s-deudas-estrategias" aria-label="Las tres estrategias con el mismo pago">
          {h.opciones.map((o) => {
            const frente = frenteATuya(o, tuya);
            const contenido = (
              <>
                <span>{o.strategy}{o.elegida ? " · la tuya" : ""}</span>
                <strong>{o.libre || "Más de 30 años"}</strong>
                <small>{o.interes == null ? "interés sin calcular" : `${money(o.interes)} de interés estimado`}</small>
                {frente ? <small className="s-deudas-frente">{frente}</small> : null}
                <i className="s-deudas-barra" aria-hidden="true" style={{ "--largo": largo(o) }} />
              </>
            );
            const clase = o.elegida ? "is-elegida" : undefined;
            return (
              <li key={o.strategy} className={clase || undefined}>
                {elegible ? (
                  <button
                    type="button"
                    className="s-deudas-opcion"
                    aria-pressed={o.elegida}
                    disabled={ocupado}
                    onClick={() => { if (!o.elegida) cambiar("strategy", o.strategy).catch(() => {}); }}
                  >
                    {contenido}
                  </button>
                ) : (
                  <div className="s-deudas-opcion">{contenido}</div>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}

      {save ? (
        <div className="s-deudas-plan" role="group" aria-label="Tu plan de pago">
          <label className="s-field">
            <span>Tu estrategia</span>
            <select
              aria-label="Tu estrategia"
              value={h.estrategia}
              disabled={ocupado}
              onChange={({ target: { value } }) => { cambiar("strategy", value).catch(() => {}); }}
            >
              {ESTRATEGIAS.map(name => <option key={name}>{name}</option>)}
            </select>
          </label>
          <label className="s-field">
            <span>Pago extra al mes</span>
            <Edit
              kind="number"
              label="Pago extra al mes"
              placeholder="0"
              value={state?.settings?.extraPayment}
              onSave={(value) => cambiar("extraPayment", value)}
            />
          </label>
          <div className="s-chips s-deudas-atajos" role="group" aria-label="Probar un pago extra">
            {ATAJOS_EXTRA.map((n) => {
              const on = h.extra === n;
              return (
                <button
                  key={n}
                  type="button"
                  className={on ? "s-chip is-on" : "s-chip"}
                  aria-pressed={on}
                  disabled={ocupado}
                  onClick={() => { if (!on) cambiar("extraPayment", n).catch(() => {}); }}
                >
                  {n ? `+${money(n)}` : "Sin extra"}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {impacto ? (
        <p className="s-deudas-impacto">
          {impacto.tipo === "actual" ? <>Con tus <strong>{money(impacto.extra)}</strong> de extra</> : <>Con <strong>{money(impacto.extra)}</strong> de extra al mes</>}
          {impacto.adelanto > 0 ? <> {impacto.tipo === "actual" ? "quedas" : "quedarías"} libre <strong>{meses(impacto.adelanto)} antes</strong>{impacto.tipo === "prueba" && impacto.libre ? ` (${impacto.libre})` : ""}</> : null}
          {impacto.adelanto > 0 && impacto.ahorro >= 1 ? " y" : null}
          {impacto.ahorro >= 1 ? <> {impacto.tipo === "actual" ? "pagas" : "pagarías"} <strong>{money(impacto.ahorro)} menos</strong> de interés</> : null}
          {impacto.tipo === "actual" ? " que sin pago extra." : "."}
        </p>
      ) : null}

      {/* Si el valor ya volvió a ser el de antes (Deshacer de arriba), no hay nada que contar. */}
      {cambio && cambio.valor !== guardado(cambio.campo) ? (
        <div className="s-deudas-cambio">
          <p role="status">
            Guardado: {cambio.campo === "strategy" ? h.estrategia : h.extra > 0 ? `${money(h.extra)} de extra al mes` : "sin pago extra"}
            {" · "}libre en {plazo(h.libre)} (antes {plazo(cambio.libre)})
          </p>
          <button ref={undoRef} type="button" className="s-ghost" disabled={ocupado} onClick={deshacer}>Deshacer</button>
        </div>
      ) : null}

      <p className="s-hero-foot">
        <a className="s-deudas-simular" href={hrefOf("/plan/simulador")}>Probar otros pagos en el Simulador <span aria-hidden="true">→</span></a>
      </p>
    </section>
    {/* El aviso va fuera del bloque oscuro para no competir con las cifras. */}
    {h.saldosDesconocidos.length ? <p className="s-deudas-falta">No se incluyen saldos desconocidos: {h.saldosDesconocidos.join(", ")}.</p> : null}
    {h.faltan.length ? (
      <p className="s-deudas-falta">Falta APR o mínimo en {h.faltan.join(", ")}; el cálculo usa 0 donde falta. Completa los datos para mejorar la estimación.</p>
    ) : null}
    <TarjetaIntereses state={state} simple />
    </>
  );
}
