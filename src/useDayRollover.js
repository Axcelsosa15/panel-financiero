import { useCallback, useEffect, useRef, useState } from "react";
import { dayKey, isPastPanelDay, msToMidnight } from "./dayClock.js";
import { hasDrafts, onDraftsChange } from "./draftGuard.js";
import { CORTE_HORA } from "./simple/cierreDia.js";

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
  const cierreWindow = useRef(null);
  const cierreRefreshing = useRef(false);
  todayRef.current = today;
  reloadRef.current = reload;

  const check = useCallback(() => {
    const shown = todayRef.current;
    const now = new Date();
    if (!isPastPanelDay(shown, now)) {
      if (!shown || shown !== dayKey(now)) return;
      const beforeCut = now.getHours() < CORTE_HORA;
      const previous = cierreWindow.current;
      if (!previous || previous.day !== shown || beforeCut || !previous.beforeCut) {
        cierreWindow.current = { day: shown, beforeCut };
        return;
      }
      // At 5 AM the closing card must switch from yesterday to today even
      // if the phone stayed open. Refresh state only: no day notice or
      // epoch change, so a Cierre or transaction draft stays intact.
      if (cierreRefreshing.current) return;
      cierreRefreshing.current = true;
      Promise.resolve()
        .then(() => reloadRef.current())
        .then(() => { cierreWindow.current = { day: shown, beforeCut: false }; })
        .catch(() => { /* retry on the next visibility/periodic check */ })
        .finally(() => { cierreRefreshing.current = false; });
      return;
    }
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
  // Las páginas vuelven a nacer (epoch) para tomar la fecha nueva, pero no
  // mientras haya un formulario a medio llenar: eso borraba lo que estabas
  // escribiendo a medianoche. Se espera a que lo guardes o lo dejes.
  const shownBefore = useRef(today);
  const [pendingRebirth, setPendingRebirth] = useState(false);
  useEffect(() => {
    const before = shownBefore.current;
    shownBefore.current = today;
    if (before && today && today > before) {
      setNotice(today);
      if (hasDrafts()) setPendingRebirth(true);
      else setEpoch((value) => value + 1);
    }
  }, [today]);

  useEffect(() => {
    if (!pendingRebirth) return undefined;
    const apply = (anyDraft) => {
      if (anyDraft) return;
      setPendingRebirth(false);
      setEpoch((value) => value + 1);
    };
    if (!hasDrafts()) {
      apply(false);
      return undefined;
    }
    return onDraftsChange(apply);
  }, [pendingRebirth]);

  // Temporizador exacto a la próxima medianoche; se rearma cuando cambia el día del panel.
  useEffect(() => {
    if (!today) return undefined;
    check();
    const now = new Date();
    const timer = window.setTimeout(check, msToMidnight(now) + 250);
    const cut = new Date(now);
    cut.setHours(CORTE_HORA, 0, 0, 0);
    const cutTimer = cut > now ? window.setTimeout(check, cut.getTime() - now.getTime() + 250) : null;
    return () => {
      window.clearTimeout(timer);
      if (cutTimer != null) window.clearTimeout(cutTimer);
    };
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

  return { switching, notice, epoch, waiting: pendingRebirth, check, dismiss };
}
