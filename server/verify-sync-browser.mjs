/**
 * Sincronización en navegador real, con un Supabase falso en memoria.
 * Computadora y móvil son dos contextos distintos (dos localStorage).
 *  1. La computadora entra primero: su hogar sube a la nube.
 *  2. El móvil vacío entra: baja el hogar de la nube.
 *  3. Un gasto rápido anotado en el móvil llega a la computadora.
 *  4. Un aparato con datos propios elige: usar la nube (lo suyo queda en respaldo).
 *  5. Varias personas en un aparato: al cerrar sesión el panel se vacía, otra
 *     persona entra y ve solo lo suyo, y al volver la primera recupera lo suyo.
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = "http://127.0.0.1:4173/panel-financiero/#";
const key = "panel-financiero-model-v1";
const supabaseUrl = "https://fake-proyecto.supabase.co";
const raw = initialData();
const month = raw.months[0];
const today = `${month.year}-${String(month.month).padStart(2, "0")}-15`;
const model = seedToModel(raw);

// ---- Supabase falso: una fila por usuario ----
const rows = new Map();
const userId = "00000000-0000-0000-0000-0000000000aa";
const users = new Map([["axcel@ejemplo.com", userId], ["maria@ejemplo.com", "00000000-0000-0000-0000-0000000000bb"]]);
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,POST,PATCH,OPTIONS",
  "access-control-expose-headers": "*",
};
function json(route, status, body) {
  return route.fulfill({ status, headers: { ...cors, "content-type": "application/json" }, body: body == null ? "" : JSON.stringify(body) });
}
function eqParam(url, name) {
  const value = url.searchParams.get(name);
  return value && value.startsWith("eq.") ? value.slice(3) : null;
}
async function fakeSupabase(route) {
  const request = route.request();
  const url = new URL(request.url());
  const method = request.method();
  if (method === "OPTIONS") return route.fulfill({ status: 200, headers: cors, body: "" });
  if (url.pathname === "/auth/v1/token") {
    const body = JSON.parse(request.postData() || "{}");
    const refresh = url.searchParams.get("grant_type") === "refresh_token";
    if (!refresh && body.password !== "clave-de-prueba") return json(route, 400, { error: "invalid_grant", error_description: "Invalid login credentials", msg: "Invalid login credentials" });
    const email = refresh ? [...users.keys()].find((mail) => `refresco-${users.get(mail)}` === body.refresh_token) : body.email;
    const id = users.get(email);
    if (!id) return json(route, 400, { error: "invalid_grant", error_description: "Invalid login credentials", msg: "Invalid login credentials" });
    // El reloj de la página está fijo: la sesión vence muy lejos para no depender de él.
    return json(route, 200, {
      access_token: "token-falso", token_type: "bearer", expires_in: 3600 * 24 * 365, expires_at: 4102444800, refresh_token: `refresco-${id}`,
      user: { id, aud: "authenticated", role: "authenticated", email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
    });
  }
  if (url.pathname === "/auth/v1/logout") return route.fulfill({ status: 204, headers: cors, body: "" });
  if (url.pathname === "/rest/v1/panel_state") {
    const accept = request.headers()["accept"] || "";
    if (method === "GET") {
      const row = rows.get(eqParam(url, "user_id"));
      if (accept.includes("vnd.pgrst.object")) {
        if (!row) return json(route, 406, { code: "PGRST116", details: "The result contains 0 rows", hint: null, message: "JSON object requested, multiple (or no) rows returned" });
        return json(route, 200, row);
      }
      return json(route, 200, row ? [row] : []);
    }
    if (method === "POST") {
      const body = JSON.parse(request.postData() || "{}");
      const row = Array.isArray(body) ? body[0] : body;
      if (rows.has(row.user_id)) return json(route, 409, { code: "23505", message: "duplicate key" });
      rows.set(row.user_id, { ...row, updated_at: new Date().toISOString() });
      return json(route, 201, null);
    }
    if (method === "PATCH") {
      const row = rows.get(eqParam(url, "user_id"));
      const rev = Number(eqParam(url, "rev"));
      if (!row || row.rev !== rev) return json(route, 200, []);
      Object.assign(row, JSON.parse(request.postData() || "{}"));
      return json(route, 200, [{ rev: row.rev }]);
    }
  }
  return json(route, 404, { message: `sin ruta ${method} ${url.pathname}` });
}

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });

async function device(width, height, seed) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  await context.route(`${supabaseUrl}/**`, fakeSupabase);
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.addInitScript(({ key, seed, supabaseUrl }) => {
    localStorage.setItem(`${key}.supabase`, JSON.stringify({ url: supabaseUrl, key: "clave-anon-de-prueba-0123456789" }));
    if (seed && !localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(seed));
  }, { key, seed, supabaseUrl });
  return { context, page, errors };
}

/** Con proyecto de Supabase, el panel abre en la página de entrada. */
async function signIn(page, email = "axcel@ejemplo.com") {
  await page.goto(`${base}/mas`);
  const form = page.getByRole("form", { name: "Entrar" });
  await form.getByRole("heading", { name: "Entra a tu cuenta" }).waitFor();
  await form.getByLabel("Correo").fill(email);
  await form.getByLabel("Contraseña").fill("clave-de-prueba");
  await form.getByRole("button", { name: "Entrar" }).click();
  await page.locator(".s-sync").getByRole("heading", { name: "Sincronizar móvil y computadora" }).waitFor();
}

