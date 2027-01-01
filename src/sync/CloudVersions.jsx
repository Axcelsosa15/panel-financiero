import { useRef, useState } from "react";
import { listCloudVersions, restoreCloudVersion } from "./cloud.js";
import { ProtectedCloudRestoreError } from "./versions.js";
import { amPm } from "../format.js";

function stamp(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  const day = date.toLocaleDateString("es", { weekday: "short", day: "numeric", month: "short" });
  const time = amPm(date.toLocaleTimeString("es", { hour: "numeric", minute: "2-digit", hour12: true }));
  return `${day}, ${time}`;
}

/**
 * Volver a una versión guardada en la nube. La nube guarda las 20 más
 * recientes y la última de cada día (30 días). Una restauración aceptada
 * crea una versión nueva; el historial protegido puede impedir volver a otra.
 */
export default function CloudVersions() {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  // Per-list evidence only. An explicit successful reload starts a new list;
  // it must not permanently ban a revision on another device or account.
  const [protectedRows,setProtectedRows]=useState({});
  const lock=useRef(false);

  async function load() {
    if(lock.current)return;
    lock.current=true;
    setBusy(true);
    setError("");
    setDone("");
    try {
      setRows(await listCloudVersions());
      setProtectedRows({});
    } catch (failure) {
      setError(failure?.message || "No se pudo leer la lista.");
    } finally {
      lock.current=false;
      setBusy(false);
    }
  }

  async function restore(row) {
    if(lock.current||row.isCurrent||protectedRows[row.revision])return;
    const ok = window.confirm(
      `Vas a volver a la versión del ${stamp(row.savedAt)}.\n\n`
      + "Lo de ahora se reemplaza en este aparato y en la nube, y tus otros aparatos lo reciben al sincronizar. "
      + "No se pierde: queda un respaldo en Guía y lo de ahora sigue en esta lista para volver a él.\n\n¿Seguir?",
    );
    if (!ok) return;
    lock.current=true;
    setBusy(true);
    setError("");
    setDone("");
    try {
      const restored=await restoreCloudVersion(row.revision);
      if(restored==null)throw new Error("No se confirmó la restauración. Recarga la lista.");
      setDone(`Listo: volviste a la versión del ${stamp(row.savedAt)}.`);
      // The old list no longer describes the current revision; if reloading
      // fails, leave only the confirmed result and the explicit reload action.
      setRows(null);
      setProtectedRows({});
      setRows(await listCloudVersions());
    } catch (failure) {
      if(failure instanceof ProtectedCloudRestoreError && failure.revision===row.revision)
        setProtectedRows(prev=>({...prev,[row.revision]:failure.reason}));
      setError(failure?.message || "No se pudo volver a esa versión.");
    } finally {
      lock.current=false;
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button className="s-link-btn" type="button" onClick={() => { setOpen(true); load(); }}>
        Volver a una versión guardada
      </button>
    );
  }

  return (
    <div className="s-stack s-cloud-versions" aria-label="Versiones guardadas en la nube">
      <p className="s-muted">La nube guarda las 20 versiones más recientes y la última de cada día del último mes.</p>
      {rows == null && busy ? <p className="s-muted">Leyendo versiones…</p> : null}
      {rows && rows.length === 0 ? <p className="s-muted">Todavía no hay versiones guardadas.</p> : null}
      {rows && rows.length > 0 ? (
        <ul className="s-cloud-version-list">
          {rows.map((row) => (
            <li key={row.revision} style={{flexWrap:"wrap"}}>
              <span style={{flex:"1 1 12rem"}}>
                <strong>{stamp(row.savedAt)}</strong>
                {row.device ? <span className="s-muted"> · {row.device}</span> : null}
                {row.changed ? <span className="s-muted"> · cambió: {row.changed}</span> : null}
              </span>
              {row.isCurrent
                ? <span className="s-muted" style={{flexShrink:0,maxWidth:"100%"}}>Lo de ahora</span>
                : protectedRows[row.revision]
                  ? <span className="s-muted" style={{flexShrink:0,maxWidth:"100%"}} title="Historial protegido" aria-label="No restaurable: historial protegido">No restaurable</span>
                  : <button className="s-ghost" type="button" style={{flexShrink:0,maxWidth:"100%"}} disabled={busy} onClick={() => restore(row)}>Volver a esta</button>}
            </li>
          ))}
        </ul>
      ) : null}
      {done ? <p role="status">{done}</p> : null}
      {error ? <p className="s-error" role="alert">{error}</p> : null}
      <div className="s-actions-inline">
        <button className="s-link-btn" type="button" disabled={busy} onClick={load}>Recargar lista</button>
        <button className="s-link-btn" type="button" disabled={busy} onClick={() => setOpen(false)}>Cerrar</button>
      </div>
    </div>
  );
}
