/**
 * Sincronización en navegador real, con un Supabase falso en memoria.
 * Computadora y móvil son dos contextos distintos (dos localStorage).
 *  1. La computadora entra primero: su hogar sube a la nube.
 *  2. El móvil vacío entra: baja el hogar de la nube.
 *  3. Un gasto rápido anotado en el móvil llega a la computadora.
 *  4. Un aparato con datos propios elige: usar la nube (lo suyo queda en respaldo).
 *  5. Varias personas en un aparato: al cerrar sesión el panel se vacía, otra
 *     persona entra y ve solo lo suyo, y al volver la primera recupera lo suyo.
 *  6. Errores de entrada: correo que ya tiene cuenta, contraseña equivocada,
 *     y recuperar la contraseña con el enlace del correo.
 *  7. Aparato que perdió la «base»: la recupera de la nube; si ya no está, pregunta.
 */
import "./browserFailureAnnotation.mjs";
import { textoRespaldo } from "./leerRespaldoBrowser.mjs";
import assert from "node:assert/strict";
import * as playwright from "playwright";
import { puenteSupabase, usaWebKit } from "./webkitQA.mjs";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import {installmentHeads,conflictingInstallmentHeads,partsFor} from "./installments.js";
import { withDeletedDebtPayments } from "./deletedDebtPayments.js";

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
let dropExpenseAckFor = null;
let unacknowledgedExpenseRev = null;
let rejectProofFor = null;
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
    if(rejectProofFor && request.frame().page()===rejectProofFor && row){
      rejectProofFor=null;
      const next=structuredClone(row.model);
      next.categories.push({id:904,group:"variable",name:"Categoría de otro aparato QA",sortOrder:2});
      // Two cloud revisions raced the rejected commit. The intermediate
      // revision is no longer in history, but this RPC was explicitly rejected.
      const later={...row,model:next,rev:currentRev+2,updated_at:new Date().toISOString()};
      rows.set(body.p_owner_id,later);
      versiones.set(`${body.p_owner_id}:${later.rev}`,structuredClone(later.model));
      return json(route,200,{applied:false,revision:later.rev,updatedAt:later.updated_at});
    }
    const saved = { user_id: body.p_owner_id, model: body.p_model, rev: currentRev + 1,
      device: body.p_device, updated_at: new Date().toISOString() };
    rows.set(body.p_owner_id, saved);
    versiones.set(`${body.p_owner_id}:${saved.rev}`, structuredClone(saved.model));
    if (dropExpenseAckFor && request.frame().page() === dropExpenseAckFor) {
      unacknowledgedExpenseRev = saved.rev;
      return route.abort("internetdisconnected");
    }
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
    if (dropExpenseAckFor && unacknowledgedExpenseRev && request.frame().page() === dropExpenseAckFor) {
      return route.abort("internetdisconnected");
    }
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

// QA_ENGINE=webkit corre Hoy quieta con el motor de Safari (iphone-webkit.yml). Las demás
// cortan la red con setOffline o rutas por página, que ese puente no obedece: pasarían sin probar nada.
if (usaWebKit) assert.equal(process.env.QA_HOY_QUIETA_ONLY, "1", "Con QA_ENGINE=webkit esta suite solo admite QA_HOY_QUIETA_ONLY=1");
const browser = usaWebKit
  ? await playwright.webkit.launch({ headless: true })
  : await playwright.chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });

async function device(width, height, seed) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  await context.route(`${supabaseUrl}/**`, fakeSupabase);
  if (usaWebKit) await puenteSupabase(context, supabaseUrl, fakeSupabase);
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

/**
 * Poll from Node: waitForFunction evaluates its predicate as a string inside
 * the page, which can fail under the production CSP (no unsafe-eval).
 * Keep real storage assertions and the same timeout without changing CSP.
 */
async function waitForPageState(page, predicate, arg, label, timeout = 30000) {
  const until = Date.now() + timeout;
  for (;;) {
    if (await page.evaluate(predicate, arg)) return;
    if (Date.now() >= until) throw new Error(label);
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}
async function waitForUploaded(page, timeout = 15000) {
  await waitForPageState(page, () => {
    const meta = JSON.parse(localStorage.getItem("panel-financiero-model-v1.sync") || "{}");
    return meta.dirty === false && meta.baseRev >= 2;
  }, undefined, "No se subió lo anotado a tiempo", timeout);
}

function localModel(page) {
  return page.evaluate((key) => localStorage.getItem(key) || "", key);
}

/** AUD-002: apparent duplicate records after a confirmed but unacknowledged
 * upload. No real service is contacted; the same fake commit/history models
 * the acknowledgement loss and another device's following revision. */
async function verifyPendingProof(mode) {
  rows.clear();versiones.clear();dropExpenseAckFor=null;unacknowledgedExpenseRev=null;
  const fixture=structuredClone(model);
  fixture.debts=[];fixture.budgetLines=[];fixture.categories=[];fixture.txns=[];
  const d=await device(390,844,fixture);
  const p=d.page,syncCard=()=>p.locator(".s-sync"),syncButton=()=>syncCard().getByRole("button",{name:"Sincronizar ahora"});
  const remoteWait=async(predicate,label)=>{
    for(let i=0;i<150;i++){if(predicate())return;await new Promise(r=>setTimeout(r,100));}
    throw new Error(label);
  };
  const setLocal=async(stage)=>p.evaluate(({key,stage})=>{
    const x=JSON.parse(localStorage.getItem(key));
    if(stage==="new"){
      x.debts.push({id:901,name:"Visa QA",currentBalance:500,apr:.2,minPayment:50,dueDay:20,sortOrder:1});
      x.budgetLines.push({id:902,group:"fijo",name:"Renta QA",monthlyAmount:800,dueDay:20,week:null,sortOrder:1});
      x.categories.push({id:903,group:"variable",name:"Cine QA",sortOrder:1});
    } else {
      x.debts.find(r=>r.id===901).currentBalance=400;
      x.budgetLines.find(r=>r.id===902).monthlyAmount=850;
      x.categories.find(r=>r.id===903).name="Cine y series QA";
    }
    localStorage.setItem(key,JSON.stringify(x));
    // Actual writes have an advisory dirty bit; the app still checks its data
    // against the base rather than trusting that bit.
    const meta=JSON.parse(localStorage.getItem(key+".sync")||"{}");
    localStorage.setItem(key+".sync",JSON.stringify({...meta,dirty:true}));
  },{key,stage});
  const checkUnique=(x,changed)=>{
    assert.deepEqual(x.debts.filter(r=>r.name==="Visa QA").map(r=>r.currentBalance),[changed?400:500]);
    assert.deepEqual(x.budgetLines.filter(r=>r.name==="Renta QA").map(r=>r.monthlyAmount),[changed?850:800]);
    assert.equal(x.categories.filter(r=>r.name==="Cine QA"||r.name==="Cine y series QA").length,1);
    assert.ok(x.categories.some(r=>r.id===903&&r.name===(changed?"Cine y series QA":"Cine QA")));
  };
  try{
    await signIn(p);await syncCard().getByText("Sincronizado",{exact:true}).first().waitFor();
    const baseRev=rows.get(userId).rev;
    await setLocal("new");
    if(mode==="compact"||mode==="advanced"||mode==="missing-history"||mode==="all"){
      await p.evaluate(({key,mode})=>{
        window.qaProofStorage=Storage.prototype.setItem;
        Storage.prototype.setItem=function(name,value){
          if(name===key+".sync"){
            const meta=JSON.parse(value);
            if(meta.pendingPush&&(mode==="all"||meta.base))throw new DOMException("QA pending proof quota","QuotaExceededError");
          }
          return window.qaProofStorage.call(this,name,value);
        };
      },{key,mode});
    }
    if(mode==="rejected"){
      rejectProofFor=p;
      await syncButton().click();
      await remoteWait(()=>!rejectProofFor,"explicit revision rejection delivered");
      // If the rejected marker is treated as an uncertain successful commit,
      // the newer row with no intermediate history will block this safe retry.
      for(let i=0;i<150;i++){
        if(rows.get(userId).rev>baseRev+2)break;
        if(await syncCard().getByText(/No se pudo verificar la subida anterior/).isVisible())assert.fail("a rejected upload cannot have been applied");
        await new Promise(r=>setTimeout(r,100));
      }
      assert.equal(rows.get(userId).rev,baseRev+3);
      checkUnique(rows.get(userId).model,false);assert.ok(rows.get(userId).model.categories.some(r=>r.id===904));
      console.log("PASS explicit rejection: no false unknown-commit blocker, independent remote row retained");
      return;
    }
    if(mode==="all"){
      await syncButton().click();
      await syncCard().getByText(/No se subió: falta espacio para confirmar el guardado/).waitFor({timeout:10000});
      assert.equal(rows.get(userId).rev,baseRev,"no upload without durable proof");
      checkUnique(JSON.parse(await localModel(p)),false);
      await p.evaluate(()=>{Storage.prototype.setItem=window.qaProofStorage;});
      await syncButton().click();await remoteWait(()=>rows.get(userId).rev===baseRev+1,"retry uploads once after storage recovered");
      checkUnique(rows.get(userId).model,false);
      console.log("PASS pending proof storage fully blocked: remote untouched, local retained, retry exact");
      return;
    }
    dropExpenseAckFor=p;
    await syncButton().click();
    await remoteWait(()=>unacknowledgedExpenseRev!=null,"cloud applied upload before losing response");
    await syncCard().getByText(/Sin conexión con Supabase/i).first().waitFor();
    const lostRev=unacknowledgedExpenseRev;
    assert.equal(lostRev,baseRev+1);
    const proof=await p.evaluate(k=>JSON.parse(localStorage.getItem(k+".sync")||"{}"),key);
    if(mode!=="normal")await p.evaluate(()=>{Storage.prototype.setItem=window.qaProofStorage;});
    await setLocal("edit");
    dropExpenseAckFor=null;unacknowledgedExpenseRev=null;
    if(mode==="advanced"||mode==="missing-history"){
      const remote=structuredClone(rows.get(userId));remote.rev++;
      remote.model.categories.push({id:904,group:"variable",name:"Categoría de otro aparato QA",sortOrder:2});
      rows.set(userId,remote);versiones.set(`${userId}:${remote.rev}`,structuredClone(remote.model));
      if(mode==="missing-history")versiones.delete(`${userId}:${lostRev}`);
    }
    await syncButton().click();
    if(mode==="missing-history"){
      await syncCard().getByText(/No se pudo verificar la subida anterior/).waitFor({timeout:10000});
      assert.equal(rows.get(userId).rev,lostRev+1,"no union without own previous base");
      checkUnique(rows.get(userId).model,false);checkUnique(JSON.parse(await localModel(p)),true);
      assert.ok(rows.get(userId).model.categories.some(r=>r.id===904));
      console.log("PASS unknown previous revision: both copies preserved, no silent merge");
      return;
    }
    await remoteWait(()=>rows.get(userId).rev>lostRev && rows.get(userId).model.debts.some(r=>r.currentBalance===400),"new edit after lost ack reached cloud");
    await syncCard().getByText("Sincronizado",{exact:true}).first().waitFor();
    checkUnique(rows.get(userId).model,true);checkUnique(JSON.parse(await localModel(p)),true);
    assert.equal(proof.pendingPush?.rev,lostRev,"lost upload identity stored before commit");
    if(mode!=="normal")assert.equal(proof.base,null,"compact proof keeps revision but not oversized base");
    if(mode==="advanced")assert.ok(rows.get(userId).model.categories.some(r=>r.id===904),"independent remote row survives");
    assert.deepEqual(d.errors,[]);
    console.log("PASS no duplicate debt/budget/category after lost acknowledgement",mode);
  }finally{dropExpenseAckFor=null;unacknowledgedExpenseRev=null;rejectProofFor=null;await d.context.close();}
}

async function verifyDailyExpense(width) {
  rows.clear();
  versiones.clear();
  const household = structuredClone(model);
  household.txns = [];
  household.accounts = [{ id: 1, name: "Banco QA", kind: "banco", openingBalance: 50, sortOrder: 1 }];
  const first = await device(width, 844, household);
  const second = await device(1280, 900, null);
  const observer = await device(1280, 900, null);
  const syncCard = (page) => page.locator(".s-sync");
  const syncButton = (page) => syncCard(page).getByRole("button", { name: "Sincronizar ahora" });
  const confirmed = (page) => syncCard(page).getByText("Sincronizado", { exact: true }).first().waitFor();
  const stamp = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(`${k}.sync-status`))?.lastSync, key);
  const checkBalance = async (page, amount) => {
    await page.goto(`${base}/cuentas`);
    await page.locator("#cuenta-1").getByText(amount, { exact: true }).first().waitFor({ timeout: 8000 }).catch(async (error) => {
      throw new Error(`Expected ${amount} at ${page.url()}: ${(await page.locator("body").innerText()).slice(0, 1200)}`, { cause: error });
    });
  };
  const checkLocalExpenses = async (page, count) => {
    const txns = JSON.parse(await localModel(page)).txns;
    assert.deepEqual(txns.map(t => [t.amount, t.accountId]), Array.from({ length: count }, () => [7.25, 1]));
    return txns;
  };
  try {
    await signIn(first.page);
    await confirmed(first.page);
    await signIn(second.page);
    await confirmed(second.page);
    const previousStamp = await stamp(first.page);
    assert.ok(previousStamp, "initial remote confirmation exists");
    await waitForPageState(first.page, () => Boolean(navigator.serviceWorker?.controller), undefined, "offline app cached");
    await first.context.setOffline(true);
    await second.context.setOffline(true);
    await quickAdd(first.page, "7.25", 1);
    await quickAdd(second.page, "7.25", 1);
    const [[left], [right]] = await Promise.all([checkLocalExpenses(first.page, 1), checkLocalExpenses(second.page, 1)]);
    assert.equal(left.id, right.id, "both devices used the same numeric ID at the fixed clock time");
    assert.notEqual(left.creationId, right.creationId, "the two submissions have independent identities");

    // Playwright request routing disables browser caching. With the context
    // already offline, reopen without interception, as an installed app does.
    await first.context.unroute(`${supabaseUrl}/**`, fakeSupabase);
    await first.page.close();
    first.page = await first.context.newPage();
    await first.page.clock.setFixedTime(new Date(`${today}T13:00:00`));
    await checkBalance(first.page, "$42.75");
    assert.deepEqual(await checkLocalExpenses(first.page, 1), [left]);
    await first.page.goto(`${base}/mas`);
    await syncCard(first.page).getByText("Hay cambios por subir.", { exact: true }).waitFor();
    assert.equal(await stamp(first.page), previousStamp, "opening offline does not advance confirmation time");

    dropExpenseAckFor = first.page;
    await first.context.route(`${supabaseUrl}/**`, fakeSupabase);
    await first.context.setOffline(false);
    await waitRemote(() => unacknowledgedExpenseRev != null, "cloud applied the expense before the response was lost");
    await syncCard(first.page).getByText(/Sin conexión con Supabase/i).first().waitFor();
    assert.equal(await stamp(first.page), previousStamp, "lost response must not show a new confirmation");
    const appliedRev = unacknowledgedExpenseRev;
    dropExpenseAckFor = null;
    unacknowledgedExpenseRev = null;
    await syncButton(first.page).click();
    await waitForUploaded(first.page);
    await confirmed(first.page);
    assert.notEqual(await stamp(first.page), previousStamp, "confirmed retry advances the confirmation timestamp");
    assert.equal(rows.get(userId).rev, appliedRev, "retry verified the existing commit without creating a revision");
    assert.equal(rows.get(userId).model.txns.length, 1);
    await signIn(observer.page);
    await confirmed(observer.page);
    await checkLocalExpenses(observer.page, 1);
    await checkBalance(observer.page, "$42.75");
    await second.context.setOffline(false);
    await waitForUploaded(second.page);
    assert.equal(rows.get(userId).model.txns.length, 2, "the second distinct offline expense must not vanish");
    await checkBalance(second.page, "$35.50");
    await checkLocalExpenses(second.page, 2);

    await syncButton(first.page).click();
    await waitForPageState(first.page, (k) => JSON.parse(localStorage.getItem(k)).txns.length === 2, key, "first device picks up both distinct expenses");
    await checkBalance(first.page, "$35.50");
    const beforeFailure = await localModel(first.page);
    const beforeFailureRev = rows.get(userId).rev;
    await first.page.goto(`${base}/hoy`);
    await first.page.getByRole("button", { name: /Gasto rápido/ }).first().click();
    const sheet = first.page.getByRole("dialog", { name: "Gasto rápido" });
    await sheet.getByLabel(/Monto/).fill("7.25");
    await sheet.getByLabel("Cuenta", { exact: true }).selectOption("1");
    await first.page.evaluate((k) => {
      window.qaRejectExpenseSave = true;
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name === k && window.qaRejectExpenseSave) throw new DOMException("QA storage full", "QuotaExceededError");
        return write.call(this, name, value);
      };
    }, key);
    await sheet.getByRole("button", { name: "Guardar gasto" }).click();
    await first.page.getByText(/Lo último no se guardó/).first().waitFor();
    assert.equal(await sheet.getByLabel(/Monto/).inputValue(), "7.25", "the failed submit keeps the draft");
    assert.equal(await localModel(first.page), beforeFailure);
    assert.equal(rows.get(userId).rev, beforeFailureRev);
    await first.page.evaluate(() => { window.qaRejectExpenseSave = false; });
    await sheet.getByRole("button", { name: "Guardar gasto" }).click();
    await sheet.waitFor({ state: "detached" });
    await waitForUploaded(first.page);
    assert.equal(rows.get(userId).rev, beforeFailureRev + 1);
    assert.equal(rows.get(userId).model.txns.length, 3);
    await checkBalance(first.page, "$28.25");
    console.log(`PASS daily expense ${width}px: reopen offline, lost acknowledgement, distinct expenses and storage retry`);
  } finally {
    dropExpenseAckFor = null;
    unacknowledgedExpenseRev = null;
    await first.context.close();
    await second.context.close();
    await observer.context.close();
  }
}

