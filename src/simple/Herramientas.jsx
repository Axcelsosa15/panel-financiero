import { useEffect, useId, useMemo, useRef, useState } from "react";
import useSyncStatus from "../sync/useSyncStatus.js";
import { isClientStore } from "../api.js";
import { listDailyCopies, readLastDownload } from "../backupHistory.js";
import { hayCopiasDb, listarCopiasDelDia } from "../copiasDb.js";
import { estadoPush } from "../pushClient.js";
import { GRUPOS, HERRAMIENTAS, buscarHerramientas, buscarPorDentro } from "../herramientas/catalogo.js";
import { POR_DENTRO, estadoDe } from "../herramientas/porDentro.js";
import { FIJADAS_KEY, MAX_FIJADAS, alternarFijada, guardarFijadasConEstado, leerFijadas } from "../herramientas/fijadas.js";
import { hrefOf } from "./routes.js";
import "./herramientas.css";

/**
 * Herramientas › Todas (mejora 11 de la lista del 25 dic).
 *
 * Arriba un buscador y las que fijaste; después todas las herramientas del
 * panel por grupo, incluidas las que viven en otros flujos (Simulador en
 * Deudas, Etapas en Metas, Panorama en Patrimonio). Al final, «Por dentro»:
 * lo que el panel hace sin que se vea, con su estado en este aparato.
 *
 * Todo sale de los registros de `src/herramientas/`: una herramienta nueva es
 * una entrada allá, no un cambio aquí. Esta página no guarda datos del hogar:
 * lo único que escribe son las fijadas, en este aparato.
 */

function leerPush() {
  try {
    return typeof window === "undefined" ? null : estadoPush();
  } catch {
    return null; // Sin APIs del navegador: la fila de notificaciones queda sin estado.
  }
}

function usePorDentroCtx(state) {
  const sync = useSyncStatus();
  const [copias, setCopias] = useState(null);
  const [ctxFijo] = useState(() => ({ lastDownload: readLastDownload(), push: leerPush() }));
  useEffect(() => {
    let vivo = true;
    const leer = hayCopiasDb() ? listarCopiasDelDia() : Promise.resolve(listDailyCopies());
    leer.then((lista) => { if (vivo) setCopias(lista); }, () => { if (vivo) setCopias(null); });
    return () => { vivo = false; };
  }, []);
  const hasData = Boolean(state && ((state.ledger || []).some((mes) => mes.transactions?.length) || state.accounts?.rows?.length));
  return { sync: isClientStore ? sync : null, copias, lastDownload: ctxFijo.lastDownload, push: ctxFijo.push, now: new Date(), hasData };
}

function Fila({ herramienta, fijada, lleno, onFijar }) {
  const bloqueada = !fijada && lleno;
  return (
    <li className="s-herr-fila">
      <a className="s-mas-item s-herr-link" href={hrefOf(herramienta.path)}>
        <span>
          <strong>{herramienta.label}</strong>
          {herramienta.hint ? <span className="s-muted s-herr-hint">{herramienta.hint}</span> : null}
        </span>
        <span aria-hidden="true">→</span>
      </a>
      <button
        type="button"
        className={`s-herr-pin${fijada ? " is-on" : ""}`}
        aria-pressed={fijada}
        data-herr-pin={herramienta.id}
        aria-label={fijada ? `Soltar ${herramienta.label}` : `Fijar ${herramienta.label} arriba`}
        title={bloqueada ? `Ya fijaste ${MAX_FIJADAS}. Suelta una para fijar esta.` : undefined}
        disabled={bloqueada}
        onClick={() => onFijar(herramienta.id)}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
          <path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" fill={fijada ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
      </button>
    </li>
  );
}

