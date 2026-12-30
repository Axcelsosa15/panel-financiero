// Sonda de diagnóstico (solo rama de auditoría, no se fusiona).
import { webkit } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
const base = "http://127.0.0.1:4173/panel-financiero/#";
const model = seedToModel(initialData());
const b = await webkit.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const p = await ctx.newPage();
await p.addInitScript(({ model }) => { if (!localStorage.getItem("panel-financiero-model-v1")) localStorage.setItem("panel-financiero-model-v1", JSON.stringify(model)); }, { model });
for (const route of ["/hoy", "/plan/pasivos", "/plan/presupuesto/completo", "/plan/cheque"]) {
  await p.goto(base + route); await p.locator(".s-main").first().waitFor(); await p.waitForTimeout(800);
  const r = await p.evaluate(() => {
    const out = {};
    const bar = document.querySelector(".s-flows-bottom");
    if (bar) { const s = getComputedStyle(bar); out.bar = { cls: bar.className, bg: s.backgroundColor, bgi: s.backgroundImage.slice(0, 120), op: s.opacity, bf: s.backdropFilter || s.webkitBackdropFilter, wbf: s.webkitBackdropFilter, filter: s.filter, html: [...document.documentElement.attributes].map(a => a.name + "=" + a.value).join(" "), simple: document.querySelector(".simple")?.className }; }
    const rows = [];
    for (const n of document.querySelectorAll(".s-main h1,.s-main h2,.s-main h3,.s-main h4,.s-main p,.s-main span,.s-main strong,.s-main small,.s-page-head *")) {
      if (!n.innerText || n.innerText.length > 60 || n.children.length > 2) continue;
      const before = n.getBoundingClientRect();
      const lh = parseFloat(getComputedStyle(n).lineHeight) || 20;
      if (before.height < lh * 1.6) continue;
      const tw = getComputedStyle(n).textWrap || getComputedStyle(n).textWrapMode;
      const old = n.style.textWrap; n.style.textWrap = "wrap";
      const after = n.getBoundingClientRect();
      n.style.textWrap = old;
      const par = n.parentElement; const ps = getComputedStyle(par);
      rows.push(`${n.tagName}.${[...n.classList].join(".")} «${n.innerText.replace(/\s+/g, " ")}» tw=${tw} w=${Math.round(before.width)} h=${Math.round(before.height)} → wrap: w=${Math.round(after.width)} h=${Math.round(after.height)} | parent ${par.tagName}.${[...par.classList].slice(0,2).join(".")} ${ps.display} w=${Math.round(par.getBoundingClientRect().width)}`);
    }
    out.rows = rows.slice(0, 40);
    return out;
  });
  console.log("PROBE", route, JSON.stringify(r.bar));
  for (const x of r.rows) console.log("PROBE   ", x);
}
await b.close();