/** Independent transfers with an identical clock, amount and account pair. */
/** Volver a la app sincroniza en un instante: Hoy no puede moverse por eso.
 * Sin respaldo el aviso cambiaba de frase (22 px); con uno de 10 días aparecía y se iba entero. */
async function verifyHoyQuieta(days) {
  rows.clear();
  versiones.clear();
  const household = structuredClone(model);
  household.accounts = [{ id: 1, name: "Banco QA", kind: "banco", openingBalance: 50, sortOrder: 1 }];
  household.txns = [{ id: 1, monthId: household.months[0].id, week: 3, section: "variable", name: "Mercado QA", date: today, amount: 7.25, accountId: 1, sortOrder: 1 }];
  const phone = await device(390, 844, household);
  const { page } = phone;
  try {
    if (days) await page.addInitScript(({ key, stamp }) => localStorage.setItem(`${key}.ultima-descarga`, stamp),
      { key, stamp: new Date(Date.parse(`${today}T12:00:00`) - days * 86400000).toISOString() });
    await signIn(page);
    await page.locator(".s-sync").getByText("Sincronizado", { exact: true }).first().waitFor();
    await page.goto(`${base}/hoy`);
    await page.locator(".disp").first().waitFor();
    await page.waitForTimeout(800);
    assert.equal(await page.getByRole("status", { name: "Recordatorio de respaldo" }).count(), days ? 0 : 1);
    // Se retiene la consulta a la nube para que «Sincronizando…» dure lo bastante y se vea siempre.
    releaseRev = null;
    holdPage = page;
    const watching = page.evaluate(async () => {
      const tops = new Set(), states = new Set(), until = performance.now() + 2500;
      window.dispatchEvent(new Event("focus"));
      while (performance.now() < until) {
        tops.add(Math.round(document.querySelector(".disp").getBoundingClientRect().top + scrollY));
        states.add(document.querySelector(".s-sync-chip").textContent);
        await new Promise(requestAnimationFrame);
      }
      return { tops: [...tops], states: [...states] };
    });
    await waitRemote(() => releaseRev, "volver a la app no consultó la nube");
    await page.waitForTimeout(400);
    releaseRev();
    const seen = await watching;
    assert.ok(seen.states.includes("Sincronizando…"), `la prueba necesita ver una sincronización: ${seen.states}`);
    assert.equal(seen.tops.length, 1, `Hoy saltó al sincronizar (respaldo: ${days ?? "nunca"}): ${seen.tops}`);
    assert.deepEqual(phone.errors, []);
    console.log(`PASS Hoy quieta al sincronizar, respaldo ${days ? `hace ${days} días` : "nunca"}`);
  } finally { await phone.context.close(); }
}

async function verifyTransferCollision() {
  rows.clear(); versiones.clear(); fallosSubidos.length=0;
  const household=structuredClone(model);
  household.txns=[];
  household.accounts=[
    {id:1,name:"Banco QA",kind:"banco",openingBalance:50,sortOrder:1},
    {id:2,name:"Efectivo QA",kind:"efectivo",openingBalance:0,sortOrder:2},
  ];
  const first=await device(390,844,household);
  const second=await device(1280,900,null);
  const syncCard=page=>page.locator(".s-sync");
  const confirmed=page=>syncCard(page).getByText("Sincronizado",{exact:true}).first().waitFor();
  const openTransfer=async page=>{
    await page.goto(base+"/patrimonio");
    const panel=page.locator('[data-panel="transfer"]');
    await panel.waitFor();
    await page.getByRole("button",{name:"Ir a transferencia",exact:true}).click();
    return panel;
  };
  const add=async (page,panel)=>{
    await panel.getByLabel("Cuenta origen").selectOption("1");
    await panel.getByLabel("Cuenta destino").selectOption("2");
    await panel.getByLabel("Monto a transferir").fill("7.25");
    await panel.getByLabel("Fecha de transferencia").fill(today);
    await panel.getByRole("button",{name:"Transferir",exact:true}).click();
    await waitForPageState(page,k=>JSON.parse(localStorage.getItem(k)).txns.length===2,key,"local transfer must have exactly two legs");
    return JSON.parse(await localModel(page)).txns;
  };
  try{
    await signIn(first.page); await confirmed(first.page);
    await signIn(second.page); await confirmed(second.page);
    const a=await openTransfer(first.page),b=await openTransfer(second.page);
    await first.context.setOffline(true); await second.context.setOffline(true);
    const left=await add(first.page,a),right=await add(second.page,b);
    assert.deepEqual(left.map(t=>[t.id,t.transferGroupId]),right.map(t=>[t.id,t.transferGroupId]),"same time reproduces both numeric collisions");
    assert.equal(new Set([...left,...right].map(t=>t.creationId)).size,4);
    await first.context.setOffline(false); await waitForUploaded(first.page);
    assert.equal(rows.get(userId).model.txns.length,2);
    await second.context.setOffline(false); await waitForUploaded(second.page);
    const cloud=rows.get(userId).model.txns;
    assert.equal(cloud.length,4);
    const groups=Map.groupBy(cloud,t=>t.transferGroupId);
    assert.equal(groups.size,2);
    for(const legs of groups.values()){
      assert.deepEqual(legs.map(t=>[t.transferLeg,t.amount]).sort(),[["in",7.25],["out",7.25]]);
    }
    const check=async page=>{
      await page.goto(base+"/cuentas");
      await page.locator("#cuenta-1").getByText("$35.50",{exact:true}).first().waitFor();
      await page.locator("#cuenta-2").getByText("$14.50",{exact:true}).first().waitFor();
    };
    await check(second.page);
    const rev=rows.get(userId).rev;
    await first.page.goto(base+"/mas");
    await syncCard(first.page).getByRole("button",{name:"Sincronizar ahora"}).click();
    await waitForPageState(first.page,k=>JSON.parse(localStorage.getItem(k)).txns.length===4,key,"first device picks up both independent transfers");
    await check(first.page);
    assert.equal(rows.get(userId).rev,rev,"reading/retrying the existing commit does not double transfers");
    assert.deepEqual([...first.errors,...second.errors],[]);
    console.log("PASS transfer collision 390/1280: two offline transfers, four legs, two groups, exact $35.50/$14.50, no retry duplicate");
  }finally{
    await first.context.close();await second.context.close();
    rows.clear();versiones.clear();fallosSubidos.length=0;
  }
}

async function quickAdd(page, amount, accountId = null) {
  await page.goto(`${base}/hoy`);
  await page.getByRole("button", { name: /Gasto rápido/ }).first().click();
  const sheet = page.getByRole("dialog", { name: "Gasto rápido" });
  await sheet.getByLabel(/Monto/).fill(amount);
  if(accountId!=null)await sheet.getByLabel("Cuenta",{exact:true}).selectOption(String(accountId));
  await sheet.getByRole("button", { name: "Guardar gasto" }).click();
  await sheet.waitFor({ state: "detached" });
}

  const waitRemote=async (predicate, label,timeout=15000)=>{
    const end=Date.now()+timeout;
    while(!predicate()){if(Date.now()>end)throw Error(label);await new Promise(r=>setTimeout(r,100));}
  };

/**
 * Con el almacenamiento lleno la «base» se guarda como null. Unir sin ella
 * duplicaba lo editado y revivía lo borrado.
 */
