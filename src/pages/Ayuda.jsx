import { useCallback, useEffect, useRef, useState } from "react";
import { api, isClientStore } from "../api";
import { Edit } from "../ui";

async function downloadJson() {
  const model = isClientStore && api.exportModel ? api.exportModel() : null;
  if (!model) {
    window.location.href = "/api/export.json";
    return;
  }
  const blob = new Blob([JSON.stringify(model, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "panel-financiero.json";
  link.click();
  URL.revokeObjectURL(url);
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
  return date.toLocaleString("es", { dateStyle: "medium", timeStyle: "short" });
}

export default function Ayuda({ state, save }) {
  const fileRef = useRef(null);
  const [replaceAll, setReplaceAll] = useState(false);
  const [backup, setBackup] = useState(null);

  // Respaldo que dejan «Importar JSON» y «Empezar de cero» (solo en Pages/localStorage).
  const refreshBackup = useCallback(() => {
    if (!isClientStore || !api.backupInfo) {
      setBackup(null);
      return;
    }
    setBackup(api.backupInfo());
  }, []);

  useEffect(() => {
    refreshBackup();
  }, [refreshBackup, state]);
  const gaps = [];
  const incomplete = state.debts.rows.filter((debt) => debt.incomplete);
  if (incomplete.length) gaps.push(`Pasivos incompletos: ${incomplete.map((debt) => debt.name).join(", ")}. Falta balance, APR, pago mínimo o día límite.`);
  const noDue = state.budget.fijo.lines.filter((line) => line.dueDay == null);
  if (noDue.length) gaps.push(`Gastos fijos sin día de pago: ${noDue.map((line) => line.name).join(", ")}.`);
  for (const [group, title] of [["ingreso", "ingresos"], ["variable", "variables"], ["ahorro", "ahorro"], ["deuda", "pago de deuda"]]) {
    if (state.budget[group].lines.length === 0) gaps.push(`El presupuesto de ${title} está vacío.`);
  }
  if (state.settings.emergencyFund == null) gaps.push("El fondo de emergencia está vacío. Se llena en Movimientos.");
  if (state.dashboard.income === 0) gaps.push(`El mes en uso (${state.activeMonth?.label || "—"}) todavía no tiene ingresos.`);

  async function importJsonFile(file) {
    if (!file) return;
    if (!replaceAll) {
      throw new Error("Marca «Reemplazar todo» para restaurar el JSON");
    }
    if (!window.confirm("¿Reemplazar todos los datos con este JSON? No se puede deshacer.")) return;
    const text = await readFileAsText(file);
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error("JSON no válido");
    }
    await save(() => api.importModel(parsed, { replace: true }));
    refreshBackup();
  }

  return (
    <main className="tower help ayuda-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Herramientas · torre</p>
          <h1>Guía</h1>
        </div>
        <p className="sub tower-brief">Amarillo = editar · el resto se calcula</p>
      </header>

      <section className="ops-strip ops-strip-compact" aria-label="Estado de ayuda">
        <article className={`ops-cell ${gaps.length ? "ops-warn" : "ops-good"}`}>
          <div className="ops-label">Huecos</div>
          <div className="ops-value">{gaps.length}</div>
          <div className="ops-meta">{gaps.length ? "Revisar abajo" : "Todo listo"}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Hogar</div>
          <div className="ops-value ops-value-sm">{state.household.name || "—"}</div>
          <div className="ops-meta">{isClientStore ? "Pages · localStorage" : "Servidor local"}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Mes activo</div>
          <div className="ops-value ops-value-sm">{state.activeMonth?.label || "—"}</div>
          <div className="ops-meta">Libre {state.dashboard.freeLabel}</div>
        </article>
        <article className={`ops-cell ${incomplete.length ? "ops-warn" : "ops-good"}`}>
          <div className="ops-label">Pasivos incompletos</div>
          <div className="ops-value">{incomplete.length}</div>
          <div className="ops-meta">Balance / APR / mín / día</div>
        </article>
      </section>

      <section className="traffic-board" aria-label="Checklist rápido">
        <span className={`traffic-chip ${gaps.length ? "traffic-warn" : "traffic-ok"}`}>Huecos {gaps.length}</span>
        <span className={`traffic-chip ${incomplete.length ? "traffic-warn" : "traffic-ok"}`}>Incompletas {incomplete.length}</span>
        <span className="traffic-chip">{isClientStore ? "Pages" : "API local"}</span>
      </section>

      <ol>
        <li><a href="#/deudas">Pasivos</a>: balance, APR (%), mínimo y día límite.</li>
        <li><a href="#/mes">Mes</a>: anota con el mismo nombre que la deuda o categoría.</li>
        <li><a href="#/presupuesto">Presupuesto</a>: mes o semana 1–4; el día en fijos va a Próximos.</li>
        <li><a href="#/cheque">Cheque</a>: plan semanal de liquidez hasta el cobro (simulación temporal).</li>
        <li><a href="#/simulador">Simulador</a>: extra + Avalancha (APR) o Nieve (balance bajo).</li>
        <li>AUTO en Panorama = mes de hoy. Historial desde Mes o Anual.</li>
        <li>Panel lateral: Flujo · Patrimonio · Herramientas + Conexiones. Catálogo en <a href="#/ajustes">Ajustes</a>. Preferencias de orden/ocultar solo en este navegador.</li>
        <li>Atajos: <kbd className="kbd">⌘</kbd>/<kbd className="kbd">Ctrl</kbd><kbd className="kbd">K</kbd> salto · <kbd className="kbd">n</kbd> hoy · <kbd className="kbd">f</kbd> filtro · <kbd className="kbd">⌘</kbd>/<kbd className="kbd">Ctrl</kbd><kbd className="kbd">Z</kbd> deshacer la última baja.</li>
      </ol>
      <h2>Qué falta</h2>
      {gaps.length === 0 ? <p className="suggest good">Sin huecos.</p> : gaps.map((gap) => <p key={gap} className="suggest">{gap}</p>)}
      <h2>Reglas</h2>
      <ul>
        <li>Pago = deuda si el nombre coincide exacto (cualquier sección e historial).</li>
        <li>Renombrar categoría fijo solo mueve esa sección; renombra la deuda en Pasivos.</li>
        <li>Pagos sueltos duplican si ya están en un mes.</li>
        <li>Pago &lt; interés → la deuda no baja.</li>
        <li>Simulador: día 1 del mes siguiente; extra tras mínimos; sobrante de mínimo pasa a la siguiente.</li>
        <li>Solo mínimo: no reasigna. Sin mínimo: no liquida.</li>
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
          ? "Pages: primera visita = hogar vacío en este navegador (localStorage). Importa un JSON o empieza a cargar datos. Borrar datos del sitio vuelve al vacío."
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
              if (!window.confirm("¿Empezar de cero con un hogar vacío? Se guarda un respaldo para poder deshacerlo.")) return;
              save(() => Promise.resolve(api.resetToSeed())).then(refreshBackup, () => {});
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
              if (!window.confirm("¿Restaurar el respaldo? Se pierde lo que haya ahora en este navegador.")) return;
              save(() => api.restoreBackup()).then(refreshBackup, () => {});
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

      <h2 id="importar">Importar JSON</h2>
      <p className="hint">Mismo formato que «Descargar JSON». Reemplazar todo borra lo actual.</p>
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
        />
        <button
          type="button"
          className="button ghost"
          disabled={!replaceAll}
          onClick={() => {
            const file = fileRef.current?.files?.[0];
            if (!file) {
              alert("Elige un archivo JSON");
              return;
            }
            importJsonFile(file)
              .then(() => {
                if (fileRef.current) fileRef.current.value = "";
                setReplaceAll(false);
              })
              .catch((error) => alert(error.message || "No se pudo importar"));
          }}
        >
          Importar
        </button>
      </div>
    </main>
  );
}
