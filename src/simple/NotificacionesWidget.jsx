import { useEffect, useState } from "react";
import { clienteSupabase, getConfig, usuarioActualId } from "../sync/cloud.js";
import {
  REGLAS,
  activarNotificaciones,
  clavePublicaGuardada,
  desactivarNotificaciones,
  enviarPrueba,
  estadoPush,
  generarLlavesVapid,
  generarTokenWidget,
  guardarClavePublica,
  guardarReglas,
  hayTokenWidget,
  leerReglas,
  revocarTokenWidget,
  suscripcionActual,
} from "../pushClient.js";

/**
 * «Notificaciones y widget» en Más: activar la notificación inteligente
 * (Web Push) y generar el token del widget de Scriptable.
 *
 * Los estados se dicen como son: en iPhone hay que agregar el panel a la
 * pantalla de inicio y abrirlo desde el icono antes de poder pedir el
 * permiso; sin clave pública VAPID no se pide nada y se dice qué falta.
 * Guía completa en docs/notificaciones-ritmo.md.
 */
export default function NotificacionesWidget() {
  // La tarjeta se ve desde el primer render: el estado inicial se calcula
  // en síncrono y refrescar() solo lo completa (suscripción y sesión). Antes
  // nacía en null y no aparecía hasta que terminaba el refresco asíncrono:
  // si Supabase tardaba o fallaba, «Notificaciones y widget» no existía en
  // Más y el token no se encontraba.
  const [estado, setEstado] = useState(() => {
    try {
      return { ...estadoPush(), suscrito: false, conSesion: Boolean(usuarioActualId()) };
    } catch {
      return { soportado: false, instalado: false, esIOS: false, permiso: "sin-soporte", suscrito: false, conSesion: false };
    }
  });
  const [clave, setClave] = useState(() => clavePublicaGuardada());
  const [reglas, setReglas] = useState(null);
  const [tokenActivo, setTokenActivo] = useState(false);
  const [bloqueConfig, setBloqueConfig] = useState("");
  // La privada VAPID recién generada vive solo en este estado, el tiempo de
  // copiarla a Supabase: no se guarda en el aparato ni se vuelve a enseñar.
  const [privadaNueva, setPrivadaNueva] = useState("");
  const [confirmarLlaves, setConfirmarLlaves] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");

  async function refrescar() {
    const push = estadoPush();
    const suscripcion = push.soportado ? await suscripcionActual().catch(() => null) : null;
    const supabase = await clienteSupabase().catch(() => null);
    const ownerId = usuarioActualId();
    setEstado({ ...push, suscrito: Boolean(suscripcion), conSesion: Boolean(ownerId) });
    if (supabase && suscripcion) {
      setReglas(await leerReglas(supabase).catch(() => null));
    }
    if (supabase && ownerId) {
      setTokenActivo(await hayTokenWidget(supabase, ownerId).catch(() => false));
    }
  }

  useEffect(() => {
    refrescar().catch(() => {});
    // Solo al montar: el estado cambia por acciones de esta misma tarjeta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function run(fn, okMensaje) {
    setBusy(true);
    setError("");
    setMensaje("");
    try {
      const resultado = await fn();
      if (resultado && resultado.ok === false) {
        setError(textoMotivo(resultado.motivo));
      } else if (okMensaje) {
        setMensaje(okMensaje);
      }
      await refrescar();
      return resultado;
    } catch (failure) {
      setError(failure?.message || "No se pudo.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  function textoMotivo(motivo) {
    const textos = {
      "sin-sesion": "Entra a tu cuenta primero (tarjeta de sincronización, arriba).",
      "sin-clave": "Falta la clave pública VAPID: genera las llaves en esta tarjeta o pégala arriba.",
      denied: "iOS bloqueó las notificaciones para el panel. Se cambia en Ajustes del iPhone → Notificaciones → Panel.",
      default: "No se aceptó el permiso. Toca Activar otra vez cuando quieras.",
      "funcion-no-disponible": "La función de envío aún no está desplegada en Supabase (paso 2 de la guía).",
    };
    return textos[motivo] || motivo || "No se pudo.";
  }

  async function activar() {
    const supabase = await clienteSupabase();
    guardarClavePublica(clave);
    return run(
      () => activarNotificaciones(supabase, usuarioActualId(), clave.trim()),
      "Notificaciones activadas en este aparato.",
    );
  }

  async function generarLlaves() {
    // Con una clave pública ya puesta, otro par invalida las suscripciones
    // anteriores: se pide confirmación antes de generar.
    if (clave.trim() && !confirmarLlaves) {
      setConfirmarLlaves(true);
      setError("");
      setMensaje("");
      return;
    }
    setConfirmarLlaves(false);
    const resultado = await run(() => generarLlavesVapid());
    if (resultado?.publica) {
      setClave(resultado.publica);
      guardarClavePublica(resultado.publica);
      setPrivadaNueva(resultado.privada);
      setMensaje(
        "Llaves generadas en este navegador. La pública ya quedó puesta arriba; copia la privada ahora y pégala solo como secreto en Supabase.",
      );
    }
  }

  async function copiarPrivada() {
    try {
      await navigator.clipboard.writeText(privadaNueva);
      setMensaje("Clave privada copiada. Pégala en Supabase → Edge Functions → Secrets como VAPID_PRIVATE_KEY.");
    } catch {
      setError("No se pudo copiar sola: mantén presionado el texto de la clave y cópialo a mano.");
    }
  }

  async function generarToken() {
    const supabase = await clienteSupabase();
    const resultado = await run(() => generarTokenWidget(supabase, usuarioActualId()));
    if (resultado?.ok) {
      const config = getConfig();
      setBloqueConfig(
        [
          `const SUPABASE_URL = "${config?.url || "https://TU-PROYECTO.supabase.co"}";`,
          `const SUPABASE_ANON_KEY = "${config?.key || "TU-CLAVE-PUBLICA"}";`,
          `const TOKEN_WIDGET = "${resultado.token}";`,
        ].join("\n"),
      );
      setMensaje("Token generado. Cópialo ahora: no se vuelve a enseñar.");
    }
  }

  const faltaInstalar = estado.esIOS && !estado.instalado;

  return (
    <section className="s-card" aria-labelledby="s-notif-title">
      <header className="s-card-head">
        <h2 id="s-notif-title">Notificaciones y widget</h2>
      </header>
      <p className="s-muted">
        Avisos de tu ritmo con el panel cerrado (80% y 100% de tu día, resumen de mañana) y tu
        presupuesto de hoy en la pantalla de inicio con Scriptable.
      </p>

      {!estado.soportado ? (
        <p className="s-muted">
          Este navegador no soporta notificaciones push. En el iPhone funciona con iOS 16.4 o
          más nuevo, abriendo el panel desde su icono en la pantalla de inicio.
        </p>
      ) : faltaInstalar ? (
        <p className="s-muted">
          Primero agrega el panel a tu pantalla de inicio: en Safari toca Compartir →{" "}
          <strong>Agregar a pantalla de inicio</strong>, y abre el panel desde el icono nuevo.
          Sin ese paso iOS no entrega notificaciones.
        </p>
      ) : !estado.conSesion ? (
        <p className="s-muted">Entra a tu cuenta (tarjeta de sincronización, arriba) para activarlas.</p>
      ) : estado.suscrito ? (
        <div className="s-stack">
          <p className="s-muted">Notificaciones activadas en este aparato.</p>
          {reglas ? (
            <fieldset className="s-notif-reglas">
              <legend>Qué avisos quieres</legend>
              {REGLAS.map((regla) => (
                <label key={regla.id} className="s-notif-regla">
                  <input
                    type="checkbox"
                    checked={Boolean(reglas[regla.id])}
                    disabled={busy}
                    onChange={async (event) => {
                      const nuevas = { ...reglas, [regla.id]: event.target.checked };
                      setReglas(nuevas);
                      const supabase = await clienteSupabase();
                      await guardarReglas(supabase, nuevas).catch(() => {});
                    }}
                  />
                  <span>{regla.label}</span>
                </label>
              ))}
            </fieldset>
          ) : null}
          <div className="s-actions-inline">
            <button
              className="s-ghost"
              type="button"
              disabled={busy}
              onClick={async () => {
                const supabase = await clienteSupabase();
                await run(() => enviarPrueba(supabase, usuarioActualId()), "Prueba enviada. Debe llegar en segundos.");
              }}
            >
              Enviar prueba
            </button>
            <button
              className="s-ghost"
              type="button"
              disabled={busy}
              onClick={async () => {
                const supabase = await clienteSupabase();
                await run(() => desactivarNotificaciones(supabase), "Notificaciones desactivadas en este aparato.");
              }}
            >
              Desactivar
            </button>
          </div>
        </div>
      ) : (
        <div className="s-stack">
          <label className="s-field">
            <span>Clave pública VAPID</span>
            <input
              value={clave}
              onChange={(event) => setClave(event.target.value)}
              placeholder="Genera las llaves abajo o pégala aquí"
              autoComplete="off"
            />
          </label>
          <button className="s-primary" type="button" disabled={busy || !clave.trim()} onClick={activar}>
            Activar notificaciones
          </button>
          {estado.permiso === "denied" ? (
            <p className="s-muted">
              iOS tiene las notificaciones del panel bloqueadas: Ajustes del iPhone →
              Notificaciones → Panel → Permitir.
            </p>
          ) : null}
        </div>
      )}

      <div className="s-notif-widget">
        <h3>Llaves VAPID</h3>
        <p className="s-muted">
          El par de llaves que firma tus notificaciones, generado en este navegador sin
          terminal. La pública se pone sola en el campo de arriba; la privada se enseña una
          sola vez y va solo como secreto en Supabase, nunca en chats ni en el repo.
        </p>
        {privadaNueva ? (
          <>
            <label className="s-field">
              <span>Clave privada VAPID (cópiala ahora, no se vuelve a enseñar)</span>
              <textarea
                readOnly
                rows={2}
                value={privadaNueva}
                onFocus={(event) => event.target.select()}
              />
            </label>
            <div className="s-actions-inline">
              <button className="s-ghost" type="button" disabled={busy} onClick={copiarPrivada}>
                Copiar clave privada
              </button>
              <button
                className="s-ghost"
                type="button"
                disabled={busy}
                onClick={() => setPrivadaNueva("")}
              >
                Ya la guardé, ocultarla
              </button>
            </div>
          </>
        ) : null}
        {confirmarLlaves ? (
          <>
            <p className="s-muted">
              Ya hay una clave pública puesta. Generar otro par invalida las suscripciones
              anteriores: cada aparato tendrá que activar las notificaciones de nuevo con la
              clave nueva, y los secretos de Supabase deben ser los del par nuevo.
            </p>
            <div className="s-actions-inline">
              <button className="s-ghost" type="button" disabled={busy} onClick={generarLlaves}>
                Sí, generar otro par
              </button>
              <button
                className="s-ghost"
                type="button"
                disabled={busy}
                onClick={() => setConfirmarLlaves(false)}
              >
                Cancelar
              </button>
            </div>
          </>
        ) : (
          <div className="s-actions-inline">
            <button className="s-ghost" type="button" disabled={busy} onClick={generarLlaves}>
              {clave.trim() ? "Generar llaves nuevas" : "Generar llaves"}
            </button>
          </div>
        )}
      </div>

      <div className="s-notif-widget">
        <h3>Widget en tu pantalla de inicio</h3>
        <p className="s-muted">
          Con la app gratuita Scriptable y un token que solo puede leer tu ritmo de hoy.
          {tokenActivo ? " Ya hay un token activo; generar otro revoca el anterior." : ""}
        </p>
        {bloqueConfig ? (
          <label className="s-field">
            <span>Bloque de configuración para Scriptable (cópialo ahora)</span>
            <textarea readOnly rows={4} value={bloqueConfig} onFocus={(event) => event.target.select()} />
          </label>
        ) : null}
        <div className="s-actions-inline">
          <button className="s-ghost" type="button" disabled={busy || !estado.conSesion} onClick={generarToken}>
            {tokenActivo ? "Generar token nuevo" : "Generar token del widget"}
          </button>
          {tokenActivo ? (
            <button
              className="s-ghost"
              type="button"
              disabled={busy}
              onClick={async () => {
                const supabase = await clienteSupabase();
                setBloqueConfig("");
                await run(() => revocarTokenWidget(supabase, usuarioActualId()), "Token revocado. El widget dejará de actualizarse.");
              }}
            >
              Revocar token
            </button>
          ) : null}
        </div>
      </div>

      {mensaje ? <p className="s-muted" role="status">{mensaje}</p> : null}
      {error ? <p className="s-error" role="alert">{error}</p> : null}
    </section>
  );
}
