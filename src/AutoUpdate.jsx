import { useCallback, useEffect, useRef, useState } from "react";
import {
  AUTO_UPDATE_TRIED_KEY,
  UPDATE_EXPECTED_KEY,
  activateUpdatedWorker,
  assetsFromDocument,
  autoUpdateDecision,
  checkForUpdate,
  documentUrl,
  fingerprint,
  hasWaitingWorker,
  rememberAttempts,
  triedFingerprints,
} from "./appUpdate.js";
import { approveDraftUnload, hasDrafts, hasUnsaved, onDraftsChange } from "./draftGuard.js";
import useSyncStatus from "./sync/useSyncStatus.js";

const FIRST_CHECK_MS = 3000;
const RECHECK_MS = 5 * 60 * 1000;
// Al volver por la notificación (foco) o restaurar la PWA, revisar antes:
// es justo el momento en que el dueño espera ver el layout nuevo.
const FOCUS_RECHECK_MS = 60 * 1000;
const WAIT_MS = 6000;
const INTERACTION_WAIT_MS = 1000;

function readTried() {
  try {
    return triedFingerprints(sessionStorage.getItem(AUTO_UPDATE_TRIED_KEY));
  } catch {
    return [];
  }
}

// An empty sheet or a focused field is already an active user interaction.
// Never reload automatically while somebody is choosing where to enter data.
function hasModalSurface() {
  return Boolean(document.querySelector('[role="dialog"][aria-modal="true"]:not([aria-hidden="true"])'));
}

function hasInteractionSurface() {
  if (hasModalSurface()) return true;
  const target = document.activeElement;
  return Boolean(target?.matches?.('input:not([type="button"]):not([type="submit"]):not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable="true"]'));
}

/**
 * Actualización automática: al abrir el panel publicado (y al volver a él)
 * revisa si hay una versión nueva y recarga solo, para que el teléfono no se
 * quede con la versión vieja en caché. Con algo a medio escribir no recarga:
 * ofrece el botón. En local (desarrollo y pruebas) no hace nada.
 */
