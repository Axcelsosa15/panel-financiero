import { useState } from "react";
import { forgetConfig, getConfig, resolveFirstLink, saveConfig, signIn, signOut, signUp, syncNow } from "./cloud.js";
import useSyncStatus, { syncLabel, syncLastConfirmed, syncPendingText } from "./useSyncStatus.js";
import BotonAccion, { useHecho } from "../BotonAccion.jsx";
import { useDraftGuard } from "../draftGuard.js";
import ForgetDeviceCopies from "./ForgetDeviceCopies.jsx";
import CloudVersions from "./CloudVersions.jsx";
import { money } from "../format.js";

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
  const [sincronizado, marcarSincronizado] = useHecho();
  const [url, setUrl] = useState("");
  const [key, setKey] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // Lo pegado o escrito para conectar/entrar se perdía en silencio al salir
  // de Más; el resto del panel protege sus borradores con esta guardia. La
  // contraseña queda fuera a propósito: no se retiene, solo se avisa por el
  // resto (URL, clave anon y correo son largos de volver a pegar).
  const connecting = status.state === "needs-config" || !config;
  const entering = !connecting && status.state === "signed-out";
  // Guard only the form that is actually visible. Once connected, previously
  // typed values must not keep navigation locked in an invisible form.
  useDraftGuard(connecting ? Boolean(url || key) : entering ? Boolean(email) : false);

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
          run(async () => {
            await saveConfig(url, key);
            setUrl("");
            setKey("");
          });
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
        <BotonAccion className="s-primary" type="submit" ocupado={busy} textoOcupado="Conectando…">Conectar proyecto</BotonAccion>
      </form>
    );
  } else if (status.state === "signed-out") {
    body = (
      <form
        className="s-stack s-sync-form"
        onSubmit={(event) => {
          event.preventDefault();
          run(async () => {
            await signIn(email, password);
            setEmail("");
            setPassword("");
          });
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
          <BotonAccion className="s-primary" type="submit" ocupado={busy} textoOcupado="Entrando…">Entrar</BotonAccion>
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
          {status.email ? <span className="s-muted"> · {status.email}</span> : null}
        </p>
        {syncLastConfirmed(status) && <p className="s-muted">{syncLastConfirmed(status)}</p>}
        {syncPendingText(status) && <p className="s-muted">{syncPendingText(status)}</p>}
        {status.message && <p className="s-muted">{status.message}</p>}
        {status.bankReview && <BankCollisionReview review={status.bankReview}/>}

        <div className="s-actions-inline">
          <BotonAccion className="s-ghost" ocupado={busy || status.state === "syncing"} textoOcupado="Sincronizando…" hecho={sincronizado && status.state === "ok" && status.pending === false} textoHecho="Sincronizado"
            onClick={() => run(async () => { await syncNow(); marcarSincronizado(); })}>Sincronizar ahora</BotonAccion>
          <button className="s-link-btn" type="button" disabled={busy} onClick={() => run(() => signOut())}>Cerrar sesión</button>
        </div>
        <CloudVersions/>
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
      {status.state === "signed-out" ? <ForgetDeviceCopies/> : null}
      {error && <p className="s-error" role="alert">{error}</p>}
    </section>
  );
}

/** Comparison, not an overwrite action. Transfer/reference evidence is atomic. */
function BankCollisionReview({review}) {
  return <section className="s-stack" aria-label="Revisión bancaria pendiente">
    <h3>Compara los dos registros</h3>
    <p className="s-muted">La sincronización está pausada para evitar duplicar o perder un movimiento. El orden A/B no identifica un dispositivo.</p>
    {review.records.map((rows,index)=><div className="s-card s-stack" key={index}>
      <strong>Registro {index===0?"A":"B"}</strong>
      {review.incomplete?.[index] && <p>Transferencia incompleta o inconsistente. No se puede resolver aquí.</p>}
      {rows.map((row,i)=><div key={i}>
        <strong>{row.side ? row.side+" · " : ""}{row.account}</strong>
        <p>{row.amount==null?"Monto sin anotar":money(row.amount,{digits:2})} · {row.date||"Sin fecha"}</p>
        <p>{row.classification}{row.category?" · "+row.category:""}</p>
        <small className="s-muted">{row.sourceConfirmed?"Origen bancario registrado":"Sin origen bancario en esta parte"}</small>
      </div>)}
    </div>)}
    <p>{review.reason==="protected"?"Hay una transferencia o una revisión vinculada que debe conservarse completa.":review.reason==="recurring"?"El mismo registro bancario está vinculado a operaciones con identidades distintas, incluida una recurrente. Revisa ambos vínculos antes de sincronizar.":"Puede haber diferencias de categoría, destino, importe, fecha u otros datos vinculados."}</p>
    <a className="s-link" href="#/plan/movimientos">Revisar Movimientos en este aparato →</a>
    <p className="s-muted">Compara fecha, importe y cuenta con el otro aparato. Antes de editar, guarda una copia en Guía. Si una transferencia o un vínculo bancario sigue distinto, conserva ambos registros y consulta las versiones; no borres una mitad ni reemplaces todo el hogar. Después de corregir un dato verificable, vuelve aquí y sincroniza.</p>
  </section>;
}
