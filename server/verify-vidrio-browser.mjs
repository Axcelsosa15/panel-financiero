/**
 * Vidrio flotante en navegador real: apagado por defecto, sobrevive a la
 * recarga, no escribe el hogar, no se sale de la pantalla ni corta nombres
 * (320–1440 px, en todas las apariencias), y con «Reducir transparencia» es sólido.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { guardarVidrio, estadoVidrio, sincronizarVidrio } from "../src/simple/vidrio.js";

// Storage readback rather than setItem's return confirms a durable preference.
{
  const root={dataset:{}},store={getItem(k){return this[k]??null;},setItem(k,v){this[k]=v;}};
  assert.equal(guardarVidrio(true,store,root),true);
  assert.deepEqual(estadoVidrio(store,root),{activo:true,guardado:true});
  store.setItem=()=>{};
  assert.equal(guardarVidrio(false,store,root),false);
  assert.deepEqual(estadoVidrio(store,root),{activo:false,guardado:false});
  sincronizarVidrio(store,root);assert.deepEqual(estadoVidrio(store,root),{activo:true,guardado:true});
  store.getItem=()=>{throw Error("QA unavailable");};
  sincronizarVidrio(store,root);assert.equal(root.dataset.vidrio,"on","unavailable storage is not an external off choice");
}

const base = (process.env.VIDRIO_TEST_URL || "http://127.0.0.1:4173/panel-financiero/")+"#";
const key = "panel-financiero-model-v1";
const raw = initialData();
const month = raw.months[0];
const today = `${month.year}-${String(month.month).padStart(2, "0")}-15`;
const model = seedToModel(raw);
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
await mkdir("qa-screenshots", { recursive: true });

async function open(width, layout, vidrio, completo = "actual") {
  const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: "reduce" });
  // La letra más ancha de la lista (la de CI), para medir lo mismo en cualquier máquina.
  await context.route("**/*.css", async (route) => {
    const response = await route.fetch();
    const css = (await response.text()).replace(/"?Instrument Sans"?,\s*-apple-system,\s*BlinkMacSystemFont/g, '"DejaVu Sans", $&');
    await route.fulfill({ response, body: css });
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
  await page.addInitScript(({ key, model, layout, vidrio, completo }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
    localStorage.setItem("panel-financiero-layout-version", layout);
    localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily: layout, full: completo }));
    if (vidrio) localStorage.setItem("panel-financiero-vidrio", "on");
  }, { key, model, layout, vidrio, completo });
  return { context, page };
}
const estilo = (page, selector) => page.locator(selector).evaluate((n) => {
  const s = getComputedStyle(n);
  return { filtro: s.backdropFilter, fondo: s.backgroundColor, imagen: s.backgroundImage, izquierda: Math.round(n.getBoundingClientRect().left) };
});

