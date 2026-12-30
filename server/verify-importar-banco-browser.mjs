/**
 * Presupuesto › Varios gastos › Importar del banco, en iPhone y en los dos
 * diseños: archivo → revisión → un guardado → un Deshacer. Datos inventados.
 */
import "./browserFailureAnnotation.mjs";
import { waitForHouseholdOpen } from "./browserWait.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { leerCsv,reconocer,ordenFechas,leerFilas } from "../src/banco/csv.js";

mkdirSync("qa-screenshots", { recursive: true });
const today = new Date("2026-12-24T12:00:00");
const raw = initialData(today);
raw.settings.householdName = "QA banco";
const model = seedToModel(raw);
model.accounts = [
  { id: 1, name: "Cheques QA", kind: "banco", openingBalance: 100, sortOrder: 1 },
  { id: 2, name: "Ahorros QA", kind: "banco", openingBalance: 0, sortOrder: 2 },
  { id: 3, name: "Tarjeta QA", kind: "tarjeta", openingBalance: 0, sortOrder: 3 },
];
const dic = model.months.find((m) => m.year === 2026 && m.month === 12).id;
const gasto = (id, day, amount, notes) => ({ id, monthId: dic, week: 3, section: "variable", name: null, notes, amount, date: `2026-12-${day}`, paid: null, sortOrder: id, accountId: null, transferGroupId: null, transferLeg: null, time: null, mood: null, method: null });
model.txns = [gasto(1, 18, 42.1, "Súper con Ana"), gasto(2, 19, 5, "Café"), gasto(3, 19, 5, "Pan")];
const categoria = model.categories.find((c) => c.group === "variable").name;
const CSV = `Date,Description,Amount
12/20/2026,SUPERMERCADO NORTE DE LA CIUDAD CON UN NOMBRE LARGUISIMO 0123456,-42.10
12/20/2026,CAFE UNO,-5.00
12/16/2026,GASOLINERA 77,-30.00
12/09/2026,GASOLINERA 81,-31.50
12/15/2026,NOMINA ACME,"1,500.00"
12/14/2026,TRANSFER TO SAVINGS,-200.00
11/28/2026,SUPER NORTE,-60.00
12/31/2026,FUTURO,-1.00
12/12/2026,ROTA,pendiente
12/01/2026,SALDO INICIAL,
`;
const archivo = (texto, name = "movimientos.csv") => ({ name, mimeType: "text/csv", buffer: Buffer.from(texto) });
const key = "panel-financiero-model-v1";
const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:4173";
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
try {
  for (const daily of process.env.QA_BANK_SETTLEMENT_ONLY === "1" ? [] : ["actual", "v3"]) {
    const cx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, serviceWorkers: "block" });
    const fuera = [];
    await cx.route("**/*", (r) => {
      if (r.request().method() !== "GET") fuera.push(r.request().url());
      return r.request().url().startsWith(BASE_URL + "/") ? r.continue() : r.abort();
    });
    const p = await cx.newPage();
    p.setDefaultTimeout(10000);
    await p.clock.setFixedTime(today);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.addInitScript(({ model, key, daily }) => {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, JSON.stringify(model));
      localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily, full: "actual" }));
    }, { model, key, daily });
    const guardado = () => p.evaluate((k) => localStorage.getItem(k), key);
    await p.goto(BASE_URL + "/panel-financiero/#/plan");
    await waitForHouseholdOpen(p, key);
    // Switching between two local capture modes must not unmount an unsaved
    // manual draft before asking. Each field can be the only changed field.
    const entrada = p.getByRole("button", { name: "Importar del banco" });
    const beforeDrafts = await guardado();
    const draftFields = [
      [p.getByLabel("Concepto, fila 1"), "Pendiente manual QA"],
      [p.getByLabel("Monto, fila 1"), "12.50"],
      [p.getByLabel("Categoría, fila 1"), `variable:${categoria}`, true],
      [p.getByLabel("Fecha, fila 1"), "2026-12-23"],
    ];
    for (const [field, value, select] of draftFields) {
      const initial = await field.inputValue();
      if (select) await field.selectOption(value); else await field.fill(value);
      let asked = false;
      const reject = async (dialog) => { asked = true; await dialog.dismiss(); };
      p.once("dialog", reject);
      await entrada.click();
      p.off("dialog", reject);
      assert.equal(asked, true, "se confirma antes de abandonar el borrador: " + value);
      assert.equal(await field.inputValue(), value, "cancelar conserva el borrador");
      assert.equal(await guardado(), beforeDrafts, "cancelar no guarda nada");
      if (select) await field.selectOption(initial); else await field.fill(initial);
    }
    await p.getByLabel("Concepto, fila 1").fill("Descartar a propósito");
    let discarded = false;
    p.once("dialog", async (dialog) => { discarded = true; await dialog.accept(); });
    await entrada.click();
    assert.equal(discarded, true, "se confirma descartar");
    await p.getByRole("button", {name: "← Varios gastos"}).click();
    assert.equal(await p.getByLabel("Concepto, fila 1").inputValue(), "", "descartar limpia el borrador, y volver funciona");
    assert.equal(await guardado(), beforeDrafts, "ninguna escritura al alternar");
    await entrada.click();
    const cuenta = p.getByRole("combobox", { name: "Cuenta", exact: true });
    await cuenta.waitFor();
    assert.deepEqual(await cuenta.locator("option").allInnerTexts(), ["Elige la cuenta…", "Cheques QA", "Ahorros QA"], "sin tarjetas");
    const input = p.getByLabel("Archivo CSV");

    await input.setInputFiles(archivo("PK\u0003\u0004", "hoja.xlsx"));
    await p.getByText("Eso es un Excel. Descárgalo del banco como CSV.").waitFor();
    await input.setInputFiles(archivo("Date,Description,Amount\n12/01/2026,A,-1.00\n12/02/2026,B,-2.00\n"));
    await p.getByText("Elige la cuenta de este archivo.").waitFor({ state: "hidden" }).catch(() => {});
    await p.getByText("No queda claro si la fecha es mes/día o día/mes. Elige cuál es.").waitFor();

    const antes = await guardado();
    await cuenta.selectOption({ label: "Cheques QA" });
    await input.setInputFiles(archivo(CSV));
    const nuevos = p.getByRole("region", { name: "Nuevos" });
    await nuevos.waitFor();
    assert.equal(await input.evaluate((el) => el.files[0]?.name), "movimientos.csv", "se ve qué archivo está abierto");
    const revisar = p.getByRole("region", { name: "Por revisar" });
    assert.equal(await revisar.locator("li").count(), 2);
    const supermercado = revisar.getByRole("combobox", { name: /SUPERMERCADO NORTE/ });
    assert.equal(await supermercado.inputValue(), "", "un único candidato exige una elección");
    assert.match(await revisar.innerText(), /Registro existente:.*Súper con Ana · 18 dic/);
    const cafe = revisar.getByRole("combobox", { name: /CAFE UNO/ });
    assert.equal(await cafe.inputValue(), "");
    assert.match(await p.getByRole("region", { name: "No se importan" }).innerText(), /con fecha futura[\s\S]*1 fila sin monto[\s\S]*Línea 10\s*no entiendo el monto/);

    // Una elección vale para el mismo comercio.
    const gas = nuevos.getByRole("combobox", { name: /GASOLINERA/ });
    await gas.first().selectOption({ label: categoria });
    assert.equal(await gas.nth(1).locator("option:checked").innerText(), categoria);
    await nuevos.getByRole("combobox", { name: /TRANSFER/ }).selectOption({ label: "Pasó a Ahorros QA" });

    const guardar = p.getByRole("button", { name: /^Guardar \d/ });
    assert.ok(await guardar.isDisabled());
    await p.getByText("Faltan decidir 2 movimientos en «Por revisar».").waitFor();
    assert.equal(await guardado(), antes, "revisar no guarda nada");
    await supermercado.selectOption({ label: "Sin categoría · Súper con Ana · 18 dic" });
    await p.getByText("Falta decidir 1 movimiento en «Por revisar».").waitFor();
    assert.ok(await guardar.isDisabled());
    await cafe.selectOption({ label: "Sin categoría · Café · 19 dic" });
    assert.ok(await guardar.isEnabled());

    const saldo = p.getByRole("region", { name: "Saldo de Cheques QA" });
    // 100 + 1500 − 42.10 − 5 − 30 − 31.50 − 200 − 60
    assert.match(await saldo.innerText(), /\$100[\s\S]*\$1,231\.40/);
    assert.match(await saldo.innerText(), /crea el mes que falta: noviembre de 2026/);
    await saldo.getByLabel(/según el banco/).fill("1,000.00");
    await saldo.getByText(/\$231\.40 de diferencia/).waitFor();
    await saldo.getByLabel("Ajustar el saldo inicial para que cuadre").check();
    // Switching source after explicit review must not silently lose approvals.
    let prompted=false;
    const decline=async dialog=>{prompted=true;await dialog.dismiss();};
    p.on("dialog",decline);
    await cuenta.selectOption({label:"Ahorros QA"});
    assert.equal(prompted,true,"cambiar cuenta con revisión requiere confirmación");
    assert.equal(await cuenta.locator("option:checked").innerText(),"Cheques QA");
    assert.ok(await saldo.getByLabel("Ajustar el saldo inicial para que cuadre").isChecked());
    prompted=false;
    await input.setInputFiles(archivo("Date,Description,Amount\n12/24/2026,VACACIONES QA,-0.01\n","otro-valido.csv"));
    await p.getByText("Revisando: movimientos.csv",{exact:true}).waitFor();
    for(let i=0;i<30&&!prompted;i++)await p.waitForTimeout(50);
    p.off("dialog",decline);
    assert.equal(prompted,true,"cambiar CSV válido con revisión requiere confirmación");
    assert.equal(await revisar.locator("li").count(),2);
    assert.ok(await saldo.getByLabel("Ajustar el saldo inicial para que cuadre").isChecked());
    assert.equal(await guardado(),antes);
    // A damaged replacement must not discard the previously reviewed file,
    // link decisions or the balance adjustment the user explicitly approved.
    // Hold the read completion to verify the old review is still visible,
    // but cannot save under the misleading name of the replacement.
    await p.evaluate(()=>{
      const original=File.prototype.arrayBuffer;
      File.prototype.arrayBuffer=function(){
        if(this.name!=="archivo-danado.xlsx")return original.call(this);
        return new Promise(resolve=>{window.__releaseImportRead=()=>resolve(original.call(this));});
      };
    });
    for(const invalid of [archivo("PK\u0003\u0004","archivo-danado.xlsx"),archivo("Date,Description,Amount\n","vacio.csv"),archivo('Date,Description,Amount\n12/23/2026,"BANCO QA" basura,-7.25\n',"comillas-danadas.csv")]){
      await input.setInputFiles(invalid);
      if(invalid.name==="archivo-danado.xlsx"){
        await p.getByText("Leyendo el archivo…",{exact:true}).waitFor();
        assert.ok(await guardar.isDisabled(),"no guardar mientras se lee el sustituto");
        assert.equal(await revisar.locator("li").count(),2);
        assert.equal(await guardado(),antes);
        await p.evaluate(()=>window.__releaseImportRead());
      }
      const error=p.getByText(/Eso es un Excel|El archivo no trae movimientos|texto después de cerrar las comillas/).first();await error.waitFor();
      assert.equal(await revisar.locator("li").count(),2,"un archivo ilegible conserva las filas revisadas");
      assert.ok(await supermercado.inputValue());
      assert.equal(await gas.nth(1).locator("option:checked").innerText(),categoria);
      assert.equal(await saldo.getByLabel(/según el banco/).inputValue(),"1,000.00");
      assert.ok(await saldo.getByLabel("Ajustar el saldo inicial para que cuadre").isChecked());
      assert.equal(await guardado(),antes,"rechazar archivo no escribe");
      await p.getByText("Revisando: movimientos.csv",{exact:true}).waitFor();
      assert.ok(await guardar.isEnabled());
      if(invalid.name==="comillas-danadas.csv"&&daily==="v3"&&process.env.EVIDENCE_DIR){await error.scrollIntoViewIfNeeded();await p.screenshot({path:process.env.EVIDENCE_DIR+"/csv-estructura-rechazada.png"});}
    }
    console.log("PASS reemplazo CSV ilegible o comillas dañadas conserva revisión, monto y aprobación",daily);

    for (const ancho of [320, 390]) {
      await p.setViewportSize({ width: ancho, height: 844 });
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `sin desborde a ${ancho}px`);
      const bajos = await p.locator(".s-banco :is(select, input:not([type=checkbox]), button, summary, .s-check)").evaluateAll((els) => els.filter((el) => { const r = el.getBoundingClientRect(); return r.width && r.height < 44; }).map((el) => el.outerHTML.slice(0, 80)));
      assert.deepEqual(bajos, [], `se toca con el dedo a ${ancho}px`);
      const montados = await p.locator(".s-banco-fila").evaluateAll((els) => els.filter((li) => { const [, a, b] = [...li.children].map((n) => n.getBoundingClientRect()); return a.right > b.left + 1 || a.width < 60; }).length);
      assert.equal(montados, 0, `texto y monto no se enciman a ${ancho}px`);
    }
    await p.screenshot({ path: `qa-screenshots/importar-banco-${daily}.png`, fullPage: true });

    await guardar.click();
    await p.getByText("Listo: 4 movimientos nuevos, 2 que ya tenías, 1 transferencia.").waitFor();
    const luego = JSON.parse(await guardado());
    assert.equal(luego.txns.length, 3 + 4 + 2);
    assert.equal(luego.accounts[0].openingBalance, -131.4);
    await p.getByText("Se guardó la importación del banco.").waitFor();

    // El mismo archivo otra vez: nada que guardar.
    await input.setInputFiles(archivo(CSV));
    await p.getByRole("region", { name: "No se importan" }).getByText("ya importado").waitFor();
    assert.match(await p.getByRole("region", { name: "No se importan" }).innerText(),/huella de fecha, monto y descripción/);
    assert.equal(await guardar.count(), 0);

    await p.getByRole("button", { name: "Deshacer", exact: true }).click();
    await p.getByText("Quitaste la importación del banco.").waitFor();
    assert.deepEqual(JSON.parse(await guardado()).txns, JSON.parse(antes).txns);
    assert.deepEqual(JSON.parse(await guardado()).accounts, JSON.parse(antes).accounts);

    // A save and a same-turn click on Importar must not unmount the form
    // while its async write is in flight, even before disabled is painted.
    p.once("dialog", dialog => dialog.accept());
    await p.getByRole("button", {name: "← Varios gastos"}).click();
    await p.getByLabel("Monto, fila 1").fill("12.50");
    await p.evaluate(() => {
      document.querySelector("form[aria-labelledby=s-batch-title]").requestSubmit();
      [...document.querySelectorAll("button")].find(b => b.textContent === "Importar del banco").click();
    });
    await p.getByText(/Guardaste 1 gasto por/).waitFor();
    assert.equal(await entrada.isVisible(), true, "no abandona el formulario mientras guarda");
    assert.equal(JSON.parse(await guardado()).txns.length, JSON.parse(antes).txns.length + 1, "un solo guardado");
    await entrada.click();
    await p.getByRole("combobox", {name: "Cuenta", exact: true}).waitFor();
    assert.deepEqual(fuera, [], "nada sale del aparato");
    assert.deepEqual(errors, []);
    await cx.close();
  }

  // Targeted micro-purchase flow: same amount, day and account, different store.
  // No decision is preselected, and an unrelated legitimate manual link remains possible.
  for (const [width,daily] of process.env.QA_BANK_SETTLEMENT_ONLY === "1" ? [] : [[320,"v3"],[390,"actual"]]) {
    const micro=seedToModel(initialData(today)),mes=micro.months.find(m=>m.year===2026&&m.month===12);
    micro.accounts=[{id:1,name:"Cuenta QA",kind:"banco",openingBalance:100,sortOrder:1}];
    micro.txns=[{id:1,monthId:mes.id,week:3,section:"variable",name:"Alimentos",notes:"Cafetería QA",amount:2.5,date:"2026-12-23",accountId:1,transferGroupId:null,transferLeg:null,sortOrder:1,time:null,mood:null,method:null,paid:1}];
    const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
    await cx.route("**/*",r=>r.request().url().startsWith(BASE_URL+"/")?r.continue():r.abort());
    const p=await cx.newPage();await p.clock.setFixedTime(today);
    await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{model:micro,key,daily});
    const read=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    await p.goto(BASE_URL+"/panel-financiero/#/plan");await p.getByRole("button",{name:"Importar del banco"}).click();
    const before=await read(),cuenta=p.getByRole("combobox",{name:"Cuenta",exact:true});
    await cuenta.selectOption("1");
    const csv="Date,Description,Amount\n12/23/2026,PARKING QA,-2.50\n12/23/2026,CAFETERIA QA,-2.50\n";
    const input=p.getByLabel("Archivo CSV");
    const review=p.getByRole("region",{name:"Por revisar"});
    // Old saved column preferences lack the newly detected ID column.
    await p.evaluate(() => localStorage.setItem("panel-financiero-banco-columnas-v1", JSON.stringify({"transaction number|date|description|amount":{columnas:{fecha:1,texto:2,monto:3},orden:"md"}})));
    const colision="Transaction Number,Date,Description,Amount\nQA_PRIVATE_123,12/23/2026,MICRO QA,-0.01\nQA_PRIVATE_123,12/23/2026,MICRO QA,-0.02\nQA_PRIVATE_456,12/23/2026,MICRO QA,-0.01\n";
    await input.setInputFiles(archivo(colision));
    const bloqueado=p.getByRole("region",{name:"No se importan"});
    await bloqueado.waitFor();
    assert.equal(await bloqueado.getByText(/identificador repetido/).count(),2);
    assert.equal(await p.getByRole("button",{name:/^Guardar \d/}).count(),0,"no guardar parcialmente el extracto ambiguo");
    assert.doesNotMatch(await p.locator("body").innerText(), /QA_PRIVATE_123|QA_PRIVATE_456/);
    assert.deepEqual(await read(),before);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    // Re-export with distinct IDs is accepted; no raw IDs are shown.
    await input.setInputFiles(archivo(colision.replace("QA_PRIVATE_123,12/23/2026,MICRO QA,-0.02","QA_PRIVATE_789,12/23/2026,MICRO QA,-0.02")));
    const correctos=p.getByRole("region",{name:"Nuevos"});await correctos.waitFor();
    assert.equal(await correctos.locator("li").count(),3);
    assert.deepEqual(await read(),before);
    // Forty-five repeated micro-purchases remain independent by CSV line and
    // a conflict selected on a different page is counted without a write.
    const repeated="Date,Description,Amount\n"+Array.from({length:45},()=>"12/23/2026,MICRO QA,-2.50").join("\n")+"\n";
    await input.setInputFiles(archivo(repeated));await review.waitFor();
    assert.equal(await review.locator("li").count(),40);
    await review.getByRole("combobox",{name:/MICRO QA.*línea 2$/}).selectOption("enlazar:1");
    await review.getByRole("button",{name:"Ver 5 más de 5"}).click();
    await review.getByRole("combobox",{name:/MICRO QA.*línea 46$/}).selectOption("enlazar:1");
    assert.equal(await review.locator('select[aria-invalid="true"]').count(),2);
    assert.match(await review.innerText(),/0 de 45 resueltos · 45 por resolver/);
    await review.getByRole("combobox",{name:/MICRO QA.*línea 46$/}).selectOption("");
    await review.getByRole("button",{name:"Solo pendientes"}).click();
    assert.match(await review.innerText(),/1 de 45 resueltos · 44 por resolver/);
    assert.equal(await review.getByRole("combobox",{name:/MICRO QA.*línea 2$/}).count(),0);
    assert.deepEqual(await read(),before);
    if(width===390)await p.screenshot({path:"qa-screenshots/banco-pendientes-390.png",fullPage:false});
    p.once("dialog",dialog=>dialog.accept());
    await input.setInputFiles(archivo(csv));await review.waitFor();
    const parking=review.getByRole("combobox",{name:/PARKING QA/}),coffee=review.getByRole("combobox",{name:/CAFETERIA QA/});
    assert.equal(await parking.inputValue(),"");assert.equal(await coffee.inputValue(),"");
    assert.match(await review.innerText(),/PARKING QA[\s\S]*Registro existente: Alimentos · Cafetería QA/);
    const saldo=p.getByRole("region",{name:"Saldo de Cuenta QA"}),save=p.getByRole("button",{name:/^Guardar \d/});
    assert.match(await saldo.innerText(),/Después de importar[\s\S]*Por confirmar/);
    assert.ok(await save.isDisabled());assert.deepEqual(await read(),before);
    if(width===390)await p.screenshot({path:"qa-screenshots/banco-micro-390-sin-decidir.png",fullPage:true});
    await parking.selectOption("enlazar:1");
    await coffee.selectOption("enlazar:1");
    assert.ok(await save.isDisabled(),"un registro no puede vincular dos filas");
    assert.match(await saldo.innerText(),/Por confirmar/);
    assert.equal(await review.locator('select[aria-invalid="true"]').count(),2);
    assert.match(await review.innerText(),/0 de 2 resueltos · 2 por resolver/);
    assert.deepEqual(await read(),before);
    if(width===390)await p.screenshot({path:"qa-screenshots/banco-conflicto-390.png",fullPage:true});
    await coffee.selectOption("");
    await review.getByRole("button",{name:"Solo pendientes"}).click();
    assert.equal(await review.locator("li").count(),1);
    assert.match(await review.innerText(),/1 de 2 resueltos · 1 por resolver/);
    await review.getByRole("button",{name:"Solo pendientes"}).click();
    await parking.selectOption("nuevo:variable:");
    assert.ok(await save.isDisabled(),"un pendiente todavía bloquea");
    await coffee.selectOption("enlazar:1");
    assert.ok(await save.isEnabled());assert.match(await saldo.innerText(),/Ahora[\s\S]*\$97.50[\s\S]*Después de importar[\s\S]*\$95/);
    assert.deepEqual(await read(),before);
    if(width===390)await p.screenshot({path:"qa-screenshots/banco-micro-390-decision-explicita.png",fullPage:true});
    await save.evaluate(button=>{button.click();button.click()});
    await p.getByText("Listo: 1 movimiento nuevo, 1 que ya tenías.").waitFor();
    const after=await read();assert.equal(after.txns.length,2);
    assert.equal(after.txns.find(t=>t.id===1).bank.text,"CAFETERIA QA");
    assert.equal(after.txns.filter(t=>t.bank?.text==="PARKING QA").length,1);
    await input.setInputFiles(archivo(csv));
    await p.getByRole("region",{name:"No se importan"}).getByText("ya importado").waitFor();
    assert.equal(await save.count(),0);assert.deepEqual(await read(),after);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    // Importer must neither split a quoted note at its punctuation nor
    // manufacture an amount by stripping malformed characters.
    const punctuation='Date,Description,Amount\n12/22/2026,"PAGO;a;b;c;d;e",-7.25\n12/22/2026,"MICRO;f;g;h;i;j",-0.01\n12/22/2026,MALFORMADA,1e3\n12/22/2026,SUBCENTAVO,1.0000000001';
    await input.setInputFiles(archivo(punctuation));
    const nuevos=p.getByRole("region",{name:"Nuevos"});
    await nuevos.waitFor();
    assert.equal(await nuevos.locator("li").count(),2);
    assert.match(await nuevos.innerText(),/PAGO;a;b;c;d;e/);
    assert.match(await nuevos.innerText(),/MICRO;f;g;h;i;j/);
    const mal=p.getByRole("region",{name:"No se importan"});
    assert.equal(await mal.getByText("no entiendo el monto",{exact:true}).count(),2);
    assert.match(await saldo.innerText(),/Ahora[\s\S]*\$95[\s\S]*Después de importar[\s\S]*\$87\.74/);
    assert.deepEqual(await read(),after,"la revisión no guarda nada");
    await save.click();
    await p.getByText("Listo: 2 movimientos nuevos.").waitFor();
    const afterPunctuation=await read();
    assert.deepEqual(afterPunctuation.txns.filter(t=>!after.txns.some(a=>a.id===t.id)).map(t=>Math.round(t.amount*100)).sort((a,b)=>a-b),[1,725]);
    assert.equal(afterPunctuation.txns.length,4);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await input.setInputFiles(archivo(punctuation));
    await mal.getByText("ya importado").waitFor();
    assert.equal(await save.count(),0);
    assert.deepEqual(await read(),afterPunctuation,"reintentar no duplica");
    // Offer a rule only AFTER a successful batch with a deliberate category.
    for (const [merchant,confirm] of [["NUEVA CAFETERIA QA",false],["NUEVA FERRETERIA QA",true]]) {
      const csv="Date,Description,Amount\n"+ (confirm?["0.21","0.22","0.23"]:["0.11","0.12","0.13"]).map((m,i)=>`12/${20+i}/2026,${merchant},-${m}`).join("\n")+"\n";
      await input.setInputFiles(archivo(csv));
      const nuevo=p.getByRole("region",{name:"Nuevos"});
      await nuevo.waitFor();
      await nuevo.getByRole("combobox",{name:new RegExp(merchant)}).first().selectOption(`nuevo:variable:${categoria}`);
      assert.equal(await nuevo.getByRole("combobox",{name:new RegExp(merchant)}).count(),3);
      assert.equal(await p.getByRole("button",{name:"Crear regla",exact:true}).count(),0);
      const antes=await read();
      await p.getByRole("button",{name:"Guardar 3 movimientos",exact:true}).click();
      const offer=p.locator('[aria-label="Regla sugerida"]');await offer.waitFor();
      assert.match(await offer.innerText(),/Guardaste 3 movimientos/);
      const imported=await read();
      assert.equal(imported.txns.length,antes.txns.length+3);
      assert.deepEqual(imported.settings.reglas,antes.settings.reglas,"importar no crea regla");
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if(confirm){
        await offer.getByRole("button",{name:"Crear regla",exact:true}).click();
        await p.getByText(/Regla guardada/).waitFor();
        const after=await read();
        assert.deepEqual(after.txns,imported.txns,"crear regla no vuelve a importar");
        assert.ok(after.settings.reglas.some(r=>r.texto===merchant.toLowerCase()&&r.categoria===categoria));
      } else {
        await offer.getByRole("button",{name:"Ahora no",exact:true}).click();
        assert.deepEqual(await read(),imported,"omitir no modifica nada");
      }
      await offer.waitFor({state:"detached"});
    }
    const truncated="Date,Description,Amount\n"+["ALFA","BETA","GAMMA"].map((name,i)=>`12/${20+i}/2026,PAGO TARJETA ${"!".repeat(85)} ${name},-0.3${i+1}`).join("\n");
    await input.setInputFiles(archivo(truncated));
    const nuevosTruncados=p.getByRole("region",{name:"Nuevos"});await nuevosTruncados.waitFor();
    await nuevosTruncados.getByRole("combobox",{name:/PAGO TARJETA/}).first().selectOption(`nuevo:variable:${categoria}`);
    const antesTruncados=await read();
    await p.getByRole("button",{name:"Guardar 3 movimientos",exact:true}).click();
    await p.getByText("Listo: 3 movimientos nuevos.").waitFor();
    assert.equal(await p.locator('[aria-label="Regla sugerida"]').count(),0,"texto recortado no se convierte en regla");
    assert.equal((await read()).txns.length,antesTruncados.txns.length+3);
    assert.deepEqual((await read()).settings.reglas,antesTruncados.settings.reglas);
    await cx.close();console.log("ok  microtransacciones explícitas, saldo, deduplicación",width,daily);
  }

  // Settled statement rows must never adopt a future plan or orphan transfer.
  for (const [width,daily] of [[320,"v3"],[390,"actual"]]) {
    const settled=seedToModel(initialData(today)),mes=settled.months.find(m=>m.year===2026&&m.month===12);
    settled.accounts=[{id:1,name:"Cuenta QA",kind:"banco",openingBalance:100,sortOrder:1},{id:2,name:"Ahorros QA",kind:"banco",openingBalance:10,sortOrder:2}];
    const t=(id,amount,extra)=>({id,monthId:mes.id,week:4,section:"variable",name:"QA",notes:"",amount,date:"2026-12-24",accountId:1,sortOrder:id,transferGroupId:null,transferLeg:null,...extra});
    settled.txns=[t(1,12.34,{date:"2026-12-26"}),t(2,5.67,{section:"transferencia",transferGroupId:17,transferLeg:"out"})];
    const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
    await cx.route("**/*",r=>r.request().url().startsWith(BASE_URL+"/")?r.continue():r.abort());
    const p=await cx.newPage();await p.clock.setFixedTime(today);
    await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{model:settled,key,daily});
    const read=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    await p.goto(BASE_URL+"/panel-financiero/#/plan");await p.getByRole("button",{name:"Importar del banco"}).click();
    await p.getByRole("combobox",{name:"Cuenta",exact:true}).selectOption("1");const before=await read();
    await p.getByLabel("Archivo CSV").setInputFiles(archivo("Date,Description,Amount\n12/24/2026,COMPRA QA,-12.34\n12/24/2026,TRASPASO QA,-5.67\n"));
    const review=p.getByRole("region",{name:"Por revisar"});await review.waitFor();
    const future=review.getByRole("combobox",{name:/COMPRA QA/}),orphan=review.getByRole("combobox",{name:/TRASPASO QA/}),save=p.getByRole("button",{name:/^Guardar \d/});
    assert.equal(await future.inputValue(),"");assert.equal(await orphan.inputValue(),"");assert.equal(await review.locator('option[value^="enlazar:"]').count(),0);
    assert.match(await review.innerText(),/registro futuro/);assert.match(await review.innerText(),/transferencia incompleta/);
    assert.ok(await save.isDisabled());assert.deepEqual(await read(),before);
    if(width===390)await p.screenshot({path:"qa-screenshots/banco-liquidacion-390.png",fullPage:true});
    await future.selectOption("nuevo:variable:");assert.ok(await save.isDisabled());await orphan.selectOption("omitir");assert.ok(await save.isEnabled());
    await save.click();await p.getByText(/Listo: 1 movimiento nuevo/).waitFor();const after=await read();
    assert.equal(after.txns.length,before.txns.length+1);assert.deepEqual(after.txns.find(r=>r.id===1),before.txns.find(r=>r.id===1));assert.deepEqual(after.txns.find(r=>r.id===2),before.txns.find(r=>r.id===2));
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await cx.close();console.log("PASS settled statement UI excludes future/orphan link",width,daily);
  }

  // Unknown opening is not $0. Import alone preserves it; an explicit
  // confirmation of the bank balance may establish a real zero opening.
  for (const [width,daily] of [[320,"v3"],[390,"actual"],[430,"v3"]]) {
    const local=seedToModel(initialData(today));
    local.accounts=[{id:1,name:"Sin apertura QA",kind:"banco",openingBalance:null,sortOrder:1},{id:2,name:"Cero real QA",kind:"banco",openingBalance:0,sortOrder:2}];
    local.txns=[];
    const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
    await cx.route("**/*",r=>r.request().url().startsWith(BASE_URL+"/")?r.continue():r.abort());
    const p=await cx.newPage();await p.clock.setFixedTime(today);
    await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{model:local,key,daily});
    const read=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    await p.goto(BASE_URL+"/panel-financiero/#/plan");await p.getByRole("button",{name:"Importar del banco"}).click();
    const cuenta=p.getByRole("combobox",{name:"Cuenta",exact:true}), input=p.getByLabel("Archivo CSV");
    const first=archivo("Date,Description,Amount\n12/23/2026,CAFE QA,-7.25\n12/24/2026,PAN QA,-0.01");
    await cuenta.selectOption("2");await input.setInputFiles(first);
    const trueZero=p.getByRole("region",{name:"Saldo de Cero real QA"});
    await trueZero.waitFor();assert.match(await trueZero.innerText(),/Ahora[\s\S]*\$0[\s\S]*Después de importar[\s\S]*−\$7\.26/);
    const beforeSwitch=await read();
    await trueZero.getByLabel(/según el banco/).fill("0.01");
    let switchConfirmed=false;
    p.once("dialog",async dialog=>{switchConfirmed=true;await dialog.accept();});
    await cuenta.selectOption("1");
    assert.equal(switchConfirmed,true,"confirmar cambio permite descartar solo la revisión del origen anterior");
    assert.deepEqual(await read(),beforeSwitch,"cambiar cuenta no escribe");

    const saldo=p.getByRole("region",{name:"Saldo de Sin apertura QA"}), save=p.getByRole("button",{name:/^Guardar \d/});
    await saldo.waitFor();
    assert.match(await saldo.innerText(),/Ahora[\s\S]*Por confirmar[\s\S]*Después de importar[\s\S]*Por confirmar/);
    assert.match(await saldo.innerText(),/No has confirmado el saldo inicial/);
    const typed=saldo.getByLabel(/según el banco/);
    assert.equal(await typed.inputValue(),"","el saldo anterior no se aplica a otra cuenta");
    const before=await read();
    await typed.fill("1e3");assert.equal(await typed.inputValue(),"1e3");
    assert.ok(await save.isDisabled());assert.equal(await typed.getAttribute("aria-invalid"),"true");assert.deepEqual(await read(),before);
    await typed.fill("");assert.ok(await save.isEnabled());
    await save.click();await p.getByText("Listo: 2 movimientos nuevos.").waitFor();
    const unconfirmed=await read();assert.equal(unconfirmed.accounts.find(x=>x.id===1).openingBalance,null);assert.equal(unconfirmed.txns.length,2);
    const next=archivo("Date,Description,Amount\n12/23/2026,OTRO QA,-0.25\n12/24/2026,ULTIMO QA,-0.50");
    await input.setInputFiles(next);await saldo.waitFor();
    await typed.fill("-8.01");
    const confirm=saldo.getByLabel("Confirmar el saldo inicial con el saldo de hoy según el banco");
    await confirm.waitFor();assert.ok(!(await confirm.isChecked()));assert.match(await saldo.innerText(),/Después de importar[\s\S]*Por confirmar/);
    await confirm.check();assert.match(await saldo.innerText(),/Después de importar[\s\S]*−\$8\.01/);
    const otro=p.getByRole("combobox",{name:/Qué hacer con OTRO QA/});
    await otro.selectOption("omitir");assert.ok(!(await confirm.isChecked()),"cambio de revisión invalida el ajuste");
    await otro.selectOption("nuevo:variable:");assert.ok(!(await confirm.isChecked()),"volver tampoco aprueba solo");
    assert.deepEqual(await read(),unconfirmed);
    await confirm.check();await save.click();await p.getByText("Listo: 2 movimientos nuevos.").waitFor();
    const after=await read();
    assert.equal(after.accounts.find(x=>x.id===1).openingBalance,0);
    assert.equal(after.txns.reduce((sum,t)=>sum+Math.round(t.amount*100),0),801);assert.equal(after.txns.length,4);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await cx.close();console.log("PASS import unknown/opening zero, explicit reapproval and raw amount",width,daily);
  }

  // A real cross-tab storage event invalidates a selected option. No invisible
  // deleted category can be posted, including a row in the "Nuevos" group.
  for(const [width,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]){
    const fixture=seedToModel(initialData(today));fixture.txns=[];
    fixture.accounts=[{id:1,name:"Cheques QA",kind:"banco",openingBalance:50,sortOrder:1},{id:2,name:"Ahorro QA",kind:"banco",openingBalance:0,sortOrder:2}];
    fixture.categories=[{id:999,name:"Categoría QA",group:"variable",sortOrder:1}];
    const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
    const p=await cx.newPage();await p.clock.setFixedTime(today);
    await p.addInitScript(({key,fixture,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{key,fixture,daily});
    await p.goto(BASE_URL+"/panel-financiero/#/plan");await p.getByRole("button",{name:"Importar del banco"}).click();
    await p.getByRole("combobox",{name:"Cuenta",exact:true}).selectOption("1");
    await p.getByLabel("Archivo CSV").setInputFiles(archivo("Date,Description,Amount\n12/23/2026,CAFE QA,-7.25\n12/24/2026,TRASPASO QA,-0.01"));
    const coffee=p.getByRole("combobox",{name:/Qué hacer con CAFE QA/}),transfer=p.getByRole("combobox",{name:/Qué hacer con TRASPASO QA/});
    await coffee.selectOption("nuevo:variable:Categoría QA");await transfer.selectOption("transferencia:2");
    const save=p.getByRole("button",{name:/^Guardar \d/});assert.ok(await save.isEnabled());
    const nuevos=p.getByRole("region",{name:"Nuevos"});assert.equal(await nuevos.getByRole("button",{name:"Solo pendientes"}).count(),0);
    const another=await cx.newPage();await another.clock.setFixedTime(today);await another.goto(BASE_URL+"/panel-financiero/#/hoy");
    await another.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.categories=[];m.accounts=m.accounts.filter(x=>x.id!==2);localStorage.setItem(k,JSON.stringify(m));},key);
    await p.getByText("La elección anterior ya no está disponible. Elige de nuevo.",{exact:true}).first().waitFor();
    assert.equal(await coffee.inputValue(),"");assert.equal(await transfer.inputValue(),"");assert.ok(await save.isDisabled());
    assert.ok(await nuevos.getByRole("button",{name:"Solo pendientes"}).isVisible());
    assert.equal(await coffee.getAttribute("aria-invalid"),"true");assert.equal(await transfer.getAttribute("aria-invalid"),"true");
    const afterOther=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);assert.equal(afterOther.txns.length,0);
    await coffee.selectOption("nuevo:variable:");assert.ok(await save.isDisabled());
    await transfer.selectOption("omitir");assert.ok(await save.isEnabled());
    assert.equal(await nuevos.getByRole("button",{name:"Solo pendientes"}).count(),0);
    await save.click();await p.getByText("Listo: 1 movimiento nuevo.").waitFor();
    const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    assert.equal(after.txns.length,1);assert.equal(after.txns[0].amount,7.25);assert.equal(after.txns[0].name,null);assert.equal(after.txns[0].accountId,1);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await cx.close();
  }
  console.log("PASS stale bank category and transfer account race, 320/390/430");
  // Generic transfer descriptions are not global destinations. With many
  // accounts a penny transfer must use its own account history or ask.
  for(const [width,daily,source,ambiguous,mixed] of [[320,"actual",101,false],[390,"v3",105,false],[430,"actual",101,true],
      [320,"actual",101,false,"newer"],[390,"v3",101,false,"older"],[430,"actual",101,false,"other"]]){
    const fixture=seedToModel(initialData(today));
    const month=fixture.months.find(m=>m.year===2026&&m.month===12).id;
    fixture.accounts=[101,102,103,104,105].map((id,i)=>({id,name:"Banco QA "+id,kind:"banco",openingBalance:100,sortOrder:i}));
    const legs=(id,from,to,date)=>[
      {id:id*2,monthId:month,week:2,date,section:"transferencia",name:"Salida",amount:5,accountId:from,transferGroupId:id,transferLeg:"out",sortOrder:id*2,bank:{ref:"b1:"+id+":1",text:"ONLINE TRANSFER"}},
      {id:id*2+1,monthId:month,week:2,date,section:"transferencia",name:"Entrada",amount:5,accountId:to,transferGroupId:id,transferLeg:"in",sortOrder:id*2+1}
    ];
    fixture.txns=[...legs(301,101,102,"2026-12-10"),...legs(302,103,104,"2026-12-11")];
    if(ambiguous)fixture.txns.push(...legs(303,101,105,"2026-12-12"));
    if(mixed)fixture.txns.push({id:623,monthId:month,week:2,date:mixed==="older"?"2026-12-09":"2026-12-12",section:"variable",name:categoria,amount:5,accountId:mixed==="other"?103:101,sortOrder:623,bank:{ref:"b1:623:1",text:"ONLINE TRANSFER"}});
    const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
    await cx.route("**/*",r=>r.request().url().startsWith(BASE_URL+"/")?r.continue():r.abort());
    const p=await cx.newPage();await p.clock.setFixedTime(today);
    await p.addInitScript(({key,fixture,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{key,fixture,daily});
    await p.goto(BASE_URL+"/panel-financiero/#/plan");
    await p.getByRole("button",{name:"Importar del banco"}).click();
    const before=await p.evaluate(k=>localStorage.getItem(k),key);
    await p.getByRole("combobox",{name:"Cuenta",exact:true}).selectOption(String(source));
    await p.getByLabel("Archivo CSV").setInputFiles(archivo("Date,Description,Amount\n12/21/2026,ONLINE TRANSFER,-0.01"));
    const choice=p.getByRole("combobox",{name:/Qué hacer con ONLINE TRANSFER/});await choice.waitFor();
    const conflict=mixed==="newer"||mixed==="older";
    const expected=source===101&&!ambiguous&&!conflict?"transferencia:102":"";
    assert.equal(await choice.inputValue(),expected);
    if(!expected){assert.ok(await p.getByText(conflict?/gastos o ingresos y transferencias con el mismo texto/:/su otra cuenta no está confirmada/).isVisible());assert.ok(await p.getByRole("button",{name:/^Guardar \d/}).isDisabled());}
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before,"la revisión nunca escribe");
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await cx.close();
  }
  console.log("PASS account-scoped transfer memory, ambiguous and unknown counterpart and mixed category history 320/390/430");
  // A different operation ID can have the same old fingerprint in partial
  // exports. The UI may not silently count it as definitely imported or
  // adjust opening balance before the user verifies the overlap.
  const head="Transaction Number,Date,Description,Amount\n", a="QA-A123,12/20/2026,MICRO QA,-0.01\n", b="QA-B456,12/20/2026,MICRO QA,-0.01\n", other="QA-C789,12/21/2026,OTRO QA,-0.02\n";
  const parse=csv=>{const h=reconocer(leerCsv(csv));return leerFilas(h.datos,{columnas:h.columnas,orden:ordenFechas(h.datos.map(f=>f.celdas[h.columnas.fecha]))}).filas;};
  const ref=parse(head+a)[0];
  for(const [width,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]){
    const fixture=seedToModel(initialData(today));const mon=fixture.months.find(m=>m.year===2026&&m.month===12).id;
    fixture.accounts=[{id:1,name:"Banco QA identidad",kind:"banco",openingBalance:100,sortOrder:1}];
    fixture.txns=[{id:70,monthId:mon,week:3,section:"variable",name:categoria,amount:.01,date:"2026-12-20",accountId:1,sortOrder:1,bank:{ref:ref.ref,text:ref.texto}}];
    const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
    await cx.route("**/*",r=>r.request().url().startsWith(BASE_URL+"/")?r.continue():r.abort());const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(today);
    await p.addInitScript(({key,fixture,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{key,fixture,daily});
    await p.goto(BASE_URL+"/panel-financiero/#/plan");await p.getByRole("button",{name:"Importar del banco"}).click();
    const before=await p.evaluate(k=>localStorage.getItem(k),key),file=p.getByLabel("Archivo CSV"),warning=p.getByRole("region",{name:"Coincidencias sin identidad confirmada"});
    await file.setInputFiles(archivo(head+b,"parcial.csv"));await warning.waitFor();
    assert.match(await warning.innerText(),/No podemos asegurar que sean el mismo cargo/);assert.match(await warning.innerText(),/Línea 2.*0\.01/);assert.equal(await p.getByRole("button",{name:/^Guardar \d/}).count(),0);assert.doesNotMatch(await warning.innerText(),/QA-[ABC]\d+/);
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
    await file.setInputFiles(archivo(head+b+other,"parcial-con-otro.csv"));const acknowledge=p.getByRole("checkbox",{name:"Confirmé que las coincidencias ya están registradas"});await acknowledge.waitFor();
    const save=p.getByRole("button",{name:/^Guardar \d/}),choice=p.getByRole("combobox",{name:/Qué hacer con OTRO QA/});await choice.selectOption(`nuevo:variable:${categoria}`);assert.ok(await save.isDisabled());
    await p.getByLabel("Saldo de hoy según el banco (opcional)").fill("99.96");assert.match(await p.getByText(/Saldo provisional: comprueba las coincidencias/).innerText(),/Saldo provisional/);assert.equal(await p.getByRole("checkbox",{name:"Ajustar el saldo inicial para que cuadre"}).count(),0);
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
    await acknowledge.check();assert.ok(await save.isEnabled());
    p.once("dialog",dialog=>dialog.accept());
    await file.setInputFiles(archivo(head+a+b+other,"extracto-completo.csv"));await acknowledge.waitFor();assert.equal(await acknowledge.isChecked(),false,"otro archivo no hereda confirmación");
    await p.getByRole("combobox",{name:/Qué hacer con MICRO QA/}).selectOption(`nuevo:variable:${categoria}`);await p.getByRole("combobox",{name:/Qué hacer con OTRO QA/}).selectOption(`nuevo:variable:${categoria}`);
    assert.ok(await save.isDisabled());await acknowledge.check();await p.getByLabel("Saldo de hoy según el banco (opcional)").fill("99.96");await p.getByText("Cuadra con el banco.",{exact:true}).waitFor();
    await p.getByRole("button",{name:"Guardar 2 movimientos",exact:true}).click();await p.getByText(/Listo: 2 movimientos nuevos/).waitFor();
    const stored=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);assert.equal(stored.txns.length,3);assert.deepEqual(stored.txns.map(x=>Math.round(x.amount*100)).sort((a,b)=>a-b),[1,1,2]);assert.equal(stored.accounts[0].openingBalance,100);assert.equal(new Set(stored.txns.map(x=>x.bank.ref)).size,3);assert.doesNotMatch(JSON.stringify(stored),/QA-[ABC]\d+/);
    assert.deepEqual(errors,[]);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));console.log("PASS identidad no confirmada, extracto completo conserva dos cargos legítimos",width);await cx.close();
  }
  // Live CSV review must agree with the shared alias grouping; a canonical
  // pair with an extra numerical alias is not linkable. A separately recorded
  // transfer must also reserve IDs referenced only in the legacy schema.
  for(const [width,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]){
    for(const mode of ["ambiguous","fresh"]){
      const fixture=seedToModel(initialData(today));
      const mon=fixture.months.find(m=>m.year===2026&&m.month===12).id;
      fixture.accounts=[
        {id:1,name:"Cheques QA",kind:"banco",openingBalance:100,sortOrder:1},
        {id:2,name:"Ahorros QA",kind:"banco",openingBalance:20,sortOrder:2},
        {id:3,name:"Reserva QA",kind:"banco",openingBalance:30,sortOrder:3}
      ];
      const leg=(id,group,side,accountId)=>({id,monthId:mon,week:3,section:"transferencia",name:"Prueba QA",amount:12.34,date:"2026-12-20",accountId,sortOrder:id,transferGroupId:group,transferLeg:side});
      fixture.txns=mode==="ambiguous"?[leg(1,17,"out",1),leg(2,17,"in",2),leg(3,"017","in",3)]:[
        {id:1,monthId:mon,week:3,section:"variable",name:"Movimiento legado QA",amount:7.25,date:"2026-12-20",accountId:1,sortOrder:1,transfer_group_id:1,transferLeg:"out"}
      ];
      const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
      await cx.route("**/*",r=>r.request().url().startsWith(BASE_URL+"/")?r.continue():r.abort());
      const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(today);p.setDefaultTimeout(10000);
      await p.addInitScript(({key,fixture,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{key,fixture,daily});
      await p.goto(BASE_URL+"/panel-financiero/#/plan");await p.getByRole("button",{name:"Importar del banco"}).click();
      await p.getByRole("combobox",{name:"Cuenta",exact:true}).selectOption("1");
      const read=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
      const before=await read();
      if(mode==="ambiguous"){
        assert.equal(before.txns[2].transferGroupId,"017");
        await p.getByLabel("Archivo CSV").setInputFiles(archivo("Date,Description,Amount\n12/20/2026,TRANSFERENCIA AMBIGUA QA,-12.34"));
        const choice=p.getByRole("combobox",{name:/Qué hacer con TRANSFERENCIA AMBIGUA QA/});await choice.waitFor();
        const warning=p.getByText(/Coincide con una transferencia incompleta o incoherente/);
        await warning.waitFor();
        assert.equal(await choice.inputValue(),"");
        assert.equal(await choice.locator('option[value="enlazar:1"]').count(),0);
        assert.ok(await p.getByRole("button",{name:/^Guardar \d/}).isDisabled());
        assert.deepEqual(await read(),before);
        if(width===390&&process.env.EVIDENCE_DIR){await warning.scrollIntoViewIfNeeded();await p.screenshot({path:process.env.EVIDENCE_DIR+"/bank-alias-blocked-390.png",fullPage:false});}
      }else{
        assert.equal(before.txns[0].transfer_group_id,1);
        await p.getByLabel("Archivo CSV").setInputFiles(archivo("Date,Description,Amount\n12/24/2026,NUEVA OPERACION QA,-12.34"));
        const choice=p.getByRole("combobox",{name:/Qué hacer con NUEVA OPERACION QA/});await choice.waitFor();
        await choice.selectOption("transferencia:2");
        assert.deepEqual(await read(),before);
        await p.getByRole("button",{name:"Guardar 1 movimiento",exact:true}).click();
        await p.getByText(/Listo:/).waitFor();
        const after=await read();
        assert.deepEqual(after.txns.find(t=>t.id===1),before.txns[0]);
        const added=after.txns.filter(t=>t.id!==1);
        assert.equal(added.length,2);
        assert.equal(added[0].transferGroupId,added[1].transferGroupId);
        assert.ok(added[0].transferGroupId>1);
        assert.deepEqual(added.map(t=>t.transferLeg).sort(),["in","out"]);
        assert.deepEqual(added.map(t=>Math.round(t.amount*100)),[1234,1234]);
      }
      assert.deepEqual(errors,[]);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await cx.close();console.log("PASS bank alias group",mode,width,daily);
    }
  }

  // The recorded balance can remain numerically unchanged while a concurrent
  // edit assigns the selected manual expense to this bank account. Its import
  // delta changes from -$7.25 to $0; reapprove the resulting opening adjustment.
  for(const [width,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]){
    const fixture=seedToModel(initialData(today));
    const mon=fixture.months.find(m=>m.year===2026&&m.month===12).id;
    fixture.accounts=[{id:1,name:"Banco QA firma",kind:"banco",openingBalance:100,sortOrder:1}];
    fixture.txns=[
      {id:70,monthId:mon,week:3,section:"variable",name:categoria,notes:"CAFE QA",amount:7.25,date:"2026-12-20",accountId:null,sortOrder:1},
      {id:71,monthId:mon,week:1,section:"variable",name:categoria,notes:"OTRO QA",amount:7.25,date:"2026-12-01",accountId:1,sortOrder:2},
    ];
    const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
    await cx.route("**/*",r=>r.request().url().startsWith(BASE_URL+"/")?r.continue():r.abort());
    const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(10000);
    const errors=[];p.on("pageerror",e=>errors.push(e.message));
    await p.addInitScript(({key,fixture,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{key,fixture,daily});
    await p.goto(BASE_URL+"/panel-financiero/#/plan");await p.getByRole("button",{name:"Importar del banco"}).click();
    const file=p.getByLabel("Archivo CSV");
    await file.setInputFiles(archivo("Date,Description,Amount\n12/20/2026,CAFE QA,-7.25"));
    const choose=p.getByRole("combobox",{name:/Qué hacer con CAFE QA/});
    await choose.selectOption("enlazar:70");
    const saldo=p.getByRole("region",{name:"Saldo de Banco QA firma"});
    await saldo.waitFor();
    assert.match(await saldo.innerText(),/Ahora[\s\S]*\$92\.75[\s\S]*Después de importar[\s\S]*\$85\.50/);
    await saldo.getByLabel(/según el banco/).fill("90");
    const adjust=saldo.getByLabel("Ajustar el saldo inicial para que cuadre");await adjust.check();
    const another=await cx.newPage();await another.clock.setFixedTime(today);await another.goto(BASE_URL+"/panel-financiero/#/hoy");
    const updated=await another.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.txns.find(t=>t.id===70).accountId=1;m.txns.find(t=>t.id===71).accountId=null;const raw=JSON.stringify(m);localStorage.setItem(k,raw);return raw;},key);
    await saldo.getByText(/Hay \$2\.75 de diferencia/).waitFor();
    assert.equal(await choose.inputValue(),"enlazar:70","el movimiento elegido sigue disponible");
    assert.equal(await adjust.isChecked(),false,"cambio de efecto de ajuste exige nueva aprobación");
    assert.match(await saldo.innerText(),/Ahora[\s\S]*\$92\.75[\s\S]*Después de importar[\s\S]*\$92\.75/);
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),updated,"la revisión no escribe");
    await adjust.check();await p.getByRole("button",{name:"Guardar 1 movimiento",exact:true}).click();await p.getByText(/Listo:/).waitFor();
    const saved=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    assert.equal(saved.accounts[0].openingBalance,97.25);assert.equal(saved.txns.length,2);
    assert.ok(saved.txns.find(t=>t.id===70).bank?.ref);assert.equal(saved.txns.find(t=>t.id===71).accountId,null);
    assert.deepEqual(errors,[]);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await cx.close();console.log("PASS import balance approval invalidated by change in selected link effect",width,daily);
  }


  // Older builds accepted a nested array as a source fingerprint. Keep the
  // backup evidence intact, hold its matching bank row and allow an unrelated
  // penny to be imported exactly once without certifying the opening balance.
  for(const [width,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]){
    const fixture=seedToModel(initialData(today));
    const mon=fixture.months.find(m=>m.year===2026&&m.month===12).id;
    const csv="Date,Description,Amount\n12/20/2026,REFERENCIA LEGACY QA,-0.01\n12/24/2026,INDEPENDIENTE QA,-0.01";
    const [existing,independent]=parse(csv);
    const rawRef=[[existing.ref]];
    fixture.accounts=[{id:1,name:"Banco QA referencia",kind:"banco",openingBalance:100,sortOrder:1}];
    fixture.txns=[{id:70,monthId:mon,week:3,section:"variable",name:categoria,amount:.01,date:existing.fecha,accountId:1,sortOrder:1,bank:{ref:rawRef,text:existing.texto}}];
    const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
    await cx.route("**/*",r=>r.request().url().startsWith(BASE_URL+"/")?r.continue():r.abort());
    const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(today);p.setDefaultTimeout(10000);
    await p.addInitScript(({key,fixture,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{key,fixture,daily});
    await p.goto(BASE_URL+"/panel-financiero/#/plan");await p.getByRole("button",{name:"Importar del banco"}).click();
    const read=()=>p.evaluate(k=>localStorage.getItem(k),key),before=await read();
    assert.deepEqual(JSON.parse(before).txns[0].bank.ref,rawRef);
    const file=p.getByLabel("Archivo CSV");
    await file.setInputFiles(archivo(csv,"referencia-legacy.csv"));
    const held=p.getByRole("region",{name:"No se importan"});
    await held.getByText(/Coincide con una referencia anterior no válida/).waitFor();
    assert.doesNotMatch(await held.innerText(),/ya importado/,"no afirmar identidad confirmada");
    assert.equal(await p.getByRole("combobox",{name:/Qué hacer con REFERENCIA LEGACY QA/}).count(),0);
    const choice=p.getByRole("combobox",{name:/Qué hacer con INDEPENDIENTE QA/});
    await choice.selectOption(`nuevo:variable:${categoria}`);
    const saldo=p.getByRole("region",{name:"Saldo de Banco QA referencia"});
    await saldo.getByLabel(/según el banco/).fill("99");
    await saldo.getByText(/Saldo provisional: una referencia anterior no válida/).waitFor();
    assert.match(await saldo.innerText(),/Después de importar[\s\S]*Por confirmar/);
    assert.equal(await saldo.getByRole("checkbox",{name:"Ajustar el saldo inicial para que cuadre"}).count(),0);
    assert.equal(await saldo.getByText("Cuadra con el banco.",{exact:true}).count(),0);
    assert.equal(await read(),before,"preview, choices and bank observation do not write");
    await p.getByRole("button",{name:"Guardar 1 movimiento",exact:true}).click();
    await p.getByText("Listo: 1 movimiento nuevo.",{exact:true}).waitFor();
    const after=await read(),stored=JSON.parse(after);
    assert.equal(stored.accounts[0].openingBalance,100,"no ajuste inicial implícito");
    assert.equal(stored.txns.length,2);
    assert.deepEqual(stored.txns.find(t=>t.id===70).bank.ref,rawRef);
    assert.equal(stored.txns.filter(t=>t.bank?.ref===independent.ref).length,1);
    assert.deepEqual(stored.txns.map(t=>Math.round(t.amount*100)).sort((a,b)=>a-b),[1,1]);
    // Replay keeps the malformed match held and recognizes the independent
    // canonical row already saved, without adding any third penny.
    await file.setInputFiles(archivo(csv,"referencia-legacy-repetida.csv"));
    await held.getByText(/Coincide con una referencia anterior no válida/).waitFor();
    await held.getByText("ya importado",{exact:true}).waitFor();
    assert.equal(await p.getByRole("button",{name:/^Guardar \d/}).count(),0);
    assert.equal(await read(),after);
    assert.deepEqual(errors,[]);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await cx.close();console.log("PASS legacy malformed fingerprint held, unrelated penny saved once and raw ref preserved",width,daily);
  }


  console.log("ok  importar del banco en el navegador");
} finally {
  await browser.close();
}
