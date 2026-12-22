import { useEffect, useState } from "react";
import { sendPasswordReset, setNewPassword, signIn, signUp, start } from "./cloud.js";
import BotonAccion from "../BotonAccion.jsx";
import ForgetDeviceCopies from "./ForgetDeviceCopies.jsx";
import "../simple/simple.css";

const TITLES = {
  entrar: "Entra a tu cuenta",
  crear: "Crear cuenta",
  olvide: "Recupera tu contraseña",
  nueva: "Pon tu contraseña nueva",
};

const INTROS = {
  entrar: "Cada persona ve solo su propio panel. Usa la misma cuenta en el móvil y en la computadora.",
  crear: "Cada persona usa su propio correo. Lo que anote será solo suyo.",
  olvide: "Te mandamos un correo con un enlace. Ábrelo en este mismo navegador para poner una contraseña nueva.",
  nueva: "Escribe la contraseña que vas a usar desde ahora en todos tus aparatos.",
};

const FORM_NAMES = { entrar: "Entrar", crear: "Crear cuenta", olvide: "Recupera tu contraseña", nueva: "Pon tu contraseña nueva" };

const BUTTONS = { entrar: "Entrar", crear: "Crear cuenta", olvide: "Mandar el correo", nueva: "Guardar y entrar" };

/**
 * Página de entrada: cada persona entra con su correo y contraseña y ve solo
 * su propio panel. Se muestra antes del panel cuando hay proyecto de Supabase
 * y nadie ha entrado en este aparato. También sirve para recuperar la contraseña.
 */
export default function LoginPage({ status }) {
  const [picked, setPicked] = useState("entrar");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [slow, setSlow] = useState(false);
  const checking = status.state === "off";
  const mode = status.state === "recovery" ? "nueva" : picked;
  const needsEmail = mode !== "nueva";
  const needsPassword = mode !== "olvide";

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

  function go(next) {
    setPicked(next);
    setError("");
    setNotice("");
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (mode === "crear") await signUp(email, password);
      else if (mode === "olvide") {
        await sendPasswordReset(email);
        setNotice("Listo. Si ese correo tiene cuenta, te llega un enlace en unos minutos. Revisa también el correo no deseado.");
      } else if (mode === "nueva") await setNewPassword(password);
      else await signIn(email, password);
    } catch (failure) {
      setError(failure?.message || "No se pudo entrar.");
    } finally {
      setBusy(false);
    }
  }

  const message = error ? null : notice || status.message;

  return (
    <div className="simple s-login-page">
      <main className="s-login" aria-labelledby="s-login-title">
        <div className="s-login-brand">
          <span className="s-login-mark" aria-hidden="true">P.</span>
          <p>Panel financiero</p>
        </div>
        {checking ? (
          <section className="s-card s-login-card s-login-opening s-stack" role="status">
            <h1 id="s-login-title">Abriendo tu panel…</h1>
            <p className="s-muted">Un momento: estamos trayendo tus cuentas y movimientos.</p>
            <span className="s-login-dots" aria-hidden="true"><i /><i /><i /></span>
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
          <form className="s-card s-login-card s-stack" onSubmit={submit} aria-label={FORM_NAMES[mode]}>
            <div className="s-stack-sm">
              <h1 id="s-login-title">{TITLES[mode]}</h1>
              <p className="s-muted">{INTROS[mode]}</p>
            </div>
            {needsEmail ? (
              <label className="s-field">
                <span>Correo</span>
                <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required />
              </label>
            ) : null}
            {needsPassword ? (
              <label className="s-field">
                <span>{mode === "nueva" ? "Contraseña nueva" : "Contraseña"}</span>
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete={mode === "entrar" ? "current-password" : "new-password"}
                  minLength={6}
                  required
                />
              </label>
            ) : null}
            <BotonAccion className="s-primary" type="submit" ocupado={busy} textoOcupado="Un momento…">{BUTTONS[mode]}</BotonAccion>
            {error ? <p className="s-error" role="alert">{error}</p> : null}
            {message ? <p className="s-muted" role="status">{message}</p> : null}
            {mode === "entrar" ? <ForgetDeviceCopies/> : null}
            {mode === "entrar" ? (
              <>
                <button className="s-link-btn" type="button" onClick={() => go("olvide")}>¿Olvidaste tu contraseña?</button>
                <button className="s-link-btn" type="button" onClick={() => go("crear")}>¿Primera vez? Crear cuenta</button>
              </>
            ) : null}
            {mode === "crear" || mode === "olvide" ? (
              <button className="s-link-btn" type="button" onClick={() => go("entrar")}>Ya tengo cuenta: entrar</button>
            ) : null}
          </form>
        )}
      </main>
    </div>
  );
}