async function signOut(page) {
  await page.goto(`${base}/mas`);
  await page.locator(".s-sync").getByRole("button", { name: "Cerrar sesión" }).click();
  await page.getByRole("form", { name: "Entrar" }).waitFor();
}

function localModel(page) {
  return page.evaluate((key) => localStorage.getItem(key) || "", key);
}

async function quickAdd(page, amount) {
  await page.goto(`${base}/hoy`);
  await page.getByRole("button", { name: /Gasto rápido/ }).first().click();
  const sheet = page.getByRole("dialog", { name: "Gasto rápido" });
  await sheet.getByLabel(/Monto/).fill(amount);
  await sheet.getByRole("button", { name: "Guardar gasto" }).click();
  await sheet.waitFor({ state: "detached" });
}

try {
  // 1. Computadora: entra y sube su hogar.
  const pc = await device(1440, 900, model);
  await signIn(pc.page);
  await pc.page.locator(".s-sync").getByText("Sincronizado").first().waitFor();
  assert.equal(rows.get(userId)?.rev, 1, "la computadora creó la fila");

  // 2. Móvil vacío: entra y baja lo de la nube.
  const phone = await device(390, 844, null);
  await signIn(phone.page);
  await phone.page.locator(".s-sync").getByText("Sincronizado").first().waitFor();

  // 3. Gasto en el móvil → nube → computadora.
  await quickAdd(phone.page, "7.25");
  await phone.page.waitForFunction(() => {
    const meta = JSON.parse(localStorage.getItem("panel-financiero-model-v1.sync") || "{}");
    return meta.dirty === false && meta.baseRev >= 2;
  }, null, { timeout: 15000 });
  assert.ok(JSON.stringify(rows.get(userId).model).includes("7.25"), "el gasto del móvil está en la nube");

  await pc.page.goto(`${base}/mas`);
  await pc.page.locator(".s-sync").getByRole("button", { name: "Sincronizar ahora" }).click();
  await pc.page.goto(`${base}/plan/pendientes`);
  await pc.page.getByText("$7.25", { exact: true }).first().waitFor({ timeout: 15000 });

  // 4. Un aparato con datos propios (anotados antes de conectar) elige usar la nube.
  const ownData = JSON.parse(JSON.stringify(rows.get(userId).model).replaceAll("7.25", "3.1"));
  const other = await device(1280, 800, ownData);
  await signIn(other.page);
  const card = other.page.locator(".s-sync");
  await card.getByRole("button", { name: "Usar lo de la nube" }).click();
  await card.getByText("Sincronizado").first().waitFor();
  await other.page.goto(`${base}/plan/pendientes`);
  await other.page.getByText("$7.25", { exact: true }).first().waitFor();
  const backup = await other.page.evaluate(() => localStorage.getItem("panel-financiero-model-v1.respaldo"));
  assert.ok(backup && backup.includes("3.1"), "lo de este aparato quedó en el respaldo");

  // 5. Varias personas en la computadora.
  await signOut(pc.page);
  assert.ok(!(await localModel(pc.page)).includes("7.25"), "al cerrar sesión no queda el panel de Axcel en el aparato");
  assert.equal(await pc.page.evaluate(() => localStorage.getItem("panel-financiero-model-v1.sync")), null, "sin metadatos de la cuenta anterior");
  await signIn(pc.page, "maria@ejemplo.com");
  await pc.page.locator(".s-sync").getByText("Sincronizado").first().waitFor();
  await pc.page.locator(".s-sync").getByText("maria@ejemplo.com").waitFor();
  const mariaId = users.get("maria@ejemplo.com");
  assert.equal(rows.get(mariaId)?.rev, 1, "María tiene su propia fila");
  assert.ok(!JSON.stringify(rows.get(mariaId).model).includes("7.25"), "María no recibe los datos de Axcel");
  assert.ok(JSON.stringify(rows.get(userId).model).includes("7.25"), "la fila de Axcel sigue igual");
  await quickAdd(pc.page, "4.50");
  await pc.page.waitForFunction(() => {
    const meta = JSON.parse(localStorage.getItem("panel-financiero-model-v1.sync") || "{}");
    return meta.dirty === false && meta.baseRev >= 2;
  }, null, { timeout: 15000 });
  const maria45 = /"amount":4\.5\b/;
  assert.ok(maria45.test(JSON.stringify(rows.get(mariaId).model)), "el gasto de María está en su fila");
  assert.ok(!maria45.test(JSON.stringify(rows.get(userId).model)), "y no en la de Axcel");
  await signOut(pc.page);
  await signIn(pc.page);
  await pc.page.locator(".s-sync").getByText("Sincronizado").first().waitFor();
  await pc.page.goto(`${base}/plan/pendientes`);
  await pc.page.getByText("$7.25", { exact: true }).first().waitFor({ timeout: 15000 });
  assert.ok(!maria45.test(await localModel(pc.page)), "Axcel no ve lo de María");

  for (const item of [pc, phone, other]) assert.deepEqual(item.errors, []);
  console.log("Sync browser checks passed.");
} finally {
  await browser.close();
}
