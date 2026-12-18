/**
 * Cabeceras de seguridad: la CSP del build (meta, para GitHub Pages) y la de
 * vercel.json dicen lo mismo, y no se abren a cualquier sitio.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CONTENT_SECURITY_POLICY } from "../vite.config.js";

const vercel = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
const all = vercel.headers?.find((entry) => entry.source === "/(.*)")?.headers || [];
const header = (key) => all.find((h) => h.key === key)?.value;

const vercelCsp = header("Content-Security-Policy");
assert.ok(vercelCsp, "vercel.json manda la CSP");
assert.equal(vercelCsp, `${CONTENT_SECURITY_POLICY}; frame-ancestors 'none'`, "la CSP de Vercel y la del build son la misma (más frame-ancestors, que solo va como cabecera)");
console.log("ok  la CSP de Vercel coincide con la del build");

const directives = Object.fromEntries(CONTENT_SECURITY_POLICY.split(";").map((part) => {
  const [name, ...values] = part.trim().split(/\s+/);
  return [name, values];
}));
assert.deepEqual(directives["script-src"], ["'self'"], "solo scripts propios, sin unsafe-inline ni unsafe-eval");
assert.ok(!CONTENT_SECURITY_POLICY.includes("unsafe-"), "sin unsafe-*");
assert.ok(!directives["connect-src"].includes("https:") && !directives["connect-src"].includes("*"), "connect-src no se abre a cualquier sitio");
assert.ok(directives["connect-src"].includes("https://*.supabase.co"), "Supabase sigue permitido");
assert.deepEqual(directives["object-src"], ["'none'"]);
console.log("ok  la CSP no deja scripts ajenos ni mandar datos a otros sitios");

assert.equal(header("X-Content-Type-Options"), "nosniff");
assert.equal(header("X-Frame-Options"), "DENY");
assert.ok(header("Referrer-Policy"));
console.log("ok  nosniff, sin iframes ajenos y referrer acotado");

const built = (() => {
  try {
    return readFileSync(new URL("../dist/index.html", import.meta.url), "utf8");
  } catch {
    return null;
  }
})();
if (built) {
  assert.ok(built.includes('http-equiv="Content-Security-Policy"'), "el build trae la CSP en <meta>");
  assert.ok(!/<script(?![^>]*\ssrc=)[^>]*>/.test(built), "el build no tiene scripts en línea que la CSP bloquearía");
  console.log("ok  el build trae la CSP y ningún script en línea");
} else {
  console.log("--  sin dist/: corre un build para revisar el <meta>");
}
console.log("\nSecurity header checks passed.");
