import { useCallback, useEffect, useState } from "react";
import { clienteSupabase, usuarioActualId } from "../sync/cloud.js";
import { fallosPendientes, juntarFallos, leerFallosNube } from "../registroErrores.js";
import { cuandoFallo, ORIGEN_FALLO, textoParaCopiar } from "./fallosRecientes.js";

/**
 * «Fallos de la app» en Más (nivel 5, monitoreo): lo que se rompió en tus
 * aparatos, para enterarte sin abrir Supabase. Junta lo que espera subir en
 * este aparato con lo que ya está en la nube (`panel_errors`, solo los tuyos).
 *
 * Los fallos ya llegan limpios (sin montos, correos ni claves). Si la nube no
 * se puede leer, se dice y se enseña lo de este aparato: nunca «sin fallos».
 */
export default function FallosRecientes() {
  const [estado, setEstado] = useState({ cargando: true, lista: [], errorNube: false, conSesion: false });
  const [copiado, setCopiado] = useState("");

  const cargar = useCallback(async () => {
    const locales = fallosPendientes();
    const conSesion = Boolean(usuarioActualId());
    setEstado((antes) => ({ ...antes, cargando: true, errorNube: false, conSesion }));
    let nube = [];
    let errorNube = false;
    if (conSesion) {
      try {
        const supabase = await clienteSupabase();
        if (supabase) nube = await leerFallosNube(supabase);
        else errorNube = true;
      } catch {
        errorNube = true;
      }
    }
    setEstado({ cargando: false, lista: juntarFallos(locales, nube), errorNube, conSesion });
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(textoParaCopiar(estado.lista));
      setCopiado("Copiado. Pégalo en el chat para revisarlo.");
    } catch {
      setCopiado("No se pudo copiar en este navegador.");
    }
  }

  const { cargando, lista, errorNube, conSesion } = estado;

  return (
    <section className="s-card s-fallos" aria-labelledby="s-fallos-title" aria-busy={cargando}>
      <header className="s-card-head">
        <h2 id="s-fallos-title">Fallos de la app</h2>
      </header>
      <p className="s-muted">Lo que se rompió en tus aparatos. Va sin montos ni datos tuyos.</p>
      {cargando ? <p className="s-muted" role="status">Buscando fallos…</p> : null}
      {!cargando && errorNube ? (
        <p className="s-error" role="alert">
          No se pudo leer la lista de la nube. Abajo va solo lo de este aparato.
        </p>
      ) : null}
      {!cargando && !conSesion ? (
        <p className="s-muted">Entra a tu cuenta para ver también los de tus otros aparatos.</p>
      ) : null}
      {!cargando && !lista.length ? (
        <p className="s-muted" data-fallos-vacio="">
          {errorNube ? "Este aparato no tiene fallos anotados." : "Sin fallos anotados en los últimos 90 días."}
        </p>
      ) : null}
      {!cargando && lista.length ? (
        <ul className="s-fallos-lista">
          {lista.map((fallo) => (
            <li key={fallo.firma} className="s-fallo">
              <strong className="s-fallo-mensaje">{fallo.mensaje}</strong>
              <span className="s-muted s-fallo-meta">
                {ORIGEN_FALLO[fallo.origen] || fallo.origen}
                {fallo.ruta ? ` · ${fallo.ruta}` : ""}
                {` · ${fallo.veces} ${fallo.veces === 1 ? "vez" : "veces"}`}
                {fallo.aparatos.length ? ` · ${fallo.aparatos.join(" y ")}` : ""}
              </span>
              <span className="s-muted s-fallo-meta">
                Última: {cuandoFallo(fallo.ultima)}
                {fallo.pendiente ? " · todavía no sube a la nube" : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {!cargando ? (
        <div className="s-actions-inline">
          <button className="s-ghost" type="button" onClick={cargar}>Volver a buscar</button>
          {lista.length ? <button className="s-ghost" type="button" onClick={copiar}>Copiar la lista</button> : null}
        </div>
      ) : null}
      {copiado ? <p className="s-muted" role="status">{copiado}</p> : null}
    </section>
  );
}
