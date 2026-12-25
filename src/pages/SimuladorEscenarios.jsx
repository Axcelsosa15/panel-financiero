/**
 * «Escenarios lado a lado»: hasta 3 escenarios de deuda y efectivo juntos.
 *
 * Cada tarjeta es una estrategia y un extra al mes. Dice cuándo terminas las
 * deudas, cuánto interés pagas, cuánto antes que tu plan de hoy, y el primer
 * día del año en que tu efectivo bajaría de lo protegido si pagas ese extra.
 * Las cuentas viven en simuladorEscenarios.js; aquí no se suma nada.
 *
 * Se guardan en este aparato. «Probar en el plan» solo llena el escenario de
 * arriba: el plan real cambia únicamente con «Aplicar cambios al plan».
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { cuenta, fechaCorta, money, moneyWhole } from "../format";
import { paycheckDefaults } from "../paycheck.js";
import { savedScenario } from "../paycheckScenario.js";
import { parseExtra } from "../simuladorScenarios";
import {
  MAX_ESCENARIOS, escenariosIniciales, evaluarEscenario, guardarEscenarios, leerEscenarios,
} from "../simuladorEscenarios.js";

function lista(items) {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} y ${items.at(-1)}`;
}

export default function SimuladorEscenarios({ state, busy = false, onProbar }) {
  // El texto del extra se guarda tal cual lo escribes; se limpia al calcular.
  const [escenarios, setEscenarios] = useState(() => (leerEscenarios() || escenariosIniciales(state)).map((row) => ({ ...row, extra: String(row.extra) })));
  const [sinGuardar, setSinGuardar] = useState(false);
  const primera = useRef(true);
  useEffect(() => {
    if (primera.current) { primera.current = false; return; }
    setSinGuardar(!guardarEscenarios(escenarios.map((row) => ({ ...row, extra: parseExtra(row.extra) ?? 0 }))));
  }, [escenarios]);

  const cheque = useMemo(() => ({ ...paycheckDefaults(state), ...savedScenario(state) }), [state]);
  const resultados = useMemo(() => escenarios.map((row, index) => {
    const extra = parseExtra(row.extra);
    if (extra === null) return { invalido: true };
    try {
      return evaluarEscenario(state, cheque, { ...row, extra: extra === "" ? 0 : extra }, index);
    } catch {
      return { fallo: true };
    }
  }), [state, cheque, escenarios]);

  // El que termina las deudas antes sin dejarte corto de efectivo en el año.
  const mejor = useMemo(() => {
    let elegido = null;
    resultados.forEach((r, index) => {
      if (!r?.deuda || r.deuda.meses == null || r.efectivo?.faltan?.length || r.efectivo?.error || r.efectivo?.falta) return;
      const actual = elegido == null ? null : resultados[elegido];
      if (!actual || r.deuda.meses < actual.deuda.meses || (r.deuda.meses === actual.deuda.meses && r.deuda.interes < actual.deuda.interes)) elegido = index;
    });
    return resultados.length > 1 ? elegido : null;
  }, [resultados]);

  const cambiar = (index, campo, valor) => setEscenarios((rows) => rows.map((row, i) => (i === index ? { ...row, [campo]: valor } : row)));
  const quitar = (index) => setEscenarios((rows) => rows.filter((_, i) => i !== index));
  const agregar = () => setEscenarios((rows) => {
    const ultimo = rows.at(-1) || escenariosIniciales(state)[0];
    const extra = Number(parseExtra(ultimo.extra) || 0) + 100;
    return [...rows, { nombre: `Con ${moneyWhole(extra)} al mes`, estrategia: ultimo.estrategia, extra: String(extra) }].slice(0, MAX_ESCENARIOS);
  });

  return (
    <div className="sim-esc">
      <h2>Escenarios lado a lado</h2>
      <p className="hint">Deuda y efectivo juntos: cuándo terminas, cuánto interés pagas y si algún día del próximo año tu cuenta bajaría de lo protegido en Cheque. Se guardan en este aparato. Probar uno no cambia tu plan real.</p>
      {sinGuardar ? <p className="hint warn-text" role="status">No se pudieron guardar en este aparato. Siguen aquí mientras la pantalla esté abierta.</p> : null}
      {escenarios.length > 1 ? <p className="hint sim-esc-desliza">Desliza de lado para comparar los {escenarios.length}.</p> : null}
      <div className="sim-esc-grid" role="group" aria-label="Escenarios">
        {escenarios.map((row, index) => (
          <Tarjeta
            key={index}
            index={index}
            row={row}
            r={resultados[index]}
            mejor={mejor === index}
            busy={busy}
            puedeQuitar={escenarios.length > 1}
            cambiar={cambiar}
            quitar={quitar}
            onProbar={onProbar}
          />
        ))}
      </div>
      {escenarios.length < MAX_ESCENARIOS ? (
        <button type="button" className="ghost sim-esc-agregar" onClick={agregar}>Agregar escenario</button>
      ) : <p className="hint">Hasta {MAX_ESCENARIOS} escenarios a la vez. Quita uno para probar otro.</p>}
    </div>
  );
}

function Tarjeta({ index, row, r, mejor, busy, puedeQuitar, cambiar, quitar, onProbar }) {
  const n = index + 1;
  const extraInvalido = r?.invalido;
  return (
    <section className={`sim-esc-card${mejor ? " is-mejor" : ""}`} aria-label={`Escenario ${n}: ${row.nombre || "sin nombre"}`} data-escenario={n}>
      <div className="sim-esc-head">
        <input className="edit sim-esc-nombre" aria-label={`Nombre del escenario ${n}`} value={row.nombre} maxLength={40} onChange={(event) => cambiar(index, "nombre", event.target.value)} />
        {mejor ? <span className="traffic-chip traffic-ok">Termina antes sin quedarte corto</span> : null}
      </div>
      <div className="sim-esc-campos">
        <label className="herramientas-field">
          <span className="muted">Extra al mes ($)</span>
          <input className="edit herramientas-input" inputMode="decimal" aria-label={`Extra al mes del escenario ${n}`} aria-invalid={Boolean(extraInvalido)} value={row.extra} onChange={(event) => cambiar(index, "extra", event.target.value)} />
        </label>
        <label className="herramientas-field">
          <span className="muted">Estrategia</span>
          <select className="edit" aria-label={`Estrategia del escenario ${n}`} value={row.estrategia} onChange={(event) => cambiar(index, "estrategia", event.target.value)}>
            <option>Avalancha</option>
            <option>Bola de nieve</option>
          </select>
        </label>
      </div>
      {extraInvalido ? <p className="hint warn-text" role="alert">Escribe un número positivo o cero.</p>
        : r?.fallo ? <p className="hint warn-text" role="status">No pude calcular este escenario. Revisa los datos de Pasivos y Cheque.</p>
          : r ? <Resultado r={r} /> : <p className="hint">Sin deudas con saldo para comparar.</p>}
      <div className="sim-esc-acciones">
        <button type="button" disabled={busy || extraInvalido || !r || r.fallo} onClick={() => onProbar?.(r.escenario)}>Probar en el plan</button>
        {puedeQuitar ? <button type="button" className="ghost" onClick={() => quitar(index)}>Quitar</button> : null}
      </div>
    </section>
  );
}

function Resultado({ r }) {
  const { deuda, efectivo } = r;
  const comparado = deuda.mesesAntes == null ? null
    : deuda.mesesAntes > 0 ? `${cuenta(deuda.mesesAntes, "mes", "meses")} antes que tu plan, ahorras ${moneyWhole(deuda.interesAhorrado)}`
      : deuda.mesesAntes < 0 ? `${cuenta(-deuda.mesesAntes, "mes", "meses")} después que tu plan, pagas ${moneyWhole(-deuda.interesAhorrado)} más`
        : deuda.interesAhorrado ? `Igual que tu plan, ${deuda.interesAhorrado > 0 ? `ahorras ${moneyWhole(deuda.interesAhorrado)}` : `pagas ${moneyWhole(-deuda.interesAhorrado)} más`}`
          : "Igual que tu plan";
  return (
    <dl className="sim-esc-dl">
      <div><dt>Sin deudas</dt><dd>{deuda.meses == null ? "Más de 30 años" : `${deuda.libre} · ${cuenta(deuda.meses, "mes", "meses")}`}</dd></div>
      <div><dt>Interés total</dt><dd>{deuda.interes == null ? "—" : moneyWhole(deuda.interes)}</dd></div>
      <div><dt>Pagas a deudas</dt><dd>{money(deuda.alMes)} al mes</dd></div>
      {comparado ? <div><dt>Contra tu plan</dt><dd>{comparado}</dd></div> : null}
      <div className="sim-esc-efectivo">
        <dt>Tu efectivo</dt>
        <dd className={efectivo.falta ? "warn-text" : undefined} data-esc-efectivo={efectivo.faltan?.length || efectivo.error ? "sin-datos" : efectivo.falta ? "falta" : "aguanta"}>
          {efectivo.faltan?.length ? <>Falta {lista(efectivo.faltan)}. <a href="#/cheque">Completar en Cheque</a></>
            : efectivo.error ? efectivo.error
              : efectivo.falta ? `Bajaría de lo protegido el ${fechaCorta(efectivo.falta)}`
                : "Aguanta los próximos 12 meses"}
        </dd>
      </div>
      {!efectivo.faltan?.length && !efectivo.error && efectivo.bajo90 != null
        ? <div><dt>Punto más bajo en 90 días</dt><dd>{money(efectivo.bajo90)}</dd></div> : null}
    </dl>
  );
}
