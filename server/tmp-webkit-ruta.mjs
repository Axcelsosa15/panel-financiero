// Diagnóstico temporal (solo rama de revisión): en WebKit, ¿pasar de Pagos fijos a Hoy cambia la pantalla?
import { webkit } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
const BASE = "http://127.0.0.1:4173/panel-financiero/#";
const m = seedToModel(initialData(new Date(2026, 11, 16)));
const b = await webkit.launch({ headless: true });
for (const modo of ["goto", "recargar-y-goto", "recargar-y-goto-con-reloj", "recargar-y-hash"]) {
  const cx = await b.newContext({ viewport: { width: 390, height: 900 }, serviceWorkers: "block", timezoneId: "America/New_York", hasTouch: true, isMobile: true });
  const p = await cx.newPage();
  if (modo.endsWith("con-reloj")) await p.clock.install({ time: new Date("2026-12-16T12:00:00-05:00") });
  await p.addInitScript(({ m }) => { if (!localStorage.getItem("panel-financiero-model-v1")) localStorage.setItem("panel-financiero-model-v1", JSON.stringify(m)); localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ full: "patrimonial", daily: "v3" })); }, { m });
  await p.goto(BASE + "/plan/pagos-fijos"); await p.waitForTimeout(2500);
  if (modo === "goto") await p.goto(BASE + "/hoy");
  if (modo.startsWith("recargar")) await p.reload();
  if (modo === "recargar-y-goto" || modo === "recargar-y-goto-con-reloj") await p.goto(BASE + "/hoy");
  if (modo === "recargar-y-hash") await p.evaluate(() => { location.hash = "#/hoy"; });
  await p.waitForTimeout(2500);
  const disp = await p.locator(".disp").count(); const pf = await p.locator(".s-pagos-fijos").count();
  console.log(`DIAGRUTA modo=${modo} url=${p.url().split("#")[1]} disp=${disp} pagosFijos=${pf}`);
  await cx.close();
}
await b.close();
