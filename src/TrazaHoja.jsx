/**
 * La hoja de «¿de dónde sale?» de Para gastar (src/trazabilidad.js).
 *
 * Se abre al tocar una cifra y vive dentro de la tarjeta para heredar sus
 * colores en los cuatro diseños; `showModal()` la pone por encima de todo,
 * atrapa el foco y la cierra con Esc. Al cerrar, el foco vuelve a la cifra.
 * Aquí no se suma nada: lo que se ve es lo que devolvió trazar().
 */
import { Component, useCallback, useEffect, useId, useRef, useState } from "react";
import { fechaCorta } from "./format.js";
import { anotarError } from "./registroErrores.js";
import { useArrastreHoja } from "./simple/useArrastreHoja.js";

/** Un importe, o lo que pasa con él si no se puede leer. */
const importe = (conSigno, value) => (value == null || !Number.isFinite(value) ? "Dato ilegible" : conSigno(value));
/** Avisos y nombres también pueden contener importes ya formateados.
 * El mismo ojo oculta esos importes sin perder fechas ni motivos. */
export const textoSinImportes = (value, oculto) => oculto && typeof value === "string"
  ? value.replace(/[+−-]?\u2060?\$\s*\d+(?:[.,]\d+)*/g, "••••") : value;
const fecha = (value) => {
  try { return value ? fechaCorta(value) : null; } catch { return null; }
};

/**
 * Si algo falla al pintar la hoja, se cierra ella sola y la tarjeta sigue
 * igual: un error aquí nunca deja la pantalla en blanco.
 */
class BordeHoja extends Component {
  constructor(props) {
    super(props);
    this.state = { error: false };
  }

  static getDerivedStateFromError() {
    return { error: true };
  }

  componentDidCatch(error) {
    try { anotarError(error, "trazabilidad"); } catch { /* sin registro, igual se cierra */ }
    this.props.onClose();
  }

  render() {
    return this.state.error ? null : this.props.children;
  }
}

export default function TrazaHoja(props) {
  return <BordeHoja onClose={props.onClose}><Hoja {...props} /></BordeHoja>;
}

/** Lo que tarda en salir la hoja; si la animación no avisa, se cierra igual. */
const SALIDA_MAX_MS = 400;
const esSalida = nombre => nombre === "disp-traza-baja" || nombre === "disp-traza-encoge";

