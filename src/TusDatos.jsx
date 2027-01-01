import { panelStorageCapacity } from "./storageCapacity.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, isClientStore } from "./api";
import { clientApi, isBlankHousehold } from "./clientStore";
import { downloadHouseholdJson } from "./downloadBackup";
import { descargar } from "./descargar.js";
import useSyncStatus from "./sync/useSyncStatus.js";
import { prepareReplace } from "./sync/cloud.js";
import { amPm, cuenta } from "./format";
import { cloudOnFor, destructiveConfirm, importBlocker } from "./ayudaStats";
import { panelCapacityCopy, storageStatusCopy } from "./persistentStorage.js";
import { useSubmitLock } from "./useSubmitLock.js";
import { useDraftGuard } from "./draftGuard.js";
import "./tusDatos.css";

/**
 * Tus datos — dónde viven, descargarlos, respaldos, importar y empezar de cero.
 *
 * Antes este bloque vivía solo en Guía, que suena a ayuda (problema 8 del doc
 * de arquitectura de información). Ahora es una sola pieza que se pinta en dos
 * sitios: Ajustes › Tus datos (junto a la sincronización) y Guía (donde
 * siempre estuvo). Mismo código, mismas confirmaciones: no hay dos versiones
 * de los botones que reemplazan datos.
 *
 * Empezar de cero NO está aquí: vive en Ajustes › Zona de riesgo
 * (ResetHousehold, con frase de confirmación). `resetHref` pinta el enlace a
 * esa zona donde haga falta (Guía); en Ajustes no hace falta, está abajo.
 */
async function downloadJson() {
  await downloadHouseholdJson();
}

async function downloadXlsx() {
  if (!isClientStore) {
    window.location.href = "/api/export.xlsx";
    return;
  }
  const { buildWorkbook } = await import("../server/export.js");
  const state = await api.state();
  const buffer = await buildWorkbook(state);
  descargar(buffer, "panel-financiero.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}

function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("No se pudo leer el archivo"));
    reader.readAsText(file);
  });
}

function backupStamp(savedAt) {
  if (!savedAt) return "";
  const date = new Date(savedAt);
  if (Number.isNaN(date.getTime())) return "";
  return amPm(date.toLocaleString("es", { dateStyle: "medium", timeStyle: "short", hour12: true }));
}

// Origin-level browser metadata, not household data. Keep the last reading
// during a route remount so a slow storage query does not collapse the card
// and move the reader after history restores their scroll. Still refresh on entry.
let storageStatusSnapshot = null;
let storageStatusRequest = 0;

