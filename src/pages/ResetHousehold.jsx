import { useRef, useState } from "react";
import { api, isClientStore } from "../api";
import { sameValue } from "../sync/merge.js";
import { downloadHouseholdJson } from "../downloadBackup";
import { getConfig, getStatus, syncNow } from "../sync/cloud.js";
import useSyncStatus from "../sync/useSyncStatus.js";
import { RESET_PHRASE, resetBlocker } from "../ajustesStats";

/** Reinicia el hogar activo mediante el mismo camino seguro que ya usa el almacén. */
export default function ResetHousehold({ save }) {
  const sync = useSyncStatus();
  const [open, setOpen] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const snapshot = useRef(null);
  const locked = useRef(false);
  const supported = isClientStore && typeof api.resetToSeed === "function" && typeof save === "function";
  const configured = isClientStore && Boolean(getConfig());
  const cloud = configured || Boolean(sync.email);
  const check = (status = sync, value = phrase) => resetBlocker({
    supported, configured: isClientStore && Boolean(getConfig()), status,
    online: globalThis.navigator?.onLine !== false, phrase: value,
  });
  const blocker = check();
  const cancel = () => {
    snapshot.current = null;
    setOpen(false);
    setPhrase("");
  };

  function review() {
    setError("");
    setMessage("");
    try {
      snapshot.current = { model: api.exportModel(), email: getStatus().email || "" };
      setOpen(true);
      setPhrase("");
    } catch (err) {
      setError(err.message || "No se pudo leer el hogar. No se cambió nada.");
    }
  }

  async function reset(event) {
    event.preventDefault();
    if (locked.current || !open) return;
    const reason = check(getStatus());
    if (reason) { setError(reason); return; }
    locked.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    let changed = false;
    try {
      if (cloud) await syncNow();
      const current = getStatus();
      const blocked = check(current);
      if (blocked) throw new Error(blocked);
      if (!snapshot.current || snapshot.current.email !== (current.email || "") ||
          !sameValue(snapshot.current.model, api.exportModel())) {
        cancel();
        throw new Error("Los datos o la cuenta cambiaron. Revisa el hogar y vuelve a confirmar; no se borró nada.");
      }
      await save(() => api.resetToSeed());
      changed = true;
      const emptied = api.exportModel();
      cancel();
      if (cloud) {
        await syncNow();
        if (getStatus().state !== "ok" || !sameValue(emptied, api.exportModel())) {
          setMessage("Se reinició este navegador, pero no se pudo confirmar que el hogar en la nube esté vacío. Revisa la sincronización y los otros dispositivos antes de continuar.");
          return;
        }
      }
      setMessage("Hogar reiniciado. Puedes empezar de cero. Tu respaldo recuperable está en Guía → Respaldos.");
    } catch (err) {
      setError(changed ? "Se reinició este navegador, pero falta verificar la nube. Revisa la sincronización." : (err.message || "No se pudo reiniciar el hogar."));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="panel ajustes-danger" id="zona-de-riesgo" aria-labelledby="reset-heading">
      <h2 id="reset-heading">Zona de riesgo</h2>
      <div className="ajustes-reset-intro">
        <div>
          <h3>Borrar todos los datos</h3>
          <p className="hint">Deja vacío tu hogar activo: cuentas, movimientos, deudas, pagos, presupuestos, metas e historial financiero. También se borran el nombre del hogar, las categorías que agregaste y tus ajustes: reglas del banco, topes, retos, vistas guardadas, horario de avisos y fondo de emergencia. Vuelven las categorías iniciales. Conserva tu acceso y las preferencias visuales.</p>
          <p className="hint">{cloud ? "El reinicio se sincroniza con tu cuenta y tus otros dispositivos. Cierra otras sesiones del panel y sincroniza antes de confirmar." : "Solo afecta los datos del hogar de este navegador."} No elimina tu cuenta ni las copias de seguridad existentes; no es un borrado permanente de los respaldos.</p>
          {cloud && sync.email ? <p className="hint">Cuenta activa: {sync.email}</p> : null}
          <p className="hint">Se guarda un respaldo recuperable antes del reinicio. También puedes descargar una copia independiente.</p>
        </div>
        {supported && !open ? <button type="button" className="ajustes-danger-button" disabled={busy || Boolean(check(sync, RESET_PHRASE))} onClick={review}>Borrar todos mis datos…</button> : null}
      </div>
      {!supported || check(sync, RESET_PHRASE) ? <p className="hint" role="status">{check(sync, RESET_PHRASE)}</p> : null}
      {open ? (
        <form className="ajustes-reset-confirm" onSubmit={reset}>
          <strong>Confirma que quieres empezar de cero.</strong>
          <label htmlFor="reset-phrase">Escribe {RESET_PHRASE}</label>
          <input id="reset-phrase" className="edit" value={phrase} onChange={(event) => setPhrase(event.target.value)} autoComplete="off" autoCorrect="off" spellCheck={false} disabled={busy}/>
          <div className="ajustes-reset-actions">
            <button type="button" className="button ghost" disabled={busy} onClick={() => downloadHouseholdJson().catch(err => setError(err.message || "No se pudo descargar"))}>Descargar JSON</button>
            <button type="button" className="button ghost" disabled={busy} onClick={cancel}>Cancelar</button>
            <button type="submit" className="ajustes-danger-button" disabled={busy || Boolean(blocker)}>{busy ? "Reiniciando…" : "Confirmar borrado"}</button>
          </div>
        </form>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
      {message ? <p role="status">{message}</p> : null}
    </section>
  );
}
