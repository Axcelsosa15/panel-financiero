import { useEffect, useRef, useState } from "react";
import useSyncStatus from "./sync/useSyncStatus.js";
import { amPm } from "./format.js";
import { approveDraftUnload, hasUnsaved } from "./draftGuard.js";
import {
  UPDATE_EXPECTED_KEY,
  activateUpdatedWorker,
  afterReloadResult,
  assetsFromDocument,
  buildLabel,
  checkForUpdate,
  documentUrl,
  fingerprint,
} from "./appUpdate.js";

/* global __PANEL_BUILT_AT__ */
const BUILT_AT = typeof __PANEL_BUILT_AT__ === "string" ? __PANEL_BUILT_AT__ : "";
const IS_DEV = Boolean(import.meta.env?.DEV);
/** Si la sincronización no termina en este tiempo, se actualiza igual: lo que falte por subir queda guardado en el aparato. */
const SYNC_WAIT_MS = 8000;

/**
 * Solo lee. React puede descartar un dibujo y repetirlo (pasa en aparatos
 * lentos): si leer también borrara, el segundo dibujo ya no sabría qué decir.
 */
function readExpected() {
  try {
    return sessionStorage.getItem(UPDATE_EXPECTED_KEY);
  } catch {
    return null;
  }
}

function forgetExpected() {
  try {
    sessionStorage.removeItem(UPDATE_EXPECTED_KEY);
  } catch {
    // Sin sessionStorage no había marca que borrar.
  }
}

function timeNow() {
  return amPm(new Date().toLocaleTimeString("es", { hour: "numeric", minute: "2-digit", hour12: true }));
}

/**
 * Tarjeta de Ajustes: «Buscar actualizaciones».
 * Pide la página publicada sin caché; si sus archivos son otros, recarga.
 */
export default function UpdateCheck() {
  const sync = useSyncStatus();
  const [phase, setPhase] = useState(() => {
    if (typeof document === "undefined") return "idle";
    const result = afterReloadResult(readExpected(), assetsFromDocument(document));
    return result || "idle";
  });
  const [checkedAt, setCheckedAt] = useState("");
  const waitStarted = useRef(0);
  const expected = useRef("");
  const startedWithDraft = useRef(false);
  const [tick, setTick] = useState(0);

  // La marca vale para una sola recarga: se borra cuando la tarjeta ya está en pantalla.
  useEffect(forgetExpected, []);

  // Recarga en cuanto no haya una subida a medias.
  useEffect(() => {
    if (phase !== "reloading") return undefined;
    if (sync?.state === "syncing" && Date.now() - waitStarted.current < SYNC_WAIT_MS) {
      const timer = setTimeout(() => setTick((n) => n + 1), 500);
      return () => clearTimeout(timer);
    }
    let cancelled = false;
    // Un borrador nuevo frena una actualización que empezó sin borrador.
    // Si ya había uno, solo se pregunta por el borrador actual justo antes
    // de recargar, nunca antes de una espera que permite seguir escribiendo.
    const stop = () => {
      if (cancelled) return true;
      if (!hasUnsaved() || startedWithDraft.current) return false;
      setPhase("draft");
      return true;
    };
    const timer = setTimeout(async () => {
      if (stop()) return;
      await activateUpdatedWorker().catch(() => {});
      if (stop()) return;
      const discardApproved=hasUnsaved();
      if(discardApproved&&!window.confirm("Hay cambios sin guardar. ¿Actualizar y descartarlos?")){
        setPhase("draft");
        return;
      }
      try {
        sessionStorage.setItem(UPDATE_EXPECTED_KEY, expected.current);
      } catch {
        // Sin sessionStorage solo se pierde el aviso de después; la recarga sigue.
      }
      if (discardApproved) approveDraftUnload();
      window.location.reload();
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [phase, sync?.state, tick]);

  async function check() {
    if (phase === "checking" || phase === "reloading") return;
    startedWithDraft.current=hasUnsaved();
    setPhase("checking");
    const current = assetsFromDocument(document);
    const result = await checkForUpdate({
      fetchImpl: (...args) => window.fetch(...args),
      url: documentUrl(window.location),
      current,
    });
    setCheckedAt(timeNow());
    if (result.status === "new") {
      expected.current = fingerprint(result.published);
      waitStarted.current = Date.now();
      setPhase("reloading");
      return;
    }
    setPhase(result.status === "unknown" && IS_DEV ? "dev" : result.status);
  }

  const busy = phase === "checking" || phase === "reloading";
  const waitingSync = phase === "reloading" && sync?.state === "syncing";
  const message = {
    idle: "",
    checking: "",
    same: `Ya tienes la versión más reciente.${checkedAt ? ` Revisado a las ${checkedAt}.` : ""}`,
    reloading: waitingSync
      ? "Hay una versión nueva. Termino de sincronizar y actualizo…"
      : "Hay una versión nueva. Actualizando…",
    draft: "Hay una versión nueva, pero tienes cambios sin guardar. Guárdalos y vuelve a buscar.",
    updated: "Listo: ya estás en la versión nueva.",
    "still-old": "La página se recargó, pero el navegador sigue con la versión anterior. Espera unos minutos y vuelve a buscar.",
    offline: "Sin internet no se puede revisar. Prueba cuando vuelva la conexión.",
    error: "No se pudo revisar ahora. Prueba otra vez en un rato.",
    unknown: "No se pudo comparar con la versión publicada. Prueba otra vez en un rato.",
    dev: "Estás en modo desarrollo: aquí la página se actualiza sola cuando cambia el código.",
  }[phase];
  const tone = phase === "updated" || phase === "same" ? "is-ok"
    : phase === "still-old" || phase === "offline" || phase === "error" || phase === "unknown" || phase === "draft" ? "is-warn"
      : "";
  const built = buildLabel(BUILT_AT);

  return (
    <section className="panel ajustes-update" aria-labelledby="ajustes-update-heading">
      <div className="ajustes-update-text">
        <h2 id="ajustes-update-heading">Actualizaciones</h2>
        <p className="hint">
          Revisa si se publicó una versión nueva del panel y, si la hay, recarga la página.
          Tus datos se quedan como están.
          {built && !IS_DEV ? ` Esta versión es del ${built}.` : ""}
        </p>
      </div>
      <div className="ajustes-update-action">
        <button type="button" onClick={check} disabled={busy} aria-busy={busy || undefined}>
          {phase === "checking" ? "Buscando…" : phase === "reloading" ? "Actualizando…" : "Buscar actualizaciones"}
        </button>
        <p className={`ajustes-update-status ${tone}`.trim()} role="status" aria-live="polite">
          {message}
        </p>
      </div>
    </section>
  );
}