try {
  // Interruptor
  const { context, page } = await open(390, "actual", false);
  await page.goto(`${base}/herramientas/ajustes`);
  assert.match(await page.evaluate(() => getComputedStyle(document.body).fontFamily), /^"DejaVu Sans"/, "la prueba mide con la letra ancha");
  const grupo = page.getByRole("group", { name: "Vidrio flotante" });
  await grupo.waitFor();
  assert.equal((await estilo(page, ".s-flows-bottom")).izquierda, 0, "apagado por defecto: la barra sigue pegada");
  const hogar = await page.evaluate((k) => localStorage.getItem(k), key);
  await grupo.getByRole("button", { name: "Encendido" }).click();
  assert.equal((await estilo(page, ".s-flows-bottom")).izquierda, 10, "encendido: la barra flota");
  await page.reload();
  await grupo.waitFor();
  assert.equal(await grupo.getByRole("button", { name: "Encendido" }).getAttribute("aria-pressed"), "true", "se recuerda al recargar");
  assert.match((await estilo(page, ".s-flows-bottom")).filtro, /blur/, "la barra desenfoca lo de atrás");
  await grupo.getByRole("button", { name: "Apagado" }).click();
  assert.equal((await estilo(page, ".s-flows-bottom")).izquierda, 0, "se apaga con un toque");
  assert.equal(await page.evaluate((k) => localStorage.getItem(k), key), hogar, "el vidrio no escribe el hogar");
  const glassAlert=page.locator(".s-vidrio-ajuste").getByRole("alert");
  // A denied save still changes the visual session; remounting Ajustes must
  // not show the old stored selection while the actual bars remain glass.
  await page.evaluate(()=>{const original=Storage.prototype.setItem;window.qaRestoreVidrio=()=>{Storage.prototype.setItem=original;};Storage.prototype.setItem=function(k,v){if(k==="panel-financiero-vidrio")throw Error("QA quota");return original.call(this,k,v);};});
  await grupo.getByRole("button", { name: "Encendido" }).click();
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.vidrio),"on");
  await glassAlert.waitFor();assert.match(await glassAlert.innerText(),/solo en esta pestaña/);
  await page.goto(`${base}/hoy`);await page.goto(`${base}/herramientas/ajustes`);
  await grupo.waitFor();assert.equal(await grupo.getByRole("button", { name: "Encendido" }).getAttribute("aria-pressed"),"true");await glassAlert.waitFor();
  await page.evaluate(()=>window.qaRestoreVidrio());await grupo.getByRole("button", { name: "Encendido" }).click();
  await glassAlert.waitFor({state:"detached"});assert.equal(await page.evaluate(()=>localStorage.getItem("panel-financiero-vidrio")),"on");
  await page.evaluate(()=>{Storage.prototype.setItem=(original=>function(k,v){if(k==="panel-financiero-vidrio")return;return original.call(this,k,v);})(Storage.prototype.setItem);});
  await grupo.getByRole("button",{name:"Apagado"}).click();await glassAlert.waitFor();assert.equal(await page.evaluate(()=>localStorage.getItem("panel-financiero-vidrio")),"on");
  await page.reload();await grupo.waitFor();assert.equal(await grupo.getByRole("button",{name:"Encendido"}).getAttribute("aria-pressed"),"true");await glassAlert.waitFor({state:"detached"});
  const second=await context.newPage();await second.clock.setFixedTime(new Date(`${today}T12:00:00`));await second.goto(`${base}/herramientas/ajustes`);await second.getByRole("group",{name:"Vidrio flotante"}).getByRole("button",{name:"Apagado"}).click();
  await grupo.getByRole("button",{name:"Apagado"}).and(page.locator('[aria-pressed="true"]')).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.dataset.vidrio),undefined);await second.close();
  assert.equal(await page.evaluate((k)=>localStorage.getItem(k),key),hogar);
  console.log("PASS glass preference temporary, retry, reload and real second tab");
  await context.close();

  for (const layout of ["actual", "v3"]) {
    for (const width of [320, 360, 390, 430, 768, 1440]) {
      const label = `${layout} ${width}px`;
      const { context, page } = await open(width, layout, true);
      for (const route of ["/hoy", "/plan/movimientos", "/plan/pasivos", "/mas"]) {
        await page.goto(`${base}${route}`);
        await page.locator(".s-view").waitFor();
        const headerFailures = () => page.evaluate(() => {
          const out = [];
          if (document.documentElement.scrollWidth > innerWidth + 2) out.push("se sale de la pantalla");
          for (const n of document.querySelectorAll(".s-flows-bottom .s-flow-label"))
            if (n.offsetWidth && n.scrollWidth > n.clientWidth + 1) out.push(`nombre cortado: ${n.textContent}`);
          const barra = document.querySelector(".s-top-inner");
          const piezas = [...barra.children].map(n => ({ node: n, rect: n.getBoundingClientRect() })).filter(({ rect }) => rect.width && rect.height);
          for (let i = 0; i < piezas.length; i++) {
            const { rect: r, node } = piezas[i];
            if (r.left < -1 || r.right > innerWidth + 1) out.push("cabecera fuera del borde");
            // The Actual tablet header legitimately occupies two rows.
            // Test 2D intersections of every pair, not x alone; never allow
            // a real overlapping control across the same row or rows.
            for (let j = 0; j < i; j++) {
              const { rect: other } = piezas[j];
              const x = Math.min(r.right, other.right) - Math.max(r.left, other.left);
              const y = Math.min(r.bottom, other.bottom) - Math.max(r.top, other.top);
              if (x > 1 && y > 1) out.push("cabecera encimada");
            }
            if (node.matches(".s-flows-top") && node.closest(".simple:not(.s-v3-layout)") && innerWidth > 760) {
              for (const link of node.querySelectorAll("a")) {
                const box = link.getBoundingClientRect();
                if (box.width && (box.left < r.left - 1 || box.right > r.right + 1 || box.top < r.top - 1 || box.bottom > r.bottom + 1 || box.width < 44 || box.height < 44))
                  out.push(`flujo cortado: ${link.textContent}`);
              }
            }
          }
          return out;
        });
        assert.deepEqual(await headerFailures(), [], `${label} ${route}`);
        if (layout === "actual" && width === 768 && route === "/hoy") {
          // Mutation probe: place the otherwise separate nav over the top
          // controls. The spatial assertion must reject actual collisions.
          const nav = page.locator(".s-flows-top");
          await nav.evaluate(node => { node.style.translate = "0 -50px"; });
          assert.ok((await headerFailures()).includes("cabecera encimada"), "la prueba detecta una colisión real entre filas");
          await nav.evaluate(node => { node.style.removeProperty("translate"); });
          assert.deepEqual(await headerFailures(), [], "la segunda fila recupera su geometría intacta");
          console.log("PASS vidrio tablet: filas separadas; mutación de colisión detectada");
        }
      }
      if (width <= 760) {
        // Al fondo de la página, la barra flotante no tapa el pie.
        await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
        const tapado = await page.evaluate(() => {
          const pie = document.querySelector(".s-foot").getBoundingClientRect();
          return pie.bottom > document.querySelector(".s-flows-bottom").getBoundingClientRect().top;
        });
        assert.equal(tapado, false, `${label}: la barra no tapa el pie`);
        await page.goto(`${base}/hoy`);
        await page.getByRole("button", { name: "Gasto rápido", exact: true }).click();
        await page.getByRole("dialog", { name: "Gasto rápido" }).waitFor();
        assert.match((await estilo(page, ".s-sheet")).filtro, /blur/, `${label}: la hoja es de vidrio`);
        await page.keyboard.press("Escape");
      }
      if (width === 1440 && layout === "v3") {
        assert.equal((await estilo(page, ".s-flows-top")).izquierda, 0, "el rail de V3 sigue pegado a la izquierda");
      }
      if (width === 390 || width === 1440) {
        await page.goto(`${base}/hoy`);
        await page.locator(".s-hoy-resumen, .s-stack").first().waitFor();
        await page.evaluate(() => scrollTo(0, 230));
        await page.screenshot({ path: `qa-screenshots/60-vidrio-${layout}-${width}.png` });
      }
      await context.close();
    }
  }

  // Panel completo. Patrimonial solo existe donde Ajustes lo ofrece.
  const ajustes = await open(390, "actual", false);
  await ajustes.page.goto(`${base}/ajustes`);
  const clasico = ajustes.page.getByRole("group", { name: "Vidrio flotante" });
  await clasico.waitFor();
  await clasico.getByRole("button", { name: "Encendido" }).click();
  assert.equal(await ajustes.page.evaluate(() => document.documentElement.dataset.vidrio), "on", "el interruptor también está en el panel completo");
  const hayPatrimonial = await ajustes.page.getByRole("button", { name: "Patrimonial", exact: true }).count() > 0;
  await ajustes.page.goto(`${base}/hoy`);
  await ajustes.page.locator(".s-flows-bottom").waitFor();
  assert.equal((await estilo(ajustes.page, ".s-flows-bottom")).izquierda, 10, "un solo interruptor vale para el modo diario");
  await ajustes.context.close();

  for (const completo of hayPatrimonial ? ["actual", "patrimonial"] : ["actual"]) {
    for (const width of [320, 360, 390, 768, 1440]) {
      const label = `panel completo ${completo} ${width}px`;
      const { context, page } = await open(width, "v3", true, completo);
      const rutas = ["/panorama", "/mes", "/cuentas", "/ajustes"];
      if (completo === "patrimonial") rutas.push("/inmersiva/hoy", "/inmersiva/hoy/anotar");
      for (const route of rutas) {
        await page.goto(`${base}${route}`);
        await page.locator(".app-main main, .app-main .tower").first().waitFor();
        // Comparado con el vidrio apagado: Ajustes ya se salía 5 px a 320 px antes de esto.
        const [con, sin] = await page.evaluate(() => {
          const root = document.documentElement;
          const sobra = () => Math.max(2, root.scrollWidth - innerWidth);
          const encendido = sobra();
          delete root.dataset.vidrio;
          const apagado = sobra();
          root.dataset.vidrio = "on";
          return [encendido, apagado];
        });
        assert.ok(con <= sin, `${label} ${route}: el vidrio no ensancha la página (${con} > ${sin} px)`);
        assert.match(await page.locator(".shell-top").evaluate((n) => getComputedStyle(n, "::before").backdropFilter), /blur/, `${label} ${route}: cabecera de vidrio`);
        assert.equal((await estilo(page, ".shell-top")).fondo, "rgba(0, 0, 0, 0)", `${label} ${route}: nada opaco detrás del vidrio`);
      }
      if (width === 390 || width === 1440) {
        await page.goto(`${base}${completo === "patrimonial" ? "/inmersiva/hoy" : "/panorama"}`);
        await page.locator(".app-main .tower, .app-main main").first().waitFor();
        await page.evaluate(() => scrollTo({ top: 230, behavior: "instant" }));
        await page.screenshot({ path: `qa-screenshots/61-vidrio-completo-${completo}-${width}.png` });
      }
      // El menú «···» cuelga de la cabecera: tiene que verse entero.
      await page.locator(".shell-menu-trigger").click();
      const menu = await page.locator(".shell-menu-sheet").boundingBox();
      assert.ok(menu.x >= 0 && menu.x + menu.width <= width + 1, `${label}: el menú ··· no se corta`);
      await page.keyboard.press("Escape");
      if (completo === "patrimonial" && width <= 700) {
        assert.equal((await estilo(page, ".im-mobile-dock")).izquierda, width <= 360 ? 4 : 10, `${label}: la barra flota`);
        const cortados = await page.locator(".im-mobile-dock > *").evaluateAll((ns) => ns.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.textContent));
        assert.deepEqual(cortados, [], `${label}: nombres completos`);
        const tapado = await page.evaluate(() => {
          scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
          return document.querySelector(".app-main").getBoundingClientRect().bottom > document.querySelector(".im-mobile-dock").getBoundingClientRect().top;
        });
        assert.equal(tapado, false, `${label}: la barra no tapa el final`);
      }
      if (width <= 700) {
        await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
        await page.locator(".nav-toggle").first().click();
        await page.locator(".side-panel.is-open").waitFor();
        assert.match((await estilo(page, ".side-panel")).filtro, /blur/, `${label}: el menú es de vidrio`);
      }
      await context.close();
    }
  }

  // Accesibilidad: el sistema pide menos transparencia
  const solido = await open(390, "v3", true);
  const cdp = await solido.context.newCDPSession(solido.page);
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-transparency", value: "reduce" }] });
  await solido.page.goto(`${base}/hoy`);
  await solido.page.locator(".s-view").waitFor();
  const barra = await estilo(solido.page, ".s-flows-bottom");
  assert.equal(barra.filtro, "none", "Reducir transparencia quita el desenfoque");
  assert.equal(barra.fondo, "rgb(251, 252, 248)", "Reducir transparencia deja fondo sólido");
  console.log(`ok  vidrio flotante: interruptor, modo diario (Actual, V3), panel completo (Actual${hayPatrimonial ? ", Patrimonial" : "; Patrimonial no está en esta rama"}) y Reducir transparencia`);
} finally {
  await browser.close();
}
