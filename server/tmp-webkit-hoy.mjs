// Diagnóstico temporal (solo rama de revisión): ¿por qué no aparece .disp en WebKit?
import { webkit } from "playwright";
import { mkdir } from "node:fs/promises";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
const BASE = "http://127.0.0.1:4173/panel-financiero/#";
await mkdir("qa-screenshots/iphone-webkit", { recursive: true });
const m = seedToModel(initialData(new Date(2026, 11, 16)));
const b = await webkit.launch({ headless: true });
for (const clock of ["none", "install", "setFixedTime"]) {
  const cx = await b.newContext({ viewport: { width: 390, height: 900 }, serviceWorkers: "block", timezoneId: "America/New_York", hasTouch: true });
  const p = await cx.newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (msg) => { if (msg.type() === "error") errs.push("console: " + msg.text()); });
  try {
    if (clock === "install") await p.clock.install({ time: new Date("2026-12-16T12:00:00-05:00") });
    if (clock === "setFixedTime") await p.clock.setFixedTime(new Date("2026-12-16T12:00:00-05:00"));
  } catch (e) { errs.push("clock: " + e.message); }
  await p.addInitScript(({ m }) => { localStorage.setItem("panel-financiero-model-v1", JSON.stringify(m)); localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ full: "patrimonial", daily: "v3" })); }, { m });
  await p.goto(BASE + "/hoy"); await p.waitForTimeout(4000);
  const disp = await p.locator(".disp").count();
  const text = (await p.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 300);
  await p.screenshot({ path: `qa-screenshots/iphone-webkit/diag-hoy-${clock}.jpg`, type: "jpeg", quality: 60 });
  console.log(`DIAG clock=${clock} disp=${disp} errs=${JSON.stringify(errs.slice(0, 4))} text=${text}`);
  await cx.close();
}
await b.close();
