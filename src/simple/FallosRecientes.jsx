import { useCallback, useEffect, useMemo, useState } from "react";
import BotonAccion from "../BotonAccion.jsx";
import { clienteSupabase, usuarioActualId } from "../sync/cloud.js";
import { estadoRegistro, fallosPendientes, juntarFallos, leerFallosNube, probarRegistro, versionActual } from "../registroErrores.js";
import { cuandoFallo, diagnosticar, textoParaCopiar, textoPrueba, textoRegistro } from "./fallosRecientes.js";

/**
 * «Fallos de la app» en Más (nivel 5, monitoreo): lo que se rompió en tus
 * aparatos, para enterarte sin abrir Supabase. Junta lo que espera subir en
 * este aparato con lo que ya está en la nube (`panel_errors`, solo los tuyos).
 *
 * Los fallos ya llegan limpios (sin montos, correos ni claves). Si la nube no
 * se puede leer, se dice y se enseña lo de este aparato: nunca «sin fallos».
 */
function Fallo({ fallo }) {
  return (
    <li className="s-fallo">
      <div className="s-fallo-cabeza">
        <strong className="s-fallo-mensaje">{fallo.titulo}</strong>
        <span className={`s-pill ${fallo.nivel.clase}`}>{fallo.nivel.texto}</span>
      </div>
      <span className="s-muted s-fallo-meta">
        {[
          fallo.lugar || fallo.ruta,
          `${fallo.veces} ${fallo.veces === 1 ? "vez" : "veces"}`,
          fallo.aparatos.join(" y "),
          `última: ${cuandoFallo(fallo.ultima)}`,
        ].filter(Boolean).join(" · ")}
      </span>
      <span className="s-fallo-hacer">{fallo.hacer}</span>
      <details className="s-fallo-tecnico">
        <summary>Detalle técnico</summary>
        <p className="s-muted s-fallo-meta">{fallo.detalle}{fallo.pendiente ? " · todavía no sube a la nube" : ""}</p>
      </details>
    </li>
  );
}

export default function FallosRecientes() {
  const [estado, setEstado] = useState({ cargando: true, lista: [], errorNube: false, conSesion: false, registro: { enEspera: 0, envio: null } });
  const [aviso, setAviso] = useState("");
  const [probando, setProbando] = useState(false);

  const cargar = useCallback(async () => {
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
    setEstado({ cargando: false, lista: juntarFallos(fallosPendientes(), nube), errorNube, conSesion, registro: estadoRegistro() });
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  const { cargando, lista, errorNube, conSesion, registro } = estado;
  const version = useMemo(versionActual, []);
  const { vigentes, anteriores } = useMemo(() => diagnosticar(lista, version), [lista, version]);
  const salud = textoRegistro(registro, conSesion);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(textoParaCopiar([...vigentes, ...anteriores], version));
      setAviso("Copiado. Pégalo en el chat para revisarlo.");
    } catch {
      setAviso("No se pudo copiar en este navegador.");
    }
  }

  async function probar() {
    setProbando(true);
    setAviso("");
    const supabase = usuarioActualId() ? await clienteSupabase().catch(() => null) : null;
    setAviso(textoPrueba(await probarRegistro(supabase)));
    setProbando(false);
  }

  return (
    <section className="s-card s-fallos" aria-labelledby="s-fallos-title" aria-busy={cargando}>
      <header className="s-card-head">
        <h2 id="s-fallos-title">Fallos de la app</h2>
      </header>
      <p className="s-muted">Errores, congelones, saltos y recargas en tus aparatos. Va sin montos ni datos tuyos.</p>
      {cargando && !lista.length ? <p className="s-muted" role="status">Buscando fallos…</p> : null}
      {!cargando && errorNube ? (
        <p className="s-error" role="alert">
          No se pudo leer la lista de la nube. Abajo va solo lo de este aparato.
        </p>
      ) : null}
      {!cargando && !conSesion ? (
        <p className="s-muted">Entra a tu cuenta para ver también los de tus otros aparatos.</p>
      ) : null}
      {!cargando && !vigentes.length ? (
        <p data-fallos-vacio="">
          {errorNube || !conSesion ? "Este aparato no tiene fallos anotados en la versión que usas." : "Sin fallos anotados en la versión que usas."}
        </p>
      ) : null}
      {vigentes.length ? (
        <ul className="s-fallos-lista">{vigentes.map((fallo) => <Fallo key={fallo.firma} fallo={fallo} />)}</ul>
      ) : null}
      {anteriores.length ? (
        <details className="s-fallos-anteriores">
          <summary>De versiones anteriores ({anteriores.length})</summary>
          <p className="s-muted">No han vuelto a salir en la versión que usas.</p>
          <ul className="s-fallos-lista">{anteriores.map((fallo) => <Fallo key={fallo.firma} fallo={fallo} />)}</ul>
        </details>
      ) : null}
      {!cargando ? <p className={salud.mal ? "s-error" : "s-muted s-fallo-meta"} data-fallos-registro="">{salud.texto}</p> : null}
      <div className="s-actions-inline">
        <button className="s-ghost" type="button" onClick={cargar} disabled={cargando}>Volver a buscar</button>
        <BotonAccion className="s-ghost" ocupado={probando} textoOcupado="Probando…" onClick={probar}>Probar el registro</BotonAccion>
        {lista.length ? <button className="s-ghost" type="button" onClick={copiar}>Copiar informe</button> : null}
      </div>
      {aviso ? <p className="s-muted" role="status">{aviso}</p> : null}
    </section>
  );
}
