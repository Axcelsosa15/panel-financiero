import { useEffect, useState } from "react";
import { signIn, signUp, start } from "./cloud.js";
import "../simple/simple.css";

/**
 * Página de entrada: cada persona entra con su correo y contraseña y ve solo
 * su propio panel. Se muestra antes del panel cuando hay proyecto de Supabase
 * y nadie ha entrado en este aparato.
 */
export default function LoginPage({ status }) {
  const [mode, setMode] = useState("entrar");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [slow, setSlow] = useState(false);
  const checking = status.state === "off";
  const creating = mode === "crear";

  // Si Supabase tarda demasiado en contestar, no dejamos a la persona mirando
  // «Abriendo tu panel…» sin salida: le damos un botón para volver a intentar.
  useEffect(() => {
    if (!checking) {
      setSlow(false);
      return undefined;
    }
    const timer = setTimeout(() => setSlow(true), 6000);
    return () => clearTimeout(timer);
  }, [checking]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (creating) await signUp(email, password);
      else await signIn(email, password);
    } catch (failure) {
      setError(failure?.message || "No se pudo entrar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="simple s-login-page">
      <main className="s-login" aria-labelledby="s-login-title">
        <p className="s-login-brand">Panel financiero</p>
        {checking ? (
          <section className="s-card s-login-card s-stack" role="status">
            <h1 id="s-login-title">Abriendo tu panel…</h1>
            {slow ? (
              <>
                <p className="s-muted">Supabase está tardando en contestar.</p>
                <button className="s-primary" type="button" onClick={() => { setSlow(false); start().catch(() => {}); }}>
                  Volver a intentar
                </button>
              </>
            ) : null}
          </section>
        ) : (
          <form className="s-card s-login-card s-stack" onSubmit={submit} aria-label={creating ? "Crear cuenta" : "Entrar"}>
            <div className="s-stack-sm">
              <h1 id="s-login-title">{creating ? "Crear cuenta" : "Entra a tu cuenta"}</h1>
              <p className="s-muted">
                {creating
                  ? "Cada persona usa su propio correo. Lo que anote será solo suyo."
                  : "Cada persona ve solo su propio panel. Usa la misma cuenta en el móvil y en la computadora."}
              </p>
            </div>
            <label className="s-field">
              <span>Correo</span>
              <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required />
            </label>
            <label className="s-field">
              <span>Contraseña</span>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={creating ? "new-password" : "current-password"}
                minLength={6}
                required
              />
            </label>
            <button className="s-primary" type="submit" disabled={busy}>
              {busy ? "Un momento…" : creating ? "Crear cuenta" : "Entrar"}
            </button>
            {error ? <p className="s-error" role="alert">{error}</p> : null}
            {!error && status.message ? <p className="s-muted" role="status">{status.message}</p> : null}
            <button
              className="s-link-btn"
              type="button"
              onClick={() => {
                setMode(creating ? "entrar" : "crear");
                setError("");
              }}
            >
              {creating ? "Ya tengo cuenta: entrar" : "¿Primera vez? Crear cuenta"}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