export default function AutoUpdate() {
  const sync = useSyncStatus();
  const [phase, setPhase] = useState("idle"); // idle | offer | deferred | reloading
  const [escribiendo, setEscribiendo] = useState(hasDrafts);
  const publishedRef = useRef([]);
  const lastCheckRef = useRef(0);
  const silentWorkerCheck = useRef(null);
  const mountedRef = useRef(false);
  const syncingRef = useRef(false);
  syncingRef.current = sync?.state === "syncing";

  const reloadPending=useRef(false);
  const waitingForInteraction=useRef(false);
  const reloadTimer=useRef(null);
  const waitTimer=useRef(null);
  useEffect(()=>{
    mountedRef.current=true;
    return ()=>{mountedRef.current=false;clearTimeout(reloadTimer.current);clearTimeout(waitTimer.current);silentWorkerCheck.current?.abort();};
  },[]);

  const reload = useCallback((manual = false) => {
    // A manual click may replace a scheduled interaction check, but never
    // start a second worker activation or reload already in flight.
    if ((reloadPending.current && !(manual && waitingForInteraction.current)) || !publishedRef.current.length) return;
    // A manual request with an existing draft allows a confirmation at the
    // final reload boundary, not permission to discard future edits.
    const startedWithDraft=manual&&hasUnsaved();
    clearTimeout(reloadTimer.current);
    reloadPending.current=true;
    waitingForInteraction.current=!manual && hasInteractionSurface() && !hasUnsaved();
    const interactionPhase=()=>hasModalSurface()?"idle":"deferred";
    setPhase(waitingForInteraction.current ? interactionPhase() : "reloading");
    function defer(){
      waitingForInteraction.current=false;
      if(hasUnsaved()&&!startedWithDraft){
        reloadPending.current=false;
        setPhase("offer");
        return true;
      }
      // No draft does not mean idle: a newly opened capture, search or
      // payment sheet must stay interactive even before its first edit.
      if(!manual&&hasInteractionSurface()){
        // An inline autofocus can remain active for minutes; show the offer
        // without requiring a blur. An empty modal stays completely unobstructed.
        waitingForInteraction.current=true;
        setPhase(interactionPhase());
        reloadTimer.current=setTimeout(attempt,INTERACTION_WAIT_MS);
        return true;
      }
      if(syncingRef.current){
        reloadTimer.current=setTimeout(attempt,WAIT_MS);
        return true;
      }
      return false;
    }
    async function attempt(){
      if(defer())return;
      setPhase("reloading");
      // A worker activation can take seconds: check a second time before reload.
      await activateUpdatedWorker().catch(()=>{});
      if(defer())return;
      // No async work follows this question before the reload. The draft can
      // have changed while the worker or sync was pending, even while dirty
      // stayed true; always confirm the actual current draft, only now.
      const discardApproved=hasUnsaved();
      if(discardApproved&&!window.confirm("Hay cambios sin guardar. ¿Actualizar y descartarlos?")){
        reloadPending.current=false;
        setPhase("offer");
        return;
      }
      const published=publishedRef.current;
      try {
        sessionStorage.setItem(UPDATE_EXPECTED_KEY, fingerprint(published));
        const huellas = [fingerprint(assetsFromDocument(document)), fingerprint(published)];
        sessionStorage.setItem(AUTO_UPDATE_TRIED_KEY, rememberAttempts(sessionStorage.getItem(AUTO_UPDATE_TRIED_KEY), huellas));
      } catch { /* Without sessionStorage the refresh still works. */ }
      if(discardApproved)approveDraftUnload();
      window.location.reload();
    }
    reloadTimer.current=setTimeout(attempt,900);
  }, []);

  const decide = useCallback(() => {
    const decision = autoUpdateDecision({
      status: "new",
      draft: hasUnsaved(),
      syncing: syncingRef.current,
      tried: readTried(),
      published: publishedRef.current,
    });
    clearTimeout(waitTimer.current);
    if(reloadPending.current)return;
    if (decision === "reload") reload();
    else if (decision === "offer") setPhase("offer");
    else if (decision === "wait") waitTimer.current=setTimeout(decide, WAIT_MS);
    else setPhase("idle");
  }, [reload]);

  const check = useCallback(async () => {
    if (import.meta.env?.DEV) return;
    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1" || host === "") return;
    if (document.visibilityState === "hidden") return;
    lastCheckRef.current = Date.now();
    const result = await checkForUpdate({
      fetchImpl: (...args) => window.fetch(...args),
      url: documentUrl(window.location),
      current: assetsFromDocument(document),
    });
    const waiting = await hasWaitingWorker();
    if (!mountedRef.current) return;
    // Sin red no se recarga: el service worker ya sirve la versión guardada.
    if (result.status === "offline" || result.status === "error") return;
    // Esta página ya es la publicada, pero el worker de la visita anterior
    // puede seguir activo y la búsqueda automática todavía no haber empezado.
    // Busca el worker explícitamente si hace falta, y activa en silencio solo
    // su copia verificada de esta página; no interrumpas borradores ni foco.
    if (result.status === "same") {
      if (!silentWorkerCheck.current) {
        const controller = new AbortController();
        silentWorkerCheck.current = controller;
        const job = activateUpdatedWorker({ buscar: !waiting, expectedAssets: result.published, signal: controller.signal });
        job.catch(() => {}).finally(() => {
          if (silentWorkerCheck.current === controller) silentWorkerCheck.current = null;
        });
      }
      return;
    }
    if (result.status !== "new" && !waiting) return;
    publishedRef.current = result.status === "new" ? result.published : assetsFromDocument(document);
    if (!publishedRef.current.length) return;
    decide();
  }, [decide]);

  useEffect(() => {
    const timer = setTimeout(check, FIRST_CHECK_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastCheckRef.current > RECHECK_MS) check();
    };
    document.addEventListener("visibilitychange", onVisible);
    const onFocus = () => {
      if (Date.now() - lastCheckRef.current > FOCUS_RECHECK_MS) check();
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener("pageshow", onFocus);
    // Al volver la red, la versión nueva tiene que llegar sin esperar los 5 minutos.
    window.addEventListener("online", check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pageshow", onFocus);
      window.removeEventListener("online", check);
    };
  }, [check]);

  // Si el borrador se guarda o se deja, la actualización pendiente sigue sola.
  useEffect(() => onDraftsChange((open, unsaved) => {
    setEscribiendo(open);
    if (!unsaved && publishedRef.current.length) decide();
  }), [decide]);

  // A sheet can open between two interaction checks. Hide only the new
  // empty-field offer immediately when that happens, so the waiting notice
  // never covers an empty capture. Existing draft confirmation is unchanged.
  useEffect(() => {
    if (phase !== "deferred") return undefined;
    const hideIfModal = () => {
      if (hasModalSurface()) setPhase(current => current === "deferred" ? "idle" : current);
    };
    hideIfModal();
    const observer = new MutationObserver(hideIfModal);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["role", "aria-modal", "aria-hidden"] });
    return () => observer.disconnect();
  }, [phase]);

  if (phase === "idle") return null;

  return (
    <div
      role="status"
      style={{
        position: "fixed",
        left: 16,
        right: 16,
        bottom: "calc(96px + env(safe-area-inset-bottom))",
        zIndex: 90,
        display: "flex",
        alignItems: "center",
        gap: 12,
        maxWidth: 520,
        margin: "0 auto",
        padding: "12px 16px",
        borderRadius: 16,
        background: "#213b32",
        color: "#fff",
        boxShadow: "0 18px 36px -16px rgba(23, 33, 29, 0.45)",
        font: "600 0.95rem/1.35 system-ui, -apple-system, sans-serif",
      }}
    >
      <span style={{ flex: 1 }}>
        {phase === "reloading"
          ? "Hay una versión nueva. Actualizando…"
          : phase === "deferred"
            ? "Hay una versión nueva del panel. Puedes actualizar ahora o seguir usando el panel."
            : escribiendo
              ? "Hay una versión nueva del panel. Actualiza cuando termines lo que estás escribiendo."
              : "Hay una versión nueva del panel. Dejaste un gasto rápido sin guardar en el modo diario: guárdalo antes de actualizar."}
      </span>
      {phase === "offer" || phase === "deferred" ? (
        <button
          type="button"
          onClick={()=>reload(true)}
          style={{
            border: 0,
            borderRadius: 999,
            padding: "9px 16px",
            background: "#e1efb0",
            color: "#213b32",
            font: "inherit",
            fontWeight: 750,
            cursor: "pointer",
          }}
        >
          Actualizar
        </button>
      ) : null}
    </div>
  );
}
