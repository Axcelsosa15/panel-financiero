import { useEffect, useState } from "react";
import { api } from "../api.js";
import { normalizarHorarioCierre } from "../../supabase/functions/ritmo-push/horarioCierre.js";
import { clienteSupabase, getConfig, usuarioActualId } from "../sync/cloud.js";
import {
  REGLAS,
  activarNotificaciones,
  clavePublicaGuardada,
  desactivarNotificaciones,
  ejecutarYRefrescarEnSegundoPlano,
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
const DIAS_CIERRE = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const HORAS_CIERRE = Array.from({ length: 17 }, (_, i) => i + 7);

function textoHoraCierre(hora) {
  if (hora === 12) return "12 PM";
  return hora < 12 ? `${hora} AM` : `${hora - 12} PM`;
}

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
  const [reglasSinLeer, setReglasSinLeer] = useState(false);
  // Horario del aviso de cierre (settings.cierrePorDia): null = sin
  // preferencia guardada, se enseña el default de las 9 PM.
  const [cierre, setCierre] = useState(null);
  const [errorCierre, setErrorCierre] = useState("");
  // Junto a las casillas: al pie de la tarjeta no se vería.
  const [errorReglas, setErrorReglas] = useState("");
  const [tokenActivo, setTokenActivo] = useState(false);
  const [bloqueConfig, setBloqueConfig] = useState("");
  // La privada VAPID recién generada vive solo en este estado, el tiempo de
  // copiarla a Supabase: no se guarda en el aparato ni se vuelve a enseñar.
  const [privadaNueva, setPrivadaNueva] = useState("");
  const [confirmarLlaves, setConfirmarLlaves] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");
  // Aviso de la sección Llaves VAPID, junto a sus botones: el mensaje
  // general vive al pie de la tarjeta y ahí no se veía al generar.
  const [avisoLlaves, setAvisoLlaves] = useState(null);

  async function refrescar() {
    const push = estadoPush();
    const suscripcion = push.soportado ? await suscripcionActual().catch(() => null) : null;
    const supabase = await clienteSupabase().catch(() => null);
    const ownerId = usuarioActualId();
    setEstado({ ...push, suscrito: Boolean(suscripcion), conSesion: Boolean(ownerId) });
    if (supabase && suscripcion) {
      const leidas = await leerReglas(supabase).catch(() => null);
      setReglas(leidas);
      setReglasSinLeer(!leidas);
    }
    if (supabase && ownerId) {
      setTokenActivo(await hayTokenWidget(supabase, ownerId).catch(() => false));
    }
    const estadoPanel = await api.state().catch(() => null);
    setCierre(normalizarHorarioCierre(estadoPanel?.settings?.cierrePorDia));
  }

  useEffect(() => {
    refrescar().catch(() => {});
    // Solo al montar: el estado cambia por acciones de esta misma tarjeta.
  }, []);

  async function run(fn, okMensaje) {
    setBusy(true);
    setError("");
    setMensaje("");
    try {
      // El resultado se enseña en cuanto la acción termina; refrescar el
      // estado va en segundo plano. Esperarlo aquí colgaba la tarjeta
      // (generar llaves no enseñaba ni clave ni error) si Supabase tardaba.
      const resultado = await ejecutarYRefrescarEnSegundoPlano(fn, refrescar);
      if (resultado && resultado.ok === false) {
        setError(textoMotivo(resultado.motivo, resultado));
      } else if (okMensaje) {
        setMensaje(okMensaje);
      }
      return resultado;
    } catch (failure) {
      setError(failure?.message || "No se pudo.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  function textoMotivo(motivo, resultado = {}) {
    if (motivo === "faltan-secretos-vapid") {
      const faltan = resultado.faltan?.length ? resultado.faltan.join(", ") : "algún secreto VAPID";
      return `En Supabase → Edge Functions → Secrets falta: ${faltan}. Créalo y vuelve a enviar la prueba.`;
    }
    if (motivo === "vapid-invalido") {
      const detalles = {
        subject:
          "El secreto VAPID_SUBJECT no tiene forma válida: debe ser mailto: + tu correo, todo junto y sin espacios.",
        "clave-publica":
          "El secreto VAPID_PUBLIC_KEY está mal pegado (incompleto o con caracteres de más). Genera un par nuevo aquí y actualiza los dos secretos.",
        "clave-privada":
          "El secreto VAPID_PRIVATE_KEY está mal pegado (incompleto o con caracteres de más). Genera un par nuevo aquí y actualiza los dos secretos.",
        par: "Las llaves VAPID de Supabase no encajan como par. Genera un par nuevo aquí y actualiza los dos secretos con ese par.",
      };
      return detalles[resultado.detalle] || detalles.par;
    }
    if (motivo === "envio-rechazado") {
      return resultado.status === 401 || resultado.status === 403
        ? "El servicio de notificaciones rechazó la firma: el par de secretos de Supabase no es el de esta suscripción. Genera un par nuevo, actualiza los secretos y activa las notificaciones otra vez."
        : "Ningún aparato aceptó la prueba. Desactiva y vuelve a activar las notificaciones en este aparato.";
    }
    const textos = {
      "sin-sesion": "Entra a tu cuenta primero (tarjeta de sincronización, arriba).",
      "base-sin-respuesta": "Tu base en Supabase no respondió. Espera un minuto y vuelve a probar.",
      "sin-clave": "Falta la clave pública VAPID: genera las llaves en esta tarjeta o pégala arriba.",
      "sin-suscripcion":
        "Este aparato aún no está suscrito: activa las notificaciones primero y luego envía la prueba.",
      "no-autorizado": "La función no reconoció tu sesión. Entra a tu cuenta y vuelve a intentarlo.",
      denied: "iOS bloqueó las notificaciones para el panel. Se cambia en Ajustes del iPhone → Notificaciones → Panel.",
      default: "No se aceptó el permiso. Toca Activar otra vez cuando quieras.",
      "funcion-no-disponible":
        "La función de envío no respondió como se esperaba: puede no estar desplegada en Supabase o ser una versión vieja. Redespliega ritmo-push (paso 2 de la guía) y vuelve a probar.",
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

  async function cambiarRegla(id, encendida) {
    const antes = reglas;
    const nuevas = { ...reglas, [id]: encendida };
    setReglas(nuevas);
    setErrorReglas("");
    setBusy(true);
    try {
      const resultado = await guardarReglas(await clienteSupabase(), nuevas);
      if (resultado.ok) return;
      setReglas(antes);
      setErrorReglas(
        resultado.motivo === "aparato-sin-registro"
          ? "No se guardó: este aparato ya no está registrado para recibir avisos. Toca Desactivar y actívalos otra vez."
          : "No se guardó el cambio. Revisa tu conexión y vuelve a intentarlo.",
      );
    } catch {
      setReglas(antes);
      setErrorReglas("No se guardó el cambio. Revisa tu conexión y vuelve a intentarlo.");
    } finally {
      setBusy(false);
    }
  }

  async function cambiarCierre(dia, hora) {
    const antes = cierre;
    const nuevas = [...(cierre || DIAS_CIERRE.map(() => 21))];
    nuevas[dia] = hora;
    setCierre(nuevas);
    setErrorCierre("");
    setBusy(true);
    try {
      await api.patchSettings({ cierrePorDia: nuevas });
    } catch {
      setCierre(antes);
      setErrorCierre("No se guardó la hora de cierre. Revisa tu conexión y vuelve a intentarlo.");
    } finally {
      setBusy(false);
    }
  }

  async function restablecerCierre() {
    const antes = cierre;
    setCierre(null);
    setErrorCierre("");
    setBusy(true);
    try {
      await api.patchSettings({ cierrePorDia: null });
    } catch {
      setCierre(antes);
      setErrorCierre("No se pudo restablecer la hora de cierre. Revisa tu conexión y vuelve a intentarlo.");
    } finally {
      setBusy(false);
    }
  }

  async function generarLlaves() {
    // Con una clave pública ya puesta, otro par invalida las suscripciones
    // anteriores: se pide confirmación antes de generar.
    if (clave.trim() && !confirmarLlaves) {
      setConfirmarLlaves(true);
      setAvisoLlaves(null);
      return;
    }
    setConfirmarLlaves(false);
    setAvisoLlaves(null);
    setBusy(true);
    try {
      // Generar es local (WebCrypto): no se espera ningún refresco contra
      // Supabase para enseñar el par. Ese era el cuelgue: a veces no
      // aparecía ni clave ni error hasta recargar el panel.
      const resultado = await generarLlavesVapid();
      setClave(resultado.publica);
      guardarClavePublica(resultado.publica);
      setPrivadaNueva(resultado.privada);
      setAvisoLlaves({
        tipo: "ok",
        texto:
          "Llaves generadas en este navegador. Copia las dos ahora a Supabase → Edge Functions → Secrets: la pública como VAPID_PUBLIC_KEY y la privada como VAPID_PRIVATE_KEY.",
      });
    } catch (failure) {
      setAvisoLlaves({ tipo: "error", texto: failure?.message || "No se pudieron generar las llaves." });
    } finally {
      setBusy(false);
    }
  }

  async function copiarClave(texto, okTexto) {
    try {
      await navigator.clipboard.writeText(texto);
      setAvisoLlaves({ tipo: "ok", texto: okTexto });
    } catch {
      setAvisoLlaves({
        tipo: "error",
        texto: "No se pudo copiar sola: mantén presionado el texto de la clave y cópialo a mano.",
      });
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
                    onChange={(event) => cambiarRegla(regla.id, event.target.checked)}
                  />
                  <span>{regla.label}</span>
                </label>
              ))}
            </fieldset>
          ) : reglasSinLeer ? (
            <p className="s-muted">
              No se pudo leer qué avisos tienes encendidos. Revisa tu conexión y vuelve a abrir Más.
            </p>
          ) : null}
          {errorReglas ? <p className="s-error" role="alert">{errorReglas}</p> : null}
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
        <h3>Hora del aviso de cierre</h3>
        <p className="s-muted">
          A qué hora te llega el aviso de cierre de cada día. Sin tocar nada, llega a las
          9 PM todos los días.
        </p>
        {DIAS_CIERRE.map((dia, indice) => (
          <label key={dia} className="s-field">
            <span>{dia}</span>
            <select
              value={(cierre || DIAS_CIERRE.map(() => 21))[indice]}
              disabled={busy}
              onChange={(event) => cambiarCierre(indice, Number(event.target.value))}
            >
              {HORAS_CIERRE.map((hora) => (
                <option key={hora} value={hora}>{textoHoraCierre(hora)}</option>
              ))}
            </select>
          </label>
        ))}
        {cierre ? (
          <div className="s-actions-inline">
            <button className="s-ghost" type="button" disabled={busy} onClick={restablecerCierre}>
              Usar las 9 PM todos los días
            </button>
          </div>
        ) : null}
        {errorCierre ? <p className="s-error" role="alert">{errorCierre}</p> : null}
      </div>

      <div className="s-notif-widget">
        <h3>Llaves VAPID</h3>
        <p className="s-muted">
          El par de llaves que firma tus notificaciones, generado en este navegador sin
          terminal. Al generar se enseñan las dos aquí juntas para copiarlas a Supabase; la
          privada se enseña una sola vez y va solo como secreto, nunca en chats ni en el repo.
        </p>
        {privadaNueva ? (
          <>
            <label className="s-field">
              <span>Clave pública VAPID (cópiala a Supabase como VAPID_PUBLIC_KEY)</span>
              <textarea
                readOnly
                rows={2}
                value={clave}
                onFocus={(event) => event.target.select()}
              />
            </label>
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
              <button
                className="s-ghost"
                type="button"
                disabled={busy}
                onClick={() =>
                  copiarClave(
                    clave,
                    "Clave pública copiada. Pégala en Supabase → Edge Functions → Secrets como VAPID_PUBLIC_KEY.",
                  )
                }
              >
                Copiar clave pública
              </button>
              <button
                className="s-ghost"
                type="button"
                disabled={busy}
                onClick={() =>
                  copiarClave(
                    privadaNueva,
                    "Clave privada copiada. Pégala en Supabase → Edge Functions → Secrets como VAPID_PRIVATE_KEY.",
                  )
                }
              >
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
        {avisoLlaves ? (
          <p
            className={avisoLlaves.tipo === "error" ? "s-error" : "s-muted"}
            role={avisoLlaves.tipo === "error" ? "alert" : "status"}
          >
            {avisoLlaves.texto}
          </p>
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