async function verifySinBase() {
  const hogar = structuredClone(model);
  const plan = hogar.months.find((m) => m.kind === "plan");
  const fila = (id, notes, amount) => ({ id, monthId: plan.id, week: 3, section: "variable", name: "", date: today, amount, accountId: null, notes, sortOrder: id });
  hogar.txns = [fila(1, "se edita", 10), fila(2, "se borra", 20), fila(3, "no cambia", 30)];
  const notas = (m) => m.txns.map((t) => `${t.notes}:${t.amount}`).sort();
  const texto = JSON.stringify(hogar);

  for (const conVersion of [true, false]) {
    const label = conVersion ? "con la versión en la nube" : "sin la versión";
    rows.clear();
    versiones.clear();
    const aparato = await device(390, 844, JSON.parse(texto));
    await signIn(aparato.page);
    await aparato.page.locator(".s-sync").getByText("Sincronizado").first().waitFor();
    const { baseRev } = await aparato.page.evaluate(() => JSON.parse(localStorage.getItem("panel-financiero-model-v1.sync")));
    // Fuera de la app: aquí se editó y se borró, y la base no cupo.
    await aparato.page.goto("http://127.0.0.1:4173/panel-financiero/manifest.webmanifest");
    await aparato.page.evaluate((key) => {
      const m = JSON.parse(localStorage.getItem(key));
      m.txns = m.txns.filter((t) => t.id !== 2).map((t) => (t.id === 1 ? { ...t, amount: 11 } : t));
      localStorage.setItem(key, JSON.stringify(m));
      const meta = JSON.parse(localStorage.getItem(`${key}.sync`));
      localStorage.setItem(`${key}.sync`, JSON.stringify({ ...meta, base: null, dirty: true }));
    }, key);
    // Mientras, otro aparato anotó algo.
    const fila0 = rows.get(userId);
    const remoto = structuredClone(fila0.model);
    remoto.txns.push(fila(4, "de otro aparato", 40));
    rows.set(userId, { ...fila0, model: remoto, rev: fila0.rev + 1, device: "computadora" });
    const erroresAntes = fallosSubidos.length;
    versionesCaidas = conVersion; // primero falla; no es lo mismo que no existir
    if (!conVersion) versiones.delete(`${userId}:${baseRev}`);
    if (!conVersion) {
      // Sin elegir no se sincroniza: se tiene que ver en cualquier pantalla.
      const aviso = aparato.page.locator(".aviso-eleccion");
      for (const ruta of ["/panorama", "/hoy"]) {
        await aparato.page.goto(`${base}${ruta}`);
        await aviso.getByText("Este aparato no está sincronizando.").waitFor();
        assert.ok(await aparato.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: el aviso cabe en ${ruta}`);
        await aparato.page.screenshot({ path: `qa-screenshots/67-eleccion${ruta.replace("/", "-")}.png` });
      }
      await aviso.getByRole("link", { name: "Elegir ahora" }).click();
      await aparato.page.locator(".s-sync").getByText("Este aparato y la nube tienen datos distintos").waitFor();
      assert.equal(await aviso.count(), 0, `${label}: en Más ya está la elección, el aviso sobra`);
    }
    await aparato.page.goto(`${base}/mas`);
    const tarjeta = aparato.page.locator(".s-sync");

    if (conVersion) {
      await tarjeta.getByText(/fallo pasajero|No se pudo|Error|error/).first().waitFor();
      assert.equal(rows.get(userId).rev, fila0.rev + 1, `${label}: con un fallo pasajero no se sube nada`);
      assert.deepEqual(notas(JSON.parse(await localModel(aparato.page))), ["no cambia:30", "se edita:11"], `${label}: con un fallo pasajero no se une a ciegas`);
      // El fallo llega aunque la sincronización siga caída: si nunca se arreglara,
      // esperar a que funcione sería no enterarse.
      const avisados = () => fallosSubidos.slice(erroresAntes).filter(f => f.origen === "sync" && f.mensaje.includes("fallo pasajero")).length;
      await waitRemote(() => avisados() === 1, `${label}: el fallo no subió con la sincronización caída`);
      assert.equal(rows.get(userId).rev, fila0.rev + 1, `${label}: subir el fallo no toca el hogar`);
      versionesCaidas = false;
      await tarjeta.getByRole("button", { name: "Sincronizar ahora" }).click();
      await waitRemote(() => rows.get(userId).rev > fila0.rev + 1, `${label}: no se subió la unión`);
      assert.deepEqual(notas(rows.get(userId).model), ["de otro aparato:40", "no cambia:30", "se edita:11"], `${label}: ni duplica lo editado ni revive lo borrado`);
      assert.deepEqual(notas(JSON.parse(await localModel(aparato.page))), notas(rows.get(userId).model), `${label}: los dos lados quedan iguales`);
      assert.equal(avisados(), 1, `${label}: el mismo fallo sube una vez al día`);
    } else {
      await tarjeta.getByText("Este aparato y la nube tienen datos distintos").waitFor();
      assert.equal(rows.get(userId).rev, fila0.rev + 1, `${label}: sin elegir, la nube no se toca`);
      assert.deepEqual(notas(JSON.parse(await localModel(aparato.page))), ["no cambia:30", "se edita:11"], `${label}: sin elegir, este aparato no se toca`);
      await tarjeta.getByRole("button", { name: "Usar lo de la nube" }).click();
      await tarjeta.getByText("Sincronizado").first().waitFor();
      assert.deepEqual(notas(JSON.parse(await localModel(aparato.page))), notas(remoto), `${label}: queda lo de la nube`);
      await aparato.page.goto(`${base}/hoy`);
      await aparato.page.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor();
      assert.equal(await aparato.page.locator(".aviso-eleccion").count(), 0, `${label}: al elegir, el aviso se va`);
      assert.ok((await textoRespaldo(aparato.page)).includes("se edita"), `${label}: lo de este aparato queda en respaldo`);
    }
    assert.deepEqual(aparato.errors, []);
    await aparato.context.close();
    console.log(`ok  base perdida, ${label}`);
  }
  rows.clear();
  versiones.clear();
}

async function verifyInstallmentConflict(){
  const cycle=today.slice(0,7),date=n=>cycle+"-"+String(n).padStart(2,"0");
  model.settings.windowDays=45;
  model.debts=[{id:1,name:"Cuota simultánea QA",currentBalance:1000,originalBalance:1200,apr:.1,minPayment:100.01,dueDay:25,sortOrder:1,
    plan:{repeat:true,parts:[{date:date(25),amount:100.01,note:"Original"}]}}];
  const one=await device(1440,900,model);await signIn(one.page);await one.page.locator(".s-sync").getByText("Sincronizado").first().waitFor();
  const two=await device(390,844,null);await signIn(two.page);await two.page.locator(".s-sync").getByText("Sincronizado").first().waitFor();
  const three=await device(1024,800,null);await signIn(three.page);await three.page.locator(".s-sync").getByText("Sincronizado").first().waitFor();
  await two.page.goto(base+"/herramientas/ajustes");await two.page.getByRole("group",{name:"Diseño del Panel completo"}).getByRole("button",{name:"Patrimonial",exact:true}).click();
  const debtRow=p=>p.locator("tr").filter({hasText:"Cuota simultánea QA"}).first();
  async function go(p){await p.goto(base+"/proximos");await debtRow(p).waitFor();}
  async function edit(p,day,label){
    await go(p);const row=debtRow(p);await row.locator("summary").filter({hasText:"Solo esta cuota"}).click();
    const e=row.locator("details").filter({hasText:"Solo esta cuota"});
    await e.getByLabel("Fecha prevista 1").fill(date(day));
    await e.getByLabel("Nota",{exact:true}).fill(label);
    await e.getByRole("button",{name:"Guardar solo este ciclo"}).click();
    await waitForPageState(p,({day,key,cycle})=>JSON.parse(localStorage.getItem(key)).debts[0].plan.cycles?.[cycle]?.[0]?.date.endsWith(String(day)),{day,key,cycle},"No se guardó la cuota individual en el dispositivo");
  }
  const remote=()=>rows.get(userId).model;
  const histories=()=>installmentHeads(remote().settings.installmentHistory,"deuda",1,cycle);
  const before=structuredClone(remote());
  await two.context.setOffline(true);await three.context.setOffline(true);
  await edit(two.page,26,"Propuesta móvil");
  await edit(three.page,28,"Propuesta tercera");
  await edit(one.page,27,"Propuesta PC");
  await waitRemote(()=>histories().length===1,"no subió la primera propuesta");
  await two.context.setOffline(false);
  await waitRemote(()=>histories().length===2,"no se conservaron dos propuestas");
  assert.ok(conflictingInstallmentHeads(histories()));
  await go(two.page);
  const conflict=debtRow(two.page).locator("details").filter({hasText:"Conflicto de calendario"});
  await conflict.locator("summary").click();
  const twoText=await conflict.innerText();assert.match(twoText,/2 propuestas/);assert.match(twoText,/26/);assert.match(twoText,/27/);
  const savedBefore=structuredClone(remote().txns);
  // Third offline proposal arrives while the second device has read a two-way
  // conflict. Reconciliation must preserve all three before confirmation.
  await three.context.setOffline(false);
  await waitRemote(()=>histories().length===3,"no se conservó la tercera propuesta");
  await two.page.goto(base+"/mas");await two.page.locator(".s-sync").getByRole("button",{name:"Sincronizar ahora"}).click();
  await go(two.page);const all=debtRow(two.page).locator("details").filter({hasText:"Conflicto de calendario"});await all.locator("summary").click();
  const allText=await all.innerText();assert.match(allText,/3 propuestas/);assert.match(allText,/26/);assert.match(allText,/27/);assert.match(allText,/28/);assert.match(allText,/Propuesta móvil/);assert.match(allText,/Propuesta PC/);assert.match(allText,/Propuesta tercera/);
  two.page.once("dialog",d=>d.dismiss());await all.getByRole("button",{name:"Conservar calendario visible"}).click();assert.equal(histories().length,3);
  two.page.once("dialog",d=>d.accept());await all.getByRole("button",{name:"Conservar calendario visible"}).click();
  await waitRemote(()=>histories().length===1,"no subió la resolución");
  assert.ok(!conflictingInstallmentHeads(histories()));
  assert.equal(Object.keys(remote().settings.installmentHistory).length,4,"tres propuestas y resolución siguen en historial");
  assert.deepEqual(remote().txns,savedBefore);assert.equal(remote().debts[0].minPayment,100.01);assert.deepEqual(remote().debts[0].plan.parts,before.debts[0].plan.parts);
  assert.equal(remote().debts[0].plan.cycles[cycle].reduce((n,p)=>n+Math.round(p.amount*100),0),10001);
  const next=String(new Date(Number(cycle.slice(0,4)),Number(cycle.slice(5)),1).toISOString()).slice(0,7);
  assert.deepEqual(partsFor(remote().debts[0].plan,next),partsFor(before.debts[0].plan,next));
  await one.page.goto(base+"/mas");await one.page.locator(".s-sync").getByRole("button",{name:"Sincronizar ahora"}).click();await go(one.page);
  await debtRow(one.page).locator("summary").filter({hasText:"Solo esta cuota"}).waitFor();
  assert.equal(await debtRow(one.page).locator("summary").filter({hasText:"Conflicto de calendario"}).count(),0);
  for(const d of [one,two,three]){assert.deepEqual(d.errors,[]);await d.context.close();}
  console.log("PASS sync three-device installment conflict: all proposals, cancel, resolve, exact cents, no payment creation, next cycle unchanged");
}
/** Separate user gestures may create identical planned payments on two
 * offline devices. The forecast must include both but cash stays untouched. */
/** The daily Pasivos screen creates a blank loose-payment row and then
 * edits it. Two independent offline rows with equal fields must both count. */
async function verifyManualPaymentCollision(){
  rows.clear();versiones.clear();fallosSubidos.length=0;
  const household=structuredClone(model);household.txns=[];household.plans=[];household.manualPayments=[];
  household.debts=[{id:1,name:"Deuda QA",currentBalance:100,minPayment:10,apr:0,dueDay:15,sourceRow:18,sortOrder:1}];
  const a=await device(390,844,household),b=await device(1280,900,null);
  const region=page=>page.getByRole("region",{name:"Pagos sueltos",exact:true});
  const confirmed=page=>page.locator(".s-sync").getByText("Sincronizado",{exact:true}).first().waitFor();
  try{
    await signIn(a.page);await confirmed(a.page);await signIn(b.page);await confirmed(b.page);
    for(const d of [a,b]){
      await d.page.goto(base+"/plan/pasivos");
      const section=region(d.page);await section.waitFor();
      await d.context.setOffline(true);
      await section.getByRole("button",{name:"Agregar pago suelto",exact:true}).click();
      const debt=section.getByLabel("Deuda del pago suelto",{exact:true});
      await debt.fill("Deuda QA");await debt.press("Enter");
      await waitForPageState(d.page,k=>JSON.parse(localStorage.getItem(k)).manualPayments[0]?.debtName==="Deuda QA",key,"loose payment debt saved");
      const date=section.getByLabel("Fecha del pago suelto");
      await date.fill(today);
      assert.notEqual(JSON.parse(await localModel(d.page)).manualPayments[0].date,today,"loose payment date stays a draft until Enter");
      await date.press("Enter");
      await waitForPageState(d.page,({k,t})=>JSON.parse(localStorage.getItem(k)).manualPayments[0]?.date===t,{k:key,t:today},"loose payment date saved");
      const amount=section.getByLabel("Monto del pago suelto");
      await amount.fill("7.25");await amount.press("Enter");
      await waitForPageState(d.page,k=>JSON.parse(localStorage.getItem(k)).manualPayments[0]?.amount===7.25,key,"loose payment amount saved");
    }
    const left=JSON.parse(await localModel(a.page)).manualPayments[0],right=JSON.parse(await localModel(b.page)).manualPayments[0];
    assert.equal(left.id,right.id,"fixed clock produces same numerical ID");
    assert.notEqual(left.creationId,right.creationId);
    await a.context.setOffline(false);await waitForUploaded(a.page);
    assert.equal(rows.get(userId).model.manualPayments.length,1);
    await b.context.setOffline(false);await waitForUploaded(b.page);
    const cloud=rows.get(userId).model;
    assert.equal(cloud.manualPayments.length,2);
    assert.equal(cloud.manualPayments.reduce((sum,p)=>sum+Math.round(p.amount*100),0),1450);
    assert.equal(cloud.txns.length,0,"loose debt payments must not silently create ledger rows");
    for(const d of [a,b]){
      await d.page.goto(base+"/mas");await d.page.locator(".s-sync").getByRole("button",{name:"Sincronizar ahora"}).click();
      await waitForPageState(d.page,k=>JSON.parse(localStorage.getItem(k)).manualPayments.length===2,key,"both recorded debt payments");
      await d.page.goto(base+"/plan/pasivos");
      await region(d.page).locator(".s-pas-total strong").waitFor();
      assert.equal((await region(d.page).locator(".s-pas-total strong").innerText()).trim(),"$14.50");
      assert.equal(await region(d.page).getByLabel("Monto del pago suelto").count(),2);
    }
    assert.deepEqual([...a.errors,...b.errors],[]);
    console.log("PASS manual-payment collision 390/1280: both independent $7.25 debt payments, $14.50 total, no extra ledger rows");
  }finally{await a.context.close();await b.context.close();rows.clear();versiones.clear();fallosSubidos.length=0;}
}

async function verifyPlanCreationCollision() {
  rows.clear();versiones.clear();fallosSubidos.length=0;
  const household=structuredClone(model);household.txns=[];household.plans=[];
  household.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:50,sortOrder:1}];
  const first=await device(390,844,household),second=await device(1280,900,null);
  const confirmed=page=>page.locator(".s-sync").getByText("Sincronizado",{exact:true}).first().waitFor();
  try {
    await signIn(first.page);await confirmed(first.page);
    await signIn(second.page);await confirmed(second.page);
    for(const d of [first,second]){
      await d.page.goto(base+"/metas");
      await d.page.getByRole("button",{name:"+ Planear gasto para apartar",exact:true}).waitFor();
      await d.context.setOffline(true);
      await d.page.getByRole("button",{name:"+ Planear gasto para apartar",exact:true}).click();
      const form=d.page.getByRole("region",{name:"Nuevo gasto planeado",exact:true});
      await form.getByLabel("¿Qué vas a pagar?").fill("Previsto repetido QA");
      await form.getByLabel("Monto").fill("7.25");
      await form.getByLabel("Fecha (opcional)").fill(today);
      await form.getByRole("combobox",{name:"Cuenta",exact:true}).selectOption("1");
      await form.getByRole("button",{name:"Guardar plan",exact:true}).click();
      await form.waitFor({state:"detached"});
      await waitForPageState(d.page,k=>JSON.parse(localStorage.getItem(k)).plans.length===1,key,"one local planned expense");
    }
    const left=JSON.parse(await localModel(first.page)).plans[0],right=JSON.parse(await localModel(second.page)).plans[0];
    assert.equal(left.id,right.id,"fixed-clock planned id collision");
    assert.notEqual(left.creationId,right.creationId);
    await first.context.setOffline(false);await waitForUploaded(first.page);
    assert.equal(rows.get(userId).model.plans.length,1);
    await second.context.setOffline(false);await waitForUploaded(second.page);
    const synced=rows.get(userId).model;
    assert.equal(synced.plans.length,2);
    assert.equal(synced.plans.reduce((sum,p)=>sum+Math.round(p.amount*100),0),1450);
    assert.equal(synced.txns.length,0,"forecast is not a booked movement");
    for(const d of [first,second]){
      await d.page.goto(base+"/mas");
      await d.page.locator(".s-sync").getByRole("button",{name:"Sincronizar ahora"}).click();
      await waitForPageState(d.page,k=>JSON.parse(localStorage.getItem(k)).plans.length===2,key,"both plans are visible on both devices");
      await d.page.goto(base+"/metas");
      await d.page.getByRole("listitem").filter({hasText:"Previsto repetido QA"}).nth(1).waitFor();
      assert.equal(await d.page.getByRole("listitem").filter({hasText:"Previsto repetido QA"}).count(),2);
      await d.page.goto(base+"/cuentas");
      const cash=d.page.locator('[data-panel="cash-today"]');
      await cash.locator(".aw-hero").waitFor();
      assert.equal((await cash.locator(".aw-hero").innerText()).trim(),"$50.00","today cash is not reduced by unconfirmed plans");
      assert.equal(JSON.parse(await localModel(d.page)).txns.length,0);
    }
    assert.equal(rows.get(userId).model.plans.length,2);
    assert.deepEqual([...first.errors,...second.errors],[]);
    console.log("PASS plan creation collision 390/1280: same clock and inputs, two plans $14.50, real cash $50.00, no booked movement");
  } finally {
    await first.context.close();await second.context.close();
    rows.clear();versiones.clear();fallosSubidos.length=0;
  }
}

async function verifyReservationCollision(width=390) {
  rows.clear();versiones.clear();fallosSubidos.length=0;
  const household=structuredClone(model);household.txns=[];
  household.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:50,sortOrder:1}];
  household.plans=[{id:1,name:"Apartado QA",section:"variable",amount:100,saved:0,dueDate:today,accountId:1,paidTxnId:null,paidDate:null,sortOrder:1}];
  const mobile=await device(width,844,household),desktop=await device(1280,900,null);
  const confirmed=page=>page.locator(".s-sync").getByText("Sincronizado",{exact:true}).first().waitFor();
  try {
    await signIn(mobile.page);await confirmed(mobile.page);
    await signIn(desktop.page);await confirmed(desktop.page);
    for(const d of [mobile,desktop]){
      await d.page.goto(base+"/metas/apartar");
      const card=d.page.getByRole("region",{name:"Apartado QA"});
      const field=card.getByLabel("Otra cantidad para Apartado QA");
      await field.waitFor();
      assert.ok(await d.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"no horizontal overflow");
      const target=await card.getByRole("button",{name:"Apartar",exact:true}).boundingBox();
      assert.ok(target.width>=44&&target.height>=44,"touch target");
      await d.context.setOffline(true);
      await card.getByLabel("Otra cantidad para Apartado QA").fill("10.01");
      await card.getByRole("button",{name:"Apartar",exact:true}).click();
      await waitForPageState(d.page,k=>JSON.parse(localStorage.getItem(k)).plans[0].saved===10.01,key,"local reservation exact");
      assert.match(await card.locator(".s-big").innerText(),/\$10\.01/);
    }
    const left=JSON.parse(await localModel(mobile.page)).plans[0],right=JSON.parse(await localModel(desktop.page)).plans[0];
    assert.notEqual(left.reservationState.ops[0].id,right.reservationState.ops[0].id);
    await mobile.context.setOffline(false);await waitForUploaded(mobile.page);
    assert.equal(rows.get(userId).model.plans[0].saved,10.01);
    await desktop.context.setOffline(false);await waitForUploaded(desktop.page);
    assert.equal(rows.get(userId).model.plans[0].saved,20.02);
    assert.equal(rows.get(userId).model.txns.length,0);
    for(const d of [mobile,desktop]){
      await d.page.goto(base+"/mas");
      await d.page.locator(".s-sync").getByRole("button",{name:"Sincronizar ahora"}).click();
      await waitForPageState(d.page,k=>JSON.parse(localStorage.getItem(k)).plans[0].saved===20.02,key,"both reservations are visible");
      await d.page.goto(base+"/metas/apartar");
      const card=d.page.getByRole("region",{name:"Apartado QA"});
      assert.match(await card.locator(".s-big").innerText(),/\$20\.02/);
      await d.page.goto(base+"/cuentas");
      const cash=d.page.locator('[data-panel="cash-today"] .aw-hero');
      assert.equal((await cash.innerText()).trim(),"$50.00");
    }
    assert.equal(rows.get(userId).model.plans[0].reservationState.ops.length,2);
    assert.deepEqual([...mobile.errors,...desktop.errors],[]);
    console.log("PASS two offline reservations "+width+"/1280: $20.02 exactly once each, no ledger writes, $50 cash");
  } finally {
    await mobile.context.close();await desktop.context.close();
    rows.clear();versiones.clear();fallosSubidos.length=0;
  }
}

async function verifyPatrimonyCollision() {
  rows.clear();versiones.clear();fallosSubidos.length=0;
  const household=structuredClone(model);household.txns=[];
  for(const key of ["propEvals","investmentAccounts","investments","investmentGoals","savings"]) household[key]=[];
  const phone=await device(390,844,household),pc=await device(1280,900,null);
  const ready=page=>page.locator(".s-sync").getByText("Sincronizado",{exact:true}).first().waitFor();
  const collections=["propEvals","investmentAccounts","investments","investmentGoals","savings"];
  try{
    await signIn(phone.page);await ready(phone.page);await signIn(pc.page);await ready(pc.page);
    for(const [d,capital,fondeo] of [[phone,"/patrimonio/capital","/patrimonio/fondeo"],[pc,"/equity","/prop-firms"]]){
      await d.page.goto(base+capital);
      await d.page.getByLabel("Nombre del ahorro",{exact:true}).waitFor();
      await d.context.setOffline(true);
      await d.page.getByLabel("Nombre del ahorro",{exact:true}).fill("Ahorro QA");
      await d.page.getByLabel("Balance del ahorro",{exact:true}).fill("10.01");
      await d.page.getByRole("button",{name:"Agregar ahorro",exact:true}).click();
      await waitForPageState(d.page,k=>JSON.parse(localStorage.getItem(k)).savings.length===1,key,"one local saving");
      await d.page.getByLabel("Nombre de la cuenta de inversión",{exact:true}).fill("Broker QA");
      await d.page.getByRole("button",{name:"Agregar cuenta",exact:true}).click();
      await waitForPageState(d.page,k=>JSON.parse(localStorage.getItem(k)).investmentAccounts.length===1,key,"one local broker account");
      const account=JSON.parse(await localModel(d.page)).investmentAccounts[0];
      const position=d.page.locator("form").filter({has:d.page.getByLabel("Nombre de la inversión",{exact:true})});
      await position.getByLabel("Nombre de la inversión").fill("Posición QA");
      await position.getByLabel("Valor actual",{exact:true}).fill("8.03");
      await position.getByLabel("Costo base",{exact:true}).fill("8");
      await position.getByLabel("Cuenta de inversión",{exact:true}).selectOption(String(account.id));
      await position.getByRole("button",{name:"Agregar",exact:true}).click();
      await waitForPageState(d.page,k=>JSON.parse(localStorage.getItem(k)).investments.length===1,key,"one local position");
      const goal=d.page.locator("form").filter({has:d.page.getByLabel("Nombre de la meta",{exact:true})});
      await goal.getByLabel("Nombre de la meta",{exact:true}).fill("Meta QA");
      await goal.getByLabel("Monto meta",{exact:true}).fill("20.01");
      await goal.getByLabel("Cuenta de la meta",{exact:true}).selectOption(String(account.id));
      await goal.getByRole("button",{name:"Agregar meta",exact:true}).click();
      await waitForPageState(d.page,k=>JSON.parse(localStorage.getItem(k)).investmentGoals.length===1,key,"one local goal");
      await d.page.goto(base+fondeo);
      const firm=d.page.locator("form").filter({has:d.page.getByLabel("Nombre de la prop firm",{exact:true})});
      await firm.getByLabel("Nombre de la prop firm").fill("Firm QA");
      await firm.getByLabel("Costo de la compra").fill("7.25");
      await firm.getByLabel("Fecha de compra").fill(today);
      await firm.getByRole("button",{name:"Agregar",exact:true}).click();
      await waitForPageState(d.page,k=>JSON.parse(localStorage.getItem(k)).propEvals.length===1,key,"one local evaluation");
    }
    const a=JSON.parse(await localModel(phone.page)),b=JSON.parse(await localModel(pc.page));
    for(const field of collections){assert.equal(a[field][0].id,b[field][0].id);assert.notEqual(a[field][0].creationId,b[field][0].creationId);}
    await phone.context.setOffline(false);await waitForUploaded(phone.page);
    await pc.context.setOffline(false);await waitForUploaded(pc.page);
    const merged=rows.get(userId).model;
    const sum=(key,field)=>merged[key].reduce((s,r)=>s+Math.round(r[field]*100),0);
    for(const field of collections)assert.equal(merged[field].length,2);
    assert.equal(sum("savings","balance"),2002);assert.equal(sum("propEvals","cost"),1450);
    assert.equal(sum("investments","currentValue"),1606);assert.equal(sum("investmentGoals","targetAmount"),4002);
    for(const original of [a,b]){
      const account=merged.investmentAccounts.find(x=>x.creationId===original.investmentAccounts[0].creationId);
      for(const k of ["investments","investmentGoals"])assert.equal(merged[k].find(x=>x.creationId===original[k][0].creationId).investmentAccountId,account.id);
    }
    assert.equal(merged.txns.length,0);
    for(const [d,capital] of [[phone,"/patrimonio/capital"],[pc,"/equity"]]){
      await d.page.goto(base+"/mas");await d.page.locator(".s-sync").getByRole("button",{name:"Sincronizar ahora"}).click();
      await waitForPageState(d.page,k=>{const m=JSON.parse(localStorage.getItem(k));return ["propEvals","investmentAccounts","investments","investmentGoals","savings"].every(f=>m[f].length===2)},key,"both devices see all ten records");
      await d.page.goto(base+capital);await d.page.getByLabel("Nombre del ahorro",{exact:true}).waitFor();
      assert.ok(await d.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    }
    assert.deepEqual([...phone.errors,...pc.errors],[]);
    console.log("PASS patrimony sync 390/1280: identical savings, evaluations, broker accounts, positions and goals, exact values/links, no financial ledger mutation");
  }finally{
    await phone.context.close();await pc.context.close();
    rows.clear();versiones.clear();fallosSubidos.length=0;
  }
}

async function verifyTopesAccountCollision(staleEdit=false) {
  rows.clear();versiones.clear();fallosSubidos.length=0;
  const household=structuredClone(model);household.txns=[];household.accounts=[];
  household.budgetLines=[{id:1,group:"variable",name:"Comida QA",monthlyAmount:100,week:null,sortOrder:1}];
  delete household.settings.topes;
  const phone=await device(390,844,household),pc=await device(1280,900,null);
  const ready=page=>page.locator(".s-sync").getByText("Sincronizado",{exact:true}).first().waitFor();
  const add=async(d,name,balance)=>{
    await d.page.goto(base+"/cuentas");
    await d.page.getByLabel("Nombre de la cuenta",{exact:true}).fill(name);
    await d.page.getByLabel("Tipo de cuenta",{exact:true}).selectOption("banco");
    await d.page.getByLabel("Saldo inicial",{exact:true}).fill(balance);
    await d.page.getByRole("button",{name:"Agregar cuenta",exact:true}).click();
    await waitForPageState(d.page,k=>JSON.parse(localStorage.getItem(k)).accounts.length===1,key,"one local account");
    return JSON.parse(await localModel(d.page)).accounts[0].id;
  };
  try{
    await signIn(phone.page);await ready(phone.page);await signIn(pc.page);await ready(pc.page);
    await phone.context.setOffline(true);await pc.context.setOffline(true);
    const bId=await add(phone,"Banco B QA","20.02"),aId=await add(pc,"Banco A QA","10.01");
    assert.equal(aId,bId,"same-clock account creation must collide for this regression");
    await phone.page.goto(base+"/plan/presupuesto");
    await phone.page.getByRole("button",{name:"Editar límites",exact:true}).click();
    await phone.page.getByLabel("Cuenta de donde sale Comida QA",{exact:true}).selectOption(String(bId));
    await phone.page.getByRole("button",{name:"Guardar límites",exact:true}).click();
    await waitForPageState(phone.page,k=>JSON.parse(localStorage.getItem(k)).settings.topes?.some(t=>t.categoria==="Comida QA"),key,"category assigned to B offline");
    // B reaches the cloud first. A must rekey the remote B row, including
    // the category's reference, instead of leaving it pointed to local A.
    for(const d of [phone,pc]){
      await d.context.setOffline(false);await d.page.goto(base+"/mas");
      await d.page.locator(".s-sync").getByRole("button",{name:"Sincronizar ahora"}).click();
      await waitForUploaded(d.page);
      if(staleEdit&&d===phone){
        await d.context.setOffline(true);
        await d.page.goto(base+"/cuentas");
        const input=d.page.getByLabel("Saldo inicial de Banco B QA",{exact:true});
        await input.fill("25.03");await input.press("Enter");
        await waitForPageState(d.page,k=>JSON.parse(localStorage.getItem(k)).accounts[0].openingBalance===25.03,key,"stale B edit saved locally");
      }
    }
    const joined=rows.get(userId).model;
    assert.equal(joined.accounts.length,2);assert.equal(joined.txns.length,0);
    assert.equal(joined.accounts.reduce((sum,a)=>sum+Math.round(a.openingBalance*100),0),3003);
    const target=joined.settings.topes.find(t=>t.categoria==="Comida QA").cuentaId;
    assert.equal(joined.accounts.find(a=>a.id===target).name,"Banco B QA");
    if(staleEdit){
      await phone.context.setOffline(false);await phone.page.goto(base+"/mas");
      await phone.page.locator(".s-sync").getByRole("button",{name:"Sincronizar ahora"}).click();
      await waitForUploaded(phone.page);
      const edited=rows.get(userId).model;
      assert.equal(edited.accounts.find(a=>a.name==="Banco A QA").openingBalance,10.01);
      assert.equal(edited.accounts.find(a=>a.name==="Banco B QA").openingBalance,25.03);
      assert.equal(edited.accounts.reduce((sum,a)=>sum+Math.round(a.openingBalance*100),0),3504);
      assert.equal(edited.accounts.find(a=>a.id===edited.settings.topes.find(t=>t.categoria==="Comida QA").cuentaId).name,"Banco B QA");
    }
    for(const d of [phone,pc]){
      await d.page.goto(base+"/mas");await d.page.locator(".s-sync").getByRole("button",{name:"Sincronizar ahora"}).click();
      await waitForPageState(d.page,k=>JSON.parse(localStorage.getItem(k)).accounts.length===2,key,"both real accounts");
      await d.page.goto(base+"/plan/presupuesto");
      await d.page.getByRole("button",{name:"Editar límites",exact:true}).click();
      const select=d.page.getByLabel("Cuenta de donde sale Comida QA",{exact:true});
      assert.equal(await select.locator("option:checked").innerText(),"Banco B QA");
      await d.page.getByRole("button",{name:"Cancelar",exact:true}).click();
      assert.equal(JSON.parse(await localModel(d.page)).txns.length,0);
    }
    assert.deepEqual([...phone.errors,...pc.errors],[]);
    console.log(staleEdit?"PASS stale balance edit 390/1280: Banco A $10.01 preserved; Banco B $25.03; Comida correctly linked; total $35.04; no ledger rows":"PASS budget account collision 390/1280: Comida QA stays linked to Banco B $20.02; Banco A $10.01; total $30.03; no ledger rows");
  }finally{
    await phone.context.close();await pc.context.close();rows.clear();versiones.clear();fallosSubidos.length=0;
  }
}

async function verifyPlanConfirmationConflict(sameAmount=false){
  rows.clear();versiones.clear();fallosSubidos.length=0;
  const household=structuredClone(model);household.txns=[];
  household.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000,sortOrder:1}];
  household.plans=[{id:1,name:"Pago previsto simultáneo QA",section:"variable",amount:100,dueDate:today,accountId:1,paidTxnId:null,paidDate:null,sortOrder:1}];
  const a=await device(1440,900,household);await signIn(a.page);await a.page.locator(".s-sync").getByText("Sincronizado").first().waitFor();
  const b=await device(390,844,null);await signIn(b.page);await b.page.locator(".s-sync").getByText("Sincronizado").first().waitFor();
  await b.context.setOffline(true);
  async function pay(p,amount){
    await p.goto(base+"/metas");await p.locator("#plan-1").getByRole("button",{name:"Pagado",exact:true}).click();
    const form=p.getByRole("region",{name:"Confirmar movimiento previsto"});
    await form.getByLabel("Monto real").fill(amount);
    await form.getByRole("button",{name:"Confirmar movimiento",exact:true}).click();await form.waitFor({state:"detached"});
  }
  await pay(b.page,sameAmount?"100":"99.99");await pay(a.page,"100");
  const left=JSON.parse(await localModel(a.page)).txns[0],right=JSON.parse(await localModel(b.page)).txns[0];
  assert.equal(left.id,right.id,"fixed clock gives equal numerical references");
  assert.notEqual(left.creationId,right.creationId);
  await waitRemote(()=>rows.get(userId).model.txns.length===1,"no subió la confirmación PC");
  await b.context.setOffline(false);
  await waitRemote(()=>rows.get(userId).model.txns.length===2&&Object.keys(rows.get(userId).model.settings.planConfirmationConflicts||{}).length===1,"no se detectó confirmación simultánea");
  const merged=structuredClone(rows.get(userId).model);assert.deepEqual(merged.txns.map(t=>Number(t.amount)).sort((a,b)=>a-b),sameAmount?[100,100]:[99.99,100]);
  // Both remain until explicit reconciliation. A non-identical amount cannot
  // be excluded as if it were an exact duplicate.
  await b.page.goto(base+"/detalle#duplicados");await b.page.getByText("Confirmaciones simultáneas del mismo previsto",{exact:true}).waitFor();
  const section=b.page.locator(".rev-row").filter({hasText:"Confirmaciones simultáneas del mismo previsto"}).first();
  if(!sameAmount)assert.match(await section.innerText(),/99\.99/);
  assert.match(await section.innerText(),/\$100\.00/);
  const buttons=section.getByRole("button",{name:/Conservar #/});assert.equal(await buttons.count(),2);
  if(!sameAmount)for(const btn of await buttons.all())assert.equal(await btn.isDisabled(),true);
  b.page.once("dialog",d=>d.dismiss());await section.getByRole("button",{name:"Son distintos",exact:true}).click();assert.ok(!Object.values(rows.get(userId).model.settings.reconciliationReviews||{}).some(e=>e.action==="distinct"));
  b.page.once("dialog",d=>d.accept());await section.getByRole("button",{name:"Son distintos",exact:true}).click();
  await waitRemote(()=>Object.values(rows.get(userId).model.settings.reconciliationReviews||{}).some(e=>e.action==="distinct"),"no se guardó revisión explícita");
  assert.deepEqual(rows.get(userId).model.txns,merged.txns);
  await b.page.goto(base+"/detalle#revisados");await b.page.getByText("Confirmaciones simultáneas del mismo previsto",{exact:true}).waitFor();
  b.page.once("dialog",d=>d.accept());await b.page.getByRole("button",{name:"Reabrir revisión"}).click();
  await waitRemote(()=>Object.values(rows.get(userId).model.settings.reconciliationReviews||{}).some(e=>e.action==="reopen"),"no se reabrió la revisión");
  assert.deepEqual(rows.get(userId).model.txns,merged.txns);
  await b.page.goto(base+"/cheque");
  await b.page.getByText(/confirmaciones simultáneas por revisar/).first().waitFor();
  for(const d of [a,b]){assert.deepEqual(d.errors,[]);await d.context.close();}
  rows.clear();versiones.clear();fallosSubidos.length=0;
  console.log("PASS simultaneous offline plan confirmations",sameAmount?"identical":"different",": both records retained, flagged, manual distinct/reopen and provisional budget");
}
/** Full and compact sync-metadata writes can fail while the financial model
 * succeeds. A false clean bit must never suppress upload or adopt remote over it. */
/** PF-AUDIT-032: independent offline rule/cap edits arrive on both devices.
 * Same-key conflicts show actual values and resolve one row, not a whole list. */
async function verifySettingsKeyMerge(){
  rows.clear();versiones.clear();fallosSubidos.length=0;
  const fixture=structuredClone(model);
  fixture.txns=[];fixture.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000,sortOrder:1}];
  fixture.categories=["Comida QA","Ropa QA","Transporte QA"].map((name,i)=>({id:i+1,name,group:"variable",sortOrder:i+1}));
  fixture.settings.reglas=[{texto:"uber",seccion:"variable",categoria:"Transporte QA"}];
  fixture.settings.topes=[{categoria:"Comida QA",seccion:"variable",dia:10,semana:50,cuentaId:1}];
  const a=await device(1280,900,fixture),b=await device(390,844,null);
  const card=p=>p.locator(".s-sync"),sync=p=>card(p).getByRole("button",{name:"Sincronizar ahora"});
  const remote=()=>rows.get(userId).model;
  const wait=async(predicate,message)=>{for(let i=0;i<150;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,100));}throw new Error(message);};
  const edit=(page,which)=>page.evaluate(({key,which})=>{
    const m=JSON.parse(localStorage.getItem(key));
    const rule=(texto,categoria)=>({texto,seccion:"variable",categoria});
    m.settings.reglas.push(...(which==="a"?[rule("walmart","Comida QA"),rule("super","Comida QA")]:[rule("shell","Transporte QA"),rule("Súper 123","Ropa QA")]));
    if(which==="a"){m.settings.topes[0].dia=12.34;m.settings.topes.push({categoria:"Ropa QA",seccion:"variable",dia:0,semana:null,cuentaId:null});}
    else{m.settings.topes[0].dia=15.67;m.settings.topes[0].semana=80.01;m.settings.topes.push({categoria:"Transporte QA",seccion:"variable",dia:null,semana:90,cuentaId:null});}
    localStorage.setItem(key,JSON.stringify(m));const meta=JSON.parse(localStorage.getItem(key+".sync"));localStorage.setItem(key+".sync",JSON.stringify({...meta,dirty:true}));
  },{key,which});
  try{
    await signIn(a.page);await card(a.page).getByText("Sincronizado",{exact:true}).first().waitFor();
    await signIn(b.page);await card(b.page).getByText("Sincronizado",{exact:true}).first().waitFor();
    const before=structuredClone(remote());
    await a.context.setOffline(true);await b.context.setOffline(true);
    await edit(a.page,"a");await edit(b.page,"b");
    await a.context.setOffline(false);await sync(a.page).click();
    await wait(()=>remote().settings.reglas.some(row=>row.texto==="walmart"),"A uploaded settings");
    await b.context.setOffline(false);await sync(b.page).click();
    await wait(()=>remote().settings.reglas.some(row=>row.texto==="shell")&&remote().settings.syncConflicts?.length>=2,"B merged settings and conflict evidence");
    await card(b.page).getByText("Sincronizado",{exact:true}).first().waitFor();
    const merged=remote();
    assert.deepEqual(merged.settings.reglas.map(row=>row.texto).sort(),["Súper 123","shell","uber","walmart"].sort());
    assert.equal(merged.settings.topes.length,3);assert.equal(merged.settings.topes.find(r=>r.categoria==="Ropa QA").dia,0);
    assert.deepEqual(merged.settings.topes.find(r=>r.categoria==="Comida QA"),{categoria:"Comida QA",seccion:"variable",dia:15.67,semana:80.01,cuentaId:1});
    const notice=b.page.getByRole("region",{name:"Cambios que chocaron"});
    const rules=notice.locator("li").filter({hasText:"Regla «Súper 123»"}),caps=notice.locator("li").filter({hasText:"Tope de Comida QA"});
    await rules.waitFor();assert.match(await rules.innerText(),/Ropa QA[\s\S]*Comida QA/);
    assert.match(await caps.innerText(),/15\.67[\s\S]*80\.01[\s\S]*12\.34[\s\S]*80\.01/);
    await rules.getByRole("button",{name:/Usar lo descartado/}).click();
    await wait(()=>remote().settings.reglas.some(r=>r.texto==="super"&&r.categoria==="Comida QA"),"selected rule resolution propagated");
    assert.ok(remote().settings.reglas.some(r=>r.texto==="shell")&&remote().settings.reglas.some(r=>r.texto==="walmart"),"unrelated rules remain");
    await caps.getByRole("button",{name:/Usar lo descartado/}).click();
    await wait(()=>remote().settings.topes.find(r=>r.categoria==="Comida QA")?.dia===12.34,"selected cap resolution propagated");
    assert.equal(remote().settings.topes.find(r=>r.categoria==="Comida QA").semana,80.01);assert.equal(remote().settings.topes.length,3);
    assert.deepEqual(remote().txns,before.txns);assert.deepEqual(remote().accounts,before.accounts);
    assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
    console.log("PASS offline bank rules and category caps: both independent changes, clear row conflicts and targeted resolutions");
  }finally{await a.context.close();await b.context.close();}
}

async function verifyMetadataQuotaLoss() {
  rows.clear(); versiones.clear();
  const a=await device(390,844,model);
  const b=await device(1280,900,model);
  try {
    await signIn(a.page);await signIn(b.page);
    await waitForPageState(a.page,k=>JSON.parse(localStorage.getItem(k+".sync")||"{}").dirty===false,key,"baseline clean");
    await a.page.evaluate(k=>{
      const original=Storage.prototype.setItem;window.qaMetaFails=0;
      Storage.prototype.setItem=function(name,value){
        if(name===k+".sync"&&JSON.parse(value).dirty){window.qaMetaFails++;throw new DOMException("QA metadata quota","QuotaExceededError");}
        return original.call(this,name,value);
      };
    },key);
    await quickAdd(a.page,"17.25");
    assert.ok(JSON.parse(await localModel(a.page)).txns.some(t=>t.amount===17.25));
    assert.equal(await a.page.evaluate(()=>window.qaMetaFails),2,"both full and compact dirty metadata writes failed");
    await a.page.goto(base+"/mas");await a.page.getByRole("button",{name:"Sincronizar ahora"}).click();
    await waitRemote(()=>rows.get(userId).model.txns.some(t=>t.amount===17.25),"metadata quota must not hide local change from sync");
    await quickAdd(b.page,"23.45");
    await waitRemote(()=>rows.get(userId).model.txns.some(t=>t.amount===23.45),"B uploaded");
    await a.page.goto(base+"/mas");await a.page.getByRole("button",{name:"Sincronizar ahora"}).click();
    await waitForPageState(a.page,k=>JSON.parse(localStorage.getItem(k)).txns.some(t=>t.amount===23.45),key,"A downloaded remote");
    assert.equal(JSON.parse(await localModel(a.page)).txns.filter(t=>t.amount===17.25).length,1);
    assert.equal(rows.get(userId).model.txns.filter(t=>t.amount===17.25).length,1);
    console.log("PASS metadata quota: local acknowledged write uploaded exactly once, remote merge retained it");
  } finally {await a.context.close();await b.context.close();}
}

/** Two tabs of one origin share the local model, but not their module-local
 * writes counter. A slow read cannot supersede a newer write in the other tab. */
async function verifyInFlightTabLoss() {
  rows.clear();versiones.clear();
  const a=await device(390,844,model);
  try {
    await signIn(a.page);
    await waitForPageState(a.page,k=>JSON.parse(localStorage.getItem(k+".sync")||"{}").dirty===false,key,"first baseline clean");
    const b=await a.context.newPage();await b.clock.setFixedTime(new Date(`${today}T12:00:00`));
    await b.goto(base+"/hoy");await b.getByRole("button",{name:/Gasto rápido/}).first().waitFor();
    await b.route(supabaseUrl+"/**",r=>r.abort());
    const row=rows.get(userId),other=structuredClone(row.model),plan=other.months.find(m=>m.kind==="plan");
    other.txns.push({id:99001,monthId:plan.id,week:3,section:"variable",name:"Gasto remoto QA",date:today,amount:23.45,accountId:null,sortOrder:99001});
    row.rev++;row.model=other;versiones.set(userId+":"+row.rev,structuredClone(other));
    await a.page.goto(base+"/mas");
    holdPage=a.page;
    await a.page.getByRole("button",{name:"Sincronizar ahora"}).click();
    await waitRemote(()=>releaseRev!==null,"A reached held cloud revision request");
    await b.getByRole("button",{name:/Gasto rápido/}).first().click();
    const sheet=b.getByRole("dialog",{name:"Gasto rápido"});await sheet.getByLabel(/Monto/).fill("17.25");await sheet.getByRole("button",{name:"Guardar gasto"}).click();await sheet.waitFor({state:"detached"});
    assert.ok(JSON.parse(await localModel(b)).txns.some(t=>t.amount===17.25));
    assert.equal(await a.page.evaluate(k=>JSON.parse(localStorage.getItem(k+".sync")).dirty,key),true);
    releaseRev();releaseRev=null;
    await waitRemote(()=>rows.get(userId).model.txns.some(t=>t.amount===17.25),"A re-read B's newer local state and merged it");
    await waitForPageState(a.page,k=>JSON.parse(localStorage.getItem(k)).txns.some(t=>t.amount===23.45),key,"A received remote");
    const final=JSON.parse(await localModel(b));
    assert.equal(final.txns.filter(t=>t.amount===17.25).length,1);
    assert.equal(final.txns.filter(t=>t.amount===23.45).length,1);
    assert.equal(rows.get(userId).model.txns.filter(t=>t.amount===17.25).length,1);
    console.log("PASS cross-tab in-flight read: local newer write and remote write both survive exactly once");
  }finally{if(releaseRev)releaseRev();releaseRev=null;holdPage=null;await a.context.close();}
}

async function verifyBankCollisionReview(){
  for(const width of [320,390,1280]){
    rows.clear();versiones.clear();fallosSubidos.length=0;
    const home=structuredClone(model);
    home.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1}];
    const deviceQA=await device(width,width<600?844:900,home);
    try {
      await signIn(deviceQA.page);
      const sync=deviceQA.page.locator(".s-sync");
      await sync.getByText("Sincronizado",{exact:true}).first().waitFor();
      const row=rows.get(userId);
      const source={ref:"b1:private-qa:1",text:"Descripción privada QA"};
      const txn={id:1,monthId:home.months[0].id,week:3,date:today,section:"variable",name:"Gasolina",amount:12.34,accountId:1,sortOrder:1,bank:source};
      const local=JSON.parse(await localModel(deviceQA.page));local.txns.push(txn);
      const remote=structuredClone(row.model);remote.txns.push({...txn,id:101,name:"Compras"});
      const next={...row,rev:row.rev+1,model:remote};rows.set(userId,next);versiones.set(`${userId}:${next.rev}`,structuredClone(remote));
      await deviceQA.page.evaluate(({key,local})=>localStorage.setItem(key,JSON.stringify(local)),{key,local});
      const saved=await localModel(deviceQA.page);
      await sync.getByRole("button",{name:"Sincronizar ahora"}).click();
      const review=sync.getByRole("region",{name:"Revisión bancaria pendiente"});
      await review.waitFor();
      const text=await review.innerText();
      assert.match(text,/Registro A/);assert.match(text,/Registro B/);assert.match(text,/Gasolina/);assert.match(text,/Compras/);assert.match(text,/12.34/);
      assert.ok(!text.includes(source.ref)&&!text.includes(source.text));
      assert.equal(await review.getByRole("link",{name:/Revisar Movimientos/}).getAttribute("href"),"#/plan/movimientos");
      assert.equal(await review.getByRole("button").count(),0,"comparison must not offer a destructive shortcut");
      assert.equal(await localModel(deviceQA.page),saved);
      assert.deepEqual(rows.get(userId),next,"no cloud write on collision");
      assert.ok(await deviceQA.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
      await sync.getByRole("button",{name:"Sincronizar ahora"}).click();
      await review.waitFor();
      assert.equal(await localModel(deviceQA.page),saved);assert.deepEqual(rows.get(userId),next);
      // The mounted notice center must follow sync status independently of
      // the financial payload. A connection retry may occur on this page.
      await deviceQA.page.goto(`${base}/herramientas/avisos`);
      const blocked=deviceQA.page.locator('.notice-center [data-notice-id="sync:blocked"]');
      await blocked.waitFor();
      assert.equal(await blocked.getAttribute("data-policy"),"never");
      assert.match(await blocked.innerText(),/Protegido/);assert.equal(await blocked.locator("button").count(),0);
      // A verified correction on the existing record makes both classifications match.
      const corrected=JSON.parse(saved);corrected.txns[0].name="Compras";
      await deviceQA.page.evaluate(({key,corrected})=>{localStorage.setItem(key,JSON.stringify(corrected));window.dispatchEvent(new Event("online"));},{key,corrected});
      await blocked.waitFor({state:"detached"});
      await waitForUploaded(deviceQA.page);
      assert.equal(await blocked.count(),0,"resolved connection must not reuse an older protected notice");
      await deviceQA.page.goto(`${base}/mas`);
      await review.waitFor({state:"detached"});
      await sync.getByText("Sincronizado",{exact:true}).first().waitFor();
      const united=JSON.parse(await localModel(deviceQA.page));
      assert.equal(united.txns.length,1);assert.equal(united.txns[0].amount,12.34);assert.equal(united.txns[0].name,"Compras");
      assert.equal(rows.get(userId).model.txns.length,1);
      assert.deepEqual(deviceQA.errors,[]);
      console.log("PASS bank collision review",width,"preserves both copies, redacted, no write; verified correction unblocks");
    }finally{await deviceQA.context.close()}
  }
  rows.clear();versiones.clear();fallosSubidos.length=0;
}

async function verifySubscriptionSyncGuard(){
  rows.clear();versiones.clear();
  const household=structuredClone(model),id="a".repeat(32);
  household.settings.subscriptionsV1={version:1,contracts:{[id]:{
    creationId:id,currency:"USD",name:"Suscripción QA",anchorDate:today,
    intervalUnit:"month",intervalCount:1,calendarPolicy:"last-day",
    terms:[{effectiveFrom:today,amountMinor:999}],pauses:[],
  }}};
  const d=await device(390,844,household);
  try{
    await signIn(d.page);
    const card=d.page.locator(".s-sync"),sync=()=>card.getByRole("button",{name:"Sincronizar ahora"});
    await card.getByText("Sincronizado",{exact:true}).first().waitFor();
    const original=structuredClone(rows.get(userId));
    assert.deepEqual(original.model.settings.subscriptionsV1,household.settings.subscriptionsV1);
    const initialRaw=await localModel(d.page);

    // Older device/cloud row omits the new book. A clean current device
    // must preserve its local evidence rather than silently adopt it.
    const removed=structuredClone(original.model);delete removed.settings.subscriptionsV1;
    const removedRev=original.rev+1;
    rows.set(userId,{...original,model:removed,rev:removedRev,device:"old-device"});
    await sync().click();
    await card.getByText(/Hay cambios incompatibles en Suscripciones/).waitFor();
    assert.equal(await localModel(d.page),initialRaw);
    assert.equal(rows.get(userId).rev,removedRev,"no automatic write");
    // A verified newer row with an appended price can be adopted normally.
    const recovered=structuredClone(original.model);
    recovered.settings.subscriptionsV1.contracts[id].terms.push({effectiveFrom:today.slice(0,8)+"16",amountMinor:1001});
    recovered.settings.emergencyFund=5.5;
    rows.set(userId,{...original,model:recovered,rev:removedRev+1,device:"verified-device"});
    await sync().click();
    await waitForPageState(d.page,k=>JSON.parse(localStorage.getItem(k)).settings.subscriptionsV1.contracts["a".repeat(32)].terms.length===2,key,"verified subscription did not arrive");
    await card.getByText("Sincronizado",{exact:true}).first().waitFor();
    const preserved=JSON.parse(await localModel(d.page));
    assert.equal(preserved.settings.emergencyFund,5.5);
    assert.equal(rows.get(userId).rev,removedRev+1,"clean adoption does not write");
    // A stale browser write from an old build cannot delete the book when
    // the same cloud revision is still current.
    const stale=structuredClone(preserved);delete stale.settings.subscriptionsV1;
    await d.page.evaluate(({key,stale})=>{localStorage.setItem(key,JSON.stringify(stale));window.dispatchEvent(new Event("online"));},{key,stale});
    await sync().click();
    await card.getByText(/Hay cambios incompatibles en Suscripciones/).waitFor();
    assert.deepEqual(rows.get(userId).model.settings.subscriptionsV1,recovered.settings.subscriptionsV1);
    assert.equal(rows.get(userId).rev,removedRev+1);
    assert.deepEqual(d.errors,[]);
    console.log("PASS subscription book cloud mock: clean pull and same-rev push loss blocked, verified append adopted; no real data");
  }finally{await d.context.close();rows.clear();versiones.clear();}
}

async function verifyDebtDeletionGuard(localDeletes) {
  rows.clear();versiones.clear();
  const fixture=structuredClone(model), md=fixture.months.find(x=>x.kind==="plan");
  fixture.debts=[{id:10,name:"Carro QA",currentBalance:5000,apr:.18,minPayment:150,dueDay:20,sortOrder:1}];
  fixture.txns=[{id:71,creationId:"c".repeat(32),monthId:md.id,date:today,week:3,section:"deuda",name:"Carro QA",amount:300,accountId:null,sortOrder:1}];
  fixture.manualPayments=[];
  const d=await device(localDeletes?320:390,844,fixture), p=d.page;
  try{
    await signIn(p);const card=p.locator(".s-sync"),button=card.getByRole("button",{name:"Sincronizar ahora"});
    await card.getByText("Sincronizado",{exact:true}).first().waitFor();
    const baseRow=structuredClone(rows.get(userId)), baseline=baseRow.model;
    const deleted=structuredClone(baseline);deleted.debts=[];
    deleted.settings.pagosDeudasBorradas=withDeletedDebtPayments(deleted.settings.pagosDeudasBorradas,"Carro QA",{txns:deleted.txns});
    const edited=structuredClone(baseline);edited.debts[0].apr=.24;
    const local=localDeletes?deleted:edited,remote=localDeletes?edited:deleted;
    await p.evaluate(({key,local})=>{
      localStorage.setItem(key,JSON.stringify(local));
      const meta=JSON.parse(localStorage.getItem(key+".sync"));localStorage.setItem(key+".sync",JSON.stringify({...meta,dirty:true}));
    },{key,local});
    const remoteRow={...baseRow,model:remote,rev:baseRow.rev+1,updated_at:new Date().toISOString()};
    rows.set(userId,remoteRow);versiones.set(`${userId}:${remoteRow.rev}`,structuredClone(remote));
    await button.click();
    await card.getByText(/Una deuda fue borrada y editada en dos aparatos/).waitFor({timeout:15000});
    assert.equal(rows.get(userId).rev,remoteRow.rev,"sin commit del resultado contradictorio");
    assert.deepEqual(rows.get(userId).model,remote);
    assert.deepEqual(JSON.parse(await localModel(p)),local);
    await button.click();await card.getByText(/Sus pagos no se pueden unir con seguridad/).waitFor();
    assert.equal(rows.get(userId).rev,remoteRow.rev);assert.deepEqual(rows.get(userId).model,remote);
    assert.deepEqual(JSON.parse(await localModel(p)),local);assert.deepEqual(d.errors,[]);
    console.log("PASS AUD119 nube simulada",localDeletes?"borrado local":"edición local","ambos historiales y pago exacto $300 preservados; ningún commit");
  }finally{await d.context.close();}
}

if(process.env.QA_SYNC_DEBT_GUARD_ONLY==="1"){
  try{await verifyDebtDeletionGuard(true);await verifyDebtDeletionGuard(false);}finally{await browser.close();}
}else if(process.env.QA_SYNC_SUBSCRIPTIONS_ONLY==="1"){
  try{await verifySubscriptionSyncGuard();}finally{await browser.close();}
}else if(process.env.QA_SYNC_MANUAL_PAYMENT_ONLY==="1"){
  try{await verifyManualPaymentCollision();}finally{await browser.close();}
}else if(process.env.QA_SYNC_PATRIMONY_ONLY==="1"){
  try{await verifyPatrimonyCollision();}finally{await browser.close();}
}else if(process.env.QA_SYNC_RESERVATION_ONLY==="1"){
  try{for(const width of [320,390,430]) await verifyReservationCollision(width);}finally{await browser.close();}
}else if(process.env.QA_SYNC_ACCOUNT_IDENTITIES_ONLY==="1"){
  try{await verifyTopesAccountCollision(true);}finally{await browser.close();}
}else if(process.env.QA_SYNC_TOPES_ONLY==="1"){
  try{await verifyTopesAccountCollision();}finally{await browser.close();}
}else if(process.env.QA_SYNC_PLAN_CREATION_ONLY==="1"){
  try{await verifyPlanCreationCollision();}finally{await browser.close();}
}else if(process.env.QA_SYNC_TRANSFER_ONLY==="1"){
  try{await verifyTransferCollision();}finally{await browser.close();}
}else if(process.env.QA_DAILY_EXPENSES_ONLY==="1"){
  try{for (const width of [320, 390, 430]) await verifyDailyExpense(width);}finally{await browser.close();}
}else if(process.env.QA_HOY_QUIETA_ONLY==="1"){
  try{await verifyHoyQuieta(null);await verifyHoyQuieta(10);}finally{await browser.close();}
}else if(process.env.QA_SYNC_SETTINGS_KEYS_ONLY==="1"){
  try{await verifySettingsKeyMerge();}finally{await browser.close();}
}else if(process.env.QA_BANK_REVIEW_ONLY==="1"){
  try{await verifyBankCollisionReview();}finally{await browser.close();}
}else if(process.env.QA_SYNC_LOSS_ONLY==="1"){
  try{await verifyMetadataQuotaLoss();await verifyInFlightTabLoss();}finally{await browser.close();}
}else if(process.env.QA_SYNC_INSTALLMENTS_ONLY==="1"){
  try{await verifyInstallmentConflict();}finally{await browser.close();}
}else if(process.env.QA_SYNC_CONFIRMATION_ONLY==="1"){
  try{await verifyPlanConfirmationConflict();await verifyPlanConfirmationConflict(true);}finally{await browser.close();}
}else if(process.env.QA_SYNC_SIN_BASE_ONLY==="1"){
  try{await verifySinBase();}finally{await browser.close();}
}else{
try {
  await verifyHoyQuieta(null);
  await verifyHoyQuieta(10);
  for (const width of [320, 390, 430]) await verifyDailyExpense(width);
  await verifyTransferCollision();
  await verifyPlanCreationCollision();
  await verifyTopesAccountCollision();
  await verifyTopesAccountCollision(true);
  await verifyReservationCollision();
  await verifyPatrimonyCollision();
  await verifyManualPaymentCollision();
  await verifySubscriptionSyncGuard();
  await verifyPlanConfirmationConflict();
  await verifyPlanConfirmationConflict(true);
  await verifySettingsKeyMerge();
  await verifyBankCollisionReview();
  await verifyMetadataQuotaLoss();
  for(const mode of ["normal","compact","advanced","all","missing-history","rejected"])await verifyPendingProof(mode);
  await verifyInFlightTabLoss();
  await verifyDebtDeletionGuard(true);
  await verifyDebtDeletionGuard(false);
  rows.clear();versiones.clear();fallosSubidos.length=0;
  await verifySinBase();
  // 1. Computadora: entra y sube su hogar.
  const pc = await device(1440, 900, model);
  await signIn(pc.page);
  await pc.page.locator(".s-sync").getByText("Sincronizado").first().waitFor();
  assert.equal(rows.get(userId)?.rev, 1, "la computadora creó la fila");
  // Un fallo de la app sube con la siguiente sincronización, una sola vez.
  assert.deepEqual([...new Set(fallosSubidos.map((f) => f.origen))], ["sync"], "el fallo pasajero de verifySinBase también quedó registrado");
  fallosSubidos.length = 0;
  await pc.page.evaluate(() => { Promise.reject(new Error("fallo de QA")); });
  await waitForPageState(pc.page, () => (JSON.parse(localStorage.getItem("panel-financiero-errores-v1") || "null")?.cola.length || 0) === 1, undefined, "el fallo no quedó anotado");
  await pc.page.locator(".s-sync").getByRole("button", { name: "Sincronizar ahora" }).click();
  await waitRemote(() => fallosSubidos.length === 1, "el fallo no subió");
  assert.equal(fallosSubidos[0].mensaje, "fallo de QA");
  assert.equal("owner_id" in fallosSubidos[0], false, "la persona la pone la base, no el aparato");
  await waitForPageState(pc.page, () => JSON.parse(localStorage.getItem("panel-financiero-errores-v1")).cola.length === 0, undefined, "lo subido sale de la cola");
  assert.ok(pc.errors.pop().includes("fallo de QA"));

  // 2. Móvil vacío: entra y baja lo de la nube.
  const phone = await device(390, 844, null);
  await signIn(phone.page);
  await phone.page.locator(".s-sync").getByText("Sincronizado").first().waitFor();

  // 3. Gasto offline en móvil, cambio de apariencia con cola y posterior sincronización.
  await phone.context.setOffline(true);
  await quickAdd(phone.page, "7.25");
  const pendingModel = await localModel(phone.page);
  assert.ok(pendingModel.includes("7.25"), "el gasto offline quedó local");
  const pendingSync = await phone.page.evaluate(() => JSON.parse(localStorage.getItem("panel-financiero-model-v1.sync")));
  assert.equal(pendingSync.dirty, true, "cola offline pendiente");
  const beforeRemoteRev = rows.get(userId).rev;
  await phone.page.goto(`${base}/herramientas/ajustes`);
  await phone.page.getByRole("group", {name:"Diseño del modo diario"}).getByRole("button", {name:"V3 compacta", exact:true}).click();
  await phone.page.getByRole("group", {name:"Diseño del Panel completo"}).getByRole("button", {name:"Patrimonial", exact:true}).click();
  await phone.page.locator(".simple.s-v3-layout").waitFor();
  assert.equal(await phone.page.locator(".wrap.patrimonial").count(), 0, "el modo diario no monta Patrimonial");
  assert.equal(await localModel(phone.page), pendingModel, "el layout no reescribe los datos pendientes");
  assert.equal(await phone.page.evaluate(() => JSON.parse(localStorage.getItem("panel-financiero-model-v1.sync")).dirty), true, "conserva cola pendiente");
  assert.equal(rows.get(userId).rev, beforeRemoteRev, "sin escritura remota al cambiar layout");
  await phone.context.setOffline(false);
  await waitForUploaded(phone.page);
  assert.equal(await pc.page.evaluate(() => localStorage.getItem("panel-financiero-layout-prefs-v1")), null, "cada dispositivo elige su apariencia");
  assert.ok(!JSON.stringify(rows.get(userId).model).includes("layout-prefs"), "la apariencia no viaja en el hogar");
  const payload=rows.get(userId).model;
  assert.ok(!("layoutPrefs" in payload)&&!("uiPrefs" in payload)&&!("navPrefs" in payload));
  assert.ok(!("daily" in payload.settings)&&!("full" in payload.settings)&&!("patrimonial" in payload.settings));
  assert.ok(JSON.stringify(rows.get(userId).model).includes("7.25"), "el gasto del móvil está en la nube");

  await pc.page.goto(`${base}/mas`);
  await pc.page.locator(".s-sync").getByRole("button", { name: "Sincronizar ahora" }).click();
  await pc.page.goto(`${base}/plan/pendientes`);
  await pc.page.getByText("$7.25", { exact: true }).first().waitFor({ timeout: 15000 });

  // 3b. Parent deletion vs a new offline dependent. Both actions are valid
  // on each device before they synchronize. The merge must not orphan it.
  await pc.page.goto(`${base}/cuentas`);
  await pc.page.getByLabel("Nombre de la cuenta").fill("Cuenta QA conflicto");
  await pc.page.getByLabel("Tipo de cuenta").selectOption("banco");
  await pc.page.getByLabel("Saldo inicial").fill("50");
  await pc.page.getByRole("button",{name:"Agregar cuenta",exact:true}).click();
  await waitRemote(()=>rows.get(userId).model.accounts.some(a=>a.name==="Cuenta QA conflicto"),"no subió la cuenta nueva");
  const accountId=rows.get(userId).model.accounts.find(a=>a.name==="Cuenta QA conflicto").id;
  await phone.page.goto(`${base}/mas`);
  await phone.page.locator(".s-sync").getByRole("button",{name:"Sincronizar ahora"}).click();
  await waitForPageState(phone.page,({id})=>JSON.parse(localStorage.getItem("panel-financiero-model-v1")).accounts.some(a=>a.id===id),{id:accountId},"La cuenta nueva no llegó al móvil");
  await phone.context.setOffline(true);
  await quickAdd(phone.page,"13.87",accountId);
  assert.ok(JSON.parse(await localModel(phone.page)).txns.some(t=>t.accountId===accountId&&Number(t.amount)===13.87));
  await pc.page.goto(`${base}/cuentas`);
  pc.page.once("dialog",d=>d.accept());
  await pc.page.getByRole("button",{name:"Quitar Cuenta QA conflicto"}).click();
  await waitRemote(()=>!rows.get(userId).model.accounts.some(a=>a.id===accountId),"no se sincronizó la baja de cuenta sin referencias");
  await phone.context.setOffline(false);
  await waitRemote(()=>rows.get(userId).model.txns.some(t=>t.accountId===accountId&&Number(t.amount)===13.87),"no subió el gasto offline");
  assert.ok(rows.get(userId).model.accounts.some(a=>a.id===accountId),"la cuenta referenciada se conserva por conflicto");
  console.log("PASS cloud offline dependent conflict: account preserved with transaction");

  // 4. Un aparato con datos propios (anotados antes de conectar) elige usar la nube.
  const ownData = JSON.parse(JSON.stringify(rows.get(userId).model).replaceAll("7.25", "3.1"));
  const other = await device(1280, 800, ownData);
  await signIn(other.page);
  const card = other.page.locator(".s-sync");
  await card.getByRole("button", { name: "Usar lo de la nube" }).click();
  await card.getByText("Sincronizado").first().waitFor();
  await other.page.goto(`${base}/plan/pendientes`);
  await other.page.getByText("$7.25", { exact: true }).first().waitFor();
  const backup = await textoRespaldo(other.page);
  assert.ok(backup && backup.includes("3.1"), "lo de este aparato quedó en el respaldo");

  // 4b. A silent storage rejection must not acknowledge the sign-out, even
  // where the only local evidence is a backup of the prior household.
  await other.page.setViewportSize({width:390,height:844});
  await other.page.goto(`${base}/mas`);
  const beforeStashFailure = await localModel(other.page);
  await other.page.evaluate(() => {
    window.qaStashSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key.startsWith("panel-financiero-model-v1.pendiente.")) return;
      return window.qaStashSetItem.call(this,key,value);
    };
  });
  await other.page.locator(".s-sync").getByRole("button", { name: "Cerrar sesión" }).click();
  await other.page.locator(".s-sync").getByRole("alert").filter({hasText:"No pude apartar los datos de esta cuenta"}).waitFor();
  assert.equal(await other.page.getByRole("form",{name:"Entrar"}).count(),0);
  assert.equal(await localModel(other.page),beforeStashFailure);
  assert.equal(await textoRespaldo(other.page),backup,"the only recoverable copy remains");
  await other.page.evaluate(() => {Storage.prototype.setItem=window.qaStashSetItem;delete window.qaStashSetItem;});
  console.log("PASS silent stash rejection: mobile sign-out stops and keeps current household plus backup");
  // Al salir, lo que solo está en este aparato (el respaldo) se avisa y se puede borrar.
  await signOut(other.page);
  const stashed = () => other.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("panel-financiero-model-v1.pendiente.")));
  assert.equal((await stashed()).length, 1, "el respaldo queda aparte, no se pierde sin preguntar");
  const otherCard = other.page.getByRole("form", { name: "Entrar" });
  await otherCard.getByText("queda el respaldo de Guía").waitFor();
  await otherCard.getByRole("button", { name: "Borrar lo guardado en este aparato" }).click();
  await otherCard.getByRole("button", { name: "Sí, borrar de este aparato" }).click();
  await otherCard.getByText("ya no queda ninguna copia").waitFor();
  assert.deepEqual(await stashed(), [], "borrado: no queda copia en el aparato");
  assert.ok(!(await localModel(other.page)).includes("3.1"), "ni en el hogar visible");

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
  await waitForUploaded(pc.page);
  const maria45 = /"amount":4\.5\b/;
  assert.ok(maria45.test(JSON.stringify(rows.get(mariaId).model)), "el gasto de María está en su fila");
  assert.ok(!maria45.test(JSON.stringify(rows.get(userId).model)), "y no en la de Axcel");
  await signOut(pc.page);
  await signIn(pc.page);
  await pc.page.locator(".s-sync").getByText("Sincronizado").first().waitFor();
  await pc.page.goto(`${base}/plan/pendientes`);
  await pc.page.getByText("$7.25", { exact: true }).first().waitFor({ timeout: 15000 });
  assert.ok(!maria45.test(await localModel(pc.page)), "Axcel no ve lo de María");

  // 6. Errores de entrada en un aparato nuevo.
  const fresh = await device(390, 844, null);
  await fresh.page.goto(`${base}/hoy`);
  let form = fresh.page.getByRole("form", { name: "Entrar" });
  await form.getByRole("button", { name: "¿Primera vez? Crear cuenta" }).click();
  form = fresh.page.getByRole("form", { name: "Crear cuenta" });
  await form.getByLabel("Correo").fill("axcel@ejemplo.com");
  await form.getByLabel("Contraseña").fill("otra-clave");
  await form.getByRole("button", { name: "Crear cuenta" }).click();
  await form.getByRole("alert").filter({ hasText: "Ese correo ya tiene cuenta" }).waitFor();
  await form.getByRole("button", { name: "Ya tengo cuenta: entrar" }).click();
  form = fresh.page.getByRole("form", { name: "Entrar" });
  await form.getByLabel("Correo").fill("axcel@ejemplo.com");
  await form.getByLabel("Contraseña").fill("no-es-esta");
  await form.getByRole("button", { name: "Entrar" }).click();
  await form.getByRole("alert").filter({ hasText: "¿Olvidaste tu contraseña?" }).waitFor();
  await form.getByRole("button", { name: "¿Olvidaste tu contraseña?" }).click();
  form = fresh.page.getByRole("form", { name: "Recupera tu contraseña" });
  await form.getByLabel("Correo").fill("axcel@ejemplo.com");
  await form.getByRole("button", { name: "Mandar el correo" }).click();
  await form.getByText("te llega un enlace").waitFor();
  const asked = recoverRequests.at(-1);
  assert.equal(asked?.email, "axcel@ejemplo.com", "se pidió el correo de recuperación");
  assert.equal(asked.redirectTo, "http://127.0.0.1:4173/panel-financiero/", "el enlace vuelve al panel");
  assert.ok(asked.challenge, "el enlace usa código (funciona con las rutas del panel)");
  // Un enlace vencido avisa y deja pedir otro.
  await fresh.page.goto("http://127.0.0.1:4173/panel-financiero/?error=access_denied&error_code=otp_expired#/hoy");
  await fresh.page.getByRole("form", { name: "Entrar" }).getByText("ya no sirve").waitFor();
  assert.equal(new URL(fresh.page.url()).search, "", "la dirección queda limpia");
  // El enlace bueno abre el paso de contraseña nueva y luego el panel.
  await fresh.page.goto("http://127.0.0.1:4173/panel-financiero/?code=codigo-bueno#/mas");
  form = fresh.page.getByRole("form", { name: "Pon tu contraseña nueva" });
  await form.getByLabel("Contraseña nueva").fill("clave-nueva-123");
  await form.getByRole("button", { name: "Guardar y entrar" }).click();
  await fresh.page.locator(".s-sync").getByText("Sincronizado").first().waitFor({ timeout: 15000 });
  assert.equal(passwords.get("axcel@ejemplo.com"), "clave-nueva-123", "la contraseña nueva quedó guardada");
  assert.equal(new URL(fresh.page.url()).search, "", "sin el código en la dirección");
  await fresh.page.goto(`${base}/plan/pendientes`);
  await fresh.page.getByText("$7.25", { exact: true }).first().waitFor({ timeout: 15000 });

  // 7. A cloud reset must recheck the snapshot and not silently delete a
  // change that arrived after opening the confirmation. Everything is fake.
  const resetRoute=`${base}/herramientas/ajustes`;
  await fresh.page.goto(resetRoute);
  const risk=fresh.page.locator("#zona-de-riesgo");
  await risk.getByRole("button",{name:"Borrar todos mis datos…"}).click();
  await risk.getByLabel("Escribe BORRAR TODO").fill("BORRAR TODO");
  const revisionBefore=rows.get(userId).rev;
  await quickAdd(phone.page,"11.75");
  await waitRemote(()=>rows.get(userId).rev>revisionBefore&&rows.get(userId).model.txns.some(t=>Number(t.amount)===11.75),"otro aparato no subió su cambio");
  await risk.getByRole("button",{name:"Confirmar borrado"}).click();
  await risk.getByRole("alert").filter({hasText:"Los datos o la cuenta cambiaron"}).waitFor();
  assert.ok(rows.get(userId).model.txns.some(t=>Number(t.amount)===11.75),"el borrado obsoleto no elimina el cambio del otro equipo");
  assert.ok(rows.get(userId).model.txns.some(t=>Number(t.amount)===7.25));
  // Open a new confirmation after sync. Cancel first; then reset explicitly.
  await risk.getByRole("button",{name:"Borrar todos mis datos…"}).click();
  await risk.getByLabel("Escribe BORRAR TODO").fill("BORRAR TODO");
  const beforeCancel=await localModel(fresh.page),remoteBeforeCancel=rows.get(userId).rev;
  await risk.getByRole("button",{name:"Cancelar",exact:true}).click();
  assert.equal(await localModel(fresh.page),beforeCancel);
  assert.equal(rows.get(userId).rev,remoteBeforeCancel);
  await risk.getByRole("button",{name:"Borrar todos mis datos…"}).click();
  await risk.getByLabel("Escribe BORRAR TODO").fill("BORRAR TODO");
  await risk.getByRole("button",{name:"Confirmar borrado"}).click();
  await risk.getByText("Hogar reiniciado.",{exact:false}).waitFor();
  await waitRemote(()=>rows.get(userId).model.txns.length===0,"la nube no quedó vacía");
  assert.ok((await textoRespaldo(fresh.page)).includes("11.75"),"hay respaldo del hogar antes del reset");
  assert.ok(rows.get(mariaId).model.txns.some(t=>Number(t.amount)===4.5),"no afecta el otro usuario");
  // Otro equipo sin cambios propios adopta el hogar vacío, no lo resucita.
  await phone.page.goto(`${base}/mas`);
  await phone.page.locator(".s-sync").getByRole("button",{name:"Sincronizar ahora"}).click();
  await waitForPageState(phone.page,()=>JSON.parse(localStorage.getItem("panel-financiero-model-v1")).txns.length===0,undefined,"El hogar vacío no llegó al móvil");
  assert.equal(rows.get(userId).model.txns.length,0);
  // Restore the exact pre-reset backup from the newly shared Guide entry.
  let restoreConfirmed=false;
  fresh.page.on("dialog",async dialog=>{if(dialog.type()==="confirm"){restoreConfirmed=true;await dialog.accept();}else await dialog.dismiss();});
  await fresh.page.goto(`${base}/herramientas/guia`);
  await fresh.page.locator(".tus-datos .backup-notice").getByRole("button",{name:"Deshacer",exact:true}).click();
  await waitRemote(()=>rows.get(userId).model.txns.some(t=>Number(t.amount)===11.75),"el respaldo no volvió a la nube");
  assert.equal(restoreConfirmed,true);assert.ok(rows.get(userId).model.txns.some(t=>Number(t.amount)===7.25));
  assert.ok(rows.get(mariaId).model.txns.some(t=>Number(t.amount)===4.5));
  console.log("PASS cloud reset: stale review blocked, cancellation, backup, propagation, restore and account isolation");
  for (const item of [pc, phone, other, fresh]) assert.deepEqual(item.errors, []);
  console.log("Sync browser checks passed.");
} finally {
  await browser.close();
}


}
