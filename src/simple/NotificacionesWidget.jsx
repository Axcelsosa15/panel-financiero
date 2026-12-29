import { useEffect, useRef, useState } from "react";
import { clienteSupabase, getConfig, usuarioActualId, SYNC_EVENT } from "../sync/cloud.js";
import { leerPushPorDentro } from "../herramientas/porDentroContext.js";
import { horaMananaAparato, preferenciasHorario } from "../../supabase/functions/ritmo-push/horarioCierre.js";
import { leerResumenHorarioAviso } from "./resumenHorarioAviso.js";
import { useNoticeCenter } from "../noticeCenter.js";
import { estadoDispositivo, MODOS_AVISOS, modoDeReglas, reglasDelModo } from "./deviceNoticePrefs.js";
import "./daily-notices.css";
import {
  REGLAS,
  reglasPorDefecto,
  activarNotificaciones,
  clavePublicaGuardada,
  desactivarNotificaciones,
  ejecutarYRefrescarEnSegundoPlano,
  enviarPruebaAparato,
  estadoPush,
  generarLlavesVapid,
  generarTokenWidget,
  guardarClavePublica,
  guardarReglas,
  hayTokenWidget,
  leerReglas,
  revocarTokenWidget,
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
  const center=useNoticeCenter();
  const draftRules=center.displayPrefs?.draftRules;
  const [customOpen,setCustomOpen]=useState(false);
  // La tarjeta se ve desde el primer render: el estado inicial se calcula
  // en síncrono y refrescar() solo lo completa (suscripción y sesión). Antes
  // nacía en null y no aparecía hasta que terminaba el refresco asíncrono:
  // si Supabase tardaba o fallaba, «Notificaciones y widget» no existía en
  // Más y el token no se encontraba.
  const [estado, setEstado] = useState(() => {
    try {
      return { ...estadoPush(), suscrito: null, conSesion: Boolean(usuarioActualId()) };
    } catch {
      return { soportado: false, instalado: false, esIOS: false, permiso: "sin-soporte", suscrito: null, conSesion: false };
    }
  });
  const [clave, setClave] = useState(() => clavePublicaGuardada());
  const [reglas, setReglas] = useState(null);
  const [reglasSinLeer, setReglasSinLeer] = useState(false);
  // Resumen de lo realmente guardado, independiente de la red y Web Push.
  // La edición por días (con borrador y guardado explícito) vive en Ajustes.
  const [horario, setHorario] = useState(() => leerResumenHorarioAviso());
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

  const consulta = useRef(0);
  function invalidarConsulta() { consulta.current++; }
  async function refrescar() {
    const turno = ++consulta.current;
    const ownerId = usuarioActualId();
    const vigente = () => turno === consulta.current && ownerId === usuarioActualId();
    const push = await leerPushPorDentro();
    if (!vigente() || !push) return;
    setEstado(push);
    setReglas(null);
    setReglasSinLeer(false);
    setTokenActivo(false);
    const supabase = ownerId ? await clienteSupabase().catch(() => null) : null;
    if (!vigente()) return;
    if (push.suscrito) {
      const leidas = supabase ? await leerReglas(supabase).catch(() => null) : null;
      if (!vigente()) return;
      setReglas(leidas);
      setReglasSinLeer(!leidas);
    }
    if (supabase && ownerId) {
      const token = await hayTokenWidget(supabase, ownerId).catch(() => false);
      if (vigente()) setTokenActivo(token);
    }
  }

  useEffect(() => {
    let timer;
    const actualizar = () => {
      clearTimeout(timer);
      timer = setTimeout(() => refrescar().catch(() => {}), 100);
    };
    refrescar().catch(() => {});
    window.addEventListener("focus", actualizar);
    window.addEventListener(SYNC_EVENT, actualizar);
    document.addEventListener("visibilitychange", actualizar);
    return () => {
      invalidarConsulta();
      clearTimeout(timer);
      window.removeEventListener("focus", actualizar);
      window.removeEventListener(SYNC_EVENT, actualizar);
      document.removeEventListener("visibilitychange", actualizar);
    };
  }, []);

  useEffect(() => {
    const actualizar = () => setHorario(leerResumenHorarioAviso());
    window.addEventListener("storage", actualizar);
    window.addEventListener("focus", actualizar);
    window.addEventListener(SYNC_EVENT, actualizar);
    document.addEventListener("visibilitychange", actualizar);
    return () => {
      window.removeEventListener("storage", actualizar);
      window.removeEventListener("focus", actualizar);
      window.removeEventListener(SYNC_EVENT, actualizar);
      document.removeEventListener("visibilitychange", actualizar);
    };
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
    } catch {
      setError("No se pudo comprobar la operación. Revisa el estado o inténtalo de nuevo.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  function textoMotivo(motivo, resultado = {}) {
    if (motivo === "faltan-secretos-vapid") {
      const nombres=["VAPID_PUBLIC_KEY","VAPID_PRIVATE_KEY","VAPID_SUBJECT"];
      const faltan = Array.isArray(resultado.faltan)?resultado.faltan.filter(n=>nombres.includes(n)).join(", ")||"algún secreto VAPID":"algún secreto VAPID";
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
      return Object.hasOwn(detalles,resultado.detalle)?detalles[resultado.detalle]:detalles.par;
    }
    if (motivo === "envio-rechazado") {
      return resultado.status === 401 || resultado.status === 403
        ? "El servicio de notificaciones rechazó la firma: el par de secretos de Supabase no es el de esta suscripción. Genera un par nuevo, actualiza los secretos y activa las notificaciones otra vez."
        : "Ningún aparato aceptó la prueba. Desactiva y vuelve a activar las notificaciones en este aparato.";
    }
    const textos = {
      "sin-sesion": "Entra a tu cuenta primero (tarjeta de sincronización, arriba).",
      "base-sin-respuesta": "Tu base en Supabase no respondió. Espera un minuto y vuelve a probar.",
      "desactivacion-sin-confirmar": "No se pudo confirmar que el aparato quedó desactivado. Vuelve a intentarlo.",
      "sin-clave": "Falta la clave pública VAPID: genera las llaves en esta tarjeta o pégala arriba.",
      "sin-suscripcion":
        "Este aparato aún no está suscrito: activa las notificaciones primero y luego envía la prueba.",
      "modo-desconocido": "El servicio todavía no admite una prueba individual. No se solicitó una prueba global.",
      "no-autorizado": "La función no reconoció tu sesión. Entra a tu cuenta y vuelve a intentarlo.",
      denied: "iOS bloqueó las notificaciones para el panel. Se cambia en Ajustes del iPhone → Notificaciones → Panel.",
      default: "No se aceptó el permiso. Toca Activar otra vez cuando quieras.",
      "funcion-no-disponible":
        "La función de envío no respondió como se esperaba: puede no estar desplegada en Supabase o ser una versión vieja. Redespliega ritmo-push (paso 2 de la guía) y vuelve a probar.",
    };
    return Object.hasOwn(textos,motivo)?textos[motivo]:"No se pudo confirmar la operación. Revisa el estado del aparato.";
  }

  async function activar() {
    const supabase = await clienteSupabase();
    guardarClavePublica(clave);
    return run(
      () => activarNotificaciones(supabase, usuarioActualId(), clave.trim(), draftRules),
      "Notificaciones activadas en este aparato.",
    );
  }

  async function cambiarReglas(nuevas) {
    setErrorReglas("");
    if(!reglas||!estado.conSesion||estado.permiso!=="granted"){
      if(!center.saveDisplayPrefs?.({draftRules:nuevas}))setErrorReglas("No se pudo guardar el borrador en este dispositivo.");
      return;
    }
    const antes = reglas, ownerId=usuarioActualId();
    if(!ownerId)return;
    invalidarConsulta();
    setReglas(nuevas);
    setErrorReglas("");
    setBusy(true);
    try {
      const supabase=await clienteSupabase();
      if(ownerId!==usuarioActualId())return;
      const resultado = await guardarReglas(supabase, nuevas, ownerId);
      if(ownerId!==usuarioActualId())return;
      invalidarConsulta();
      if (resultado.ok) {setReglas(nuevas);return;}
      setReglas(antes);
      setErrorReglas(
        resultado.motivo === "aparato-sin-registro"
          ? "No se guardó: este aparato ya no está registrado para recibir avisos. Toca Desactivar y actívalos otra vez."
          : "No se guardó el cambio. Revisa tu conexión y vuelve a intentarlo.",
      );
    } catch {
      if(ownerId!==usuarioActualId())return;
      invalidarConsulta();
      setReglas(antes);
      setErrorReglas("No se guardó el cambio. Revisa tu conexión y vuelve a intentarlo.");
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
    } catch {
      setAvisoLlaves({ tipo: "error", texto: "No se pudieron generar las llaves en este navegador." });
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
  const status=estadoDispositivo(estado,reglas,reglasSinLeer);
  const rules=reglas||draftRules||reglasPorDefecto(),mode=modoDeReglas(rules);
  const editingConfirmed=Boolean(reglas&&estado.conSesion&&estado.permiso==="granted");
  const cambiarModo=id=>{
    setCustomOpen(id==="custom");
    if(id!=="custom")void cambiarReglas(reglasDelModo(id,rules));
  };
  const schedule=preferenciasHorario(rules);
  const canEdit=!(busy||(!editingConfirmed&&!center.store?.scope));
  const changeHour=(key,event)=>cambiarReglas({...rules,[key]:event.target.value===""?null:Number(event.target.value)});

  const hourText=hour=>`${hour%12||12}:00 ${hour<12?"AM":"PM"}`;
  const showAmounts=Boolean(center.displayPrefs?.showAmounts);
  const previewPrivacy=()=>{
    if(!center.saveDisplayPrefs?.({showAmounts:!showAmounts}))setErrorReglas("No se pudo guardar la preferencia de privacidad.");
  };

  return (
    <section className="s-card" aria-labelledby="s-notif-title">
      <header className="s-card-head">
        <h2 id="s-notif-title">Notificaciones y widget</h2>
      </header>
      <div className="pf-device-status" data-tone={status.tone}>
        <strong>{status.label}</strong><p>{status.detail}</p>
        <button type="button" className="s-ghost" disabled={busy} onClick={()=>refrescar().catch(()=>setError("No se pudo revisar el estado. Intenta de nuevo."))}>Revisar estado</button>
      </div>
      <p className="s-muted">Los avisos de la app están disponibles sin activar avisos del sistema. Elige qué recibe este aparato.</p>
      <fieldset className="pf-device-modes">
        <legend>Modo de avisos</legend>
        {MODOS_AVISOS.map(m=><button key={m.id} type="button" aria-pressed={m.id===(customOpen?"custom":mode)} disabled={busy||(!editingConfirmed&&!center.store?.scope)} onClick={()=>cambiarModo(m.id)}><strong>{m.title}</strong><small>{m.detail}</small></button>)}
      </fieldset>
      <p className="s-muted">Resumen: {rules.manana?hourText(horaMananaAparato(rules)):"desactivado"} · cierre: {!rules["manana-baja"]?"desactivado":schedule["hora-cierre"]==null?"horario de Ajustes":hourText(schedule["hora-cierre"])}. Horas locales de la zona al activar o guardar; selecciona Personalizar para cambiarlas.</p>
      {!editingConfirmed?<p className="s-muted">Borrador local: estas reglas todavía no están confirmadas en la suscripción. Se aplican al crear un registro nuevo; las preferencias existentes no se sobrescriben.</p>:null}
      {customOpen||mode==="custom"?<fieldset className="s-notif-reglas"><legend>Qué avisos quieres</legend>{REGLAS.map(regla=><div key={regla.id} className="pf-device-rule">
        <label className="s-notif-regla"><input type="checkbox" checked={Boolean(rules[regla.id])} disabled={busy||(!editingConfirmed&&!center.store?.scope)} onChange={event=>cambiarReglas({...rules,[regla.id]:event.target.checked})}/>
        <span>{regla.id==="manana-baja"?"Recordatorio de cierre pendiente":regla.label}</span></label>
        {regla.id==="manana"?<label className="pf-device-hour"><span>Hora del resumen (local)</span><select aria-label="Hora del resumen" value={horaMananaAparato(rules)} disabled={!canEdit||!rules.manana} onChange={event=>changeHour("hora-manana",event)}>{[7,8,9,10,11].map(h=><option key={h} value={h}>{hourText(h)}</option>)}</select></label>:regla.id==="manana-baja"?<label className="pf-device-hour"><span>Hora del cierre (local)</span><select aria-label="Hora del cierre" value={schedule["hora-cierre"]??""} disabled={!canEdit||!rules["manana-baja"]} onChange={event=>changeHour("hora-cierre",event)}><option value="">Horario de Ajustes</option>{Array.from({length:17},(_,i)=>i+7).map(h=><option key={h} value={h}>{hourText(h)}</option>)}</select></label>:null}
      </div>)}</fieldset>:null}
      {errorReglas ? <p className="s-error" role="alert">{errorReglas}</p> : null}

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
      ) : estado.suscrito === true ? (
        <div className="s-stack">
          <p className="s-muted">{estado.permiso === "denied" ? "Permiso bloqueado; queda una suscripción local." : reglas ? "Suscripción registrada en este aparato. La entrega no está comprobada." : "Suscripción local; registro en la nube sin confirmar."}</p>
          {reglasSinLeer?<p className="s-muted">No se pudo confirmar el registro del aparato ni leer tus reglas. Revisa tu conexión o desactiva y vuelve a activar.</p>:null}
          <div className="s-actions-inline">
            <button
              className="s-ghost"
              type="button"
              disabled={busy || !reglas || !estado.conSesion || estado.permiso !== "granted"}
              onClick={async () => {
                const supabase = await clienteSupabase();
                const resultado=await run(() => enviarPruebaAparato(supabase, usuarioActualId()));
                if(resultado?.ok)setMensaje(resultado.enviadas>0?"Solicitud aceptada por el servicio push. No confirma entrega en este aparato.":"Solicitud enviada; ningún servicio push confirmó aceptación.");
              }}
            >
              Enviar aviso de prueba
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
      ) : estado.suscrito == null ? (
        <div className="s-stack">
          <p className="s-muted">No se pudo confirmar la suscripción de este aparato. Puedes usar Revisar estado arriba.</p>
        </div>
      ) : !estado.conSesion ? (
        <p className="s-muted">Entra a tu cuenta (tarjeta de sincronización, arriba) para activarlas.</p>
      ) : (
        <div className="s-stack">
          <details className="pf-device-advanced"><summary>Clave pública · configuración</summary>
          <label className="s-field">
            <span>Clave pública VAPID</span>
            <input
              value={clave}
              onChange={(event) => setClave(event.target.value)}
              placeholder="Genera las llaves abajo o pégala aquí"
              autoComplete="off"
            />
          </label></details>
          <button className="s-primary" type="button" disabled={busy || !clave.trim() || estado.permiso==="denied"} onClick={activar}>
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
        <p className="s-muted">{schedule["hora-cierre"]!=null?`${hourText(schedule["hora-cierre"])} todos los días en este dispositivo.`:horario || "Horario sin confirmar. Puedes revisarlo en Ajustes."}</p>
        <div className="s-actions-inline">
          <a className="s-link" href="#/herramientas/ajustes#ajustes-cierre">Cambiar horario en Ajustes →</a>
        </div>
      </div>

      <div className="pf-device-preview">
        <div className="pf-device-preview-head"><h3>Vista previa del widget</h3><label><input type="checkbox" checked={!showAmounts} onChange={previewPrivacy} disabled={!center.store?.scope}/> Ocultar importes</label></div>
        <div className="pf-device-widget-example" aria-label="Widget simulado, sin datos reales">
          <span>P. FINANCE · EJEMPLO</span><strong>Para hoy</strong><b>{showAmounts?"$42.70":"••••"}</b><small>Presupuesto de muestra · no saldo bancario</small>
          <div className="pf-device-example-bar" aria-hidden="true"><i/></div>
        </div>
        <p className="s-muted">Esta vista de prueba usa cifras ficticias. También respeta la privacidad de los avisos dentro del panel. Para ocultar importes en el widget externo, configura el parámetro "privado" en Scriptable. El ajuste de esta vista no modifica el widget instalado.</p>
        <p className="s-muted">{estado.esIOS?"En iPhone: instala Scriptable, agrega un widget a inicio y elige el script del panel.":"Desde este navegador puedes consultar la tarjeta Hoy; el widget de inicio requiere Scriptable en otro dispositivo compatible."}</p>
        <a className="s-link" href="#/hoy">Ver Hoy dentro del panel →</a>
      </div>
      <details className="pf-device-advanced"><summary>Opciones avanzadas · llaves, token y conexión</summary>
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

      </details>
      {mensaje ? <p className="s-muted" role="status">{mensaje}</p> : null}
      {error ? <p className="s-error" role="alert">{error}</p> : null}
    </section>
  );
}
