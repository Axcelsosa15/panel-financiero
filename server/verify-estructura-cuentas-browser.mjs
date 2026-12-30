/** Estructura de cuentas: el árbol se ve en teléfono y computadora; mover de banco o crear con banco guarda solo el mapa bancario; ligar una deuda a su tarjeta la muestra una sola vez. */
import "./browserFailureAnnotation.mjs";
import { waitForPageState } from "./browserWait.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const root = process.env.BASE_URL || "http://127.0.0.1:4173/panel-financiero/", key = "panel-financiero-model-v1";
const now = new Date(2026, 11, 25, 12);
const fixture = () => {
  const m = seedToModel(initialData(now));
  m.months = [{ id: 1, year: 2026, month: 12, label: "Dic 2026", kind: "plan", sortOrder: 1 }];
  m.txns = []; m.plans = []; m.savings = []; m.investmentAccounts = []; m.investments = []; m.propEvals = [];
  const acc = (id, name, kind, openingBalance) => ({ id, name, kind, openingBalance, sortOrder: id });
  m.accounts = [acc(1, "Cheques QA", "banco", 100.01), acc(2, "Efectivo QA", "efectivo", 10.02), acc(3, "Tarjeta QA", "tarjeta", 30.04)];
  m.debts = [
    { id: 1, name: "Tarjeta QA deuda", debtType: "Tarjeta", originalBalance: 50, currentBalance: 30.04, apr: 0.2, minPayment: 25, dueDay: 5, sortOrder: 1 },
    // Una tarjeta que solo existe en Pasivos y sin saldo anotado.
    { id: 7, name: "Tienda QA", debtType: "Tarjeta", originalBalance: null, currentBalance: null, apr: null, minPayment: null, dueDay: null, sortOrder: 7 },
  ];
  m.settings.bankDirectory = {
    version: 1,
    institutions: [{ id: "inst-a", name: "Banco A" }, { id: "inst-b", name: "Banco B" }],
    assignments: [{ accountId: 1, institutionId: "inst-a" }, { accountId: 3, institutionId: "inst-a" }],
    cards: [{ id: "card-debito", name: "Débito diario", accountId: 1 }],
  };
  return m;
};
const cases = [
  { width: 390, height: 844, mobile: true, route: "/patrimonio", prefs: { daily: "v3", full: "patrimonial" } },
  { width: 1280, height: 900, mobile: false, route: "/cuentas", prefs: { daily: "actual", full: "actual" } },
];
const b = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined, args: ["--no-sandbox"] });
try {
  for (const c of cases) {
    const cx = await b.newContext({ viewport: { width: c.width, height: c.height }, isMobile: c.mobile, hasTouch: c.mobile, serviceWorkers: "block", reducedMotion: "reduce", timezoneId: "America/New_York" });
    await cx.route("**/*", r => r.request().url().startsWith(root) ? r.continue() : r.abort());
    const p = await cx.newPage(); p.setDefaultTimeout(8000);
    const errors = []; p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(now);
    await p.addInitScript(({ m, key, prefs }) => {
      if (!localStorage.getItem(key)) { localStorage.setItem(key, JSON.stringify(m)); localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify(prefs)); }
    }, { m: fixture(), key, prefs: c.prefs });
    await p.goto(root + "#" + c.route);
    const tree = p.locator('[data-page-layout="cuentas"] [data-panel="estructura"]');
    await tree.getByRole("heading", { name: "Estructura de cuentas" }).waitFor();

    const disponible = tree.locator('[data-group="disponible"]'), tarjetas = tree.locator('[data-group="tarjetas"]');
    // Cuenta dentro de un banco: el título del banco se ve en mayúsculas, por eso se compara sin distinguirlas.
    const inBank = (group, bank, name) => group.locator(".ec-bank").filter({ has: p.locator("h3", { hasText: new RegExp(`^${bank}$`, "i") }) }).locator(".ec-account-name", { hasText: name });
    assert.match(await disponible.locator("summary").innerText(), /Dinero disponible[\s\S]*\$110\.03/, "total del grupo en centavos");
    assert.equal(await inBank(disponible, "Banco A", "Cheques QA").count(), 1, "banco > cuenta");
    assert.equal(await disponible.locator(".ec-account", { has: p.locator(".ec-account-name", { hasText: "Cheques QA" }) }).locator(".ec-cards li", { hasText: "Débito diario" }).count(), 1, "cuenta > tarjeta");
    assert.equal(await inBank(disponible, "Sin banco", "Efectivo QA").count(), 1);
    assert.match(await tarjetas.innerText(), /dos veces/, "avisa que la tarjeta puede estar como cuenta y como deuda");
    assert.match(await tarjetas.innerText(), /Tarjeta QA deuda[\s\S]*Pasivos/);
    for (const id of ["deudas", "ahorro", "fondeo"]) assert.equal(await tree.locator(`[data-group="${id}"]`).count(), 1);
    const sizes = await p.evaluate(() => ({ w: innerWidth, doc: document.documentElement.scrollWidth }));
    assert.ok(sizes.doc <= sizes.w + 2, "sin desborde lateral " + JSON.stringify(sizes));
    const targets = await tree.locator("select, a, button, summary").evaluateAll(nodes => nodes.filter(n => n.getClientRects().length).map(n => [n.textContent.trim().slice(0, 30), Math.round(n.getBoundingClientRect().height)]));
    assert.ok(targets.length && targets.every(([, h]) => h >= 43), "todo lo que se toca mide al menos 44px " + JSON.stringify(targets));

    // Tocar el nombre de una cuenta baja a su fila en la tabla sin salir de la página.
    const routeBefore = await p.evaluate(() => location.hash.split("#")[1]);
    assert.match(await disponible.getByRole("link", { name: "Cheques QA", exact: true }).getAttribute("href"), /#cuenta-1$/);
    await disponible.getByRole("link", { name: "Cheques QA", exact: true }).click();
    const row = p.locator("#cuenta-1");
    await waitForPageState(p, () => { const r = document.querySelector("#cuenta-1")?.getBoundingClientRect(); return Boolean(r && r.top >= 0 && r.bottom <= innerHeight + 1); }, null, 4000);
    assert.equal(await p.evaluate(() => location.hash.split("#")[1]), routeBefore, "sigue en la misma página");
    assert.ok(await row.evaluate(el => el.contains(document.activeElement)), "el foco queda en la fila de la cuenta");
    // Una tarjeta con saldo a favor dice «a favor», no «−$… debes».
    assert.match(await tarjetas.innerText(), /\$30\.04 debes/);
    // Mover de banco: solo cambia el mapa bancario; cuentas y saldos quedan igual.
    const accountsBefore = await p.evaluate(k => JSON.stringify(JSON.parse(localStorage.getItem(k)).accounts), key);
    await tree.getByLabel("Banco de Efectivo QA", { exact: true }).selectOption("inst-b");
    await tree.getByRole("status").filter({ hasText: "Efectivo QA quedó en Banco B." }).waitFor();
    await waitForPageState(p, () => document.activeElement?.getAttribute("aria-label") === "Banco de Efectivo QA", null, 4000);
    await waitForPageState(p, ({ key }) => JSON.parse(localStorage.getItem(key)).settings.bankDirectory.assignments.some(a => a.accountId === 2 && a.institutionId === "inst-b"), { key }, 8000);
    assert.equal(await p.evaluate(k => JSON.stringify(JSON.parse(localStorage.getItem(k)).accounts), key), accountsBefore, "mover de banco no toca las cuentas");
    assert.equal(await inBank(disponible, "Banco B", "Efectivo QA").count(), 1);
    assert.equal(await inBank(disponible, "Sin banco", "Efectivo QA").count(), 0);
    await mkdir("qa-screenshots", { recursive: true });
    await tree.screenshot({ path: `qa-screenshots/estructura-cuentas-${c.width}.png` });
    // «Deshacer» regresa la cuenta al banco donde estaba y luego desaparece.
    await tree.getByRole("button", { name: "Deshacer: Efectivo QA quedó en Banco B.", exact: true }).click();
    await tree.getByRole("status").filter({ hasText: "Efectivo QA quedó sin banco." }).waitFor();
    await waitForPageState(p, ({ key }) => !JSON.parse(localStorage.getItem(key)).settings.bankDirectory.assignments.some(a => a.accountId === 2), { key }, 8000);
    assert.equal(await inBank(disponible, "Sin banco", "Efectivo QA").count(), 1, "volvió a Sin banco");
    assert.equal(await tree.getByRole("button", { name: /^Deshacer/ }).count(), 0, "no se deshace dos veces");
    await waitForPageState(p, () => document.activeElement?.getAttribute("aria-label") === "Banco de Efectivo QA", null, 4000);

    // Un grupo que cierras se queda cerrado al volver a la página (solo en este aparato).
    await disponible.locator("summary").click();
    await waitForPageState(p, () => JSON.parse(localStorage.getItem("panel-financiero-estructura-cerrados-v1") || "[]").includes("disponible"), null, 4000);
    await p.reload();
    await tree.getByRole("heading", { name: "Estructura de cuentas" }).waitFor();
    assert.equal(await disponible.locator("details").evaluate(el => el.open), false, "sigue cerrado");
    await disponible.locator("summary").click();
    await waitForPageState(p, () => !JSON.parse(localStorage.getItem("panel-financiero-estructura-cerrados-v1") || "[]").includes("disponible"), null, 4000);
    assert.equal(await disponible.locator("details").evaluate(el => el.open), true);
    if (!c.mobile) {
      // «Agregar tarjeta aquí» deja el tipo listo y el cursor en el nombre.
      await tarjetas.getByRole("button", { name: "Agregar tarjeta aquí" }).click();
      const form = p.locator('[data-page-layout="cuentas"] [data-panel="accounts"]');
      assert.equal(await form.getByLabel("Tipo de cuenta", { exact: true }).inputValue(), "tarjeta");
      await waitForPageState(p, () => document.activeElement?.getAttribute("aria-label") === "Nombre de la cuenta", null, 4000);
      // Crear una cuenta ya dentro de su banco.
      await form.getByLabel("Nombre de la cuenta", { exact: true }).fill("Ahorro QA");
      await form.getByLabel("Tipo de cuenta", { exact: true }).selectOption("banco");
      await form.getByLabel("Banco de la cuenta nueva", { exact: true }).selectOption("inst-b");
      await form.getByLabel("Saldo inicial", { exact: true }).fill("5");
      await form.getByRole("button", { name: "Agregar cuenta", exact: true }).click();
      await waitForPageState(p, ({ key }) => {
        const m = JSON.parse(localStorage.getItem(key));
        const a = m.accounts.find(row => row.name === "Ahorro QA");
        return Boolean(a && m.settings.bankDirectory.assignments.some(row => row.accountId === a.id && row.institutionId === "inst-b"));
      }, { key }, 8000);
      assert.equal(await inBank(disponible, "Banco B", "Ahorro QA").count(), 1);
      assert.equal(await p.locator(".cta-warn[role=alert]").count(), 0, "sin aviso de banco fallido");
      // Ligar la deuda de Pasivos con su tarjeta: deja de salir aparte y el grupo vuelve a tener total.
      await tarjetas.getByLabel("Tarjeta de Tarjeta QA deuda", { exact: true }).selectOption({ label: "Tarjeta QA" });
      await tree.getByRole("status").filter({ hasText: "Tarjeta QA deuda quedó ligada a Tarjeta QA." }).waitFor();
      await waitForPageState(p, () => document.activeElement?.getAttribute("aria-label") === "Desligar Tarjeta QA deuda de Tarjeta QA", null, 4000);
      await waitForPageState(p, ({ key }) => JSON.parse(localStorage.getItem(key)).debts.find(d => d.id === 1)?.accountId === 3, { key }, 8000);
      assert.match(await tarjetas.innerText(), /Deuda en Pasivos: Tarjeta QA deuda/);
      assert.doesNotMatch(await tarjetas.innerText(), /dos veces/, "ya no queda tarjeta de Cuentas sin ligar");
      // La deuda que sigue suelta es otra tarjeta: dice que no está en Cuentas y que no tiene saldo.
      const tienda = tarjetas.locator(".ec-account", { has: p.locator(".ec-account-name", { hasText: "Tienda QA" }) });
      assert.match(await tienda.innerText(), /Sin saldo/);
      assert.match(await tienda.innerText(), /no está en Cuentas/);
      assert.match(await tarjetas.locator("summary").innerText(), /\$30\.04[\s\S]*faltan saldos/, "suma la tarjeta y avisa que a Tienda QA le falta saldo");
      assert.equal(await tarjetas.locator(".ec-cuadre").count(), 0, "mismo saldo: no hay aviso de cuadre");
      await tarjetas.getByRole("button", { name: "Desligar Tarjeta QA deuda de Tarjeta QA", exact: true }).click();
      await waitForPageState(p, ({ key }) => JSON.parse(localStorage.getItem(key)).debts.find(d => d.id === 1)?.accountId === null, { key }, 8000);
      await tarjetas.getByLabel("Tarjeta de Tarjeta QA deuda", { exact: true }).waitFor();
      await waitForPageState(p, () => document.activeElement?.getAttribute("aria-label") === "Tarjeta de Tarjeta QA deuda", null, 4000);
      // Desligar por error se deshace con un toque: la deuda vuelve a su tarjeta.
      await tree.getByRole("button", { name: "Deshacer: Tarjeta QA deuda quedó sin tarjeta.", exact: true }).click();
      await waitForPageState(p, ({ key }) => JSON.parse(localStorage.getItem(key)).debts.find(d => d.id === 1)?.accountId === 3, { key }, 8000);
      await tree.getByRole("status").filter({ hasText: "Tarjeta QA deuda quedó ligada a Tarjeta QA." }).waitFor();
      assert.match(await tarjetas.innerText(), /Deuda en Pasivos: Tarjeta QA deuda/);
    }
    assert.deepEqual(errors, []);
    await cx.close(); console.log("PASS estructura de cuentas", c.width);
  }
  // Filtering by a card alias is presentation only. The retained full
  // balances must still carry warnings from accounts hidden by that filter.
  for (const width of [320,390,430]) {
    const cx = await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
    await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
    const p=await cx.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(now);
    const m=fixture();
    m.accounts.push({id:4,name:"Cuenta por conciliar",kind:"banco",openingBalance:5,sortOrder:4});
    for(let id=5;id<=9;id++)m.accounts.push({id,name:"Banco adicional "+id,kind:"banco",openingBalance:0,sortOrder:id});
    m.settings.bankDirectory.assignments.push({accountId:4,institutionId:"inst-a"},{accountId:5,institutionId:"inst-b"});
    m.settings.bankDirectory.cards.push({id:"card-b",name:"Alias confirmado",accountId:5});
    m.txns.push({id:1,monthId:1,week:1,section:"variable",name:"Micropago sin fecha",amount:0.01,date:null,accountId:4,sortOrder:1});
    await p.addInitScript(({m,key,width})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:width===390?"v3":"actual",full:"actual"}));}},{m,key,width});
    await p.goto(root+"#/patrimonio");
    const tree=p.locator('[data-page-layout="cuentas"] [data-panel="estructura"]'), group=tree.locator('[data-group="disponible"]');
    await tree.getByRole("heading",{name:"Estructura de cuentas"}).waitFor();
    const bank=group.locator(".ec-bank").filter({has:p.getByRole("heading",{name:"Banco A",exact:true})});
    const groupTotal=group.locator("summary .ec-total"), bankTotal=bank.locator(".ec-bank-head .ec-total");
    assert.match(await groupTotal.innerText(),/\$115\.02.*provisional/);
    assert.match(await bankTotal.innerText(),/\$105.*provisional/);
    const before=await p.evaluate(k=>localStorage.getItem(k),key);
    await tree.getByRole("searchbox",{name:"Buscar en tus cuentas"}).fill("Débito diario");
    assert.equal(await group.locator(".ec-account").count(),1,"solo la cuenta del alias coincide");
    assert.equal(await group.locator(".ec-account [data-saldo-provisional]").count(),0,"la cuenta visible sí está confirmada");
    assert.match(await groupTotal.innerText(),/\$115\.02.*provisional/,"el total no pierde el aviso al ocultar una cuenta por revisar");
    assert.match(await bankTotal.innerText(),/\$105.*provisional/,"el banco conserva el aviso");
    assert.match(await tree.innerText(),/totales completos/,"no se confunden con la suma de coincidencias");
    await tree.getByRole("searchbox",{name:"Buscar en tus cuentas"}).fill("Alias confirmado");
    assert.match(await groupTotal.innerText(),/\$115\.02.*provisional/,"el total de todas las cuentas sigue provisional");
    const otherBank=group.locator(".ec-bank").filter({has:p.getByRole("heading",{name:"Banco B",exact:true})});
    assert.doesNotMatch(await otherBank.locator(".ec-bank-head .ec-total").innerText(),/provisional/,"el aviso no se propaga a un banco confirmado");
    await tree.getByRole("searchbox",{name:"Buscar en tus cuentas"}).fill("");
    assert.match(await bankTotal.innerText(),/\$105.*provisional/);
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before,"buscar no escribe datos");
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"sin desborde");
    await cx.close();
  }
  console.log("PASS bank/account hierarchy filtered balance certainty 320/390/430");
  {
    // Sin ninguna cuenta: el árbol dice por dónde empezar y el botón lleva al formulario.
    const cx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block", reducedMotion: "reduce", timezoneId: "America/New_York" });
    await cx.route("**/*", r => r.request().url().startsWith(root) ? r.continue() : r.abort());
    const p = await cx.newPage(); p.setDefaultTimeout(8000);
    const errors = []; p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(now);
    const empty = fixture(); empty.accounts = []; empty.debts = []; empty.settings.bankDirectory = null;
    await p.addInitScript(({ m, key }) => {
      if (!localStorage.getItem(key)) { localStorage.setItem(key, JSON.stringify(m)); localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily: "actual", full: "actual" })); }
    }, { m: empty, key });
    await p.goto(root + "#/cuentas");
    const tree = p.locator('[data-page-layout="cuentas"] [data-panel="estructura"]');
    await tree.getByRole("heading", { name: "Estructura de cuentas" }).waitFor();
    const start = tree.locator(".ec-empty");
    assert.match(await start.innerText(), /Aún no tienes cuentas/);
    const add = start.getByRole("button", { name: "Agregar tarjeta", exact: true });
    assert.ok((await add.boundingBox()).height >= 43, "el botón se puede tocar");
    await add.click();
    const form = p.locator('[data-page-layout="cuentas"] [data-panel="accounts"]');
    assert.equal(await form.getByLabel("Tipo de cuenta", { exact: true }).inputValue(), "tarjeta");
    const sizes = await p.evaluate(() => ({ w: innerWidth, doc: document.documentElement.scrollWidth }));
    assert.ok(sizes.doc <= sizes.w + 2, "sin desborde lateral " + JSON.stringify(sizes));
    console.log("PASS estructura de cuentas vacía");
    assert.deepEqual(errors, []);
    await cx.close();
  }
  for(const width of [320,390,430]){
    const cx=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
    try{
      await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await cx.newPage();await p.clock.setFixedTime(now);
      const m=fixture();m.accounts.push({...m.accounts[2],id:"3",name:"Alias tarjeta QA"},{id:4,name:"Tarjeta sana QA",kind:"tarjeta",openingBalance:7.25,sortOrder:4});
      m.debts[0].accountId=3;m.debts.push({...m.debts[0],id:"1",name:"Alias deuda QA",accountId:null},{...m.debts[0],id:2,name:"Deuda sana QA",accountId:null});
      m.debts.push({...m.debts[0],id:5,name:"Préstamo vinculado QA",debtType:"Personal",currentBalance:300,accountId:3},{...m.debts[0],id:"05",name:"Alias préstamo QA",debtType:"Personal",currentBalance:300,accountId:null});
      await p.addInitScript(({m,key,width})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:width===390?"v3":"actual",full:"actual"}));}},{m,key,width});
      await p.goto(root+"#/patrimonio");const tree=p.locator('[data-page-layout="cuentas"] [data-panel="estructura"]'),cards=tree.locator('[data-group="tarjetas"]');await tree.getByRole("heading",{name:"Estructura de cuentas"}).waitFor();
      const before=await p.evaluate(k=>localStorage.getItem(k),key);
      assert.match(await cards.innerText(),/Identidad de tarjeta o deuda por confirmar/);
      const other=tree.locator('[data-group="deudas"]');assert.match(await other.innerText(),/Identidad de deuda o vínculo de tarjeta por confirmar/);
      assert.equal(await other.locator("summary .ec-total").count(),0,"cannot certify $600 from ambiguous loan copies");
      assert.match(await other.innerText(),/Préstamo vinculado QA[\s\S]*Alias préstamo QA/);
      if(width===390&&process.env.EVIDENCE_DIR)await other.screenshot({path:process.env.EVIDENCE_DIR+"/deudas-identidad-390.png"});
      assert.equal(await cards.getByLabel("Tarjeta de Tarjeta QA deuda",{exact:true}).count(),0);assert.equal(await cards.getByLabel("Tarjeta de Alias deuda QA",{exact:true}).count(),0);
      assert.equal(await cards.getByRole("button",{name:/Desligar Tarjeta QA deuda/}).count(),0);
      const sane=cards.getByLabel("Tarjeta de Deuda sana QA",{exact:true});assert.deepEqual(await sane.locator("option").evaluateAll(xs=>xs.map(x=>x.value)),["","4"]);
      assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
      await sane.selectOption("4");await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)).debts.find(d=>d.id===2)?.accountId===4,key,8000);
      assert.match(await cards.innerText(),/Deuda en Pasivos: Deuda sana QA/);console.log("PASS ambiguous debt/card links untouched; valid pair linked",width);
    }finally{await cx.close();}
  }
} finally { await b.close(); }
