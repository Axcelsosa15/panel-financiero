/**
 * Notificación inteligente de ritmo: reglas puras de la Edge Function
 * (supabase/functions/ritmo-push/reglas.js) y las piezas estáticas de la
 * PWA (manifest, service worker solo-push, registro) y del widget
 * Scriptable.
 *
 * Lo que fija este archivo:
 *  - Cruces 80 % / 100 % / mes-exceso solo al cruzar, no en cada guardado.
 *  - Resumen de mañana y cierre solo con snapshot de hoy y con presupuesto.
 *  - Silencio 22:00–07:00, prioridades y cupo diario.
 *  - El SW precarga el build con caché versionada, sigue entregando push
 *    y el manifest es standalone con rutas relativas (Pages usa subruta).
 *  - Scriptable lee por RPC con token y no lleva secretos reales.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  enSilencio,
  horaYFechaEnZona,
  ordenarPorPrioridad,
  reglaCierre,
  reglaEncendida,
  reglaManana,
  reglaMesExcesoPendiente,
  reglasQueCruzan,
} from "../supabase/functions/ritmo-push/reglas.js";

const checks = [];
function check(name, fn) {
  try {
    fn();
    checks.push(`ok  ${name}`);
  } catch (error) {
    checks.push(`FAIL ${name}: ${error.message}`);
    process.exitCode = 1;
  }
}

const snap = (pct, restante = 606.85, fecha = "2026-12-20") => ({
  fecha,
  estado: restante < 0 ? "pasado" : pct > 100 ? "pasado" : pct >= 90 ? "apretado" : "vas-bien",
  hoy: { presupuesto: 81.07, gastado: 30.5, queda: 50.57, pctUsado: pct },
  semana: { presupuesto: 354, queda: 354 },
  mes: { presupuesto: 2000, gastado: 2000 - restante, restante, diasRestantes: 12 },
  manana: { presupuesto: 55.17 },
  excesoMes: restante < 0 ? -restante : 0,
});

check("cruce del 80% avisa una vez; ya encima no repite", () => {
  const cruza = reglasQueCruzan(snap(70), snap(85));
  assert.equal(cruza.length, 1);
  assert.equal(cruza[0].regla, "umbral-80");
  assert.match(cruza[0].body, /85%/);
  assert.deepEqual(reglasQueCruzan(snap(85), snap(90)), []);
  assert.deepEqual(reglasQueCruzan(null, snap(90)), []);
});

check("cruce del 100% manda sobre el 80% en el mismo guardado", () => {
  const cruza = reglasQueCruzan(snap(70), snap(120));
  assert.equal(cruza.length, 1);
  assert.equal(cruza[0].regla, "umbral-100");
  assert.match(cruza[0].body, /mañana tu día baja/i);
});

check("mes en exceso al cruzar a negativo; día nuevo no cruza", () => {
  const cruza = reglasQueCruzan(snap(90, 10), snap(110, -120));
  assert.equal(cruza[0].regla, "mes-exceso");
  assert.match(cruza[0].body, /\$120/);
  assert.deepEqual(reglasQueCruzan(snap(70, 606.85, "2026-12-19"), snap(90)), []);
  const sin = { ...snap(0), estado: "sin-presupuesto" };
  assert.deepEqual(reglasQueCruzan(snap(70), sin), []);
});

check("resumen de mañana solo con snapshot de hoy y presupuesto", () => {
  const manana = reglaManana(snap(0), "2026-12-20");
  assert.equal(manana.regla, "manana");
  assert.match(manana.body, /\$50\.57/);
  assert.equal(reglaManana(snap(0), "2026-12-21"), null);
  assert.equal(reglaManana({ ...snap(0), estado: "sin-presupuesto" }, "2026-12-20"), null);
});

check("cierre solo si mañana baja 20% o más", () => {
  const baja = { ...snap(95), manana: { presupuesto: 50 } }; // hoy 81.07 → -38%
  assert.equal(reglaCierre(baja, "2026-12-20").regla, "manana-baja");
  assert.equal(reglaCierre({ ...snap(50), manana: { presupuesto: 70 } }, "2026-12-20"), null);
});

check("mes-exceso pendiente para tras el silencio", () => {
  assert.equal(reglaMesExcesoPendiente(snap(110, -5), "2026-12-20").regla, "mes-exceso");
  assert.equal(reglaMesExcesoPendiente(snap(50), "2026-12-20"), null);
});

check("silencio nocturno y prioridades con cupo", () => {
  assert.equal(enSilencio(23), true);
  assert.equal(enSilencio(3), true);
  assert.equal(enSilencio(7), false);
  assert.equal(enSilencio(21), false);
  const orden = ordenarPorPrioridad(
    [{ regla: "manana" }, { regla: "mes-exceso" }, { regla: "umbral-80" }],
    2,
  );
  assert.deepEqual(orden.map((r) => r.regla), ["mes-exceso", "umbral-80"]);
});

check("hora y fecha en la zona de la suscripción, no la del servidor", () => {
  // 2026-12-20T13:00Z = 8:00 AM en Nueva York (EST).
  const { fecha, hora } = horaYFechaEnZona("America/New_York", new Date("2026-12-20T13:00:00Z"));
  assert.equal(fecha, "2026-12-20");
  assert.equal(hora, 8);
});

check("interruptores por regla con defectos del diseño", () => {
  assert.equal(reglaEncendida({}, "manana"), true);
  assert.equal(reglaEncendida({}, "manana-baja"), false);
  assert.equal(reglaEncendida({ manana: false }, "manana"), false);
  assert.equal(reglaEncendida(null, "umbral-80"), true);
});

check("PWA: manifest standalone relativo, precache versionado y push", () => {
  const manifest = JSON.parse(
    readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"),
  );
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, ".");
  assert.equal(manifest.scope, ".");
  assert.ok(manifest.icons.every((icon) => !icon.src.startsWith("/")));
  const sw = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
  assert.match(sw, /showNotification/);
  assert.match(sw, /notificationclick/);
  assert.match(sw, /caches\.open/);
  assert.match(sw, /panel-precache-__PANEL_CACHE__/);
  assert.match(sw, /__PANEL_PRECACHE__/);
  assert.match(sw, /PANEL_SKIP_WAITING/);
  assert.match(sw, /caches\.delete/);
  assert.match(sw, /panel-shell-meta/);
  assert.match(sw, /previous/);
  const main = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
  assert.match(main, /serviceWorker/);
  assert.match(main, /BASE_URL/);
  assert.match(main, /updateViaCache:\s*"none"/);
  const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(index, /%BASE_URL%manifest\.webmanifest/);
  assert.match(index, /apple-touch-icon/);
  assert.doesNotMatch(index, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
  const fonts = readFileSync(new URL("../src/fonts.css", import.meta.url), "utf8");
  assert.match(fonts, /font-family:\s*"Source Sans 3"/);
  assert.match(fonts, /font-family:\s*"Source Serif 4"/);
  assert.match(fonts, /\.woff2/);
  assert.doesNotMatch(fonts, /fonts\.google/);
});

check("la Edge Function exige dueño o servicio y nunca lleva la privada", () => {
  const fn = readFileSync(
    new URL("../supabase/functions/ritmo-push/index.ts", import.meta.url),
    "utf8",
  );
  assert.match(fn, /VAPID_PRIVATE_KEY/);
  assert.match(fn, /no-autorizado/);
  assert.match(fn, /notificaciones_enviadas/);
  assert.doesNotMatch(fn, /BEGIN (EC )?PRIVATE KEY/);
});

check("la tarjeta de Más se ve desde el primer render, sin esperar a Supabase", () => {
  const tarjeta = readFileSync(new URL("../src/simple/NotificacionesWidget.jsx", import.meta.url), "utf8");
  // Nacía en null y solo aparecía tras el refresco asíncrono: si Supabase
  // tardaba o fallaba, «Generar token del widget» no se encontraba en Más.
  assert.ok(!tarjeta.includes("if (!estado) return null"), "la tarjeta no debe nacer invisible");
  assert.ok(tarjeta.includes("useState(() => {"), "el estado inicial debe calcularse en síncrono");
  assert.ok(tarjeta.includes("Generar token del widget"), "falta el botón del token");
});

check("Scriptable lee por RPC con token y sin secretos reales", () => {
  const widget = readFileSync(
    new URL("../scriptable/PanelRitmoWidget.js", import.meta.url),
    "utf8",
  );
  assert.match(widget, /ritmo_snapshot_con_token/);
  assert.match(widget, /TU-TOKEN/);
  assert.doesNotMatch(widget, /service_role|sb_secret/);
});

console.log(checks.join("\n"));
if (process.exitCode) console.error("\n✗ verify-ritmo-push falló");
else console.log("\n✓ verify-ritmo-push en verde");
