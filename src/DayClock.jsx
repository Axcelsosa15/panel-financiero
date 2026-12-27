import {makeNotice,useNoticeVisibility} from "./noticeCenter.js";
import { useEffect, useState } from "react";
import { clockText, countdownParts, countdownWords, isPastPanelDay, msToMidnight } from "./dayClock.js";
import { longDate } from "./simple/simpleModel.js";
import "./dayClock.css";

/** La hora de ahora, refrescada en cada cambio de segundo (alineado al reloj, sin deriva). */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer = 0;
    const tick = () => {
      const next = new Date();
      setNow(next);
      timer = window.setTimeout(tick, 1000 - next.getMilliseconds() + 5);
    };
    timer = window.setTimeout(tick, 1000 - new Date().getMilliseconds() + 5);
    // Al volver a la app, el reloj se pone al día al instante.
    const onVisible = () => {
      if (document.visibilityState === "visible") setNow(new Date());
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return now;
}

/**
 * Reloj de la barra de arriba con la cuenta regresiva al cambio del día calendario.
 *
 * `today` es el día que muestra el panel. Si el reloj ya pasó la medianoche y
 * el panel todavía no, dice «Pasando al día nuevo…» en vez de empezar a contar
 * el día siguiente: así nunca promete un día que el panel aún no muestra.
 */
export default function DayClock({ today, switching = false, onMidnight, variant = "simple" }) {
  const now = useNow();
  const behind = isPastPanelDay(today, now);
  const left = msToMidnight(now);

  useEffect(() => {
    if (behind && onMidnight) onMidnight();
  }, [behind, onMidnight]);

  // «Día nuevo en» va aparte: en el panel completo de un teléfono se esconde y
  // queda solo la cuenta, para que la línea de «Hoy» quepa en una fila.
  const parts = countdownParts(left);
  const status = behind || switching
    ? "Pasando al día nuevo…"
    : <><span className="day-clock-word">Día nuevo en </span>{parts.main}<span className="day-clock-seconds">{parts.seconds}</span></>;
  const label = behind || switching
    ? `Son las ${clockText(now, { seconds: false })}. Pasando al día nuevo.`
    : `Son las ${clockText(now, { seconds: false })}. Faltan ${countdownWords(left)} para el cambio de fecha a medianoche.`;

  return (
    <span
      className={`day-clock is-${variant}${behind || switching ? " is-switching" : ""}${!behind && left <= 3_600_000 ? " is-last-hour" : ""}`}
      role="timer"
      aria-live="off"
      aria-label={label}
      title="Cuenta regresiva a las 12:00 AM, cuando el panel pasa al día siguiente"
    >
      <span className="day-clock-time" aria-hidden="true">{clockText(now)}</span>
      <span className="day-clock-left" aria-hidden="true">{status}</span>
    </span>
  );
}

/** Aviso de que todo el panel ya pasó al día nuevo. */
export function DayNotice({ day, onDismiss, variant = "simple", waiting = false }) {
  // The completed day change is informational. A waiting draft is never
  // hidden, even if the user snoozed a notice for the same calendar date.
  const notice=day&&!waiting?makeNotice({id:"day:rollover",title:"Día nuevo",detail:`El panel ya muestra el ${longDate(day).toLowerCase()} en todas las pestañas.`,level:"info",policy:"hide",evidence:day}):null;
  const visibility=useNoticeVisibility(notice);
  if (!day || (!waiting && visibility.hidden)) return null;
  return (
    <div className={`day-notice is-${variant}`} role="status">
      <span>
        {waiting ? (
          <><strong>Día nuevo.</strong> Lo que estás escribiendo sigue ahí. Las pestañas pasan al {longDate(day).toLowerCase()} cuando lo guardes o lo dejes.</>
        ) : (
          <><strong>Día nuevo.</strong> El panel ya muestra el {longDate(day).toLowerCase()} en todas las pestañas.</>
        )}
      </span>
      <button type="button" className="day-notice-close" onClick={onDismiss} aria-label="Cerrar aviso de día nuevo">
        ×
      </button>
    </div>
  );
}
