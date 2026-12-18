import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/** Exact Codespaces forwarded hostnames (Vite 6 host check). Avoid wildcard `.app.github.dev`. */
function codespaceAllowedHosts() {
  const name = process.env.CODESPACE_NAME;
  if (!name) return [];
  const domain = process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN || "app.github.dev";
  return [`${name}-5173.${domain}`, `${name}-8787.${domain}`];
}

/**
 * Política de contenido (CSP): la página solo carga código propio, las fuentes de
 * Google y habla con Supabase. Si alguien colara un script, no podría mandar tus
 * datos a otro sitio. Va también en vercel.json como cabecera; GitHub Pages no deja
 * poner cabeceras, así que en el build se agrega como <meta>. En `npm run dev` no se
 * pone, porque Vite usa scripts en línea para recargar en caliente.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

function contentSecurityPolicyMeta() {
  return {
    name: "panel-csp-meta",
    apply: "build",
    transformIndexHtml() {
      return [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: CONTENT_SECURITY_POLICY }, injectTo: "head" }];
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE || "/",
  plugins: [react(), contentSecurityPolicyMeta()],
  // Momento en que se construyó esta versión: Ajustes → Actualizaciones lo muestra.
  define: {
    __PANEL_BUILT_AT__: JSON.stringify(new Date().toISOString()),
  },
  server: {
    // Solo esta computadora por defecto (la API detrás del proxy no tiene contraseña).
    // PANEL_HOST=0.0.0.0 npm run dev la abre a tu red; en Codespaces el puerto ya es privado.
    host: process.env.PANEL_HOST || (process.env.CODESPACE_NAME ? true : "127.0.0.1"),
    port: 5173,
    allowedHosts: codespaceAllowedHosts(),
    proxy: {
      "/api": "http://127.0.0.1:8787",
    },
  },
});
