// Diagnóstico temporal (solo rama de revisión): en WebKit, ¿pasar de Pagos fijos a Hoy cambia la pantalla?
import { webkit } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
const BASE = "http://127.0.0.1:4173/panel-financiero/#";
const m = seedToModel(initialData(new Date(2026, 11, 16)));
const b = await webkit.launch({ headless: true });
for (const modo of ["goto", "hash", "toque-menu", "goto-con-reloj"]) {
  const cx = await b.newContext({ viewport: { width: 390, height: 900 }, serviceWorkers: "block", timezoneId: "America/New_York", hasTouch: true, isMobile: true });
  const p = await cx.newPage();
  if (modo === "goto-con-reloj") await p.clock.install({ time: new Date("2026-12-16T12:00:00-05:00") });
  await p.addInitScript(({ m }) => { if (!localStorage.getItem("panel-financiero-model-v1")) localStorage.setItem("panel-financiero-model-v1", JSON.stringify(m)); localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ full: "patrimonial", daily: "v3" })); }, { m });
  await p.goto(BASE + "/plan/pagos-fijos"); await p.waitForTimeout(2500);
  if (modo === "goto" || modo === "goto-con-reloj") await p.goto(BASE + "/hoy");
  if (modo === "hash") await p.evaluate(() => { location.hash = "#/hoy"; });
  if (modo === "toque-menu") await p.locator(".s-bottom-nav a, nav a").filter({ hasText: /^Hoy$/ }).first().tap().catch((e) => console.log("tap:", e.message.slice(0, 120)));
  await p.waitForTimeout(2500);
  const disp = await p.locator(".disp").count(); const pf = await p.locator(".s-pagos-fijos").count();
  console.log(`DIAGRUTA modo=${modo} url=${p.url().split("#")[1]} disp=${disp} pagosFijos=${pf}`);
  await cx.close();
}
await b.close();
