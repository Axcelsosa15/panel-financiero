import { useMemo, useRef, useState } from "react";
import { useDraftGuard } from "../draftGuard.js";
import { api } from "../api";
import { money, shortDate } from "./simpleModel.js";
import { agregarRegla, destinosRegla, etiquetaSeccion, porOrdenar, reglasGuardadas } from "./reglas.js";
import { TEXTO_MAX } from "../../server/reglasSettings.js";
import { hrefOf } from "./routes.js";
import "./reglas.css";

const VISIBLES = 20;

export default function Reglas({ state, save }) {
  const reglas = reglasGuardadas(state);
  const destinos = useMemo(() => destinosRegla(state), [state]);
  const pendientes = useMemo(() => porOrdenar(state), [state]);
  const [texto, setTexto] = useState("");
  const [destino, setDestino] = useState("");
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const textoRef = useRef(null);
  // Algo a medio escribir frena la recarga de la actualización automática (PF-AUDIT-109).
  useDraftGuard(Boolean(texto.trim()) || busy);

  async function correr(trabajo) {
    if (busyRef.current) return null;
    busyRef.current = true;
    setBusy(true);
    try {
      return await trabajo();
    } catch {
      // save() enseña el error arriba de la pantalla.
      return null;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function agregar(event) {
    event.preventDefault();
    setAviso("");
    const elegido = destinos.find((d) => d.valor === destino);
    const resultado = agregarRegla(reglas, { texto, seccion: elegido?.seccion || "", categoria: elegido?.categoria || "" });
    if ("error" in resultado) {
      setError(resultado.error);
      textoRef.current?.focus();
      return;
    }
    setError("");
    const hecho = await correr(() => save(() => api.patchSettings({ reglas: resultado.reglas })));
    if (hecho !== null) {
      setAviso(`Regla guardada: «${texto.trim()}» va a ${elegido.categoria}.`);
      setTexto("");
      setDestino("");
    }
  }

  async function quitar(indice) {
    setAviso("");
    setError("");
    const regla = reglas[indice];
    const siguientes = reglas.filter((_, i) => i !== indice);
    const hecho = await correr(() => save(() => api.patchSettings({ reglas: siguientes.length ? siguientes : null })));
    if (hecho !== null) setAviso(`Quitaste la regla «${regla.texto}».`);
  }

  async function ordenar() {
    setAviso("");
    setError("");
    const lista = pendientes;
    const hecho = await correr(() => save(async () => {
      let ultimo = null;
      for (const { txn, regla } of lista) ultimo = await api.patchTxn(txn.id, { name: regla.categoria });
      return ultimo;
    }));
    if (hecho !== null) setAviso(lista.length === 1 ? "Ordenaste 1 movimiento." : `Ordenaste ${lista.length} movimientos.`);
  }

  return (
    <div className="s-stack s-reglas">
      <section className="s-card" aria-labelledby="s-reglas-titulo">
        <header className="s-card-head"><h2 id="s-reglas-titulo">Ordénalo una vez</h2><span className="s-muted">{reglas.length ? `${reglas.length} ${reglas.length === 1 ? "regla" : "reglas"}` : ""}</span></header>
        <p className="s-hint">Cuando el texto del banco tenga estas palabras, Importar del banco propone la categoría por ti. Tú sigues aprobando cada movimiento antes de guardarlo.</p>
        <form className="s-reglas-form" onSubmit={agregar} noValidate>
          <label className="s-field">
            <span>Si el banco dice</span>
            <input ref={textoRef} type="text" value={texto} maxLength={TEXTO_MAX} placeholder="Por ejemplo: netflix" autoComplete="off" disabled={busy}
              aria-invalid={Boolean(error) || undefined} aria-describedby={error ? "s-reglas-error" : undefined} onChange={(e) => setTexto(e.target.value)} />
          </label>
          <label className="s-field">
            <span>va a</span>
            <select value={destino} disabled={busy} onChange={(e) => setDestino(e.target.value)}>
              <option value="">Elige una categoría…</option>
              {destinos.map((d) => <option key={d.valor} value={d.valor}>{d.texto}</option>)}
            </select>
          </label>
          <button type="submit" className="s-primary" disabled={busy}>Agregar regla</button>
        </form>
        {error ? <p id="s-reglas-error" className="s-reglas-error" role="alert">{error}</p> : null}
        {aviso ? <p className="s-reglas-aviso" role="status">{aviso}</p> : null}
        {reglas.length ? (
          <ul className="s-list s-reglas-lista">
            {reglas.map((r, i) => (
              <li key={`${r.seccion}:${r.texto}`}>
                <span className="s-list-main">
                  <strong>«{r.texto}»</strong>
                  <small>va a {r.categoria} · {etiquetaSeccion(r.seccion)}</small>
                </span>
                <button type="button" className="s-ghost" disabled={busy} onClick={() => quitar(i)} aria-label={`Quitar la regla «${r.texto}»`}>Quitar</button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="s-muted s-reglas-vacio">Aún no tienes reglas. También puedes crearlas desde Importar del banco con «Siempre así».</p>
        )}
      </section>

      {reglas.length ? (
        <section className="s-card" aria-labelledby="s-reglas-ordenar">
          <header className="s-card-head"><h2 id="s-reglas-ordenar">Lo ya importado</h2><span className="s-muted">{pendientes.length || ""}</span></header>
          {pendientes.length ? (
            <>
              <p className="s-hint">{pendientes.length === 1 ? "Este movimiento del banco" : `Estos ${pendientes.length} movimientos del banco`} quedarían en otra categoría con tus reglas. Solo cambia la categoría; el monto, la fecha y la cuenta siguen igual.</p>
              <ul className="s-list s-reglas-pendientes">
                {pendientes.slice(0, VISIBLES).map(({ txn, regla }) => (
                  <li key={txn.id}>
                    <span className="s-date-chip">{txn.date ? shortDate(txn.date) : "Sin fecha"}</span>
                    <span className="s-list-main">
                      <strong>{txn.bank.text}</strong>
                      <small>{txn.name || "Sin categoría"} → {regla.categoria}</small>
                    </span>
                    <span>{money(txn.amount)}</span>
                  </li>
                ))}
              </ul>
              {pendientes.length > VISIBLES ? <p className="s-muted">Y {pendientes.length - VISIBLES} más.</p> : null}
              <button type="button" className="s-primary" disabled={busy} onClick={ordenar}>
                {pendientes.length === 1 ? "Ordenar 1 movimiento" : `Ordenar ${pendientes.length} movimientos`}
              </button>
            </>
          ) : (
            <p className="s-muted">Todo lo importado ya está donde dicen tus reglas.</p>
          )}
          <a className="s-link" href={hrefOf("/plan")}>Importar del banco →</a>
        </section>
      ) : null}
    </div>
  );
}
