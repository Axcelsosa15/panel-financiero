// Sonda temporal: qué reglas dan toques de menos de 44 px.
import { webkit } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
const raw = initialData();
const model = seedToModel(raw);
model.accounts.push({ id: 101, name: "Banco QA", kind: "banco", openingBalance: 900, sortOrder: 1 });
const b = await webkit.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const p = await ctx.newPage();
await p.addInitScript(({ model }) => { if (!localStorage.getItem("panel-financiero-model-v1")) localStorage.setItem("panel-financiero-model-v1", JSON.stringify(model)); }, { model });
for (const route of ["/plan/mes", "/patrimonio", "/patrimonio/balance", "/patrimonio/capital", "/herramientas", "/herramientas/etapas", "/herramientas/guia", "/metas/resumen"]) {
  await p.goto("about:blank"); await p.goto("http://127.0.0.1:4173/panel-financiero/#" + route); await p.locator(".s-main").first().waitFor(); await p.waitForTimeout(700);
  const rows = await p.evaluate(() => {
    const out = [];
    const path = (n) => { const a = []; for (let q = n.parentElement, i = 0; q && i < 4; q = q.parentElement, i++) a.push(q.tagName.toLowerCase() + (q.classList.length ? "." + [...q.classList].slice(0, 3).join(".") : "")); return a.join(" < "); };
    for (const n of document.querySelectorAll(".s-main a[href], .s-main button, .s-main [role=button]")) {
      const r = n.getBoundingClientRect(); const s = getComputedStyle(n);
      if (!r.width || !r.height || n.disabled) continue;
      if (s.display === "inline") continue;
      if (r.height >= 44 && r.width >= 44) continue;
      out.push(`${n.tagName.toLowerCase()}.${[...n.classList].join(".")} «${(n.innerText || n.getAttribute("aria-label") || "").trim().slice(0, 30)}» ${Math.round(r.width)}x${Math.round(r.height)} d=${s.display} mh=${s.minHeight} pad=${s.paddingTop}/${s.paddingBottom} lh=${s.lineHeight} fs=${s.fontSize} | ${path(n)}`);
    }
    return out;
  });
  console.log("PROBE " + route); for (const x of rows) console.log("PROBE    " + x);
}
await b.close();
