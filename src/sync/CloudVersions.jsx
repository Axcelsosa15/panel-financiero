import { useState } from "react";
import { listCloudVersions, restoreCloudVersion } from "./cloud.js";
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
 * recientes y la última de cada día (30 días). Volver crea una versión nueva,
 * así que lo de ahora queda en la lista y se puede deshacer volviendo a ella.
 */
export default function CloudVersions() {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  async function load() {
    setBusy(true);
    setError("");
    try {
      setRows(await listCloudVersions());
    } catch (failure) {
      setError(failure?.message || "No se pudo leer la lista.");
    } finally {
      setBusy(false);
    }
  }

  async function restore(row) {
    const ok = window.confirm(
      `Vas a volver a la versión del ${stamp(row.savedAt)}.\n\n`
      + "Lo de ahora se reemplaza en este aparato y en la nube, y tus otros aparatos lo reciben al sincronizar. "
      + "No se pierde: queda un respaldo en Guía y lo de ahora sigue en esta lista para volver a él.\n\n¿Seguir?",
    );
    if (!ok) return;
    setBusy(true);
    setError("");
    setDone("");
    try {
      await restoreCloudVersion(row.revision);
      setDone(`Listo: volviste a la versión del ${stamp(row.savedAt)}.`);
      setRows(await listCloudVersions());
    } catch (failure) {
      setError(failure?.message || "No se pudo volver a esa versión.");
    } finally {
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
            <li key={row.revision}>
              <span>
                <strong>{stamp(row.savedAt)}</strong>
                {row.device ? <span className="s-muted"> · {row.device}</span> : null}
                {row.changed ? <span className="s-muted"> · cambió: {row.changed}</span> : null}
              </span>
              {row.isCurrent
                ? <span className="s-muted">Lo de ahora</span>
                : <button className="s-ghost s-small" type="button" disabled={busy} onClick={() => restore(row)}>Volver a esta</button>}
            </li>
          ))}
        </ul>
      ) : null}
      {done ? <p role="status">{done}</p> : null}
      {error ? <p className="s-error" role="alert">{error}</p> : null}
      <button className="s-link-btn" type="button" onClick={() => setOpen(false)}>Cerrar</button>
    </div>
  );
}
