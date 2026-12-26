import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { deflateSync } from "node:zlib";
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
 * Política de contenido (CSP): la página solo carga código propio (fuentes
 * incluidas: van en el build) y habla con Supabase. Si alguien colara un script,
 * no podría mandar tus datos a otro sitio. Va también en vercel.json como cabecera;
 * GitHub Pages no deja poner cabeceras, así que en el build se agrega como <meta>.
 * En `npm run dev` no se pone, porque Vite usa scripts en línea para recargar en caliente.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self' data:",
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


/**
 * Iconos PWA generados en el build (180/192/512 + maskable) desde la marca
 * del favicon: fondo azul marino y la línea de ritmo blanca. Se generan
 * aquí porque el repo no guarda binarios y el manifest/iOS necesitan PNG.
 */
function crc32(buffer) {
  let table = crc32.table;
  if (!table) {
    table = crc32.table = Array.from({ length: 256 }, (_, n) => {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      return c >>> 0;
    });
  }
  let crc = 0xffffffff;
  for (const byte of buffer) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function iconPng(size, { maskable = false } = {}) {
  const bg = [0x1f, 0x3a, 0x5f];
  const line = [0xff, 0xff, 0xff];
  const dot = [0x7d, 0xe0, 0x8a];
  const scale = maskable ? 0.78 : 0.92;
  const offset = (1 - scale) / 2;
  const points = [
    [0.22, 0.70],
    [0.43, 0.48],
    [0.57, 0.62],
    [0.78, 0.30],
  ].map(([x, y]) => [offset + x * scale, offset + y * scale]);
  const thickness = 0.045 * scale;
  const distToSegment = (x, y, [ax, ay], [bx, by]) => {
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
  };
  const raw = Buffer.alloc(size * (1 + size * 3));
  for (let row = 0; row < size; row += 1) {
    const start = row * (1 + size * 3);
    raw[start] = 0;
    for (let col = 0; col < size; col += 1) {
      const x = (col + 0.5) / size;
      const y = (row + 0.5) / size;
      let color = bg;
      for (let i = 0; i < points.length - 1; i += 1) {
        if (distToSegment(x, y, points[i], points[i + 1]) < thickness) color = line;
      }
      const [lx, ly] = points[points.length - 1];
      if (Math.hypot(x - lx, y - ly) < thickness * 1.5) color = dot;
      raw.set(color, start + 1 + col * 3);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bits por canal
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function walkFiles(dir, prefix = "") {
  const found = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    if (statSync(full).isDirectory()) found.push(...walkFiles(full, rel));
    else found.push(rel);
  }
  return found;
}

/**
 * Precarga versionada: al cerrar el build, escribe en dist/sw.js la lista de
 * archivos de esa versión y una clave de caché que cambia si cambia cualquiera.
 * También adelanta las fuentes (preload) para que la primera pintura no salte
 * a la fuente del sistema.
 */
function panelOfflineShell() {
  let outDir = "dist";
  let base = "/";
  return {
    name: "panel-offline-shell",
    apply: "build",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
      base = config.base || "/";
    },
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        if (!ctx.bundle) return html;
        const fonts = Object.values(ctx.bundle)
          .filter((item) => item.type === "asset" && String(item.fileName).endsWith(".woff2"))
          .map((item) => item.fileName)
          .sort();
        if (!fonts.length) return html;
        const tags = fonts.map((file) => (
          `<link rel="preload" href="${base}${file}" as="font" type="font/woff2" crossorigin />`
        )).join("\n    ");
        return html.replace("</head>", `    ${tags}\n  </head>`);
      },
    },
    closeBundle() {
      const swPath = path.join(outDir, "sw.js");
      const source = readFileSync(swPath, "utf8");
      const files = walkFiles(outDir)
        .filter((file) => file !== "sw.js" && !file.endsWith(".map"))
        .sort();
      // La versión sigue saliendo de TODOS los archivos: si cambia cualquier
      // trozo, la caché se renueva y la detección de actualizaciones no se
      // entera tarde.
      const hash = createHash("sha256");
      for (const file of files) {
        hash.update(file);
        hash.update("\0");
        hash.update(readFileSync(path.join(outDir, file)));
      }
      const version = hash.digest("hex").slice(0, 16);
      // Pero la precarga solo baja el cascarón: el HTML, lo que el HTML
      // referencia (JS/CSS de entrada y preloads), las fuentes y los iconos.
      // Los trozos diferidos (la exportación a Excel, las páginas que se
      // cargan al visitarlas) no se descargan en cada actualización: el
      // service worker los guarda la primera vez que se usan.
      const html = readFileSync(path.join(outDir, "index.html"), "utf8");
      const referenced = new Set(
        [...html.matchAll(/assets\/[A-Za-z0-9_./-]+/g)].map((match) => match[0]),
      );
      const shell = files.filter((file) => (
        !file.startsWith("assets/") || referenced.has(file) || file.endsWith(".woff2")
      ));
      const precache = shell.map((file) => `./${file}`);
      const next = source
        .replaceAll("__PANEL_CACHE__", version)
        .replace("__PANEL_PRECACHE__", JSON.stringify(precache));
      if (next.includes("__PANEL_")) {
        throw new Error("sw.js quedó con marcadores sin reemplazar");
      }
      writeFileSync(swPath, next);
    },
  };
}

function pwaIcons() {
  return {
    name: "panel-pwa-icons",
    apply: "build",
    generateBundle() {
      const icons = [
        ["icons/icon-180.png", iconPng(180)],
        ["icons/icon-192.png", iconPng(192)],
        ["icons/icon-512.png", iconPng(512)],
        ["icons/icon-maskable-512.png", iconPng(512, { maskable: true })],
      ];
      for (const [fileName, source] of icons) {
        this.emitFile({ type: "asset", fileName, source });
      }
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE || "/",
  plugins: [react(), contentSecurityPolicyMeta(), pwaIcons(), panelOfflineShell()],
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
