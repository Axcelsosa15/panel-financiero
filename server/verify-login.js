/**
 * Entrada al panel: lo que Supabase contesta se traduce a algo accionable.
 *
 * El caso que rompió el login en la práctica: con «Confirm email» encendido en
 * un proyecto gratuito, Supabase solo manda 2 correos por hora y contesta
 * `over_email_send_rate_limit` — y la cuenta no se crea. Antes salía el texto
 * en inglés de Supabase, que no le dice a nadie qué hacer.
 */
import assert from "node:assert/strict";
import { CONFIRM_PENDING, START_FAILED, authMessage, isNetworkFailure } from "../src/sync/authMessages.js";

// 1. Límite de correos: hay que apagar «Confirm email».
{
  const error = { code: "over_email_send_rate_limit", message: "email rate limit exceeded" };
  const message = authMessage(error, "crear");
  assert.match(message, /Confirm email/);
  assert.match(message, /no se creó/);
  assert.doesNotMatch(message, /rate limit exceeded/);
  console.log("ok  el límite de correos dice dónde se apaga la confirmación");
}

// 2. Supabase a veces solo manda el texto, sin código: también se traduce.
{
  const message = authMessage({ message: "email rate limit exceeded" }, "crear");
  assert.match(message, /Confirm email/);
  console.log("ok  se reconoce por el texto aunque no venga el código");
}

// 3. Correo sin confirmar.
{
  const message = authMessage({ code: "email_not_confirmed", message: "Email not confirmed" });
  assert.match(message, /confirmar el correo/);
  assert.doesNotMatch(message, /Email not confirmed/);
  console.log("ok  el correo sin confirmar explica la salida");
}

// 4. Contraseña mala al entrar manda a «Crear cuenta»; al crear, no.
{
  const entrar = authMessage({ code: "invalid_credentials", message: "Invalid login credentials" }, "entrar");
  assert.match(entrar, /no coinciden/);
  assert.match(entrar, /Crear cuenta/);
  const crear = authMessage({ code: "invalid_credentials", message: "Invalid login credentials" }, "crear");
  assert.doesNotMatch(crear, /Crear cuenta/);
  console.log("ok  «no coinciden» solo ofrece crear cuenta al entrar");
}

// 5. Correo ya registrado: entrar, no crear otra.
{
  const message = authMessage({ code: "user_already_exists", message: "User already registered" }, "crear");
  assert.match(message, /ya tiene cuenta/);
  console.log("ok  un correo repetido manda a entrar");
}

// 6. Sin internet, antes que cualquier otra regla.
{
  assert.equal(isNetworkFailure({ message: "Failed to fetch" }), true);
  assert.equal(isNetworkFailure({ message: "Invalid login credentials" }), false);
  const message = authMessage({ message: "Failed to fetch" });
  assert.match(message, /internet/);
  console.log("ok  sin internet se dice sin internet");
}

// 7. Cuentas nuevas apagadas y contraseña corta.
{
  assert.match(authMessage({ message: "Signups not allowed for this instance" }, "crear"), /no acepta cuentas nuevas/);
  assert.match(authMessage({ code: "weak_password", message: "Password should be at least 6 characters" }, "crear"), /6 caracteres/);
  console.log("ok  signup apagado y contraseña corta tienen su mensaje");
}

// 8. Un error que no conocemos no se traga: se muestra tal cual.
{
  assert.equal(authMessage({ message: "algo raro del servidor" }), "algo raro del servidor");
  assert.equal(authMessage(null, "crear"), "No se pudo crear la cuenta.");
  console.log("ok  un error desconocido no se pierde");
}

// 9. Los avisos fijos dicen qué hacer, no solo qué pasó.
{
  assert.match(CONFIRM_PENDING, /Confirm email/);
  assert.match(CONFIRM_PENDING, /spam/);
  assert.match(START_FAILED, /correo y contraseña/);
  console.log("ok  los avisos fijos dicen el siguiente paso");
}

console.log("\nPASS entrada");
