import { PressableSurface } from "./PressableCard.jsx";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import useSyncStatus from "../sync/useSyncStatus.js";
import { isClientStore } from "../api.js";
import { readLastDownload } from "../backupHistory.js";
import { BACKUP_DOWNLOAD_EVENT } from "../downloadBackup.js";
import { tieneDatosPorDentro, leerCopiasPorDentro, leerPushPorDentro } from "../herramientas/porDentroContext.js";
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

function usePorDentroCtx(state) {
  const sync = useSyncStatus();
  const scope = isClientStore ? `${sync.email || ""}|${sync.state === "signed-out" ? "fuera" : "dentro"}` : "local";
  const [status, setStatus] = useState(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let vivo = true;
    let generacion = 0;
    const refresh = () => {
      if (document.visibilityState === "hidden") return;
      const id = ++generacion;
      setNow(new Date());
      const snapshot = { scope, hasData: tieneDatosPorDentro(state, { client: isClientStore }), lastDownload: readLastDownload() };
      // Invalida la evidencia previa al cambiar de cuenta: nunca muestra
      // copias o suscripciones de la sesión que terminó.
      setStatus((anterior) => ({ ...snapshot, copias: anterior?.scope === scope ? anterior.copias : null, push: anterior?.scope === scope ? anterior.push : null }));
      Promise.all([leerCopiasPorDentro(), leerPushPorDentro()]).then(([copias, push]) => {
        if (vivo && generacion === id) setStatus({ ...snapshot, copias, push });
      }, () => {
        if (vivo && generacion === id) setStatus({ ...snapshot, copias: { copies: [], incomplete: true }, push: null });
      });
    };
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener(BACKUP_DOWNLOAD_EVENT, refresh);
    document.addEventListener("visibilitychange", refresh);
    // La antigüedad cambia con el reloj aun sin cambiar el modelo. No
    // volvemos a leer el almacenamiento de copias cada minuto.
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "hidden") setNow(new Date());
    }, 60_000);
    return () => {
      vivo = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", refresh);
      window.removeEventListener(BACKUP_DOWNLOAD_EVENT, refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [scope, state]);
  const actual = status?.scope === scope ? status : null;
  return { sync: isClientStore ? sync : null, copias: actual?.copias ?? null, lastDownload: actual?.lastDownload ?? null, push: actual?.push ?? null, now, hasData: actual?.hasData ?? null, today: state?.today, journal: state?.journal };
}

function Fila({ herramienta, fijada, lleno, onFijar }) {
  const bloqueada = !fijada && lleno;
  return (
    <PressableSurface as="li" className="s-herr-fila" action={()=>{window.location.hash=hrefOf(herramienta.path)}}>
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
    </PressableSurface>
  );
}

function ListaInterna({ funciones }) {
  return (
    <ul className="s-herr-dentro-list">
      {funciones.map(({ entrada, estado }) => (
        <li key={entrada.id} className="s-herr-dentro-item">
          <div className="s-herr-dentro-head">
            <strong>{entrada.label}</strong>
            {estado ? <span className={`s-pill is-${estado.nivel === "warn" ? "warn" : estado.nivel === "ok" ? "good" : "info"}`}>{estado.texto}</span> : null}
          </div>
          <p className="s-muted">{entrada.hace}</p>
          {entrada.donde ? <a className="s-link" href={hrefOf(entrada.donde)}>{entrada.dondeLabel} →</a> : null}
        </li>
      ))}
    </ul>
  );
}

export default function Herramientas({ state }) {
  const buscarId = useId();
  const [texto, setTexto] = useState("");
  const [fijadas, setFijadas] = useState(() => leerFijadas());
  const [pinStatus, setPinStatus] = useState({ texto: "", temporal: false });
  const searchRef = useRef(null);
  const rootRef = useRef(null);
  const focusPin = useRef(null);
  useEffect(() => {
    function refresh(event) {
      if (event.key === FIJADAS_KEY || event.key === null) {
        setFijadas(leerFijadas());
        setPinStatus({ texto: "", temporal: false });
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
  const funciones = dentro.map((entrada) => ({ entrada, estado: estadoDe(entrada, ctx) }));
  const atencion = funciones.filter(({ estado }) => estado?.nivel === "warn");
  const resto = funciones.filter(({ estado }) => estado?.nivel !== "warn");
  const confirmadas = resto.filter(({ estado }) => estado?.nivel === "ok").length;
  const porId = useMemo(() => new Map(HERRAMIENTAS.map((herramienta) => [herramienta.id, herramienta])), []);

  function onFijar(id) {
    const nombre = porId.get(id)?.label || "Herramienta";
    // La misma herramienta solo aparece una vez: al moverla, conserva foco.
    if (document.activeElement?.getAttribute("data-herr-pin") === id) focusPin.current = id;
    const estabaFijada = fijadas.includes(id);
    const { fijadas: siguientes, guardado } = guardarFijadasConEstado(alternarFijada(fijadas, id));
    setFijadas(siguientes);
    setPinStatus({ texto: `${nombre}: ${estabaFijada ? "soltada" : "fijada"}.${guardado ? "" : " No se pudo guardar en este aparato; el cambio es temporal."}`, temporal: !guardado });
  }

  const fila = (herramienta) => (
    <Fila key={herramienta.id} herramienta={herramienta} fijada={fijadas.includes(herramienta.id)} lleno={lleno} onFijar={onFijar} />
  );

  return (
    <div className="s-stack s-mas s-herr" ref={rootRef}>
      <section className="s-card s-herr-buscar" aria-label="Buscar herramienta">
        <div className="s-field">
          <label htmlFor={buscarId}>Buscar herramienta</label>
          <div className={`s-herr-search-box${texto ? " has-text" : ""}`} >
            <input
              id={buscarId}
              ref={searchRef}
              type="search"
              value={texto}
              onChange={(event) => setTexto(event.target.value)}
              placeholder="Simulador, categorías, respaldo…"
              autoComplete="off"
              enterKeyHint="search"
            />
            {texto && <button type="button" className="s-herr-clear" aria-label="Limpiar búsqueda" onClick={() => {
              setTexto("");
              searchRef.current?.focus();
            }}>×</button>}
          </div>
        </div>
      </section>

      <p className={`s-muted s-herr-pin-status${pinStatus.temporal ? " is-temporary" : ""}`} role="status" aria-label="Estado de herramientas fijadas">{pinStatus.texto}</p>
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
        {!buscando && (
          <p className="s-muted">{atencion.length} {atencion.length === 1 ? "requiere" : "requieren"} atención · {confirmadas} {confirmadas === 1 ? "confirmada" : "confirmadas"}</p>
        )}
        {(buscando || atencion.length > 0) && <ListaInterna funciones={buscando ? funciones : atencion}/>}
        {!buscando && resto.length > 0 && (
          <details className="s-herr-dentro-more">
            <summary>Ver otras {resto.length} funciones</summary>
            <ListaInterna funciones={resto}/>
          </details>
        )}
      </section>}
    </div>
  );
}
