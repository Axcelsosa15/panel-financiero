// TEMPORAL: diagnóstico de WebKit. Se borra antes de dejar el PR listo.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import * as playwright from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
const engine = process.env.QA_ENGINE === "webkit" ? "webkit" : "chromium";
const browser = await playwright[engine].launch({ executablePath: engine === "chromium" ? process.env.CHROME_BIN || undefined : undefined });
const key = "panel-financiero-model-v1", fake = "https://fake-proyecto.supabase.co", id = "00000000-0000-0000-0000-0000000000aa";
const user = { id, aud: "authenticated", role: "authenticated", email: "axcel@ejemplo.com", app_metadata: {}, user_metadata: {}, created_at: "2026-12-01T00:00:00Z" };
const model = seedToModel(initialData());
const NOMBRES = "authorization, apikey, content-type, x-client-info, x-supabase-api-version, prefer, accept, accept-profile, content-profile, range";
for (const [nombre, allow, clock] of [["A comodin", "*", true], ["B nombres", NOMBRES, true], ["C nombres sin reloj fijo", NOMBRES, false]]) {
  const cx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const log = [];
  let row = null;
  const H = { "access-control-allow-origin": "*", "access-control-allow-headers": allow, "access-control-allow-methods": "GET,POST,PATCH,PUT,OPTIONS", "access-control-expose-headers": "*", "content-type": "application/json" };
  await cx.route(`${fake}/**`, (route) => {
    const q = route.request(), u = new URL(q.url()), m = q.method();
    log.push(`ruta ${m} ${u.pathname}`);
    const j = (status, body) => route.fulfill({ status, headers: H, body: body == null ? "" : JSON.stringify(body) });
    if (m === "OPTIONS") return j(200, null);
    if (u.pathname === "/auth/v1/token") return j(200, { access_token: "t", token_type: "bearer", expires_in: 31536000, expires_at: 4102444800, refresh_token: "r", user });
    if (u.pathname === "/auth/v1/user") return j(200, user);
    if (u.pathname.endsWith("/panel_commit")) { const b = JSON.parse(q.postData()); row = { user_id: id, model: b.p_model, rev: (row?.rev ?? 0) + 1, device: b.p_device, updated_at: new Date().toISOString() }; return j(200, { applied: true, revision: row.rev, updatedAt: row.updated_at }); }
    if (u.pathname === "/rest/v1/panel_state") return (q.headers().accept || "").includes("pgrst.object") ? (row ? j(200, row) : j(406, { code: "PGRST116", message: "0 rows" })) : j(200, row ? [row] : []);
    return j(200, []);
  });
  const p = await cx.newPage();
  if (clock) await p.clock.setFixedTime(new Date("2026-12-15T12:00:00"));
  p.on("console", (m) => log.push(`consola ${m.type()} ${m.text().slice(0, 220)}`));
  p.on("pageerror", (e) => log.push(`EXC ${String(e).slice(0, 200)}`));
  p.on("requestfailed", (r) => log.push(`fallo ${r.method()} ${r.url().slice(0, 90)} ${r.failure()?.errorText}`));
  await p.addInitScript(({ key, model, fake }) => { localStorage.setItem(key + ".supabase", JSON.stringify({ url: fake, key: "clave-anon-de-prueba-0123456789" })); if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model)); }, { key, model, fake });
  await p.goto("http://127.0.0.1:4173/panel-financiero/#/mas");
  const f = p.getByRole("form", { name: "Entrar" });
  await f.getByLabel("Correo").fill("axcel@ejemplo.com");
  await f.getByLabel("Contraseña").fill("clave-de-prueba");
  await f.getByRole("button", { name: "Entrar" }).click();
  const ok = await p.locator(".s-sync").getByRole("heading", { name: "Sincronizar móvil y computadora" }).waitFor({ timeout: 8000 }).then(() => true, () => false);
  await p.waitForTimeout(1500);
  console.log(`DIAG ${engine} [${nombre}] entro=${ok} seguro=${await p.evaluate(() => `${isSecureContext} uuid=${typeof crypto.randomUUID} locks=${typeof navigator.locks}`)}`);
  for (const l of log.slice(0, 25)) console.log("DIAG    ", l);
  if (!ok) console.log("DIAG     pantalla:", (await p.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 500));
  await cx.close();
}
// Sin internet: ¿sirve la copia guardada con setOffline y con el servidor caído?
const dir = resolve("dist"), prefix = "/panel-financiero/", types = { ".js": "application/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
let caido = false;
const server = createServer(async (req, res) => {
  if (caido) return req.socket.destroy();
  try {
    const path = resolve(dir, decodeURIComponent(new URL(req.url, "http://x").pathname).slice(prefix.length) || "index.html");
    if (!path.startsWith(dir + sep) || !(await stat(path)).isFile()) return res.writeHead(404).end();
    res.writeHead(200, { "Content-Type": types[extname(path)] || "application/octet-stream", "Cache-Control": "no-store" }); res.end(await readFile(path));
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const root = `http://pfinance-qa.localhost:${server.address().port}${prefix}`;
for (const modo of ["servidor caido", "setOffline"]) {
  caido = false;
  const cx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "allow" });
  const p = await cx.newPage();
  await p.goto(root + "#/hoy");
  for (let i = 0; i < 100 && !(await p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return !!navigator.serviceWorker.controller && !!r?.active && !r.installing && !r.waiting; })); i++) await p.waitForTimeout(100);
  await p.waitForTimeout(1000);
  if (modo === "setOffline") await cx.setOffline(true); else caido = true;
  const r = await p.reload({ timeout: 15000 }).then(() => p.locator(".disp, .s-main").first().waitFor({ timeout: 8000 })).then(() => "abre", (e) => String(e.message).split("\n")[0]);
  console.log(`DIAG ${engine} sin internet por ${modo}: ${r}`);
  await cx.close();
}
await browser.close(); server.close();
