import { useState } from "react";
import { deviceCopies, forgetConfig, forgetDeviceCopies, getConfig, resolveFirstLink, saveConfig, signIn, signOut, signUp, syncNow } from "./cloud.js";
import useSyncStatus, { syncLabel } from "./useSyncStatus.js";

function when(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("es", { hour: "numeric", minute: "2-digit" });
}

function Counts({ counts }) {
  return `${counts.movimientos} movimientos · ${counts.planes} planes · ${counts.deudas} deudas`;
}

/**
 * Tarjeta de sincronización: conectar el proyecto de Supabase, entrar, ver el
 * estado y elegir qué datos mandan la primera vez que se conecta un aparato.
 */
export default function SyncCard() {
  const status = useSyncStatus();
  const config = getConfig();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [url, setUrl] = useState("");
  const [key, setKey] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmForget, setConfirmForget] = useState(false);

  async function run(fn) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (failure) {
      setError(failure?.message || "No se pudo.");
    } finally {
      setBusy(false);
    }
  }

  let body = null;
  if (status.state === "needs-config" || !config) {
    body = (
      <form
        className="s-stack s-sync-form"
        onSubmit={(event) => {
          event.preventDefault();
          run(() => saveConfig(url, key));
        }}
      >
        <p className="s-muted">Pega la URL y la clave anon de tu proyecto de Supabase (Settings → API). Se guardan en este aparato.</p>
        <label className="s-field">
          <span>URL del proyecto</span>
          <input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://xxxx.supabase.co" inputMode="url" autoComplete="off" required />
        </label>
        <label className="s-field">
          <span>Clave anon (publishable)</span>
          <input value={key} onChange={(event) => setKey(event.target.value)} autoComplete="off" required />
        </label>
        <button className="s-primary" type="submit" disabled={busy}>Conectar proyecto</button>
      </form>
    );
  } else if (status.state === "signed-out") {
    body = (
      <form
        className="s-stack s-sync-form"
        onSubmit={(event) => {
          event.preventDefault();
          run(() => signIn(email, password));
        }}
      >
        <p className="s-muted">Entra con la misma cuenta en el móvil y en la computadora.</p>
        <label className="s-field">
          <span>Correo</span>
          <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required />
        </label>
        <label className="s-field">
          <span>Contraseña</span>
          <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" minLength={6} required />
        </label>
        <div className="s-actions-inline">
          <button className="s-primary" type="submit" disabled={busy}>Entrar</button>
          <button className="s-ghost" type="button" disabled={busy || !email || password.length < 6} onClick={() => run(() => signUp(email, password))}>Crear cuenta</button>
        </div>
        {!config.baked && <button className="s-link-btn" type="button" onClick={() => forgetConfig()}>Cambiar proyecto</button>}
      </form>
    );
  } else if (status.state === "choose" && status.choice) {
    body = (
      <div className="s-stack">
        <p>Este aparato y la nube tienen datos distintos. ¿Cuáles usas en los dos?</p>
        <ul className="s-sync-choice">
          <li><strong>Nube</strong> (último: {status.choice.device}): <Counts counts={status.choice.cloud}/></li>
          <li><strong>Este aparato</strong>: <Counts counts={status.choice.local}/></li>
        </ul>
        <div className="s-actions-inline">
          <button className="s-primary" type="button" disabled={busy} onClick={() => run(() => resolveFirstLink("cloud"))}>Usar lo de la nube</button>
          <button className="s-ghost" type="button" disabled={busy} onClick={() => run(() => resolveFirstLink("device"))}>Subir lo de este aparato</button>
        </div>
        <p className="s-muted">Si usas la nube, lo de este aparato queda en un respaldo que puedes restaurar en Guía.</p>
      </div>
    );
  } else {
    body = (
      <div className="s-stack">
        <p>
          <strong>{syncLabel(status)}</strong>
          {status.state === "ok" && status.lastSync ? ` · ${when(status.lastSync)}` : ""}
          {status.email ? <span className="s-muted"> · {status.email}</span> : null}
        </p>
        {status.message && <p className="s-muted">{status.message}</p>}
        <div className="s-actions-inline">
          <button className="s-ghost s-small" type="button" disabled={busy || status.state === "syncing"} onClick={() => run(() => syncNow())}>Sincronizar ahora</button>
          <button className="s-link-btn" type="button" disabled={busy} onClick={() => run(() => signOut())}>Cerrar sesión</button>
        </div>
      </div>
    );
  }

  return (
    <section className="s-card s-sync" aria-labelledby="s-sync-title">
      <header className="s-card-head">
        <h2 id="s-sync-title">Sincronizar móvil y computadora</h2>
      </header>
      {body}
      {status.state === "signed-out" && status.message && <p className="s-muted">{status.message}</p>}
      {status.state === "signed-out" && deviceCopies() > 0 && (
        confirmForget ? (
          <div className="s-stack">
            <p>Se borra de este aparato lo que no se alcanzó a subir y el respaldo de Guía. Lo que está en tu cuenta no se toca.</p>
            <div className="s-actions-inline">
              <button className="s-primary" type="button" onClick={() => { forgetDeviceCopies(); setConfirmForget(false); }}>Sí, borrar de este aparato</button>
              <button className="s-ghost" type="button" onClick={() => setConfirmForget(false)}>No</button>
            </div>
          </div>
        ) : (
          <button className="s-link-btn" type="button" onClick={() => setConfirmForget(true)}>Borrar lo guardado en este aparato</button>
        )
      )}
      {error && <p className="s-error" role="alert">{error}</p>}
    </section>
  );
}
