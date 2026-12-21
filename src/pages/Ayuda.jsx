import { useCallback, useEffect, useRef, useState } from "react";
import { api, isClientStore } from "../api";
import { isBlankHousehold } from "../clientStore";
import { downloadHouseholdJson } from "../downloadBackup";
import { Edit } from "../ui";
import useSyncStatus from "../sync/useSyncStatus.js";
import { amPm, cuenta } from "../format";
import { cloudOnFor, collectGaps, destructiveConfirm, importBlocker } from "../ayudaStats";
import "./ayuda.css";

async function downloadJson() {
  await downloadHouseholdJson();
}

async function downloadXlsx() {
  if (!isClientStore) {
    window.location.href = "/api/export.xlsx";
    return;
  }
  const { buildWorkbook } = await import("../../server/export.js");
  const state = await api.state();
  const buffer = await buildWorkbook(state);
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "panel-financiero.xlsx";
  link.click();
  URL.revokeObjectURL(url);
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

export default function Ayuda({ state, save }) {
  const fileRef = useRef(null);
  const sync = useSyncStatus();
  const cloudOn = isClientStore && cloudOnFor(sync);
  const storageLabel = !isClientStore ? "Servidor local" : cloudOn ? "En la nube con tu cuenta" : "Solo en este navegador";
  const [replaceAll, setReplaceAll] = useState(false);
  const [backup, setBackup] = useState(null);
  const [copies, setCopies] = useState([]);
  const [fileName, setFileName] = useState("");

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
    refreshBackup();
    refreshCopies();
  }, [refreshBackup, refreshCopies, state]);
  const gaps = collectGaps(state);
  const incomplete = state.debts.rows.filter((debt) => debt.incomplete);
  const blocker = importBlocker({ replaceAll, fileName });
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
    await save(() => api.importModel(parsed, { replace: true }));
    refreshBackup();
    refreshCopies();
  }

  async function restoreCopy(copy) {
    if (!api.restoreBackupCopy) return;
    if (!window.confirm(confirmText("restore"))) return;
    await save(() => api.restoreBackupCopy(copy.id || copy.day));
    refreshBackup();
    refreshCopies();
  }

  return (
    <main className="tower help ayuda-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Herramientas</p>
          <h1>Guía</h1>
        </div>
        <p className="sub tower-brief">Los campos en amarillo los escribes tú; el resto se calcula solo</p>
      </header>

      <section className="ops-strip ops-strip-compact" aria-label="Estado de ayuda">
        <article className={`ops-cell ${gaps.length ? "ops-warn" : "ops-good"}`}>
          <div className="ops-label">Datos que faltan</div>
          <div className="ops-value">{gaps.length}</div>
          <div className="ops-meta">{gaps.length ? "La lista está abajo" : "Todo completo"}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Hogar</div>
          <div className="ops-value ops-value-sm">{state.household.name || "—"}</div>
          <div className="ops-meta">{storageLabel}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Mes activo</div>
          <div className="ops-value ops-value-sm">{state.activeMonth?.label || "—"}</div>
          <div className="ops-meta">{state.dashboard.freeLabel ? `Sin deudas cerca de ${state.dashboard.freeLabel}` : "—"}</div>
        </article>
        <article className={`ops-cell ${incomplete.length ? "ops-warn" : "ops-good"}`}>
          <div className="ops-label">Deudas incompletas</div>
          <div className="ops-value">{incomplete.length}</div>
          <div className="ops-meta">Les falta saldo, interés, mínimo o día</div>
        </article>
      </section>

      <section className="traffic-board" aria-label="Checklist rápido">
        <span className={`traffic-chip ${gaps.length ? "traffic-warn" : "traffic-ok"}`}>{gaps.length ? (gaps.length === 1 ? "Falta 1 dato" : `Faltan ${gaps.length} datos`) : "Nada falta"}</span>
        <span className={`traffic-chip ${incomplete.length ? "traffic-warn" : "traffic-ok"}`}>{incomplete.length ? cuenta(incomplete.length, "deuda incompleta", "deudas incompletas") : "Deudas completas"}</span>
        <span className={`traffic-chip ${cloudOn ? "traffic-ok" : ""}`}>{cloudOn ? "En la nube" : "Solo este aparato"}</span>
      </section>

      <ol>
        <li><a href="#/deudas">Pasivos</a>: anota el saldo, el interés al año (%), el pago mínimo y el día límite de cada deuda.</li>
        <li><a href="#/mes">Mes</a>: anota cada movimiento con el mismo nombre que la deuda o categoría, así se cuenta en el lugar correcto.</li>
        <li><a href="#/presupuesto">Presupuesto</a>: planea el mes completo o cada semana (1 a 4). Si un gasto fijo tiene día de pago, aparece en Próximos.</li>
        <li><a href="#/cheque">Cheque</a>: calcula cuánto puedes gastar por semana hasta tu próximo cobro. Es una prueba: no cambia tus datos.</li>
        <li><a href="#/simulador">Simulador</a>: prueba un pago extra al mes con Avalancha (primero el interés más alto) o Bola de nieve (primero el saldo más chico).</li>
        <li>En Panorama, «Automático» usa el mes de hoy. Los meses viejos están en Mes y en Anual.</li>
        <li>El menú lateral agrupa las páginas en Flujo, Patrimonio y Herramientas, con atajos a páginas relacionadas. La lista completa de atajos está en <a href="#/ajustes">Ajustes</a>. El orden y lo que ocultas se guarda solo en este navegador.</li>
        <li>Atajos: <kbd className="kbd">⌘</kbd>/<kbd className="kbd">Ctrl</kbd><kbd className="kbd">K</kbd> buscar página · <kbd className="kbd">n</kbd> ir a hoy · <kbd className="kbd">f</kbd> filtrar · <kbd className="kbd">⌘</kbd>/<kbd className="kbd">Ctrl</kbd><kbd className="kbd">Z</kbd> deshacer la última baja.</li>
      </ol>
      <h2 id="que-falta">Qué falta</h2>
      {gaps.length === 0 ? (
        <p className="suggest good">No falta nada.</p>
      ) : (
        gaps.map((gap) => (
          <p key={gap.key} className="suggest ayuda-gap">
            <span>{gap.text}</span>
            <a className="ayuda-gap-link" href={gap.href}>{gap.link}</a>
          </p>
        ))
      )}
      <h2>Reglas</h2>
      <ul>
        <li>Un movimiento cuenta como pago de una deuda si se llama exactamente igual, en cualquier sección y también en el historial.</li>
        <li>Si cambias el nombre de un gasto fijo, solo cambia ahí. Para cambiar el nombre de una deuda, hazlo en Pasivos.</li>
        <li>No anotes como pago suelto algo que ya está en un mes: se contaría dos veces.</li>
        <li>Si pagas menos que el interés del mes, la deuda no baja.</li>
        <li>El Simulador empieza el día 1 del mes que viene, paga primero los mínimos y luego el extra. Cuando una deuda se termina, su mínimo pasa a la siguiente.</li>
        <li>En «Solo mínimo» el dinero de una deuda terminada no pasa a otra. Una deuda sin pago mínimo nunca se termina ahí.</li>
      </ul>
      <h2>Este hogar</h2>
      <div className="month-row herramientas-controls">
        <label className="herramientas-field">
          <span className="muted">Nombre</span>
          <Edit label="Nombre del hogar" value={state.household.name} onSave={(value) => save(() => api.patchSettings({ householdName: value }))} />
        </label>
      </div>
      <p>
        {isClientStore
          ? (cloudOn
            ? "Tus datos se guardan en la nube con tu cuenta y llegan a tus otros aparatos. Descarga un JSON de vez en cuando como respaldo."
            : "Tus datos están solo en este navegador. Si borras los datos del sitio, se pierden. Entra a tu cuenta para guardarlos en la nube, o descarga un JSON como respaldo.")
          : "Un hogar en este servidor · datos locales. Copia de seguridad: detén la app y copia data/panel.db."}
      </p>
      <div className="gap">
        <button type="button" className="button" onClick={() => downloadXlsx().catch((error) => alert(error.message || "No se pudo exportar"))}>
          Descargar Excel
        </button>
        <button type="button" className="button ghost" onClick={() => downloadJson().catch((error) => alert(error.message || "No se pudo exportar"))}>
          Descargar JSON
        </button>
        {isClientStore ? (
          <button
            type="button"
            className="button ghost"
            onClick={() => {
              if (!window.confirm(confirmText("reset"))) return;
              save(() => Promise.resolve(api.resetToSeed())).then(() => {
                refreshBackup();
                refreshCopies();
              }, () => {});
            }}
          >
            Empezar de cero
          </button>
        ) : null}
      </div>

      {backup ? (
        <div className="backup-notice" role="status">
          <span className="backup-notice-text">
            <strong>Hay un respaldo recuperable</strong>
            {backup.label ? ` (${backup.label})` : ""}
            {backupStamp(backup.savedAt) ? ` del ${backupStamp(backup.savedAt)}` : ""}. Restaurarlo devuelve el hogar
            tal como estaba justo antes de esa operación.
          </span>
          <button
            type="button"
            className="button"
            onClick={() => {
              if (!window.confirm(confirmText("restore"))) return;
              save(() => api.restoreBackup()).then(() => {
                refreshBackup();
                refreshCopies();
              }, () => {});
            }}
          >
            Deshacer
          </button>
          <button
            type="button"
            className="button ghost"
            onClick={() => {
              if (!window.confirm("¿Descartar el respaldo? Deja de poder deshacerse.")) return;
              save(() => api.discardBackup()).then(refreshBackup, () => {});
            }}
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
          {copies.map((copy) => (
            <li key={copy.id || copy.day} className="ayuda-respaldo">
              <span className="ayuda-respaldo-text">
                <strong>{backupStamp(copy.savedAt) || copy.day}</strong>
                {" · "}
                {copy.txnCount == null
                  ? "copia de la base"
                  : cuenta(copy.txnCount, "movimiento", "movimientos")}
              </span>
              <button type="button" className="button" onClick={() => restoreCopy(copy).catch((error) => alert(error.message || "No se pudo restaurar"))}>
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
            onChange={(event) => setReplaceAll(event.target.checked)}
          />
          Reemplazar todo
        </label>
        <input
          ref={fileRef}
          className="ayuda-file"
          type="file"
          accept="application/json,.json"
          aria-label="Archivo JSON"
          onChange={(event) => setFileName(event.target.files?.[0]?.name || "")}
        />
        <button
          type="button"
          className="button ghost"
          disabled={Boolean(blocker)}
          onClick={() => {
            const file = fileRef.current?.files?.[0];
            if (!file) {
              alert("Elige un archivo JSON");
              return;
            }
            importJsonFile(file)
              .then(() => {
                if (fileRef.current) fileRef.current.value = "";
                setFileName("");
                setReplaceAll(false);
              })
              .catch((error) => alert(error.message || "No se pudo importar"));
          }}
        >
          Importar
        </button>
      </div>
      <p className="hint ayuda-import-state" role="status">
        {blocker || `Listo para importar «${fileName}».${isClientStore ? " Antes de reemplazar se guarda un respaldo que puedes deshacer." : ""}`}
      </p>
    </main>
  );
}
