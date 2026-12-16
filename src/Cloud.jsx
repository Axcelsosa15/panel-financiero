import { money } from "./format";
import { useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { clientApi, connectStore, legacyData, previewBackup } from "./clientStore";

// Only the publishable key belongs in the public bundle. RLS enforces ownership.
const db = createClient("https://mdskrjjchejkifjvcdgr.supabase.co", "sb_publishable_RfcEUIzNYRSJuk6zft6rhQ_9YpUV3y9", {
  auth: { persistSession: false, detectSessionInUrl: false, autoRefreshToken: true }
});

const table = () => db.from("panel_revisions");
const adapter = {
  async insert(revision, model) {
    const { error } = await table().insert({ revision, model });
    if (error?.code === "23505") throw new Error("Otra sesión guardó primero. Vuelve a entrar para cargar los cambios antes de editar.");
    if (error) throw new Error("No se confirmó el guardado. Comprueba tu conexión y vuelve a entrar.");
  }
};

async function readRevision(number) {
  let query = table().select("revision,model").order("revision", { ascending: false }).limit(1);
  if (number != null) query = query.eq("revision", number);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error("No se pudo cargar el panel. Vuelve a entrar.");
  return data;
}

export function Cloud({ children }) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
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
      connectStore(adapter, await readRevision());
      setEmail(data.user.email);
    } catch (e) {
      setError(e.message);
    } finally { setBusy(false); }
  }
  if (email) return <>
    <div className="cloud-bar">
      <span>Panel privado · {email}</span>
      <button type="button" className="button ghost" onClick={async () => {
        try { await db.auth.signOut({ scope: "local" }); } finally { location.reload(); }
      }}>Cerrar sesión</button>
    </div>
    {children}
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
    <button className="button ghost" onClick={() => {
      try {
        const raw = legacyData();
        if (raw === null) return setError("No hay datos anteriores en este navegador.");
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
        link.download = "panel-anterior.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      } catch { setError("No hay acceso al almacenamiento local."); }
    }}>Descargar copia local anterior</button>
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
      const { data, error } = await table().select("revision,saved_at").order("revision", {ascending:false}).limit(10);
      if (error) return alert("No se pudo consultar el historial.");
      if (!data.length) return alert("Aún no hay versiones guardadas.");
      setVersions(data);
    }}>Ver últimas 10 versiones</button>
    {versions.map(row => <p key={row.revision}>
      <button className="button ghost" onClick={async () => {
        try {
          const version = await readRevision(row.revision);
          if (!version) throw new Error("La versión ha caducado.");
          compare(version.model, "versión " + row.revision);
        } catch (e) { alert(e.message); }
      }}>Restaurar v{row.revision} · {new Date(row.saved_at).toLocaleString()}</button>
    </p>)}
    </fieldset>
  </section>;
}
