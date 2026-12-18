import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/** Exact Codespaces forwarded hostnames (Vite 6 host check). Avoid wildcard `.app.github.dev`. */
function codespaceAllowedHosts() {
  const name = process.env.CODESPACE_NAME;
  if (!name) return [];
  const domain = process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN || "app.github.dev";
  return [`${name}-5173.${domain}`, `${name}-8787.${domain}`];
}

export default defineConfig({
  base: process.env.VITE_BASE || "/",
  plugins: [react()],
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
