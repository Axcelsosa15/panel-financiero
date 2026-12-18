import { useCallback, useEffect, useRef, useState } from "react";
import { dayKey, isPastPanelDay, msToMidnight } from "./dayClock.js";

/** Cada cuánto se revisa además del temporizador de medianoche (el teléfono duerme los temporizadores). */
const CHECK_EVERY_MS = 20_000;

/**
 * Pasa el panel al día nuevo cuando el reloj cruza las 12:00 AM.
 *
 * El panel calcula «hoy» solo al cargar, al guardar o al llegar datos de la
 * nube. Dejado abierto toda la noche se quedaba en el día anterior. Este hook
 * pide el estado otra vez en cuanto el reloj pasa de día (temporizador a la
 * medianoche, una revisión cada 20 s y al volver a la pestaña) y, cuando el
 * estado nuevo ya dice el día nuevo, deja un aviso.
 *
 * Devuelve:
 * - `switching`: el día que se está cargando (o null).
 * - `notice`: el día nuevo ya aplicado, para avisar (o null).
 * - `epoch`: sube 1 en cada cambio de día; sirve de `key` para que las
 *   páginas vuelvan a nacer y sus formularios tomen la fecha nueva.
 */
export function useDayRollover(today, reload) {
  const [switching, setSwitching] = useState(null);
  const [notice, setNotice] = useState(null);
  const [epoch, setEpoch] = useState(0);
  const todayRef = useRef(today);
  const reloadRef = useRef(reload);
  const tried = useRef(null);
  todayRef.current = today;
  reloadRef.current = reload;

  const check = useCallback(() => {
    const shown = todayRef.current;
    const now = new Date();
    if (!isPastPanelDay(shown, now)) return;
    const target = dayKey(now);
    // Un intento por día: si el estado nuevo sigue sin decir ese día (p. ej.
    // un servidor en otro huso), no se insiste en bucle.
    if (tried.current === target) return;
    tried.current = target;
    setSwitching(target);
    Promise.resolve()
      .then(() => reloadRef.current())
      .catch(() => {
        // Sin conexión o error: se vuelve a intentar en la próxima revisión.
        tried.current = null;
      })
      .finally(() => setSwitching(null));
  }, []);

  // El aviso sale cuando el estado del panel ya trae el día nuevo, venga de
  // esta recarga, de un guardado o de la nube: así nunca avisa antes de tiempo.
  const shownBefore = useRef(today);
  useEffect(() => {
    const before = shownBefore.current;
    shownBefore.current = today;
    if (before && today && today > before) {
      setNotice(today);
      setEpoch((value) => value + 1);
    }
  }, [today]);

  // Temporizador exacto a la próxima medianoche; se rearma cuando cambia el día del panel.
  useEffect(() => {
    if (!today) return undefined;
    check();
    const timer = window.setTimeout(check, msToMidnight(new Date()) + 250);
    return () => window.clearTimeout(timer);
  }, [today, check]);

  // Red de seguridad: revisión periódica y al volver a la app (el iPhone congela
  // los temporizadores con la pantalla apagada o la app en segundo plano).
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    const interval = window.setInterval(check, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
    };
  }, [check]);

  const dismiss = useCallback(() => setNotice(null), []);

  return { switching, notice, epoch, check, dismiss };
}
