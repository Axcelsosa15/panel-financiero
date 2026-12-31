import { useState } from "react";
import { useDraftGuard } from "../draftGuard.js";
import { api } from "../api.js";
import { markInlineError } from "../inlineError.js";
import { normalizarHorarioCierre } from "../../supabase/functions/ritmo-push/horarioCierre.js";

const DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const HORAS = Array.from({ length: 17 }, (_, i) => i + 7);
const PREDETERMINADO = DIAS.map(() => 21);
const nombreHora = (hora) => `${hora % 12 || 12}:00 ${hora < 12 ? "AM" : "PM"}`;

/** Horario del hogar: el propio modelo sincronizado alimenta el snapshot. */
export default function HorarioCierre({ state, save }) {
  const guardado = normalizarHorarioCierre(state?.settings?.cierrePorDia);
  const base = guardado || PREDETERMINADO;
  const clave = JSON.stringify(guardado);
  const [edicion, setEdicion] = useState(null);
  const [pendiente, setPendiente] = useState(false);
  const [aviso, setAviso] = useState(null);
  const cambioExterno = edicion && edicion.clave !== clave;
  const horario = cambioExterno ? base : edicion?.horario || base;
  const cambio = horario.some((hora, i) => hora !== base[i]);
  // Algo a medio escribir frena la recarga de la actualización automática (PF-AUDIT-109).
  useDraftGuard((cambio && !cambioExterno) || pendiente);

  function editar(indice, hora) {
    setAviso(null);
    setEdicion({ clave, horario: horario.map((anterior, i) => i === indice ? hora : anterior) });
  }

  async function guardar(valor, restaurar = false) {
    const valido = normalizarHorarioCierre(valor);
    if (pendiente || (!restaurar && (!valido || cambioExterno))) return;
    setPendiente(true);
    setAviso(null);
    try {
      await save(() => api.patchSettings({ cierrePorDia: restaurar ? null : valido }));
      setEdicion(null);
      setAviso({ texto: restaurar ? "Horario restaurado: 9 PM todos los días." : "Horario guardado en el panel." });
    } catch (error) {
      markInlineError(error);
      setAviso({ error: true, texto: error?.message || "No se pudo guardar el horario. Vuelve a intentarlo." });
    } finally {
      setPendiente(false);
    }
  }

  return (
    <section id="ajustes-cierre" className="panel ajustes-cierre" aria-labelledby="ajustes-cierre-heading">
      <h2 id="ajustes-cierre-heading">Horario del aviso de cierre</h2>
      <p className="hint" id="ajustes-cierre-ayuda">
        Elige la hora local de cada día. Por defecto son las 9 PM. Si eliges las 10 u 11 PM,
        solo el aviso de cierre tiene permiso para salir en el horario de silencio; los demás avisos no cambian.
      </p>
      <p className="hint">
        La preferencia se aplica al sincronizar y con la función de avisos actualizada.
        Recuerda activar el aviso de cierre en <a href="#/mas">Más → Notificaciones y widget</a>.
      </p>
      <form onSubmit={(event) => { event.preventDefault(); guardar(horario); }}>
        <fieldset className="ajustes-cierre-dias" disabled={pendiente} aria-describedby="ajustes-cierre-ayuda">
          <legend>Hora de cierre por día</legend>
          {DIAS.map((dia, indice) => (
            <label key={dia}>
              <span id={`ajustes-cierre-dia-${indice}`}>{dia}</span>
              <select aria-labelledby={`ajustes-cierre-dia-${indice}`} value={horario[indice]} onChange={(event) => editar(indice, Number(event.target.value))}>
                {HORAS.map((hora) => <option value={hora} key={hora}>{nombreHora(hora)}</option>)}
              </select>
            </label>
          ))}
        </fieldset>
        {cambioExterno ? <p className="hint" role="status">El horario cambió en otro aparato. Revisa las horas actuales antes de editar.</p> : null}
        <div className="ajustes-cierre-acciones">
          <button type="submit" disabled={pendiente || !cambio || Boolean(cambioExterno)}>{pendiente ? "Guardando…" : "Guardar horario"}</button>
          <button type="button" className="ghost" disabled={pendiente || (!guardado && !cambio)}
            onClick={() => guardar(null, true)}>Restaurar 9 PM</button>
        </div>
        {aviso ? <p className="hint" role={aviso.error ? "alert" : "status"}>{aviso.texto}</p> : null}
      </form>
    </section>
  );
}