export default function TusDatos({ state, save, resetHref = "" }) {
  const fileRef = useRef(null);
  const sync = useSyncStatus();
  const cloudOn = isClientStore && cloudOnFor(sync);
  const [replaceAll, setReplaceAll] = useState(false);
  const [backup, setBackup] = useState(null);
  const [copies, setCopies] = useState([]);
  const [inspection, setInspection] = useState(null);
  const [fileName, setFileName] = useState("");
  const [storageStatus, setStorageStatus] = useState(() => storageStatusSnapshot);
  const [storageNote, setStorageNote] = useState("");
  const [storageBusy, setStorageBusy] = useState(false);
  // These operations all replace or discard the same recovery copy. Lock
  // before confirmation and FileReader, not merely while save() is pending.
  const recovery = useSubmitLock();
  useDraftGuard(recovery.busy);

  const refreshStorage = useCallback(() => {
    const empty = { supported: false, canPersist: false, canEstimate: false, persisted: null, usage: null, quota: null };
    const request = ++storageStatusRequest;
    const accept = (status) => {
      // A previous mount or slower earlier query must not replace newer evidence.
      if (request !== storageStatusRequest) return;
      const current = status && typeof status === "object" ? status : empty;
      storageStatusSnapshot = { ...current, ...(isClientStore ? { panelCapacity: panelStorageCapacity() } : {}) };
      setStorageStatus(storageStatusSnapshot);
    };
    return Promise.resolve().then(() => api.storageStatus?.()).then(accept, () => accept(empty));
  }, []);

  // Respaldo que dejan «Importar JSON» y «Empezar de cero» (solo en Pages/localStorage).
  const refreshBackup = useCallback(() => {
    if (!isClientStore || !api.backupInfo) {
      setBackup(null);
      return;
    }
    setBackup(api.backupInfo());
  }, []);

  const refreshCopies = useCallback(() => {
    const listed = api.listBackupCopies?.();
    if (!listed) {
      setCopies([]);
      return;
    }
    Promise.resolve(listed).then(
      (rows) => setCopies(Array.isArray(rows) ? rows : []),
      () => setCopies([]),
    );
  }, []);

  useEffect(() => {
    setInspection(null);
    refreshBackup();
    refreshCopies();
    // La primera estimate() suele devolver 0 B hasta que IndexedDB asienta las copias.
    refreshStorage();
    const later = window.setTimeout(() => { refreshStorage(); }, 800);
    return () => window.clearTimeout(later);
  }, [refreshBackup, refreshCopies, refreshStorage, state]);
  const blocker = importBlocker({ replaceAll, fileName });
  const storageCopy = storageStatusCopy(storageStatus);
  const localCapacity = isClientStore ? panelCapacityCopy(storageStatus?.panelCapacity) : null;
  // Un hogar vacío no pisa el respaldo que ya hay (clientStore), así que solo
  // se avisa de reemplazarlo cuando lo de ahora tiene algo anotado.
  const confirmText = (kind) => destructiveConfirm(kind, {
    cloudOn,
    clientStore: isClientStore,
    backup,
    replacesBackup: Boolean(backup && isClientStore && api.exportModel && !isBlankHousehold(api.exportModel())),
  });

  async function importJsonFile(file) {
    if (!file) return;
    if (!replaceAll) {
      throw new Error("Marca «Reemplazar todo» para restaurar el JSON");
    }
    if (!window.confirm(confirmText("import"))) return;
    const text = await readFileAsText(file);
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error("JSON no válido");
    }
    // Con la nube activa, traer antes su última versión: si no, el reemplazo
    // se uniría con lo que otro aparato subió y este no había visto (AUD-052).
    if (isClientStore) {
      const motivo = await prepareReplace();
      if (motivo) throw new Error(motivo);
    }
    await save(() => api.importModel(parsed, { replace: true }));
    refreshBackup();
    refreshCopies();
  }

  async function inspectCopy(id = null) {
    setInspection(null);
    try {
      const result = await clientApi.inspectBackup(id);
      setInspection({ id, ...result, error: "" });
    } catch (error) {
      setInspection({ id, error: error.message || "No pude leer la copia." });
    }
  }
  function inspectionText(id = null) {
    if (!inspection || inspection.id !== id) return null;
    return (
      <small role="status" className="hint">
        {inspection.error
          ? `No se verificó: ${inspection.error}`
          : `Lectura y cálculo verificados · ${cuenta(inspection.txnCount, "movimiento", "movimientos")} · ${cuenta(inspection.accountCount, "cuenta", "cuentas")}${backupStamp(inspection.savedAt) ? ` · ${backupStamp(inspection.savedAt)}` : ""}. No se restauró ni se modificaron tus datos.`}
      </small>
    );
  }

  async function restoreCopy(copy) {
    if (!api.restoreBackupCopy) return;
    if (!window.confirm(confirmText("restore"))) return;
    await save(() => api.restoreBackupCopy(copy.id || copy.day));
    refreshBackup();
    refreshCopies();
  }

  return (
    <div className="tus-datos" aria-busy={recovery.busy || undefined}>
      <p>
        {isClientStore
          ? (cloudOn
            ? "Tus datos se guardan en la nube con tu cuenta y llegan a tus otros aparatos. Descarga un JSON de vez en cuando como respaldo."
            : "Tus datos están solo en este navegador. Si borras los datos del sitio, se pierden. Entra a tu cuenta para guardarlos en la nube, o descarga un JSON como respaldo.")
          : "Un hogar en este servidor · datos locales. Copia de seguridad: detén la app y copia data/panel.db."}
      </p>
      <section className="tus-datos-almacen" aria-labelledby="almacen-navegador">
        <h2 id="almacen-navegador">Almacenamiento de este navegador</h2>
        <p className="hint" role="status">{storageCopy.persist}</p>
        {storageCopy.usage ? (
          <div className="hint" aria-label="Cuota general del sitio: caché y bases del navegador">
            <span className="muted">Cuota general del sitio</span>
            <p className="hint">{storageCopy.usage}</p>
          </div>
        ) : null}
        {localCapacity?.local ? <p className="hint" data-local-capacity>{localCapacity.local}</p> : null}
        {localCapacity?.cloud ? <p className="hint" data-cloud-capacity>{localCapacity.cloud}</p> : null}
        {localCapacity?.warning ? <p className="s-problem" role="status">{localCapacity.warning}</p> : null}
        {storageStatus?.canPersist && storageStatus.persisted !== true ? (
          <div className="gap">
            <button
              type="button"
              className="button ghost"
              disabled={storageBusy || recovery.busy}
              onClick={() => {
                setStorageBusy(true);
                setStorageNote("");
                Promise.resolve(api.requestPersistentStorage?.())
                  .then((result) => {
                    if (!result?.supported) {
                      setStorageNote("Este navegador no deja pedir almacenamiento persistente.");
                    } else if (result.granted) {
                      setStorageNote("El navegador concedió el almacenamiento persistente.");
                    } else {
                      setStorageNote("El navegador no concedió el almacenamiento persistente.");
                    }
                    refreshStorage();
                  })
                  .catch(() => {
                    setStorageNote("No se pudo pedir el almacenamiento persistente.");
                    refreshStorage();
                  })
                  .finally(() => setStorageBusy(false));
              }}
            >
              Pedir almacenamiento persistente
            </button>
          </div>
        ) : null}
        {storageNote ? <p className="hint" role="status">{storageNote}</p> : null}
      </section>
      <div className="gap">
        <button type="button" className="button" onClick={() => downloadXlsx().catch((error) => alert(error.message || "No se pudo exportar"))}>
          Descargar Excel
        </button>
        <button type="button" className="button ghost" onClick={() => downloadJson().catch((error) => alert(error.message || "No se pudo exportar"))}>
          Descargar JSON
        </button>
        {isClientStore && resetHref ? (
          <a className="button ghost" href={resetHref}>Empezar de cero en Ajustes →</a>
        ) : null}
      </div>

      {backup ? (
        <div className="backup-notice" role="status">
          <span className="backup-notice-text">
            <strong>Hay un respaldo recuperable</strong>
            {backup.label ? ` (${backup.label})` : ""}
            {backupStamp(backup.savedAt) ? ` del ${backupStamp(backup.savedAt)}` : ""}. Restaurarlo devuelve el hogar
            tal como estaba justo antes de esa operación.
            {inspectionText()}
          </span>
          <button type="button" className="button ghost" disabled={recovery.busy} onClick={() => recovery.run(() => inspectCopy())}>
            Probar respaldo
          </button>
          <button
            type="button"
            className="button"
            disabled={recovery.busy}
            onClick={() => recovery.run(async () => {
              if (!window.confirm(confirmText("restore"))) return;
              try {
                await save(() => api.restoreBackup());
                refreshBackup();
                refreshCopies();
              } catch { /* save() exposes the error. */ }
            })}
          >
            Deshacer
          </button>
          <button
            type="button"
            className="button ghost"
            disabled={recovery.busy}
            onClick={() => recovery.run(async () => {
              if (!window.confirm("¿Descartar el respaldo? Deja de poder deshacerse.")) return;
              try { await save(() => api.discardBackup()); refreshBackup(); }
              catch { /* save() exposes the error. */ }
            })}
          >
            Descartar
          </button>
        </div>
      ) : null}

      <h2 id="respaldos">Respaldos</h2>
      <p className="hint">
        Se guarda sola una copia al día cuando hay cambios: las últimas 7, y la última de cada semana durante 8 semanas.
        Un hogar vacío no las reemplaza.
      </p>
      {copies.length === 0 ? (
        <p className="hint">Todavía no hay copias automáticas.</p>
      ) : (
        <ul className="ayuda-respaldos">
          {copies.map((copy, index) => (
            <li key={copy.id || copy.day} className="ayuda-respaldo">
              <span className="ayuda-respaldo-text">
                <strong>{backupStamp(copy.savedAt) || copy.day}</strong>
                {" · "}
                {copy.txnCount == null
                  ? "copia de la base"
                  : cuenta(copy.txnCount, "movimiento", "movimientos")}
                {index === 0 && inspectionText(copy.id || copy.day)}
              </span>
              {isClientStore && index === 0 ? (
                <button type="button" className="button ghost" disabled={recovery.busy} onClick={() => recovery.run(() => inspectCopy(copy.id || copy.day))}>
                  Probar copia
                </button>
              ) : null}
              <button type="button" className="button" disabled={recovery.busy} onClick={() => recovery.run(() => restoreCopy(copy).catch((error) => alert(error.message || "No se pudo restaurar")))}>
                Restaurar esta copia
              </button>
            </li>
          ))}
        </ul>
      )}

      <h2 id="importar">Importar JSON</h2>
      <p className="hint">Mismo formato que «Descargar JSON». Reemplazar todo borra lo actual{cloudOn ? ", también en la nube y en tus otros aparatos" : ""}.</p>
      <div className="gap ayuda-import-row">
        <label className="check">
          <input
            type="checkbox"
            checked={replaceAll}
            disabled={recovery.busy}
            onChange={(event) => setReplaceAll(event.target.checked)}
          />
          Reemplazar todo
        </label>
        <input
          ref={fileRef}
          className="ayuda-file"
          type="file"
          accept="application/json,.json"
          disabled={recovery.busy}
          aria-label="Archivo JSON"
          onChange={(event) => setFileName(event.target.files?.[0]?.name || "")}
        />
        <button
          type="button"
          className="button ghost"
          disabled={recovery.busy || Boolean(blocker)}
          onClick={() => recovery.run(async () => {
            const file = fileRef.current?.files?.[0];
            if (!file) {
              alert("Elige un archivo JSON");
              return;
            }
            try {
              await importJsonFile(file);
              if (fileRef.current) fileRef.current.value = "";
              setFileName("");
              setReplaceAll(false);
            } catch (error) { alert(error.message || "No se pudo importar"); }
          })}
        >
          Importar
        </button>
      </div>
      <p className="hint ayuda-import-state" role="status">
        {recovery.busy ? "Procesando la operación de datos…" : blocker || `Listo para importar «${fileName}».${isClientStore ? " Antes de reemplazar se guarda un respaldo que puedes deshacer." : ""}`}
      </p>
    </div>
  );
}
