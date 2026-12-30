import { useId, useRef, useState } from "react";
import { leerMonto } from "../../server/fieldParsers.js";
import { api } from "../api";
import BotonAccion from "../BotonAccion.jsx";
import { useDraftGuard } from "../draftGuard.js";
import { SALDOS, historialPatrimonio } from "../patrimonioMensual.js";
import { hrefOf } from "./routes.js";
import { money, monthName, parseIso } from "./simpleModel.js";

const NOMBRE = { deudas: "Deudas", inversiones: "Inversiones", ahorro: "Ahorro" };
const VISIBLES = 6;

/** Patrimonio › Cuentas: con cuánto cerró cada mes, y dónde corregirlo (ADR-004). */
export default function CierresPatrimonio({ state, save }) {
  const cierres = historialPatrimonio(state);
  const [abierto, setAbierto] = useState(null);
  const [borrador, setBorrador] = useState({});
  const [ocupado, setOcupado] = useState(false);
  const [problem,setProblem]=useState(null);
  const problemId=useId(),fields=useRef(new Map());
  useDraftGuard(Object.keys(borrador).length > 0);
  if (!cierres) return null;

  const hoy = parseIso(state.today) || new Date();
  const mesActual = monthName(hoy.getMonth() + 1);
  const siguiente = monthName(((hoy.getMonth() + 1) % 12) + 1);
  const cerrar = () => { setAbierto(null); setBorrador({}); setProblem(null); };
  const guardar = async (event) => {
    event.preventDefault();
    const parsed={};
    for(const campo of SALDOS)if(Object.hasOwn(borrador,campo)){
      const amount=leerMonto(borrador[campo]);
      if(amount.error){setProblem({campo,message:amount.error});fields.current.get(campo)?.focus();return;}
      parsed[campo]=amount.value;
    }
    setProblem(null);
    setOcupado(true);
    try {
      await save(() => api.corregirCierre(abierto, parsed));
      cerrar();
    } catch {
      // save() enseña el error.
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section className="s-card s-cierres" aria-labelledby="s-cierres-title">
      <header className="s-card-head"><h2 id="s-cierres-title">Patrimonio al cierre de cada mes</h2></header>
      {cierres.length ? (
        <ul className="s-list">
          {cierres.slice(-VISIBLES).reverse().map((cierre) => {
            const nombre = `${monthName(cierre.month)} ${cierre.year}`;
            const editando = abierto === cierre.clave;
            return (
              <li key={cierre.clave}>
                <span className="s-list-main">
                  <strong>{nombre}</strong>
                  <small>{cierre.provisional ? "Provisional: revisa los saldos" + (cierre.corregido ? " · Corregido por ti" : "") : cierre.corregido ? "Corregido por ti" : "Cerrado"}</small>
                </span>
                <span className="s-cierre-neto">{money(cierre.neto)}</span>
                <button type="button" className="s-ghost" aria-expanded={editando} aria-label={`${editando ? "Cancelar" : "Corregir"} ${nombre}`} onClick={() => { cerrar(); if (!editando) setAbierto(cierre.clave); }}>
                  {editando ? "Cancelar" : "Corregir"}
                </button>
                {editando ? (
                  <form className="s-cierre-form" onSubmit={guardar}>
                    <p className="s-muted">Escribe cuánto había el último día de {monthName(cierre.month)}. El efectivo ({money(cierre.liquido)}) sale de tus movimientos.</p>
                    {SALDOS.map((campo) => (
                      <label key={campo}>
                        <span>{NOMBRE[campo]}</span>
                        <input ref={node=>{if(node)fields.current.set(campo,node);else fields.current.delete(campo);}} inputMode="decimal" placeholder="Sin datos" value={borrador[campo] ?? cierre[campo] ?? ""} aria-invalid={problem?.campo===campo} aria-describedby={problem?.campo===campo?problemId:undefined} onChange={(event) => { const { value } = event.target; if(problem?.campo===campo)setProblem(null);setBorrador((actual) => ({ ...actual, [campo]: value })); }} />
                        {problem?.campo===campo?<span id={problemId} className="s-problem" role="alert">{problem.message}</span>:null}
                      </label>
                    ))}
                    <BotonAccion type="submit" className="s-primary" ocupado={ocupado} disabled={!Object.keys(borrador).length}>Guardar cierre</BotonAccion>
                  </form>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      <p className="s-muted">El cierre de {mesActual} se guarda solo cuando abras la app en {siguiente}. Antes, pon al día tus saldos:</p>
      <p className="s-cierre-enlaces">
        <a className="s-link" href={hrefOf("/plan/pasivos")}>Deudas →</a>
        <a className="s-link" href={hrefOf("/patrimonio/capital")}>Inversiones y ahorros →</a>
      </p>
    </section>
  );
}
