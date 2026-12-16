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
  server: {
    host: "127.0.0.1",
    port: 5173,
    allowedHosts: codespaceAllowedHosts(),
    proxy: {
      "/api": "http://127.0.0.1:8787",
    },
  },
});
