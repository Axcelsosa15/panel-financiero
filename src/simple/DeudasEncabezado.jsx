import { useMemo, useState } from "react";
import { api } from "../api";
import { Edit } from "../ui";
import { hrefOf } from "./routes.js";
import { money } from "./simpleModel.js";
import { encabezadoDeudas } from "./deudasEncabezado.js";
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
 */
export default function DeudasEncabezado({ state, save }) {
  const h = useMemo(() => encabezadoDeudas(state), [state]);

  // Lo que había antes del último cambio hecho aquí, para compararlo y volver.
  const [cambio, setCambio] = useState(null);
  const [ocupado, setOcupado] = useState(false);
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

  return (
    <>
    <section className="s-hero s-deudas-hero" aria-label="Resumen de deudas">
      <dl className="s-deudas-cifras">
        <div>
          <dt className="s-eyebrow">Deuda registrada</dt>
          <dd className="s-deudas-num">{money(h.total)}</dd>
          <dd className="s-deudas-sub">{h.count === 1 ? "1 deuda" : `${h.count} deudas`}</dd>
        </div>
        <div>
          <dt className="s-eyebrow">Mínimo del mes</dt>
          <dd className="s-deudas-num">{money(h.minimo)}</dd>
          <dd className="s-deudas-sub">{h.extra > 0 ? `+ ${money(h.extra)} de extra` : "sin pago extra"}</dd>
        </div>
        <div>
          <dt className="s-eyebrow">{h.provisional?"Plazo provisional":"Plazo estimado"}</dt>
          <dd className="s-deudas-num">{h.libre || "—"}</dd>
          <dd className="s-deudas-sub">{h.estrategia}{h.meses ? ` · ${h.meses} meses` : ""}</dd>
        </div>
      </dl>

      {h.opciones.length && h.libre == null ? (
        <p className="s-hero-foot">Con los datos y pagos introducidos, el escenario no termina dentro de 30 años. Compara otros pagos en el Simulador.</p>
      ) : null}

      {h.opciones.length ? (
        <ul className="s-deudas-estrategias" aria-label="Las tres estrategias con el mismo pago">
          {h.opciones.map((o) => (
            <li key={o.strategy} className={o.elegida ? "is-elegida" : ""}>
              <span>{o.strategy}{o.elegida ? " · la tuya" : o.strategy === "Híbrida" ? " · solo para comparar" : ""}</span>
              <strong>{o.libre || "Más de 30 años"}</strong>
              <small>{o.interes == null ? "interés sin calcular" : `${money(o.interes)} de interés estimado`}</small>
            </li>
          ))}
        </ul>
      ) : null}

      {save ? (
        <div className="s-deudas-plan" role="group" aria-label="Tu plan de pago">
          <label className="s-field">
            <span>Tu estrategia</span>
            <select
              aria-label="Tu estrategia"
              value={state?.settings?.strategy === "Bola de nieve" ? "Bola de nieve" : "Avalancha"}
              disabled={ocupado}
              onChange={({ target: { value } }) => { cambiar("strategy", value).catch(() => {}); }}
            >
              <option>Avalancha</option>
              <option>Bola de nieve</option>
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
        </div>
      ) : null}

      {/* Si el valor ya volvió a ser el de antes (Deshacer de arriba), no hay nada que contar. */}
      {cambio && cambio.valor !== guardado(cambio.campo) ? (
        <div className="s-deudas-cambio">
          <p role="status">
            Guardado: {cambio.campo === "strategy" ? h.estrategia : h.extra > 0 ? `${money(h.extra)} de extra al mes` : "sin pago extra"}
            {" · "}libre en {plazo(h.libre)} (antes {plazo(cambio.libre)})
          </p>
          <button type="button" className="s-ghost" disabled={ocupado} onClick={deshacer}>Deshacer</button>
        </div>
      ) : null}

      <p className="s-hero-foot">
        <a href={hrefOf("/plan/simulador")}>Probar otros pagos en el Simulador →</a>
      </p>
    </section>
    {/* El aviso va fuera del bloque oscuro para no competir con las cifras. */}
    {h.saldosDesconocidos.length ? <p className="s-deudas-falta">No se incluyen saldos desconocidos: {h.saldosDesconocidos.join(", ")}.</p> : null}
    {h.faltan.length ? (
      <p className="s-deudas-falta">Falta APR o mínimo en {h.faltan.join(", ")}; el cálculo usa 0 donde falta. Completa los datos para mejorar la estimación.</p>
    ) : null}
    </>
  );
}
