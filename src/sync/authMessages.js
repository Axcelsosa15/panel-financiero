/**
 * Lo que Supabase contesta al entrar, crear cuenta o cambiar la contraseña,
 * dicho en palabras que digan qué hacer. Vive aparte de cloud.js para poder
 * probarlo en Node sin navegador (server/verify-login.js).
 *
 * El caso que más duele: en un proyecto gratuito Supabase solo manda 2 correos
 * por hora y solo a las direcciones del equipo del proyecto. Con «Confirm
 * email» encendido, crear cuenta falla con `over_email_send_rate_limit` y la
 * cuenta NI SIQUIERA se crea — esperar no arregla nada, hay que apagar el
 * ajuste. En cambio, al pedir el correo para recuperar la contraseña, el mismo
 * límite sí se pasa esperando. Por eso cada intención tiene su mensaje.
 */

/** "entrar" | "crear" | "olvide" | "nueva" */

export const ALREADY_REGISTERED = "Ese correo ya tiene cuenta. Entra con tu contraseña, o toca «¿Olvidaste tu contraseña?».";

/** Cuando no hay internet o Supabase no contesta. */
export function isNetworkFailure(error) {
  const text = String(error?.message || error || "");
  return /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(text);
}

/** Lo que dice la sincronización cuando el panel abrió con lo guardado en el aparato. */
export const OFFLINE_LOCAL = "Sin conexión con Supabase. Ves lo guardado en este aparato y lo que anotes se sube al volver.";

/**
 * ¿El fallo al arrancar es de conexión (y no una sesión rechazada)?
 * Sin internet, un proyecto pausado o un 5xx de Supabase dejan abrir con lo
 * local; un «refresh token» inválido o revocado no: ahí hay que volver a entrar.
 */
export function canOpenOffline(error) {
  if (!error) return false;
  if (error.name === "AuthRetryableFetchError") return true;
  if (Number(error.status) >= 500) return true;
  return isNetworkFailure(error);
}

/**
 * @param {{code?: string, error_code?: string, message?: string}|null} error
 * @param {"entrar"|"crear"|"olvide"|"nueva"} [intent]
 * @returns {string} mensaje en español, listo para mostrar
 */
export function authMessage(error, intent = "entrar") {
  const code = String(error?.code || error?.error_code || "");
  const text = String(error?.message || "");
  const is = (value, pattern) => code === value || pattern.test(text);

  if (isNetworkFailure(error)) {
    return "No se pudo hablar con Supabase. Revisa tu internet y vuelve a intentar.";
  }
  if (is("over_email_send_rate_limit", /email rate limit|rate limit exceeded|security purposes|too many/i)) {
    // Al crear cuenta el registro se cae del todo; al pedir un enlace, no.
    return intent === "crear"
      ? "Supabase no dejó mandar el correo de confirmación, así que la cuenta no se creó. Apaga «Confirm email» en Supabase → Authentication → Sign In / Providers → Email, o pide que te creen la cuenta a mano con «Auto Confirm User»."
      : "Supabase pide esperar un poco antes de mandar otro correo. Prueba en unos minutos.";
  }
  if (is("over_request_rate_limit", /too many requests/i)) {
    return "Demasiados intentos seguidos. Espera un minuto y vuelve a intentar.";
  }
  if (is("email_not_confirmed", /email not confirmed|not confirmed/i)) {
    return "Falta confirmar el correo. Si nunca llegó, apaga «Confirm email» en Supabase o pide que confirmen tu cuenta desde Authentication → Users.";
  }
  if (is("user_already_exists", /already registered|already exists/i)) {
    return ALREADY_REGISTERED;
  }
  if (is("same_password", /same.*password|different from the old/i)) {
    return "La contraseña nueva tiene que ser distinta de la anterior.";
  }
  if (is("invalid_credentials", /invalid login|invalid credentials/i)) {
    return intent === "crear"
      ? "No se pudo crear la cuenta con esos datos. Revisa el correo y la contraseña."
      : "Correo o contraseña no coinciden. Si no la recuerdas, toca «¿Olvidaste tu contraseña?».";
  }
  if (is("signup_disabled", /signups not allowed|signup.*disabled/i)) {
    return "Este panel no acepta cuentas nuevas ahora. Pídele a quien lo administra que te cree una.";
  }
  if (is("weak_password", /password should be|weak password|password/i)) {
    return "La contraseña necesita al menos 6 caracteres.";
  }
  if (is("email_address_invalid", /invalid email|email address.*invalid/i)) {
    return "Ese correo no es válido. Revísalo y vuelve a intentar.";
  }
  if (is("validation_failed", /missing email|missing password/i)) {
    return "Falta el correo o la contraseña.";
  }
  return text || (intent === "crear" ? "No se pudo crear la cuenta." : "No se pudo entrar.");
}

/** Lo que se muestra cuando la cuenta se creó pero Supabase no dio sesión. */
export const CONFIRM_PENDING =
  "Cuenta creada, pero Supabase pide confirmar el correo antes de entrar. Busca el correo (revisa spam). Si no llega, apaga «Confirm email» en Supabase → Authentication → Sign In / Providers → Email.";

/** Lo que se muestra cuando el panel no pudo ni preguntar quién eres. */
export const START_FAILED =
  "No se pudo abrir la sesión guardada. Entra con tu correo y contraseña.";