export default function Herramientas({ state }) {
  const buscarId = useId();
  const [texto, setTexto] = useState("");
  const [fijadas, setFijadas] = useState(() => leerFijadas());
  const [pinStatus, setPinStatus] = useState("");
  const rootRef = useRef(null);
  const focusPin = useRef(null);
  useEffect(() => {
    function refresh(event) {
      if (event.key === FIJADAS_KEY || event.key === null) {
        setFijadas(leerFijadas());
        setPinStatus("");
      }
    }
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);
  useEffect(() => {
    if (focusPin.current) {
      const pin = [...(rootRef.current?.querySelectorAll("[data-herr-pin]") || [])]
        .find((node) => node.getAttribute("data-herr-pin") === focusPin.current);
      if (pin instanceof HTMLButtonElement) pin.focus();
      focusPin.current = null;
    }
  }, [fijadas]);
  const ctx = usePorDentroCtx(state);

  const encontradas = useMemo(() => buscarHerramientas(texto), [texto]);
  const buscando = texto.trim().length > 0;
  const dentro = useMemo(() => buscarPorDentro(texto, POR_DENTRO), [texto]);
  const lleno = fijadas.length >= MAX_FIJADAS;
  const porId = useMemo(() => new Map(HERRAMIENTAS.map((herramienta) => [herramienta.id, herramienta])), []);

  function onFijar(id) {
    const nombre = porId.get(id)?.label || "Herramienta";
    // La misma herramienta solo aparece una vez: al moverla, conserva foco.
    if (document.activeElement?.getAttribute("data-herr-pin") === id) focusPin.current = id;
    const estabaFijada = fijadas.includes(id);
    const { fijadas: siguientes, guardado } = guardarFijadasConEstado(alternarFijada(fijadas, id));
    setFijadas(siguientes);
    setPinStatus(`${nombre}: ${estabaFijada ? "soltada" : "fijada"}.${guardado ? "" : " No se pudo guardar en este aparato; el cambio es temporal."}`);
  }

  const fila = (herramienta) => (
    <Fila key={herramienta.id} herramienta={herramienta} fijada={fijadas.includes(herramienta.id)} lleno={lleno} onFijar={onFijar} />
  );

  return (
    <div className="s-stack s-mas s-herr" ref={rootRef}>
      <section className="s-card s-herr-buscar" aria-label="Buscar herramienta">
        <label className="s-field" htmlFor={buscarId}>
          <span>Buscar herramienta</span>
          <input
            id={buscarId}
            type="search"
            value={texto}
            onChange={(event) => setTexto(event.target.value)}
            placeholder="Simulador, categorías, respaldo…"
            autoComplete="off"
            enterKeyHint="search"
          />
        </label>
      </section>

      <p className="s-muted s-herr-pin-status" role="status" aria-label="Estado de herramientas fijadas">{pinStatus}</p>
      {buscando ? (
        <section className="s-card" aria-labelledby="s-herr-resultados">
          <header className="s-card-head"><h2 id="s-herr-resultados">Herramientas encontradas</h2></header>
          <p className="s-muted" role="status" aria-label="Resultados de búsqueda">{encontradas.length} {encontradas.length === 1 ? "herramienta" : "herramientas"} · {dentro.length} {dentro.length === 1 ? "función interna" : "funciones internas"}</p>
          {encontradas.length ? (
            <ul className="s-mas-list">{encontradas.map(fila)}</ul>
          ) : (
            <p className="s-muted">{dentro.length ? "Las funciones internas que coinciden aparecen abajo." : "Sin coincidencias. Prueba otra palabra o usa la lupa de arriba para buscar en todo el panel."}</p>
          )}
        </section>
      ) : (
        <>
          <section className="s-card" aria-labelledby="s-herr-fijadas">
            <header className="s-card-head"><h2 id="s-herr-fijadas">Fijadas</h2><span className="s-muted">{fijadas.length}/{MAX_FIJADAS}</span></header>
            {lleno && <p className="s-muted">Suelta una herramienta para fijar otra.</p>}
            {fijadas.length ? (
              <ul className="s-mas-list">{fijadas.map((id) => porId.get(id)).filter(Boolean).map(fila)}</ul>
            ) : (
              <p className="s-muted">Toca la estrella de una herramienta para tenerla aquí arriba. Se guarda en este aparato.</p>
            )}
          </section>

          {GRUPOS.map((grupo) => {
            const lista = HERRAMIENTAS.filter((herramienta) => herramienta.grupo === grupo.id && !fijadas.includes(herramienta.id));
            if (!lista.length) return null;
            const titleId = `s-herr-${grupo.id}`;
            return (
              <section className="s-card" aria-labelledby={titleId} key={grupo.id}>
                <header className="s-card-head"><h2 id={titleId}>{grupo.label}</h2></header>
                <p className="s-muted">{grupo.hint}.</p>
                <ul className="s-mas-list">{lista.map(fila)}</ul>
              </section>
            );
          })}
        </>
      )}

      {dentro.length > 0 && <section className="s-card s-herr-dentro" aria-labelledby="s-herr-por-dentro">
        <header className="s-card-head"><h2 id="s-herr-por-dentro">Por dentro</h2></header>
        <p className="s-muted">Lo que el panel hace solo, sin que lo veas. El estado es el de este aparato.</p>
        <ul className="s-herr-dentro-list">
          {dentro.map((entrada) => {
            const estado = estadoDe(entrada, ctx);
            return (
              <li key={entrada.id} className="s-herr-dentro-item">
                <div className="s-herr-dentro-head">
                  <strong>{entrada.label}</strong>
                  {estado ? <span className={`s-pill is-${estado.nivel === "warn" ? "warn" : estado.nivel === "ok" ? "good" : "info"}`}>{estado.texto}</span> : null}
                </div>
                <p className="s-muted">{entrada.hace}</p>
                {entrada.donde ? <a className="s-link" href={hrefOf(entrada.donde)}>{entrada.dondeLabel} →</a> : null}
              </li>
            );
          })}
        </ul>
      </section>}
    </div>
  );
}
