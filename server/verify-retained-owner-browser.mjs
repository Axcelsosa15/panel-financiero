/** Same-document retained quick-expense privacy regression with fake Supabase.
 * Uses the same in-memory auth/CRUD response protocol as verify-sync-browser.
 * No real credentials, household or remote network. */
import "./browserFailureAnnotation.mjs";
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
/** Copia de cada versión subida, como el trigger de la base real (`persona:revisión` → hogar). */
const versiones = new Map();
let versionesCaidas = false;
const fallosSubidos = [];
const userId = "00000000-0000-0000-0000-0000000000aa";
const users = new Map([["axcel@ejemplo.com", userId], ["maria@ejemplo.com", "00000000-0000-0000-0000-0000000000bb"]]);
const passwords = new Map();
const recoverRequests = [];
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,POST,PATCH,PUT,OPTIONS",
  "access-control-expose-headers": "*",
};
function json(route, status, body) {
  return route.fulfill({ status, headers: { ...cors, "content-type": "application/json" }, body: body == null ? "" : JSON.stringify(body) });
}
function eqParam(url, name) {
  const value = url.searchParams.get(name);
  return value && value.startsWith("eq.") ? value.slice(3) : null;
}
let holdPage = null, releaseRev = null;
async function fakeSupabase(route) {
  const request = route.request();
  const url = new URL(request.url());
  const method = request.method();
  if (method === "OPTIONS") return route.fulfill({ status: 200, headers: cors, body: "" });
  if (url.pathname === "/auth/v1/token") {
    const body = JSON.parse(request.postData() || "{}");
    const grant = url.searchParams.get("grant_type");
    const refresh = grant === "refresh_token";
    const pkce = grant === "pkce";
    if (pkce && (body.auth_code !== "codigo-bueno" || !body.code_verifier)) return json(route, 400, { error_code: "flow_state_not_found", msg: "invalid flow state" });
    if (!refresh && !pkce && body.password !== (passwords.get(body.email) || "clave-de-prueba")) return json(route, 400, { error: "invalid_grant", error_description: "Invalid login credentials", msg: "Invalid login credentials" });
    const email = pkce ? recoverRequests.at(-1)?.email : refresh ? [...users.keys()].find((mail) => `refresco-${users.get(mail)}` === body.refresh_token) : body.email;
    const id = users.get(email);
    if (!id) return json(route, 400, { error: "invalid_grant", error_description: "Invalid login credentials", msg: "Invalid login credentials" });
    // El reloj de la página está fijo: la sesión vence muy lejos para no depender de él.
    return json(route, 200, {
      access_token: "token-falso", token_type: "bearer", expires_in: 3600 * 24 * 365, expires_at: 4102444800, refresh_token: `refresco-${id}`,
      user: { id, aud: "authenticated", role: "authenticated", email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
    });
  }
  if (url.pathname === "/auth/v1/signup") {
    const body = JSON.parse(request.postData() || "{}");
    // Como Supabase: un correo repetido no da error, da un usuario sin identidades.
    if (users.has(body.email)) return json(route, 200, { id: "otro-id", aud: "authenticated", role: "", email: body.email, identities: [], app_metadata: {}, user_metadata: {} });
    return json(route, 422, { error_code: "signup_disabled", msg: "Signups not allowed for this instance" });
  }
  if (url.pathname === "/auth/v1/recover") {
    const body = JSON.parse(request.postData() || "{}");
    recoverRequests.push({ email: body.email, redirectTo: url.searchParams.get("redirect_to"), challenge: body.code_challenge });
    return json(route, 200, {});
  }
  if (url.pathname === "/auth/v1/user" && method === "PUT") {
    const body = JSON.parse(request.postData() || "{}");
    const email = recoverRequests.at(-1)?.email;
    passwords.set(email, body.password);
    return json(route, 200, { id: users.get(email), aud: "authenticated", role: "authenticated", email, app_metadata: {}, user_metadata: {} });
  }
  if (url.pathname === "/auth/v1/logout") return route.fulfill({ status: 204, headers: cors, body: "" });
  if (url.pathname === "/rest/v1/rpc/panel_commit" && method === "POST") {
    const body = JSON.parse(request.postData() || "{}");
    const row = rows.get(body.p_owner_id);
    const currentRev = row?.rev ?? 0;
    if (currentRev !== body.p_expected_rev) {
      return json(route, 200, { applied: false, revision: row?.rev ?? null, updatedAt: row?.updated_at ?? null });
    }
    const saved = { user_id: body.p_owner_id, model: body.p_model, rev: currentRev + 1,
      device: body.p_device, updated_at: new Date().toISOString() };
    rows.set(body.p_owner_id, saved);
    versiones.set(`${body.p_owner_id}:${saved.rev}`, structuredClone(saved.model));
    return json(route, 200, { applied: true, revision: saved.rev, updatedAt: saved.updated_at });
  }
  if (url.pathname === "/rest/v1/panel_errors" && method === "POST") {
    fallosSubidos.push(...JSON.parse(request.postData() || "[]"));
    return json(route, 201, null);
  }
  if (url.pathname === "/rest/v1/panel_revisions" && method === "GET" && eqParam(url, "revision")) {
    if (versionesCaidas) return json(route, 400, { code: "XX000", message: "fallo pasajero" });
    const guardada = versiones.get(`${eqParam(url, "owner_id")}:${eqParam(url, "revision")}`);
    return json(route, 200, guardada ? [{ model: guardada }] : []);
  }
  if (url.pathname === "/rest/v1/panel_state") {
    if (method === "GET" && url.searchParams.get("select") === "rev" && holdPage && request.frame().page() === holdPage) {
      holdPage = null;
      await new Promise(resolve => { releaseRev = resolve; });
    }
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

try {
 const t=await device(390,844,model),p=t.page;
 // Block everything except the authorized local test server and the mock.
 await t.context.route(/^https?:\/\/(?!127\.0\.0\.1:4173|fake-proyecto\.supabase\.co)/,r=>r.abort());
 await signIn(p);await p.locator(".s-sync").getByText("Sincronizado").first().waitFor();
 await p.evaluate(()=>{window.__scopeAuditDocument="same-App";location.hash="#/hoy";});
 const quick=p.getByRole("button",{name:"Gasto rápido",exact:true}),sheet=p.getByRole("dialog",{name:"Gasto rápido"});
 await quick.click();await sheet.locator("#s-quick-amount").fill("43.21");await p.keyboard.press("Escape");await sheet.waitFor({state:"detached"});
 const blocked=()=>p.evaluate(()=>{const event=new Event("beforeunload",{cancelable:true});window.dispatchEvent(event);return event.defaultPrevented;});
 assert.equal(await blocked(),true,"retained draft protects reload");
 await p.evaluate(()=>location.hash="#/mas");await p.locator(".s-sync").getByRole("button",{name:"Cerrar sesión"}).click();
 const form=p.getByRole("form",{name:"Entrar"});await form.waitFor();
 assert.equal(await blocked(),false,"logout released the retained reload guard");
 await form.getByLabel("Correo").fill("maria@ejemplo.com");await form.getByLabel("Contraseña").fill("clave-de-prueba");await form.getByRole("button",{name:"Entrar"}).click();
 await p.locator(".s-sync").getByText("maria@ejemplo.com").waitFor();await p.locator(".s-sync").getByText("Sincronizado").first().waitFor();
 assert.equal(await p.evaluate(()=>window.__scopeAuditDocument),"same-App","no document reload during account switch");
 await p.evaluate(()=>location.hash="#/hoy");await quick.click();
 const amount=await sheet.locator("#s-quick-amount").inputValue(),recovered=await sheet.getByText("Seguimos donde lo dejaste.").count();
 console.log(JSON.stringify({oldOwner:"fake-A",newOwner:"fake-B",amount,recovered,document:"same-App",errors:t.errors}));
 assert.equal(amount,"","new owner starts with no prior-account amount");assert.equal(recovered,0);
 await p.keyboard.press("Escape");await sheet.waitFor({state:"detached"});
 // Same-session navigation is not an ownership change.
 await quick.click();await sheet.locator("#s-quick-amount").fill("8.76");
 await p.keyboard.press("Escape");await sheet.waitFor({state:"detached"});
 await p.evaluate(()=>location.hash="#/plan/cheque");
 await p.evaluate(()=>location.hash="#/hoy");await quick.click();
 assert.equal(await sheet.locator("#s-quick-amount").inputValue(),"8.76");
 await p.keyboard.press("Escape");await sheet.waitFor({state:"detached"});
 // Even logging out and back into the same account ends the draft session.
 await p.evaluate(()=>location.hash="#/mas");await p.locator(".s-sync").getByRole("button",{name:"Cerrar sesión"}).click();
 await form.waitFor();
 await form.getByLabel("Correo").fill("maria@ejemplo.com");await form.getByLabel("Contraseña").fill("clave-de-prueba");await form.getByRole("button",{name:"Entrar"}).click();
 await p.locator(".s-sync").getByText("maria@ejemplo.com").waitFor();await p.locator(".s-sync").getByText("Sincronizado").first().waitFor();
 await p.evaluate(()=>location.hash="#/hoy");await quick.click();
 assert.equal(await sheet.locator("#s-quick-amount").inputValue(),"");
 assert.equal(await sheet.getByText("Seguimos donde lo dejaste.").count(),0);
 assert.equal(await p.evaluate(()=>window.__scopeAuditDocument),"same-App");
 assert.equal(await blocked(),false,"new owner has no prior-owner reload guard");
 assert.deepEqual(t.errors,[]);
 await t.context.close();
 // A local household reset uses the same fixed id and name. It must still
 // revoke the old draft; this test exercises the real protected reset UI.
 const local=await browser.newContext({viewport:{width:320,height:844},reducedMotion:"reduce",serviceWorkers:"block"});
 await local.route(/^https?:\/\/(?!127\.0\.0\.1:4173)/,r=>r.abort());
 const lp=await local.newPage();const localErrors=[];lp.on("pageerror",e=>localErrors.push(String(e)));
 await lp.addInitScript(({key,model})=>localStorage.setItem(key,JSON.stringify(model)),{key,model});
 await lp.goto(base+"/hoy");const lq=lp.getByRole("button",{name:"Gasto rápido",exact:true}),ls=lp.getByRole("dialog",{name:"Gasto rápido"});
 await lq.click();await ls.locator("#s-quick-amount").fill("32.10");await lp.keyboard.press("Escape");await ls.waitFor({state:"detached"});
 await lp.evaluate(()=>location.hash="#/herramientas/ajustes#zona-de-riesgo");
 await lp.getByRole("button",{name:"Borrar todos mis datos…"}).click();
 await lp.getByLabel("Escribe BORRAR TODO").fill("BORRAR TODO");await lp.getByRole("button",{name:"Confirmar borrado"}).click();
 await lp.getByText(/Hogar reiniciado/).waitFor();
 const result=await lp.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 assert.deepEqual(result.household,model.household,"same household id/name after reset");
 await lp.evaluate(()=>location.hash="#/hoy");await lq.click();assert.equal(await ls.locator("#s-quick-amount").inputValue(),"");
 assert.equal(await ls.getByText("Seguimos donde lo dejaste.").count(),0);assert.deepEqual(localErrors,[]);
 await local.close();
 console.log("PASS cross-owner, logout/relogin, same-owner navigation, local same-label reset");
}finally{await browser.close();}