function Hoja({ traza, val, conSigno, onClose, oculto = false, origenRef = null }) {
  const ref = useRef(null);
  const tituloId = useId();
  const estadoId = useId();
  // Al cerrar con la X, Esc, el fondo o el dedo, la hoja sale (baja en el
  // teléfono, se encoge en pantalla grande) como Gasto rápido, y después se
  // desmonta. Con «reducir movimiento» se cierra al instante.
  const [saliendo, setSaliendo] = useState(false);
  const cerrado = useRef(false);
  const relojSalida = useRef(null);
  const oportunidadSalida = useRef(false);
  const alCerrar = useRef(onClose);
  useEffect(() => { alCerrar.current = onClose; });
  const terminar = useCallback(() => {
    if (cerrado.current) return;
    cerrado.current = true;
    alCerrar.current();
  }, []);
  const salir = () => {
    if (saliendo || cerrado.current) return;
    const quieto = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (quieto || typeof ref.current?.getAnimations !== "function") terminar();
    else setSaliendo(true);
  };
  // El navegador puede tardar en pintar el primer cuadro; el CSS dura 170ms
  // pero el reloj de JS no espera ese cuadro. Da una sola oportunidad real
  // a la animación de salida (no a la entrada, el fondo ni otro componente).
  const darOportunidad = useCallback(() => {
    if (oportunidadSalida.current || cerrado.current) return false;
    oportunidadSalida.current = true;
    clearTimeout(relojSalida.current);
    relojSalida.current = setTimeout(terminar, SALIDA_MAX_MS);
    return true;
  }, [terminar]);
  useEffect(() => {
    if (!saliendo) return undefined;
    // If animationstart already arrived before the effect, its own timer is
    // authoritative. Without a rendered exit, 400ms remains the safety limit.
    if (!oportunidadSalida.current) {
      relojSalida.current = setTimeout(() => {
        const salidaReal = ref.current?.getAnimations?.().some(a =>
          esSalida(a.animationName) && (a.pending || a.playState === "running" || a.playState === "finished"));
        if (!salidaReal || !darOportunidad()) terminar();
      }, SALIDA_MAX_MS);
    }
    return () => {
      clearTimeout(relojSalida.current);
      relojSalida.current = null;
    };
    // terminar y darOportunidad leen refs; solo importa cuándo empieza la salida.
  }, [saliendo, terminar, darOportunidad]);
  // En el teléfono, la hoja se baja con el dedo desde su cabecera, como Gasto rápido.
  useArrastreHoja(ref, salir, !saliendo);
  useEffect(() => {
    const node = ref.current;
    const volver = origenRef?.current || document.activeElement;
    // Un navegador sin showModal (o que lo rechaza) la abre igual, sin fondo.
    try {
      if (!node.open && typeof node.showModal === "function") node.showModal();
    } catch { /* cae al open de abajo */ }
    if (!node.open) node.setAttribute("open", "");
    return () => {
      try { if (node.open) node.close?.(); } catch { node.removeAttribute("open"); }
      if (volver?.isConnected) volver.focus?.({ preventScroll: true });
    };
  }, [origenRef]);
  const sinDatos = traza.sinDatos === true;
  const totalTexto = sinDatos ? "Sin datos" : importe(conSigno, traza.total);
  const ok = !sinDatos && traza.cuadra && traza.partesCompletas !== false;
  const registroProvisional = !ok && traza.cuadraRegistro === true && Boolean(traza.provisional?.length);
  const titulo = `${textoSinImportes(traza.titulo, oculto)}${fecha(traza.hasta) ? ` · hasta el ${fecha(traza.hasta)}` : ""}`;
  return (
    <dialog
      ref={ref}
      className={`disp-traza${saliendo ? " is-saliendo" : ""}`}
      aria-labelledby={tituloId}
      aria-describedby={estadoId}
      data-traza={traza.periodo}
      inert={saliendo ? "" : undefined}
      onCancel={(event) => { event.preventDefault(); salir(); }}
      // Tocar fuera de la hoja (el fondo) también la cierra.
      onClick={(event) => { if (event.target === event.currentTarget) salir(); }}
      onAnimationStart={(event) => {
        if (saliendo && event.target === event.currentTarget && event.nativeEvent.isTrusted
            && !event.nativeEvent.pseudoElement && esSalida(event.animationName)) darOportunidad();
      }}
      onAnimationEnd={(event) => {
        // El fin de la entrada o del fondo puede llegar tarde. Solo la
        // animación de salida de la propia hoja completa su cierre.
        if (saliendo && event.target === event.currentTarget && !event.nativeEvent.pseudoElement
            && esSalida(event.animationName)) terminar();
      }}
    >
      <div className="disp-traza-cuerpo">
        <header className="disp-traza-head s-card-head">
          <div>
            <h2 id={tituloId}>{titulo}</h2>
            <p className="disp-traza-total" data-traza-total="" style={{ "--n": totalTexto.length }}>{totalTexto}</p>
          </div>
          <button type="button" className="disp-traza-cerrar" onClick={salir} aria-label="Cerrar de dónde sale">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </header>
        <p id={estadoId} className={sinDatos || registroProvisional ? "disp-nota" : `disp-traza-cuadra${ok ? "" : " is-falla"}`} data-traza-cuadra={ok ? "si" : "no"} data-traza-registro={registroProvisional ? "provisional" : undefined} role={ok ? undefined : "status"}>
          {sinDatos ? "Faltan datos para confirmar esta cifra. No se muestra un saldo de cero." : ok
            ? "✓ Cuadra al centavo"
            : registroProvisional ? "La suma del registro coincide, pero faltan datos por confirmar."
              : traza.ilegible
              ? "No cuadra: hay un dato que no se puede leer, marcado arriba. Revísalo antes de fiarte de la cifra."
              : "No cuadra: la diferencia está marcada arriba. Revisa ese dato antes de gastar."}
        </p>
        {traza.provisional?.length ? (
          <div className="disp-traza-provisional" data-traza-provisional="" role="note">
            <p>{sinDatos ? "Datos pendientes:" : registroProvisional ? "Saldo registrado provisional:" : ok ? "Cuadra con lo que hay, pero la cifra es provisional:" : "Además, la cifra es provisional:"}</p>
            <ul>{traza.provisional.map((motivo) => <li key={motivo}>{textoSinImportes(motivo, oculto)}</li>)}</ul>
          </div>
        ) : null}
        {sinDatos ? null : traza.pasos ? <Pasos pasos={traza.pasos} val={val} conSigno={conSigno} alIr={onClose} oculto={oculto} /> : <Filas filas={traza.filas || []} val={val} conSigno={conSigno} alIr={onClose} oculto={oculto} />}
        {traza.manana != null && ok ? (
          <p className="disp-nota disp-traza-manana" data-traza-manana="">{`Mañana, si hoy no gastas más y nada cambia: ${val(traza.manana)} para el día.`}</p>
        ) : null}
        {sinDatos ? null : <p className="disp-nota">Las flechas abren la cuenta, deuda, gasto fijo o movimiento de donde sale cada parte.</p>}
      </div>
    </dialog>
  );
}

