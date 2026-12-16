import { money } from "./format";
import { Fragment, useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { panelRemote } from "./panelRemote";
import { lockStore, currentRevision, refreshStore, previewLegacy, clientApi, connectStore, legacyData, previewBackup } from "./clientStore";

// Only the publishable key belongs in the public bundle. RLS enforces ownership.
const db = createClient("https://mdskrjjchejkifjvcdgr.supabase.co", "sb_publishable_RfcEUIzNYRSJuk6zft6rhQ_9YpUV3y9", {
  auth: { persistSession: false, detectSessionInUrl: false, autoRefreshToken: true }
});

const adapter = panelRemote(db);

export function Cloud({ children }) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const { data: { subscription } } = db.auth.onAuthStateChange(event => {
      if (event !== "SIGNED_OUT") return;
      lockStore();
      setEmail("");
      setNotice("");
      setError("Sesión cerrada. Vuelve a entrar para ver tus datos.");
    });
    return () => subscription.unsubscribe();
  }, []);
  const [generation, setGeneration] = useState(0);
  const [notice, setNotice] = useState("");
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    if (!email) return;
    let active = true;
    let checking = false;
    async function check() {
      if (document.hidden || checking) return;
      checking = true;
      try {
        const [head] = await adapter.list(1);
        if (active && head?.revision > currentRevision()) setNotice("Hay cambios en otro dispositivo. Pulsa Sincronizar.");
      } catch {
        if (active) setNotice("No se pudo comprobar si hay cambios. Pulsa Sincronizar para reintentar.");
      } finally { checking = false; }
    }
    const timer = setInterval(check, 60000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", check);
    };
  }, [email, generation]);

  async function sync() {
    if (!confirm("¿Cargar la última versión? Si hay cambios, se cerrarán los formularios sin guardar.")) return;
    setSyncing(true);
    try {
      const changed = await refreshStore();
      if (changed) setGeneration(n => n + 1);
      setNotice(changed ? "Se cargó la versión " + currentRevision() : "El panel está al día.");
    } catch (e) { setNotice(e.message); }
    finally { setSyncing(false); }
  }

  async function login(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const { data, error } = await db.auth.signInWithPassword({
        email: form.get("email").trim(), password: form.get("password")
      });
      if (error) throw new Error("No se pudo iniciar sesión. Revisa tus credenciales y conexión.");
      connectStore(adapter, await adapter.read());
      setEmail(data.user.email);
    } catch (e) {
      setError(e.message);
    } finally { setBusy(false); }
  }
  if (email) return <>
    <div className="cloud-bar">
      <span role="status">{notice}</span>
      <span>Panel privado · {email}</span>
      <button type="button" className="button ghost" disabled={syncing} onClick={sync}>{syncing ? "Consultando…" : "Sincronizar"}</button>
      <button type="button" className="button ghost" onClick={async () => {
        lockStore();
        setEmail("");
        setBusy(true);
        try { await db.auth.signOut({ scope: "local" }); } finally { location.reload(); }
      }}>Cerrar sesión</button>
    </div>
    <Fragment key={generation}>{children}</Fragment>
  </>;
  return <main className="cloud-login">
    <h1>Panel financiero</h1>
    <p>Entra con tu cuenta de Supabase Auth para cargar la última versión.</p>
    <form onSubmit={login}>
      <label>Correo<input name="email" type="email" autoComplete="username" required /></label>
      <label>Contraseña<input name="password" type="password" autoComplete="current-password" required /></label>
      <button className="button" disabled={busy}>{busy ? "Cargando…" : "Entrar"}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    <p>Tu sesión se cierra al recargar. Los datos del navegador anterior se conservan sin subirlos.</p>
  </main>;
}

export function Backups({ save }) {
  const [versions, setVersions] = useState([]);
  const [preview, setPreview] = useState(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  function compare(model, source) {
    setMessage("");
    const current = previewBackup(clientApi.exportModel());
    const next = previewBackup(model);
    setPreview({ current, next, source });
  }
  async function restore() {
    if (!confirm("¿Guardar esta copia como nueva versión en tu cuenta? Reemplazará la vista actual.")) return;
    setBusy(true);
    try {
      await save(() => clientApi.restore(preview.next.model, preview.next.revision));
      setVersions([]);
      setPreview(null);
      setMessage("Copia guardada. Verifica tus saldos al volver a entrar.");
    } catch (e) { setMessage(e.message); }
    finally { setBusy(false); }
  }
  return <section>
    <h2>Recuperación</h2>
    <p>Guarda tus archivos JSON en privado. Contienen los datos completos sin cifrar.</p>
    {message && <p role="status">{message}</p>}
    {preview && <section aria-label="Comparar copia">
      <h3>Revisar {preview.source}</h3>
      <p>La copia sustituirá todos los datos de esta cuenta. No se combinarán los movimientos.</p>
      <div style={{overflowX:"auto"}}>
        <table>
          <thead><tr><th>Concepto</th><th>Actual</th><th>Copia</th></tr></thead>
          <tbody>
            {["Deudas", "Cuentas", "Movimientos", "Posibles duplicados"].map((label,i) =>
              <tr key={label}><th scope="row">{label}</th><td>{preview.current.counts[i]}</td><td>{preview.next.counts[i]}</td></tr>)}
            {["Deuda total", "Liquidez", "Ahorros", "Inversiones", "Patrimonio neto"].map((label,i) =>
              <tr key={label}><th scope="row">{label}</th><td>{money(preview.current.amounts[i])}</td><td>{money(preview.next.amounts[i])}</td></tr>)}
          </tbody>
        </table>
      </div>
      <button className="button" disabled={busy} onClick={restore}>Guardar copia en mi cuenta</button>
      <button className="button ghost" disabled={busy} onClick={() => setPreview(null)}>Cancelar</button>
    </section>}
    <fieldset disabled={busy || !!preview}>
    <button className="button ghost" onClick={() => {
      try {
        const raw = legacyData();
        if (raw === null) return setMessage("No hay datos anteriores en este navegador.");
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
        link.download = "panel-anterior.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      } catch { setMessage("No hay acceso al almacenamiento local."); }
    }}>Descargar copia local anterior</button>
    <button type="button" className="button ghost" onClick={() => {
      try {
        setMessage("");
        setPreview({ current: previewBackup(clientApi.exportModel()), next: previewLegacy(), source: "datos de este navegador" });
      } catch (e) { setMessage(e.message); }
    }}>Revisar datos de este navegador</button>
    <label>Importar JSON del panel <input type="file" accept=".json" onChange={async event => {
      const file = event.target.files[0];
      event.target.value = "";
      if (!file) return;
      try {
        if (file.size > 8000000) throw new Error("Archivo demasiado grande");
        compare(JSON.parse(await file.text()), file.name);
      } catch (e) { alert("No se pudo importar. " + e.message); }
    }} /></label>
    <button className="button ghost" onClick={async () => {
      try {
        const data = await adapter.list();
        setVersions(data);
        setMessage(data.length ? "" : "Aún no hay versiones guardadas.");
      } catch (e) { setMessage(e.message); }
    }}>Ver últimas 10 versiones</button>
    {versions.map(row => <p key={row.revision}>
      <button className="button ghost" onClick={async () => {
        try {
          const version = await adapter.read(row.revision);
          if (!version) throw new Error("La versión ha caducado.");
          compare(version.model, "versión " + row.revision);
        } catch (e) { alert(e.message); }
      }}>Restaurar v{row.revision} · {new Date(row.saved_at).toLocaleString()}</button>
    </p>)}
    </fieldset>
  </section>;
}
