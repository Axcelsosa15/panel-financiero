/**
 * La hoja de Gasto rápido en navegador real:
 *  - Monto grande, categorías frecuentes a un toque y Guardar dice cuánto.
 *  - Un solo teclado en el teléfono; en computadora se escribe normal.
 *  - Cerrar sin guardar no pierde lo escrito; guardar sí limpia el borrador.
 *  - El foco no se sale de la hoja y vuelve al botón que la abrió.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { waitForPageState } from "./browserWait.mjs";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = (process.env.QUICK_PREVIEW_ORIGIN || "http://127.0.0.1:4173") + "/panel-financiero/";
const url = base + "#/hoy";
const key = "panel-financiero-model-v1";
const raw = initialData();
const month = raw.months[0];
const today = `${month.year}-${String(month.month).padStart(2, "0")}-15`;
["Gasolina", "Comida fuera", "Gasolina"].forEach((name, i) => raw.transactions.push({ monthLabel: month.label, week: 3, section: "variable", name, date: today, amount: 10 + i, sortOrder: i }));
const model = seedToModel(raw);
["Comida fuera", "Suscripciones", "Ropa", "Farmacia", "Gasolina"].forEach((name, i) => model.categories.push({ id: 900 + i, name, group: "variable", sortOrder: 900 + i }));

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
await mkdir("qa-screenshots", { recursive: true });

async function open(width, height, daily, fixture = model, reducedMotion = "reduce", controlledClock = false) {
  const movil = width < 700;
  const context = await browser.newContext({ viewport: { width, height }, isMobile: movil, hasTouch: movil, reducedMotion });
  const page = await context.newPage();
  const errores = [];
  page.on("pageerror", (error) => errores.push(String(error)));
  const testDate = new Date(`${today}T12:00:00`);
  if (controlledClock) await page.clock.install({ time: testDate });
  else await page.clock.setFixedTime(testDate);
  await page.addInitScript(({ key, model, daily }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
    localStorage.setItem("panel-financiero-layout-version", daily);
    localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily, full: "actual" }));
  }, { key, model: fixture, daily });
  await page.goto(url);
  // Observe the genuine entrance before opening; never force a finished
  // sheet to replay an animation solely to inspect its opacity.
  await page.evaluate(() => {
    window.__quickEntrySamples = [];
    document.addEventListener("animationstart", (event) => {
      const node = event.target;
      if (!event.isTrusted || event.animationName !== "s-hoja-crece" || !node.matches?.(".s-sheet-quick")) return;
      const animation = node.getAnimations().find(item => item.animationName === event.animationName);
      if (!animation) {
        window.__quickEntrySamples.push(null);
        return;
      }
      animation.pause();
      animation.currentTime = 1;
      window.__quickEntrySamples.push(getComputedStyle(node).opacity);
      animation.play();
    });
  });
  const abrir = page.locator(movil ? ".s-bottom-add" : ".s-quick-btn");
  await abrir.click();
  const hoja = page.getByRole("dialog", { name: "Gasto rápido" });
  await hoja.waitFor();
  return { context, page, abrir, hoja, monto: hoja.locator("#s-quick-amount"), errores };
}
const ultimo = (page) => page.evaluate((k) => {
  const { amount, name } = JSON.parse(localStorage.getItem(k)).txns.at(-1);
  return { amount, name };
}, key);

try {
  for (const daily of ["actual", "v3"]) {
    for (const [width, height] of [[320, 568], [390, 844], [375, 667], [1280, 900]]) {
      const label = `${daily} ${width}px`;
      const { context, page, abrir, hoja, monto, errores } = await open(width, height, daily);
      const movil = width < 700;
      if (!movil) {
        // Turning motion back on must NOT animate an already-open sheet.
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await page.waitForTimeout(300);
        assert.deepEqual(await page.evaluate(() => window.__quickEntrySamples), [], `${label}: sin reentrada al cambiar preferencia`);
        await page.emulateMedia({ reducedMotion: "reduce" });

        // A new opening with normal motion must still animate and enter
        // opaque, as the original assertion required.
        const fresh = await open(width, height, daily, model, "no-preference");
        try {
          for (let i = 0; i < 40; i++) {
            if (await fresh.page.evaluate(() => window.__quickEntrySamples.length > 0)) break;
            await fresh.page.waitForTimeout(25);
          }
          assert.deepEqual(await fresh.page.evaluate(() => window.__quickEntrySamples), ["1"], `${label}: una entrada real, opaca`);
          assert.deepEqual(fresh.errores, []);
        } finally {
          await fresh.context.close();
        }
      }
      if (movil) {
        const checks = await hoja.getByRole("group", { name: "Dirección del movimiento" }).locator("button").evaluateAll((buttons) => buttons.map((button) => {
          const range = document.createRange();
          range.selectNodeContents(button);
          return { label: button.textContent.trim(), lines: range.getClientRects().length, overflow: button.scrollWidth > button.clientWidth, height: button.getBoundingClientRect().height };
          }));
          assert.deepEqual(checks.map((item) => item.label), ["Salida", "Entrada", "Deuda", "Ahorro"], `${label}: cuatro direcciones`);
          assert.equal(await hoja.getByRole("group", { name: "Dirección del movimiento" }).evaluate((node) => Array.from(node.childNodes).filter((child) => child.nodeType === 3).map((child) => child.textContent.trim()).join("")), "", label + ": sin texto suelto");
          for (const item of checks) {
          assert.equal(item.lines, 1, `${label}: ${item.label} en una línea`);
          assert.ok(!item.overflow && item.height >= 44, `${label}: ${item.label} legible y táctil`);
          }
          assert.ok(await hoja.locator(".s-keypad button").evaluateAll((buttons) => buttons.length === 12 && buttons.every((button) => { const r = button.getBoundingClientRect(); return r.width >= 44 && r.height >= 44; })), `${label}: teclas táctiles`);
          }
      assert.equal(await monto.getAttribute("inputmode"), movil ? "none" : "decimal", `${label}: un solo teclado`);
      assert.equal(await hoja.locator(".s-keypad").isVisible(), movil, `${label}: teclado propio solo en el teléfono`);
      assert.ok(await monto.evaluate((n) => parseFloat(getComputedStyle(n).fontSize)) >= 40, `${label}: el monto se ve grande`);

      // La más usada va primero y se alcanza sin deslizar.
      const chips = hoja.getByRole("group", { name: "Categoría" }).getByRole("button");
      assert.equal(await chips.first().innerText(), "Gasolina", `${label}: la más usada primero`);
      const tapada = await chips.first().evaluate((n) => {
        const r = n.getBoundingClientRect();
        return !n.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 3));
      });
      assert.equal(tapada, false, `${label}: la categoría no queda debajo de Guardar`);

      if (movil) for (const tecla of ["1", "2", "5", "0"]) await hoja.locator(".s-keypad").getByRole("button", { name: tecla, exact: true }).click();
      else await monto.fill("1,250");
      await chips.first().click();
      const guardar = hoja.getByRole("button", { name: "Guardar gasto · $1,250", exact: true });
      await guardar.waitFor();
      await page.screenshot({ path: `qa-screenshots/65-gasto-rapido-${daily}-${width}.png` });

      // Tab da la vuelta dentro de la hoja.
      for (let i = 0; i < 45; i += 1) {
        await page.keyboard.press("Tab");
        assert.ok(await hoja.evaluate((n) => n.contains(document.activeElement)), `${label}: el foco no sale de la hoja (Tab ${i + 1})`);
        const escondido = await page.evaluate(() => {
          const n = document.activeElement;
          if (n.matches(".s-primary")) return "";
          const guardar = document.querySelector(".s-sheet .s-primary").getBoundingClientRect();
          const r = n.getBoundingClientRect();
          return r.bottom > guardar.top + 1 && r.top < guardar.bottom ? n.getAttribute("aria-label") || n.textContent || n.type : "";
        });
        assert.equal(escondido, "", `${label}: con Tab, nada queda detrás de Guardar`);
      }

      // Los campos condicionales también se alcanzan en ambos sentidos de Tab,
      // incluso en el teléfono más bajo con el botón sticky.
      if (width === 320) {
        const cuenta = hoja.getByRole("combobox", { name: "Cuenta", exact: true });
        await cuenta.selectOption("new");
        const detalles = hoja.getByRole("button", { name: /Añadir detalles/ });
        await detalles.click();
        await monto.focus();
        const seen = new Set();
        for (const key of ["Tab", "Shift+Tab"]) {
          for (let i = 0; i < 44; i += 1) {
            await page.keyboard.press(key);
            const focus = await hoja.evaluate((node) => {
              const active = document.activeElement;
              const r = active.getBoundingClientRect();
              const sheet = node.getBoundingClientRect();
              const primary = node.querySelector(".s-primary");
              const save = primary.getBoundingClientRect();
              const hidden = active !== primary && r.bottom > save.top + 1 && r.top < save.bottom;
              const label = active.getAttribute("aria-label") || active.getAttribute("placeholder") || active.textContent.trim() || active.type;
              return { label, inside: node.contains(active), hidden, visible: r.top >= sheet.top - 1 && r.bottom <= sheet.bottom + 1 };
            });
            seen.add(focus.label);
            assert.ok(focus.inside && focus.visible && !focus.hidden, `${label}: ${key} muestra ${focus.label}`);
          }
        }
        for (const field of ["Ej. Chase Visa", "0.00", "Café, gasolina, farmacia…", "ACH, débito, tarjeta…"]) {
          assert.ok(seen.has(field), `${label}: Tab alcanza ${field}`);
        }
        await cuenta.selectOption("");
        await detalles.click();
      }

      // El enlace debe estar antes de Guardar, de modo que su tapa opaca
      // (::after) no lo cubra incluso si recibe el foco.
      const varios = hoja.getByRole("link", { name: /Varios gastos/ });
      await varios.focus();
      assert.ok(await varios.evaluate((node) => {
        const guardar = node.closest("form").querySelector(".s-primary");
        return Boolean(node.compareDocumentPosition(guardar) & Node.DOCUMENT_POSITION_FOLLOWING) &&
          node.getBoundingClientRect().bottom < guardar.getBoundingClientRect().top;
      }), `${label}: enlace Presupuesto visible encima de Guardar`);

      // Cerrar no pierde nada; el foco vuelve a quien abrió.
      await page.keyboard.press("Escape");
      await hoja.waitFor({ state: "detached" });
      assert.ok(await abrir.evaluate((n) => n === document.activeElement), `${label}: el foco vuelve al botón`);
      await abrir.click();
      await hoja.getByText("Seguimos donde lo dejaste.").waitFor();
      assert.equal(await hoja.getByRole("button", { name: "Gasolina", exact: true }).getAttribute("aria-pressed"), "true", `${label}: vuelve la categoría`);
      await guardar.click();
      await hoja.waitFor({ state: "detached" });
      assert.deepEqual(await ultimo(page), { amount: 1250, name: "Gasolina" }, `${label}: guarda monto y categoría`);

      // Guardado: el borrador ya no está. «Empezar de cero» también lo borra.
      await abrir.click();
      assert.equal(await monto.inputValue(), "", `${label}: después de guardar empieza vacío`);
      await monto.fill("7");
      await hoja.getByRole("button", { name: "Cerrar", exact: true }).click();
      await abrir.click();
      assert.equal(await monto.inputValue(), "7", `${label}: × también conserva`);
      await hoja.getByRole("button", { name: "Empezar de cero" }).click();
      assert.equal(await monto.inputValue(), "", `${label}: empezar de cero`);

      // La lista completa sigue a un toque.
      await hoja.getByRole("button", { name: /^Todas/ }).click();
      assert.equal(await chips.count(), model.categories.filter((c) => c.group === "variable" || c.group === "fijo").length + 1, `${label}: Todas las muestra`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: no se sale`);
      assert.deepEqual(errores, [], `${label}: sin errores`);
      await context.close();
      console.log(`ok  ${label}`);
    }
  }
  // Seis sugerencias guardadas, incluso una larga, no deben empujar el
  // monto ni la primera categoría detrás de Guardar. El último chip sigue
  // accesible, rellena el monto y devuelve el foco sin escribir movimientos.
  for (const daily of ["actual", "v3"]) {
    for (const [width, height] of [[320, 568], [390, 844], [430, 932]]) {
      const label = `Repetir ${daily} ${width}px`;
      const fixture = structuredClone(model);
      fixture.recurring = Array.from({length:6}, (_,i) => ({
        id:9901+i, kind:"template", name:`QA plantilla ${i+1}${i===2 ? "Larga".repeat(36) : ""}`,
        amount:20.01+i, section:"variable", category:"Gasolina", active:true, sortOrder:i+1,
      }));
      const {context,page,hoja,monto,errores} = await open(width,height,daily,fixture);
      try {
        const category = hoja.getByRole("group", {name:"Categoría"}).getByRole("button").first();
        assert.equal(await category.innerText(), "Gasolina");
        assert.ok(await category.evaluate(n => {
          const r=n.getBoundingClientRect();
          return n.contains(document.elementFromPoint(r.left+r.width/2,r.bottom-3));
        }), `${label}: categoría accesible sin deslizar`);
        const repeats = hoja.getByRole("group", {name:/^Repetir/});
        const chips = repeats.getByRole("button");
        assert.equal(await chips.count(),6,`${label}: seis sugerencias visibles en el carrusel`);
        assert.ok(await repeats.evaluate(n=>n.scrollWidth>n.clientWidth && [...n.children].every(b=>{
          const r=b.getBoundingClientRect();
          return r.height>=44 && r.width>=44 && r.width<=n.clientWidth+1 && b.scrollWidth<=b.clientWidth+1;
        })),`${label}: área táctil y textos contenidos`);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${label}: sin desborde horizontal`);
        const before=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
        const last=chips.last();
        await last.scrollIntoViewIfNeeded();
        await last.click();
        assert.equal(await monto.inputValue(),"25.01",`${label}: rellena monto exacto`);
        assert.equal(await category.getAttribute("aria-pressed"),"true",`${label}: rellena categoría`);
        assert.ok(await monto.evaluate(n=>{
          const r=n.getBoundingClientRect();
          return document.activeElement===n && n.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
        }),`${label}: foco vuelve al monto visible`);
        assert.deepEqual(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),before,`${label}: sugerir no modifica datos`);
        assert.deepEqual(errores,[]);
        console.log(`ok  ${label}`);
      } finally { await context.close(); }
    }
  }

  // Same name in different sections must not change the actual ledger kind.
  for(const [width,height,daily] of [[320,568,"actual"],[390,844,"v3"],[430,932,"actual"]]){
    const fixture=structuredClone(model),debt={id:9902,name:"Visa homónima QA",currentBalance:500,minPayment:50,apr:.1,dueDay:25,sortOrder:1};
    fixture.debts=[debt];
    fixture.categories.push({id:9901,name:debt.name,group:"variable",sortOrder:1});
    fixture.recurring=[{id:9901,kind:"recurring",cadence:"monthly",name:"QA deuda homónima",amount:42.01,section:"deuda",category:debt.name,startDate:today,active:true,sortOrder:1}];
    const {context,page,hoja,monto,errores}=await open(width,height,daily,fixture);
    try{
      page.on("dialog",d=>d.accept());
      await hoja.getByRole("group",{name:/^Repetir/}).getByRole("button",{name:/^QA deuda homónima/}).click();
      assert.equal(await monto.inputValue(),"42.01");
      assert.equal(await hoja.getByRole("group",{name:"Dirección del movimiento"}).getByRole("button",{name:"Deuda",exact:true}).getAttribute("aria-pressed"),"true");
      await hoja.locator("form > .s-primary").click();await hoja.waitFor({state:"detached"});
      const actual=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns.at(-1),key);
      assert.equal(actual.section,"deuda");assert.equal(actual.name,debt.name);assert.equal(actual.amount,42.01);
      assert.deepEqual(errores,[]);console.log(`ok  Repetir deuda homónima ${daily} ${width}px`);
    }finally{await context.close();}
  }

  // Reutilizar no duplica reglas. Un gasto con cuenta nueva + repetición
  // crea las cuatro referencias de una vez. Pausa/reanuda/elimina la regla
  // sin alterar los movimientos, y el mismo mes no propone otra ocurrencia.
  for (const [width,height,daily] of [[320,568,"actual"],[390,844,"v3"],[430,932,"actual"]]) {
    const label=`Recurrentes ${daily} ${width}px`;
    const fixture=structuredClone(model);
    fixture.recurring=[{id:9901,kind:"recurring",cadence:"monthly",name:"QA mensual original",amount:23.45,section:"variable",category:"Gasolina",startDate:today,dayOfMonth:15,active:true,sortOrder:1}];
    const {context,page,hoja,abrir,monto,errores}=await open(width,height,daily,fixture);
    const stored=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    const noOverflow=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);
    try {
      page.on("dialog",d=>d.accept());
      const initial=await stored();
      const repeat=hoja.getByRole("group",{name:/^Repetir/}).getByRole("button",{name:/^QA mensual original/});
      await repeat.click();
      assert.equal(await monto.inputValue(),"23.45",`${label}: importe de la sugerencia`);
      await hoja.getByRole("button",{name:/Añadir detalles/}).click();
      assert.equal(await hoja.getByRole("button",{name:"Solo esta vez",exact:true}).getAttribute("aria-pressed"),"true",`${label}: reutilizar no preselecciona recurrencia`);
      await hoja.locator("form > .s-primary").click();
      await hoja.waitFor({state:"detached"});
      const reused=await stored();
      assert.equal(reused.txns.length,initial.txns.length+1,`${label}: un movimiento de sugerencia`);
      assert.deepEqual(reused.recurring,initial.recurring,`${label}: ninguna regla duplicada`);
      assert.equal(reused.txns.at(-1).amount,23.45);
      assert.equal(reused.txns.at(-1).name,"Gasolina");

      await abrir.click();
      await monto.fill("34.56");
      const category=hoja.getByRole("button",{name:"Suscripciones",exact:true});
      if(!await category.count())await hoja.getByRole("button",{name:/^Todas/}).click();
      await category.click();
      await hoja.getByRole("combobox",{name:"Cuenta",exact:true}).selectOption("new");
      await hoja.getByPlaceholder("Ej. Chase Visa").fill("Banco recurrente QA");
      await hoja.getByPlaceholder("0.00").fill("100.00");
      await hoja.getByRole("button",{name:/Añadir detalles/}).click();
      await hoja.getByRole("button",{name:"Mensual",exact:true}).click();
      assert.ok(await noOverflow(),`${label}: formulario sin desborde`);
      await page.evaluate(k=>{
        const original=Storage.prototype.setItem;window.__qaRecurrenceWrites=[];
        Storage.prototype.setItem=function(name,value){
          if(this===localStorage&&name===k)window.__qaRecurrenceWrites.push(JSON.parse(value));
          return original.call(this,name,value);
        };
      },key);
      await hoja.locator("form > .s-primary").click();
      await hoja.waitFor({state:"detached"});
      const created=await stored();
      assert.equal(created.accounts.length,reused.accounts.length+1);
      assert.equal(created.txns.length,reused.txns.length+1);
      assert.equal(created.recurring.length,reused.recurring.length+1);
      const txn=created.txns.at(-1),rule=created.recurring.find(r=>r.id!==9901),account=created.accounts.find(a=>a.name==="Banco recurrente QA");
      assert.equal(txn.amount,34.56);assert.equal(account.openingBalance,100);
      assert.equal(txn.accountId,account.id);assert.equal(rule.accountId,account.id);
      assert.equal(rule.amount,txn.amount);assert.equal(rule.cadence,"monthly");
      const linked=created.recurringDrafts.filter(d=>d.recurringId===rule.id);
      assert.equal(linked.length,1);assert.equal(linked[0].txnId,txn.id);assert.equal(linked[0].status,"confirmed");
      const writes=await page.evaluate(()=>window.__qaRecurrenceWrites);
      const relevant=writes.filter(m=>m.accounts.some(a=>a.id===account.id)||m.txns.some(t=>t.id===txn.id)||m.recurring.some(r=>r.id===rule.id));
      assert.ok(relevant.length>=1,`${label}: escritura observada`);
      for(const m of relevant){
        assert.ok(m.accounts.some(a=>a.id===account.id)&&m.txns.some(t=>t.id===txn.id&&t.accountId===account.id)&&m.recurring.some(r=>r.id===rule.id&&r.accountId===account.id)&&m.recurringDrafts.some(d=>d.recurringId===rule.id&&d.txnId===txn.id&&d.status==="confirmed"),`${label}: ninguna escritura parcialmente vinculada`);
      }

      await page.goto(`${base}#/plan/mes/${txn.monthId}`);
      const manage=page.locator("details.s-recurring-drafts");await manage.locator("summary").click();
      const row=manage.getByRole("listitem").filter({has:page.getByText("Suscripciones",{exact:true})});
      await row.getByRole("button",{name:"Pausar",exact:true}).click();
      await row.getByRole("button",{name:"Reactivar",exact:true}).waitFor();
      const paused=await stored();assert.equal(paused.recurring.find(r=>r.id===rule.id).active,false);
      assert.deepEqual(paused.txns,created.txns);
      assert.equal(paused.recurringDrafts.filter(d=>d.recurringId===rule.id).length,1,`${label}: no duplica la primera ocurrencia`);
      const following=created.months.filter(m=>m.kind==="plan"&&m.sortOrder>created.months.find(x=>x.id===txn.monthId).sortOrder).sort((a,b)=>a.sortOrder-b.sortOrder)[0];
      assert.ok(following);
      await page.goto(`${base}#/plan/mes/${following.id}`);
      await manage.locator("summary").waitFor();
      if(!await manage.evaluate(n=>n.open))await manage.locator("summary").click();
      // Espera la propuesta de la otra regla, que sigue activa, como señal
      // de que concluyó el procesamiento del mes con la nueva regla pausada.
      await waitForPageState(page,({key,monthId})=>JSON.parse(localStorage.getItem(key)).recurringDrafts.some(d=>d.monthId===monthId&&d.recurringId===9901),{key,monthId:following.id},10000);
      assert.ok(!(await stored()).recurringDrafts.some(d=>d.monthId===following.id&&d.recurringId===rule.id),`${label}: pausada no propone`);
      await row.getByRole("button",{name:"Reactivar",exact:true}).click();
      await row.getByRole("button",{name:"Pausar",exact:true}).waitFor();
      await waitForPageState(page,({key,monthId,ruleId})=>JSON.parse(localStorage.getItem(key)).recurringDrafts.some(d=>d.monthId===monthId&&d.recurringId===ruleId&&d.status==="pending"),{key,monthId:following.id,ruleId:rule.id},10000);
      assert.deepEqual((await stored()).txns,created.txns,`${label}: propuesta no cambia movimientos`);
      assert.ok(await manage.evaluate(n=>n.scrollWidth<=n.clientWidth+1&&[...n.querySelectorAll("button")].every(b=>{const r=b.getBoundingClientRect();return r.width>=44&&r.height>=44;})),`${label}: gestión de reglas contenida y táctil`);
      assert.ok(await noOverflow(),`${label}: Mes sin desborde`);
      await row.getByRole("button",{name:"Eliminar regla",exact:true}).click();
      await row.waitFor({state:"detached"});
      const deleted=await stored();
      assert.deepEqual(deleted.recurring,initial.recurring,`${label}: elimina solo la nueva regla`);
      assert.ok(!deleted.recurringDrafts.some(d=>d.recurringId===rule.id),`${label}: elimina referencias de la regla`);
      assert.deepEqual(deleted.txns,created.txns,`${label}: conserva exactamente ambos movimientos`);
      assert.deepEqual(deleted.accounts,created.accounts,`${label}: conserva cuenta`);
      assert.deepEqual(errores,[]);
      console.log(`ok  ${label}: reutilizar, escritura atómica, pausar, reactivar y eliminar`);
    } finally {await context.close();}
  }
  // Una coincidencia de importe, fecha y cuenta no identifica la obligación.
  // Dos reglas independientes siguen por confirmar; la advertencia exige
  // decidir explícitamente y cancelar jamás registra un gasto nuevo.
  for(const [width,height,daily] of [[320,568,"actual"],[390,844,"v3"],[430,932,"actual"]]){
    const label=`Coincidencia recurrente ${daily} ${width}px`;
    const fixture=structuredClone(model),monthId=fixture.months.find(m=>m.kind==="plan").id,accountId=9901;
    fixture.accounts=[{id:accountId,name:"Banco coincidencia QA",kind:"banco",openingBalance:1000,sortOrder:1}];
    fixture.txns=[{id:9901,creationId:"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",monthId,week:3,section:"variable",name:"Gasolina",date:today,amount:90,sortOrder:1,accountId}];
    fixture.recurring=["11111111111111111111111111111111","22222222222222222222222222222222"].map((creationId,i)=>({
      id:8801+i,creationId,kind:"recurring",cadence:"monthly",name:"Gasolina",category:"Gasolina",amount:90,section:"variable",accountId,startDate:today,dayOfMonth:15,active:true,sortOrder:i+1,
    }));
    fixture.recurringDrafts=[];
    const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
    await context.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
    const page=await context.newPage(),errors=[],dialogs=[];let accept=false;
    page.on("pageerror",error=>errors.push(String(error)));
    page.on("dialog",async d=>{dialogs.push({type:d.type(),message:d.message()});if(accept)await d.accept();else await d.dismiss();});
    await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
    await page.addInitScript(({key,fixture,daily})=>{
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));
      localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));
    },{key,fixture,daily});
    const stored=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    try{
      await page.goto(`${base}#/plan/mes/${monthId}`);
      const panel=page.getByRole("region",{name:"Recurrentes por confirmar"});
      const rows=panel.getByRole("listitem"),warning=/Hay un movimiento parecido ya registrado/;
      const total=page.getByRole("region",{name:"Totales del mes"}).locator(".s-hero-foot");
      await panel.waitFor();
      assert.equal(await rows.count(),2,`${label}: dos propuestas independientes`);
      assert.equal(await panel.getByText(warning).count(),2,`${label}: aviso en las dos propuestas`);
      assert.match(await total.innerText(),/sale \$90(?:\.00)?$/);
      assert.ok(await panel.evaluate(n=>n.scrollWidth<=n.clientWidth+1&&[...n.querySelectorAll("button")].every(b=>{const r=b.getBoundingClientRect();return r.width>=44&&r.height>=44;})),`${label}: avisos contenidos, controles táctiles`);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${label}: sin desborde horizontal`);
      const proposed=await stored();
      assert.equal(proposed.txns.length,1);assert.equal(proposed.txns[0].amount,90);assert.equal(proposed.recurringDrafts.length,2);
      assert.ok(proposed.recurringDrafts.every(d=>d.status==="pending"));
      await panel.screenshot({path:`qa-screenshots/recurrentes-coincidencia-${daily}-${width}.png`});
      const confirm=rows.first().getByRole("button",{name:"Confirmar",exact:true});
      await confirm.click();
      assert.equal(dialogs.length,1);assert.equal(dialogs[0].type,"confirm");assert.match(dialogs[0].message,/movimiento adicional/);
      assert.deepEqual(await stored(),proposed,`${label}: cancelar no guarda nada ni resuelve borradores`);
      assert.equal(await rows.count(),2);assert.match(await total.innerText(),/sale \$90(?:\.00)?$/);

      accept=true;await confirm.click();
      await waitForPageState(page,k=>JSON.parse(localStorage.getItem(k)).txns.length===2,key,10000);
      const confirmed=await stored();
      assert.equal(dialogs.length,2);assert.deepEqual(confirmed.txns[0],proposed.txns[0]);
      assert.equal(confirmed.txns[1].accountId,accountId);assert.equal(confirmed.txns[1].amount,90);assert.ok(confirmed.txns[1].creationId);
      assert.equal(confirmed.recurringDrafts.filter(d=>d.status==="confirmed"&&d.txnId===confirmed.txns[1].id).length,1);
      assert.equal(confirmed.recurringDrafts.filter(d=>d.status==="pending").length,1,`${label}: otra obligación queda pendiente`);
      await rows.nth(1).waitFor({state:"detached"});assert.equal(await rows.count(),1);assert.equal(await panel.getByText(warning).count(),1);
      assert.match(await total.innerText(),/sale \$180(?:\.00)?$/);
      await page.reload();await panel.waitFor();assert.equal(await rows.count(),1);
      assert.equal(await panel.getByText(warning).count(),1);assert.equal((await stored()).txns.length,2);
      assert.deepEqual(errors,[]);console.log(`ok  ${label}: dos pendientes, cancelar no escribe, confirmar solo agrega uno`);
    }finally{await context.close();}
  }

  // Unclassified recurrence has a display label, not an invented category.
  for(const [width,height,daily] of [[320,568,"actual"],[390,844,"v3"],[430,932,"actual"]]){
    const fixture=structuredClone(model),monthId=fixture.months.find(m=>m.kind==="plan").id;
    fixture.recurring=[{id:9901,creationId:"11111111111111111111111111111111",kind:"recurring",cadence:"monthly",name:"Netflix QA",category:null,amount:42.01,section:"variable",notes:"Netflix QA",accountId:null,startDate:today,dayOfMonth:15,active:true,sortOrder:1}];fixture.recurringDrafts=[];fixture.txns=[];
    const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
    await context.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
    const page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
    await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
    await page.addInitScript(({key,fixture,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));},{key,fixture,daily});
    try{
      await page.goto(base+"#/plan/mes/"+monthId);
      const panel=page.getByRole("region",{name:"Recurrentes por confirmar"});await panel.waitFor();
      assert.match(await panel.innerText(),/Netflix QA[\s\S]*Sin categoría/);
      await panel.getByRole("button",{name:"Confirmar",exact:true}).click();await panel.waitFor({state:"detached"});
      const persisted=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
      assert.equal(persisted.txns.length,1);assert.equal(persisted.txns[0].name,null);assert.equal(persisted.txns[0].notes,"Netflix QA");assert.equal(persisted.txns[0].amount,42.01);
      await page.goto(base+"#/plan/pendientes");
      await page.locator(".s-pendientes").getByText("Netflix QA",{exact:true}).waitFor();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);
      console.log("PASS uncategorized recurring visible in Pendientes",daily,width);
    }finally{await context.close();}
  }
  // Borrar la cuenta y la categoría elegidas con un borrador pendiente: el
  // borrador vuelve sin ellas y se puede guardar (antes: «Cuenta no válida»).
  {
    const conCuenta = structuredClone(model);
    conCuenta.accounts.push({ id: 991, name: "Cuenta QA", kind: "banco", openingBalance: 100, sortOrder: 1 });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.on("dialog", (dialog) => dialog.accept());
    await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
    await page.addInitScript(({ key, model }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
      localStorage.setItem("panel-financiero-vidrio", "on");
    }, { key, model: conCuenta });
    await page.goto(`${base}#/hoy`);
    const hoja = page.getByRole("dialog", { name: "Gasto rápido" });
    const abrir = page.getByRole("button", { name: "Gasto rápido", exact: true });
    await abrir.click();
    await hoja.locator("#s-quick-amount").fill("45");
    await hoja.getByRole("button", { name: "Gasolina", exact: true }).click();
    await hoja.locator("select").first().selectOption("991");
    assert.notEqual(await hoja.locator(".s-primary").evaluate((n) => getComputedStyle(n, "::after").backgroundColor), "rgb(255, 255, 255)", "sin franja blanca bajo Guardar con el vidrio encendido");
    await page.screenshot({ path: "qa-screenshots/66-gasto-rapido-vidrio.png" });
    await page.keyboard.press("Escape");
    await page.goto(`${base}#/patrimonio/cuentas`);
    await page.getByRole("button", { name: "Quitar Cuenta QA" }).click();
    await page.goto(`${base}#/herramientas/categorias`);
    await page.getByRole("button", { name: /^(Quitar|Borrar|Eliminar).*Gasolina/ }).first().click();
    await page.goto(`${base}#/hoy`);
    await abrir.click();
    await hoja.getByText("Seguimos donde lo dejaste.").waitFor();
    await hoja.getByRole("button", { name: "Guardar gasto · $45", exact: true }).click();
    await hoja.waitFor({ state: "detached" });
    assert.deepEqual(await ultimo(page), { amount: 45, name: null }, "se guarda sin la categoría ni la cuenta borradas");
    await context.close();
    console.log("ok  borrador con cuenta y categoría borradas");
  }
  // La hoja abierta un rato: el gasto se guarda con la hora en que tocas
  // Guardar, y pasada la medianoche con el día nuevo. Lo elegido a mano, no.
  {
    const manana = `${today.slice(0, 8)}16`;
    const cuando = (page) => page.evaluate((k) => {
      const { date, time } = JSON.parse(localStorage.getItem(k)).txns.at(-1);
      return { date, time };
    }, key);
    const guardar = async (hoja) => {
      await hoja.locator(".s-primary").click();
      await hoja.waitFor({ state: "detached" });
    };
    const { context, page, abrir, hoja, monto, errores } = await open(390, 844, "actual");
    const fecha = hoja.locator(".s-capture-datetime input[type=date]");
    const hora = hoja.locator(".s-capture-datetime input[type=time]");

    await monto.fill("21");
    await page.clock.setFixedTime(new Date(`${today}T12:40:00`));
    await guardar(hoja);
    assert.deepEqual(await cuando(page), { date: today, time: "12:40:00" }, "40 minutos después: la hora de guardar");

    await abrir.click();
    await monto.fill("22");
    await hora.fill("09:15:00");
    await page.clock.setFixedTime(new Date(`${today}T13:00:00`));
    await guardar(hoja);
    assert.deepEqual(await cuando(page), { date: today, time: "09:15:00" }, "la hora elegida a mano se respeta");

    await page.clock.setFixedTime(new Date(`${today}T23:58:00`));
    await abrir.click();
    await monto.fill("23");
    await page.clock.setFixedTime(new Date(`${manana}T00:02:00`));
    await guardar(hoja);
    assert.deepEqual(await cuando(page), { date: manana, time: "00:02:00" }, "después de medianoche: el día nuevo");

    await page.clock.setFixedTime(new Date(`${manana}T10:00:00`));
    await abrir.click();
    await monto.fill("24");
    await page.clock.setFixedTime(new Date(`${manana}T10:30:00`));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await waitForPageState(page, () => document.querySelector(".s-capture-datetime input[type=time]").value.startsWith("10:30"));
    assert.equal(await fecha.inputValue(), manana, "lo que se ve es lo que se va a guardar");
    assert.deepEqual(errores, []);
    await context.close();
    console.log("ok  fecha y hora al guardar");
  }
  // «+ Anotar» y «Anotar un gasto» de Hoy abren esta misma hoja (no la pestaña
  // Anotar), y la emoción está a la vista solo en Salida y Realizado.
  for (const daily of ["actual", "v3"]) for (const [width, height] of [[320, 568], [375, 600], [390, 664], [393, 740], [390, 844]]) {
    const label = `Hoy → hoja ${daily} ${width}x${height}`;
    const { context, page, hoja, monto, errores } = await open(width, height, daily);
    await page.keyboard.press("Escape");
    await hoja.waitFor({ state: "detached" });
    // Sin movimientos de hoy sale la acción del estado vacío; con ellos, «+ Anotar».
    await page.evaluate((k) => {
      const m = JSON.parse(localStorage.getItem(k));
      m.txns = [];
      localStorage.setItem(k, JSON.stringify(m));
    }, key);
    await page.reload();
    for (const [name, valor] of [["Anotar un gasto", "31"], ["+ Anotar", "32"]]) {
      const accion = page.getByRole("button", { name, exact: true });
      await accion.waitFor();
      const caja = await accion.boundingBox();
      assert.ok(caja.height >= 44 && caja.width >= 44, `${label}: ${name} mide 44 px o más`);
      await accion.tap();
      await hoja.waitFor();
      assert.equal(new URL(page.url()).hash, "#/hoy", `${label}: ${name} no cambia de pantalla`);

      const animo = hoja.getByRole("group", { name: /¿Cómo te sentías\?/ });
      assert.equal(await hoja.getByRole("button", { name: /Añadir detalles/ }).getAttribute("aria-expanded"), "false", `${label}: detalles cerrados`);
      assert.equal(await animo.getByRole("button").count(), 5, `${label}: las 5 emociones a la vista`);
      assert.ok(await animo.getByRole("button").evaluateAll((all) => all.every((n) => n.getBoundingClientRect().height >= 44)), `${label}: emociones táctiles`);
      const estado = hoja.getByRole("group", { name: "Estado del movimiento" });
      const direccion = hoja.getByRole("group", { name: "Dirección del movimiento" });
      for (const otra of ["Entrada", "Deuda", "Ahorro"]) {
        await direccion.getByRole("button", { name: otra, exact: true }).click();
        assert.equal(await animo.count(), 0, `${label}: ${otra} no pregunta la emoción`);
      }
      await direccion.getByRole("button", { name: "Salida", exact: true }).click();
      await estado.getByRole("button", { name: "Previsto", exact: true }).click();
      assert.equal(await animo.count(), 0, `${label}: Previsto no pregunta la emoción`);
      await estado.getByRole("button", { name: "Realizado", exact: true }).click();

      await monto.fill(valor);
      await animo.getByRole("button", { name: "Estresado", exact: true }).click();
      await hoja.evaluate((n) => { n.scrollTop = 0; });
      assert.ok(await hoja.locator(".s-primary").evaluate((n) => {
        const r = n.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= innerHeight + 1 && n.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      }), `${label}: Guardar visible sin deslizar`);
      // El 320x568 (iPhone SE de 2016) es la única medida donde hay que deslizar.
      if (height >= 600) assert.ok(await animo.getByRole("button").last().evaluate((n) => {
        const guardar = n.closest("form").querySelector(".s-primary").getBoundingClientRect();
        return n.getBoundingClientRect().bottom <= guardar.top;
      }), `${label}: la emoción no queda detrás de Guardar`);
      if (name === "+ Anotar") await page.screenshot({ path: `qa-screenshots/67-emocion-${daily}-${width}x${height}.png` });
      await hoja.locator(".s-primary").click();
      await hoja.waitFor({ state: "detached" });
      assert.equal(new URL(page.url()).hash, "#/hoy", `${label}: al guardar sigue en Hoy`);
      await page.getByText(`Guardado: $${valor}`).first().waitFor();
      assert.deepEqual(await page.evaluate((k) => {
        const { amount, mood } = JSON.parse(localStorage.getItem(k)).txns.at(-1);
        return { amount, mood };
      }, key), { amount: Number(valor), mood: "estresado" }, `${label}: guarda monto y emoción`);
      await page.locator(".s-widget-movimientos").getByText(`$${valor}`).first().waitFor();
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: no se sale`);
    assert.deepEqual(errores, [], `${label}: sin errores`);
    await context.close();
    console.log(`ok  ${label}`);
  }
  // A rounded/textual opening balance does not become available cash just
  // because the existing aggregate has already converted it to a number.
  for(const width of [320,390,430]) for(const daily of ["actual","v3"]){
    const fixture=structuredClone(model);
    fixture.accounts=[
      {id:1,name:"Saldo legado QA",kind:"banco",openingBalance:"100.01",sortOrder:1},
      {id:2,name:"Saldo exacto QA",kind:"banco",openingBalance:100.01,sortOrder:2},
      {id:3,name:"Saldo subcentavo QA",kind:"efectivo",openingBalance:100.005,sortOrder:3}
    ];
    const live=fixture.months.find(m=>m.kind==="plan" && m.year===month.year && m.month===month.month);
    fixture.budgetLines=[{id:1,group:"variable",name:"Comida QA",monthlyAmount:3100,sortOrder:1}];
    fixture.txns=[{id:1,monthId:live.id,week:3,date:today,section:"variable",name:"Comida QA",amount:0,accountId:2,sortOrder:1}];
    const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block"});
    const origin=new URL(url).origin;
    await context.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
    const page=await context.newPage();
    await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
    await page.addInitScript(({fixture,key,daily})=>{
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));
      localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));
    },{fixture,key,daily});
    await page.goto(url);await page.locator(".s-bottom-add").click();
    const sheet=page.getByRole("dialog",{name:"Gasto rápido"});await sheet.waitFor();
    const before=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    const amount=sheet.locator("#s-quick-amount"),account=sheet.getByRole("combobox",{name:"Cuenta",exact:true});
    const warn=sheet.locator("[data-gasto-cash-warning]");
    await amount.fill("1");await account.selectOption("1");
    await warn.waitFor();assert.equal(await warn.innerText(),"Saldo legado QA: saldo sin confirmar");
    await account.selectOption("3");await warn.waitFor();assert.equal(await warn.innerText(),"Saldo subcentavo QA: saldo sin confirmar");
    await account.selectOption("2");await warn.waitFor({state:"hidden"});
    await amount.fill("100.02");await warn.waitFor();assert.match(await warn.innerText(),/Saldo exacto QA: faltarían \$0\.01/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    const after=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    assert.deepEqual(after.accounts,before.accounts);assert.deepEqual(after.txns,before.txns);
    await context.close();console.log("PASS selected cash account exact opening evidence",width,daily);
  }
  // Doble toque en «Guardar gasto»: una sola fila y la hoja se queda cerrada
  // (el segundo toque caía en el + de abajo y abría otra hoja vacía).
  for (const daily of ["actual", "v3"]) for (const [width, height] of [[320, 900], [390, 844], [1280, 900]]) {
    const label = `${daily} ${width}px doble toque`;
    const { context, page, hoja, monto, errores } = await open(width, height, daily, model, "reduce", width < 700);
    const antes = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).txns.length, key);
    await monto.fill("7");
    await hoja.locator("form > .s-primary").dblclick();
    await hoja.waitFor({ state: "detached" });
    await page.waitForTimeout(250);
    assert.equal(await page.getByRole("dialog", { name: "Gasto rápido" }).count(), 0, `${label}: el segundo toque no abre otra hoja`);
    assert.equal(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).txns.length, key), antes + 1, `${label}: una sola fila`);
    // Pasado el gesto, el + vuelve a abrir la hoja.
    await page.waitForTimeout(450);
    await page.locator(width < 700 ? ".s-bottom-add" : ".s-quick-btn").click();
    await page.getByRole("dialog", { name: "Gasto rápido" }).waitFor();
    if (width < 700) {
      // A locator.tap() después de detach todavía espera frames y actionability:
      // bajo contención el clic llegaba >400 ms después de cerrar, fuera de
      // la guarda. Controlamos el reloj del motor, NO los eventos táctiles.
      await monto.fill("8");
      const saveBox = await hoja.locator("form > .s-primary").boundingBox();
      const addBox = await page.locator(".s-bottom-add").boundingBox();
      assert.ok(saveBox && addBox, `${label}: ambos controles tienen coordenadas reales`);
      await page.evaluate(({ key, expected }) => {
        const evidence = { persisted: null, clicks: [] };
        window.__quickTapEvidence = evidence;
        const setItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, value) {
          const result = setItem.call(this, k, value);
          if (k === key && JSON.parse(value).txns.length === expected) evidence.persisted = performance.now();
          return result;
        };
        document.addEventListener("click", (event) => {
          if (event.target.closest?.(".s-bottom-add"))
            evidence.clicks.push({ at: performance.now(), trusted: event.isTrusted, detail: event.detail, kind: event.pointerType });
        }, true);
      }, { key, expected: antes + 2 });
      // La pausa se fija en el futuro del reloj de la app; el guardado real y
      // su retirada de la vista transcurren sin avanzar ese reloj.
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 5000));
      const savedTick = await page.evaluate(() => performance.now());
      await page.touchscreen.tap(saveBox.x + saveBox.width / 2, saveBox.y + saveBox.height / 2);
      await waitForPageState(page, () => !document.querySelector(".s-sheet-quick"));
      assert.equal(await page.evaluate(() => window.__quickTapEvidence.persisted), savedTick, `${label}: guardado real durante la pausa`);
      // Separar los eventos en tiempo de pared evita detail=2 (que enmascara
      // la rama de 400 ms); para la app el toque sigue llegando a los 399 ms.
      await page.waitForTimeout(700);
      await page.clock.runFor(399);
      await page.touchscreen.tap(addBox.x + addBox.width / 2, addBox.y + addBox.height / 2);
      const evidence = await page.evaluate(() => window.__quickTapEvidence);
      assert.deepEqual(evidence.clicks, [{ at: savedTick + 399, trusted: true, detail: 1, kind: "touch" }], `${label}: toque real, simple, justo dentro de la guarda`);
      await page.clock.runFor(250);
      await page.waitForTimeout(250);
      assert.equal(await page.getByRole("dialog", { name: "Gasto rápido" }).count(), 0, `${label}: el toque pegado al guardado no abre otra hoja`);
      assert.equal(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).txns.length, key), antes + 2, `${label}: dos filas en total`);
      await page.clock.resume();
      await page.waitForTimeout(450);
      await page.locator(".s-bottom-add").tap();
      await page.getByRole("dialog", { name: "Gasto rápido" }).waitFor();
      const intentional = await page.evaluate(() => window.__quickTapEvidence.clicks.at(-1));
      assert.ok(intentional.trusted && intentional.kind === "touch" && intentional.at - savedTick >= 400, `${label}: toque posterior fuera de la guarda`);
      console.log("PASS ventana táctil real (reloj controlado)", label, "399ms /", intentional.at - savedTick, "ms");
    }
    assert.deepEqual(errores, [], `${label}: sin errores`);
    await context.close();
    console.log("PASS doble toque en Guardar", label);
  }
  console.log("\nPASS hoja de Gasto rápido");
} finally {
  await browser.close();
}