function Filas({ filas, val, conSigno, alIr, oculto }) {
  return (
    <ul className="disp-traza-filas">
      {filas.map((row) => (
        <li key={row.clave} className={(row.diferencia && !row.hijos.length) || row.monto == null ? "is-falla" : undefined}>
          {row.hijos.length ? (
            <details>
              <summary><Renglon row={row} conSigno={conSigno} abre oculto={oculto} /></summary>
              <Partes hijos={row.hijos} conSigno={conSigno} alIr={alIr} oculto={oculto} />
            </details>
          ) : <Renglon row={row} conSigno={conSigno} oculto={oculto} />}
          {row.bajo ? <p className="disp-nota">{`Contando todo lo que vence, tu saldo llegará a ${val(row.bajo.saldo)} el ${fecha(row.bajo.fecha)}, su punto más bajo. Para que entonces no quede bajo tus ${val(row.bajo.protegido)} protegidos, ${row.monto == null ? "se guarda una parte" : `se guardan ${val(-row.monto)}`} desde hoy.`}</p> : null}
        </li>
      ))}
    </ul>
  );
}

function Renglon({ row, conSigno, abre = false, oculto }) {
  return (
    <span className="disp-traza-renglon">
      <span className="disp-traza-nombre">
        <span>{textoSinImportes(row.label, oculto)}{abre ? <span className="disp-traza-cuantas"> · {row.hijos.length}</span> : null}</span>
        <small>{textoSinImportes(row.origenLabel, oculto)}</small>
      </span>
      <span className="disp-traza-monto">{importe(conSigno, row.monto)}</span>
    </span>
  );
}

const PARTES_POR_PAGINA = 100;

function Partes({ hijos, conSigno, alIr, oculto }) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(hijos.length / PARTES_POR_PAGINA));
  const current = Math.min(page, pages - 1);
  const start = current * PARTES_POR_PAGINA;
  const end = Math.min(start + PARTES_POR_PAGINA, hijos.length);
  return (
    <>
      {pages > 1 ? (
        <div className="disp-traza-paging" role="group" aria-label="Paginación de partes">
          <p role="status">{start + 1}–{end} de {hijos.length} partes. El total incluye todas.</p>
          <div className="disp-traza-page-controls">
            <button type="button" className="ghost" aria-label="Página anterior" disabled={current === 0} onClick={() => setPage(current - 1)}>‹</button>
            <select aria-label="Página de partes" value={current} onChange={event => setPage(Number(event.target.value))}>
              {Array.from({ length: pages }, (_, i) => <option key={i} value={i}>{i + 1} / {pages}</option>)}
            </select>
            <button type="button" className="ghost" aria-label="Página siguiente" disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>›</button>
          </div>
        </div>
      ) : null}
      <ul className="disp-traza-partes">
      {hijos.slice(start, end).map((hijo, index) => {
        const texto = (
          <>
            <span className="disp-traza-nombre">
              <span>{textoSinImportes(hijo.label, oculto)}</span>
              <small>{[
                hijo.fecha && hijo.fechaOrigen ? `Se reserva el ${fecha(hijo.fecha)}` : fecha(hijo.fecha),
                textoSinImportes(hijo.nota, oculto),
                hijo.fechaOrigen ? `${hijo.fechaOrigenLabel} ${fecha(hijo.fechaOrigen)}` : null,
                hijo.escrito ? "Escrito por ti" : null,
                hijo.diferencia ? "Sin explicar" : null,
              ].filter(Boolean).join(" · ")}</small>
            </span>
            <span className="disp-traza-monto">{importe(conSigno, hijo.monto)}</span>
            {hijo.href ? <span className="disp-traza-flecha" aria-hidden="true">→</span> : null}
          </>
        );
        return (
          <li key={`${hijo.label}-${hijo.fecha || ""}-${start + index}`} className={hijo.diferencia || hijo.monto == null ? "is-falla" : undefined}>
            {hijo.href ? <a className="disp-traza-parte" href={hijo.href} onClick={alIr}>{texto}</a> : <span className="disp-traza-parte">{texto}</span>}
          </li>
        );
      })}
      </ul>
    </>
  );
}

function Pasos({ pasos, val, conSigno, alIr, oculto }) {
  return (
    <ol className="disp-traza-filas disp-traza-pasos">
      {pasos.map((paso) => (
        <li key={paso.label} className={paso.ilegible ? "is-falla" : undefined}>
          {paso.hijos?.length ? (
            <details>
              <summary><Renglon row={{ ...paso, origenLabel: paso.nota || "Anotado hoy en Movimientos", hijos: paso.hijos }} conSigno={conSigno} abre oculto={oculto} /></summary>
              <Partes hijos={paso.hijos} conSigno={conSigno} alIr={alIr} oculto={oculto} />
            </details>
          ) : <Renglon row={{ ...paso, origenLabel: paso.nota || "", hijos: [] }} conSigno={(value) => (value < 0 ? conSigno(value) : val(value))} oculto={oculto} />}
        </li>
      ))}
    </ol>
  );
}
