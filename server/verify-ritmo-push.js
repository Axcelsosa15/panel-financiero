/**
 * Notificación inteligente de ritmo: reglas puras de la Edge Function
 * (supabase/functions/ritmo-push/reglas.js) y las piezas estáticas de la
 * PWA (manifest, service worker solo-push, registro) y del widget
 * Scriptable.
 *
 * Lo que fija este archivo:
 *  - Cruces 80 % / 100 % / mes-exceso solo al cruzar, no en cada guardado.
 *  - Resumen de mañana con el snapshot de hoy o el de ayer del mismo mes;
 *    cierre solo con el de hoy. Siempre con presupuesto.
 *  - Silencio 22:00–07:00, prioridades y cupo diario.
 *  - El SW precarga el build con caché versionada, sigue entregando push
 *    y el manifest es standalone con rutas relativas (Pages usa subruta).
 *  - Scriptable lee por RPC con token y no lleva secretos reales.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  enSilencio,
  horaYFechaEnZona,
  horaCierrePorDia,
  normalizarHorarioCierre,
  ordenarPorPrioridad,
  reglaCierre,
  reglaDeudaVence,
  reglaEncendida,
  reglaManana,
  reglaMesExcesoPendiente,
  reglasQueCruzan,
  snapshotParaHoy,
  validarConfigVapid,
} from "../supabase/functions/ritmo-push/reglas.js";
import {
  codificarLlavesVapid,
  ejecutarYRefrescarEnSegundoPlano,
  enviarPrueba,
  extraerMotivoFuncion,
  generarLlavesVapid,
} from "../src/pushClient.js";
import { ritmoSnapshot } from "../src/ritmoSnapshot.js";

const checks = [];
function check(name, fn) {
  try {
    fn();
    checks.push(`ok  ${name}`);
  } catch (error) {
    checks.push(`FAIL ${name}: ${error.message}`);
    process.exitCode = 1;
  }
}

const snap = (pct, restante = 606.85, fecha = "2026-12-20") => ({
  fecha,
  estado: restante < 0 ? "pasado" : pct > 100 ? "pasado" : pct >= 90 ? "apretado" : "vas-bien",
  hoy: { presupuesto: 81.07, gastado: 30.5, queda: 50.57, pctUsado: pct },
  semana: { presupuesto: 354, queda: 354 },
  mes: { presupuesto: 2000, gastado: 2000 - restante, restante, diasRestantes: 12 },
  manana: { presupuesto: 55.17 },
  excesoMes: restante < 0 ? -restante : 0,
});

check("cruce del 80% avisa una vez; ya encima no repite", () => {
  const cruza = reglasQueCruzan(snap(70), snap(85));
  assert.equal(cruza.length, 1);
  assert.equal(cruza[0].regla, "umbral-80");
  assert.match(cruza[0].body, /85%/);
  assert.deepEqual(reglasQueCruzan(snap(85), snap(90)), []);
  assert.deepEqual(reglasQueCruzan(null, snap(90)), []);
});

check("cruce del 100% manda sobre el 80% en el mismo guardado", () => {
  const cruza = reglasQueCruzan(snap(70), snap(120));
  assert.equal(cruza.length, 1);
  assert.equal(cruza[0].regla, "umbral-100");
  assert.match(cruza[0].body, /mañana tu día baja/i);
});

check("mes en exceso al cruzar a negativo; día nuevo no cruza", () => {
  const cruza = reglasQueCruzan(snap(90, 10), snap(110, -120));
  assert.equal(cruza[0].regla, "mes-exceso");
  assert.match(cruza[0].body, /\$120/);
  assert.deepEqual(reglasQueCruzan(snap(70, 606.85, "2026-12-19"), snap(90)), []);
  const sin = { ...snap(0), estado: "sin-presupuesto" };
  assert.deepEqual(reglasQueCruzan(snap(70), sin), []);
});

check("con snapshots reales: 80 %, 100 % y mes-exceso sí se alcanzan", () => {
  // Las pruebas de arriba inventan el %; esta usa el productor de verdad.
  // Amanecen $300 para 10 días: el día es de $30.
  const real = (hoy) => ritmoSnapshot({
    budgetTotal: 1000, gastadoMes: 700 + hoy, gastadoHoy: hoy, diasRestantes: 10, fecha: "2026-12-22",
  });
  const cruce = (a, b) => reglasQueCruzan(real(a), real(b));
  assert.deepEqual(cruce(0, 20).map((r) => r.regla), []);
  assert.deepEqual(cruce(20, 24).map((r) => r.regla), ["umbral-80"]);
  assert.match(cruce(20, 24)[0].body, /80%.*\$6 /);
  assert.deepEqual(cruce(24, 30).map((r) => r.regla), [], "gastar justo el día no es pasarse");
  assert.deepEqual(cruce(30, 30.01).map((r) => r.regla), ["umbral-100"], "un centavo de más ya es pasarse");
  assert.match(cruce(24, 45)[0].body, /Te pasaste hoy por \$15\. Mañana tu día baja a \$28\.33/);
  assert.deepEqual(cruce(45, 50).map((r) => r.regla), []);
  assert.deepEqual(cruce(45, 320).map((r) => r.regla), ["mes-exceso"]);
  // Último día: no hay mañana que baje.
  const ultimo = (hoy) => ritmoSnapshot({ budgetTotal: 100, gastadoMes: 70 + hoy, gastadoHoy: hoy, diasRestantes: 1, fecha: "2026-12-31" });
  assert.equal(reglasQueCruzan(ultimo(10), ultimo(31))[0].regla, "mes-exceso");
});

check("snapshot de ayer: sirve para amanecer dentro del mismo mes", () => {
  const ayer = ritmoSnapshot({ budgetTotal: 1000, gastadoMes: 745, gastadoHoy: 45, diasRestantes: 10, fecha: "2026-12-22" });
  assert.equal(snapshotParaHoy(ayer, "2026-12-22"), ayer);
  const hoy = snapshotParaHoy(ayer, "2026-12-23");
  // Mismo número que publicaría el panel al abrirlo hoy sin gastar nada.
  const delPanel = ritmoSnapshot({ budgetTotal: 1000, gastadoMes: 745, gastadoHoy: 0, diasRestantes: 9, fecha: "2026-12-23" });
  assert.equal(hoy.hoy.queda, delPanel.hoy.queda);
  assert.equal(hoy.mes.diasRestantes, 9);
  assert.equal(hoy.deAyer, true);
  // Más viejo, futuro, otro mes o basura: nada.
  for (const fecha of ["2026-12-24", "2026-12-21", "basura", ""]) assert.equal(snapshotParaHoy(ayer, fecha), null, fecha);
  assert.equal(snapshotParaHoy({ ...ayer, fecha: "2026-12-31" }, "2027-01-01"), null);
  assert.equal(snapshotParaHoy(null, "2026-12-22"), null);
});

check("resumen de mañana: de hoy o de ayer, con presupuesto y sin mentir", () => {
  const manana = reglaManana(snap(0), "2026-12-20");
  assert.equal(manana.regla, "manana");
  assert.match(manana.body, /\$50\.57/);
  assert.doesNotMatch(manana.body, /ayer/);
  // Sin abrir el panel hoy: sale con lo de ayer, y lo dice.
  const conAyer = reglaManana(snap(0), "2026-12-21");
  assert.match(conAyer.body, /\$55\.17/);
  assert.match(conAyer.body, /11 días/);
  assert.match(conAyer.body, /hasta ayer/);
  assert.equal(reglaManana(snap(0), "2026-12-22"), null, "dos días sin abrir: nada");
  // Mes pasado: «Te quedan $120» sería falso; de eso avisa mes-exceso.
  assert.equal(reglaManana(snap(100, -120), "2026-12-20"), null);
  assert.equal(reglaManana({ ...snap(0), estado: "sin-presupuesto" }, "2026-12-20"), null);
});

check("cierre solo si mañana baja 20% o más", () => {
  const baja = { ...snap(95), manana: { presupuesto: 50 } }; // hoy 81.07 → -38%
  assert.equal(reglaCierre(baja, "2026-12-20").regla, "manana-baja");
  assert.equal(reglaCierre({ ...snap(50), manana: { presupuesto: 70 } }, "2026-12-20"), null);
});

check("recordatorio de cierre sólo pendiente con evidencia; cerrado no avisa",()=>{
 const baja={...snap(95),manana:{presupuesto:50}};
 assert.equal(reglaCierre({...baja,cierreCompletado:true},"2026-12-20"),null);
 assert.equal(reglaCierre({...baja,cierreCompletado:false},"2026-12-20").regla,"manana-baja");
 const sinBaja={...snap(0),manana:{presupuesto:81.07},cierreCompletado:false};
 assert.match(reglaCierre(sinBaja,"2026-12-20").body,/cierre de hoy está pendiente/);
 assert.equal(reglaCierre(sinBaja,"2026-12-21"),null);
 const viejo={...sinBaja};delete viejo.cierreCompletado;assert.equal(reglaCierre(viejo,"2026-12-20"),null);
});
check("horario de cierre lunes a domingo, validación y zona local", () => {
  const horas = [17,18,19,20,21,22,23];
  for (let i=0; i<7; i++) assert.equal(horaCierrePorDia(horas, `2026-12-${21+i}`), horas[i]);
  assert.equal(horaCierrePorDia(null, "2026-12-22"), 21);
  assert.equal(horaCierrePorDia(horas, "2026-02-30"), null);
  assert.equal(horaCierrePorDia(horas, "2026-12-22T00:00Z"), null);
  for (const inv of [[21,23], [...horas.slice(0,6),24], [...horas.slice(0,6),"23"], Array(7), [6,18,19,20,21,22,23], {}]) {
    assert.equal(normalizarHorarioCierre(inv), null);
    assert.equal(horaCierrePorDia(inv, "2026-12-22"), 21);
  }
  const normal = normalizarHorarioCierre(horas);
  assert.notEqual(normal, horas);
  const verano = horaYFechaEnZona("America/New_York", new Date("2027-07-06T03:05:00Z"));
  assert.equal(verano.fecha, "2027-07-05");
  assert.equal(verano.hora, 23);
  assert.equal(horaCierrePorDia(horas, verano.fecha), 17);
});

check("mes-exceso pendiente para tras el silencio", () => {
  assert.equal(reglaMesExcesoPendiente(snap(110, -5), "2026-12-20").regla, "mes-exceso");
  assert.equal(reglaMesExcesoPendiente(snap(50), "2026-12-20"), null);
  // Te pasaste anoche a las 11 PM: a las 7 AM el snapshot es el de ayer.
  const anoche = reglaMesExcesoPendiente(snap(110, -5), "2026-12-21");
  assert.equal(anoche.regla, "mes-exceso");
  assert.equal(anoche.deAyer, true);
  assert.equal(reglaMesExcesoPendiente(snap(110, -5), "2026-12-22"), null);
});


check("fase 2: gasto grande, meta cerca y racha cruzan una vez", () => {
  const antes={...snap(50),gastoGrandeHoy:{monto:20,pctDia:25},meta:{nombre:"Fondo",pct:85,falta:150},rachaDias:6};
  const ahora={...snap(85),gastoGrandeHoy:{monto:70,pctDia:86},meta:{nombre:"Fondo",pct:92,falta:80},rachaDias:7};
  const reglas=reglasQueCruzan(antes,ahora).map(r=>r.regla);
  assert.ok(reglas.includes("gasto-grande")); assert.ok(reglas.includes("meta-cerca")); assert.ok(reglas.includes("racha-7"));
  assert.deepEqual(reglasQueCruzan(ahora,{...ahora,hoy:{...ahora.hoy,pctUsado:86}}).filter(r=>["gasto-grande","meta-cerca","racha-7"].includes(r.regla)),[]);
  // Snapshot v1 sin campos fase 2: no dispara ni revienta.
  assert.deepEqual(reglasQueCruzan(snap(50),snap(60)),[]);
});

check("fase 2: deuda vence solo a 3 días exactos", () => {
  const s={...snap(10),deudaProxima:{nombre:"Tarjeta",fecha:"2026-12-23",dias:3,minimo:35,balance:500}};
  assert.equal(reglaDeudaVence(s,"2026-12-20").regla,"deuda-vence");
  assert.match(reglaDeudaVence(s,"2026-12-20").body,/Tarjeta.*3 días/);
  assert.equal(reglaDeudaVence(s,"2026-12-21"),null);
  assert.equal(reglaDeudaVence(snap(10),"2026-12-20"),null);
});

check("silencio nocturno y prioridades con cupo", () => {
  assert.equal(enSilencio(23), true);
  assert.equal(enSilencio(3), true);
  assert.equal(enSilencio(7), false);
  assert.equal(enSilencio(21), false);
  const orden = ordenarPorPrioridad(
    [{ regla: "manana" }, { regla: "mes-exceso" }, { regla: "umbral-80" }],
    2,
  );
  assert.deepEqual(orden.map((r) => r.regla), ["mes-exceso", "umbral-80"]);
});

check("hora y fecha en la zona de la suscripción, no la del servidor", () => {
  // 2026-12-20T13:00Z = 8:00 AM en Nueva York (EST).
  const { fecha, hora } = horaYFechaEnZona("America/New_York", new Date("2026-12-20T13:00:00Z"));
  assert.equal(fecha, "2026-12-20");
  assert.equal(hora, 8);
});

check("interruptores por regla con defectos del diseño", () => {
  assert.equal(reglaEncendida({}, "manana"), true);
  assert.equal(reglaEncendida({}, "manana-baja"), true);
  for (const regla of ["gasto-grande", "meta-cerca", "deuda-vence", "racha-7"]) {
    assert.equal(reglaEncendida({}, regla), true, regla);
    assert.equal(reglaEncendida({ [regla]: false }, regla), false, regla);
  }
  assert.equal(reglaEncendida({ manana: false }, "manana"), false);
  assert.equal(reglaEncendida({ manana: "false" }, "manana"), false,"configuración inválida no autoriza avisos");
  assert.equal(reglaEncendida(null, "umbral-80"), true);
});

check("PWA: manifest standalone relativo, precache versionado y push", () => {
  const manifest = JSON.parse(
    readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"),
  );
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, ".");
  assert.equal(manifest.scope, ".");
  assert.ok(manifest.icons.every((icon) => !icon.src.startsWith("/")));
  const sw = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
  assert.match(sw, /showNotification/);
  assert.match(sw, /notificationclick/);
  assert.match(sw, /caches\.open/);
  assert.match(sw, /panel-precache-__PANEL_CACHE__/);
  assert.match(sw, /__PANEL_PRECACHE__/);
  assert.match(sw, /PANEL_SKIP_WAITING/);
  assert.match(sw, /caches\.delete/);
  assert.match(sw, /panel-shell-meta/);
  assert.match(sw, /previous/);
  const main = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
  assert.match(main, /serviceWorker/);
  assert.match(main, /BASE_URL/);
  assert.match(main, /updateViaCache:\s*"none"/);
  const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(index, /%BASE_URL%manifest\.webmanifest/);
  assert.match(index, /apple-touch-icon/);
  assert.doesNotMatch(index, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
  // El toque de la notificación lleva directo al panel móvil en Hoy: la
  // ruta relativa de la función se resuelve contra el scope real, en la
  // subruta de Pages y en la raíz de Vercel, y nunca fuera del panel.
  const resolver = sw.match(/function urlDelPanel\(destino\) \{[\s\S]*?\n\}/)[0];
  const conScope = (scope) =>
    new Function("self", `${resolver}; return urlDelPanel;`)({
      registration: { scope },
    });
  const pages = conScope("https://axcelsosa15.github.io/panel-financiero/");
  assert.equal(pages("./#hoy"), "https://axcelsosa15.github.io/panel-financiero/#hoy");
  assert.equal(pages(undefined), "https://axcelsosa15.github.io/panel-financiero/#hoy");
  assert.equal(pages("/#hoy"), "https://axcelsosa15.github.io/panel-financiero/#hoy");
  assert.equal(
    pages("https://otro.example/#hoy"),
    "https://axcelsosa15.github.io/panel-financiero/#hoy",
  );
  const vercel = conScope("https://panel-financiero-wheat.vercel.app/");
  assert.equal(vercel("./#hoy"), "https://panel-financiero-wheat.vercel.app/#hoy");
  assert.match(sw, /data: \{ url: urlDelPanel\(data\.url\) \}/);
  assert.match(sw, /client\.url\.startsWith\(self\.registration\.scope\)/);
  assert.match(sw, /openWindow\(url\)/);
  const fonts = readFileSync(new URL("../src/fonts.css", import.meta.url), "utf8");
  assert.match(fonts, /font-family:\s*"Source Sans 3"/);
  assert.match(fonts, /font-family:\s*"Instrument Sans"/);
  assert.match(fonts, /\.woff2/);
  assert.doesNotMatch(fonts, /fonts\.google/);
});

check("la Edge Function exige dueño o servicio y nunca lleva la privada", () => {
  const fn = readFileSync(
    new URL("../supabase/functions/ritmo-push/index.ts", import.meta.url),
    "utf8",
  );
  assert.match(fn, /VAPID_PRIVATE_KEY/);
  assert.match(fn, /no-autorizado/);
  assert.match(fn, /notificaciones_enviadas/);
  assert.doesNotMatch(fn, /BEGIN (EC )?PRIVATE KEY/);
});

check("la tarjeta de Más se ve desde el primer render, sin esperar a Supabase", () => {
  const tarjeta = readFileSync(new URL("../src/simple/NotificacionesWidget.jsx", import.meta.url), "utf8");
  // Nacía en null y solo aparecía tras el refresco asíncrono: si Supabase
  // tardaba o fallaba, «Generar token del widget» no se encontraba en Más.
  assert.ok(!tarjeta.includes("if (!estado) return null"), "la tarjeta no debe nacer invisible");
  assert.ok(tarjeta.includes("useState(() => {"), "el estado inicial debe calcularse en síncrono");
  assert.ok(tarjeta.includes("Generar token del widget"), "falta el botón del token");
});

check("Scriptable lee por RPC con token y sin secretos reales", () => {
  for (const archivo of ["PanelRitmoWidget.js", "PanelHoyWidget.js", "PanelBloqueoWidget.js", "PanelMetaWidget.js"]) {
    const widget = readFileSync(new URL(`../scriptable/${archivo}`, import.meta.url), "utf8");
    assert.match(widget, /ritmo_snapshot_con_token/, archivo);
    assert.match(widget, /TU-TOKEN/, archivo);
    assert.doesNotMatch(widget, /service_role|sb_secret/, archivo);
  }
  const ritmo = readFileSync(new URL("../scriptable/PanelRitmoWidget.js", import.meta.url), "utf8");
  assert.match(ritmo, /MOSTRAR_SEMANA_Y_MES/);
  const meta = readFileSync(new URL("../scriptable/PanelMetaWidget.js", import.meta.url), "utf8");
  assert.match(meta, /s\.meta/);
});

// Generador de llaves VAPID en el navegador (WebCrypto): el formato debe
// ser el que espera npm:web-push en la Edge Function, igual que la CLI.
{
  const b64url = (bytes) => Buffer.from(bytes).toString("base64url");
  const dec = (texto) => new Uint8Array(Buffer.from(texto, "base64url"));
  try {
    // Vector conocido: pública 0x04 || 1..64, privada 1..32.
    const publicaBytes = new Uint8Array(65);
    publicaBytes[0] = 0x04;
    for (let i = 1; i < 65; i++) publicaBytes[i] = i;
    const privadaBytes = Uint8Array.from({ length: 32 }, (_, i) => i + 1);
    const vector = codificarLlavesVapid(publicaBytes, privadaBytes);
    assert.equal(vector.publica, b64url(publicaBytes));
    assert.equal(vector.privada, b64url(privadaBytes));
    assert.equal(dec(vector.publica).length, 65);
    assert.equal(dec(vector.privada).length, 32);
    // Escalar corto se rellena a 32 bytes; pública mala se rechaza.
    assert.equal(dec(codificarLlavesVapid(publicaBytes, new Uint8Array([7])).privada).length, 32);
    assert.throws(() => codificarLlavesVapid(new Uint8Array(64), privadaBytes));

    // Ida y vuelta real con WebCrypto de Node: el par generado firma y la
    // pública codificada verifica, como hará web-push al enviar.
    const par = await generarLlavesVapid(globalThis.crypto.subtle);
    const publica = dec(par.publica);
    const privada = dec(par.privada);
    assert.equal(publica.length, 65);
    assert.equal(publica[0], 0x04);
    assert.equal(privada.length, 32);
    const x = b64url(publica.slice(1, 33));
    const y = b64url(publica.slice(33, 65));
    const privadaKey = await crypto.subtle.importKey(
      "jwk",
      { kty: "EC", crv: "P-256", x, y, d: par.privada },
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"],
    );
    const publicaKey = await crypto.subtle.importKey(
      "raw",
      publica,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const datos = new TextEncoder().encode("ritmo-push");
    const firma = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privadaKey, datos);
    assert.equal(
      await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, publicaKey, firma, datos),
      true,
    );
    checks.push("ok  llaves VAPID generadas en el navegador: formato web-push e ida y vuelta");
  } catch (error) {
    checks.push(`FAIL llaves VAPID: ${error.message}`);
    process.exitCode = 1;
  }
}

check("la tarjeta genera llaves sin guardar la privada y avisa al regenerar", () => {
  const tarjeta = readFileSync(new URL("../src/simple/NotificacionesWidget.jsx", import.meta.url), "utf8");
  assert.ok(tarjeta.includes("Generar llaves"), "falta el botón de generar llaves");
  assert.ok(tarjeta.includes("Copiar clave privada"), "falta copiar la privada");
  assert.ok(tarjeta.includes("Copiar clave pública"), "falta copiar la pública junto a la privada");
  assert.match(tarjeta, /invalida las suscripciones/);
  // El aviso de llaves vive dentro de su sección, antes del widget: al pie
  // de la tarjeta no se veía donde el dueño estaba mirando.
  const seccionLlaves = tarjeta.indexOf("<h3>Llaves VAPID</h3>");
  const aviso = tarjeta.indexOf("avisoLlaves ?");
  const seccionWidget = tarjeta.indexOf("<h3>Widget en tu pantalla de inicio</h3>");
  assert.ok(seccionLlaves < aviso && aviso < seccionWidget, "el aviso debe ir junto a Llaves VAPID");
  // Ninguna acción espera el refresco para enseñar su resultado.
  assert.doesNotMatch(tarjeta, /await refrescar\(\)/);
  const cliente = readFileSync(new URL("../src/pushClient.js", import.meta.url), "utf8");
  assert.match(cliente, /generateKey\(\{ name: "ECDSA", namedCurve: "P-256" \}/);
  // La privada jamás se persiste: el único localStorage es la pública.
  assert.doesNotMatch(cliente, /localStorage\.setItem\([^)]*privada/i);
  assert.doesNotMatch(cliente, /from\("push_subscriptions"\)[\s\S]{0,200}privada/);
});

// El cuelgue reportado: generar llaves no enseñaba ni clave ni error porque
// el resultado esperaba refrescar() y ese refresco podía no terminar.
{
  try {
    let refrescoLlamado = false;
    const resultado = await Promise.race([
      ejecutarYRefrescarEnSegundoPlano(
        async () => ({ publica: "PUB", privada: "PRI" }),
        () => {
          refrescoLlamado = true;
          return new Promise(() => {}); // refrescar colgado, como el reportado
        },
      ),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("el resultado esperó al refresco colgado")), 500),
      ),
    ]);
    assert.deepEqual(resultado, { publica: "PUB", privada: "PRI" });
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(refrescoLlamado, true, "el refresco igual debe correr en segundo plano");
    checks.push("ok  con el refresco colgado, el resultado se enseña igual");
  } catch (error) {
    checks.push(`FAIL refresco colgado: ${error.message}`);
    process.exitCode = 1;
  }
}

check("la función dice qué secreto falta o cuál está mal, sin valores", () => {
  const publicaBytes = new Uint8Array(65);
  publicaBytes[0] = 0x04;
  for (let i = 1; i < 65; i++) publicaBytes[i] = i;
  const valida = {
    publica: Buffer.from(publicaBytes).toString("base64url"),
    privada: Buffer.from(Uint8Array.from({ length: 32 }, (_, i) => i + 1)).toString("base64url"),
    subject: "mailto:dueno@example.com",
  };
  assert.equal(validarConfigVapid(valida).ok, true);
  // Pegado descuidado: espacios y comillas se limpian.
  const descuidada = validarConfigVapid({
    publica: ` "${valida.publica}" `,
    privada: valida.privada,
    subject: " mailto:dueno@example.com ",
  });
  assert.equal(descuidada.ok, true);
  assert.equal(descuidada.publica, valida.publica);
  // Falta el subject: se nombra, como le pasó al dueño.
  assert.deepEqual(validarConfigVapid({ ...valida, subject: "" }), {
    ok: false,
    error: "faltan-secretos-vapid",
    faltan: ["VAPID_SUBJECT"],
  });
  assert.deepEqual(validarConfigVapid({}).faltan, [
    "VAPID_PUBLIC_KEY",
    "VAPID_PRIVATE_KEY",
    "VAPID_SUBJECT",
  ]);
  // Mal formados: detalle preciso, nunca el valor.
  assert.deepEqual(validarConfigVapid({ ...valida, subject: "dueno@example.com" }), {
    ok: false,
    error: "vapid-invalido",
    detalle: "subject",
  });
  assert.equal(
    validarConfigVapid({ ...valida, publica: valida.publica.slice(0, 40) }).detalle,
    "clave-publica",
  );
  assert.equal(
    validarConfigVapid({ ...valida, privada: valida.privada.slice(0, 20) }).detalle,
    "clave-privada",
  );
  const fn = readFileSync(
    new URL("../supabase/functions/ritmo-push/index.ts", import.meta.url),
    "utf8",
  );
  assert.match(fn, /validarConfigVapid/);
  assert.match(fn, /try \{\s*webpush\.setVapidDetails/);
  assert.match(fn, /envio-rechazado/);
  // CORS: sin cabeceras el navegador ejecuta el POST pero no lee la
  // respuesta y el panel enseñaba un falso error tras llegar la prueba.
  assert.match(fn, /Access-Control-Allow-Origin/);
  assert.match(fn, /authorization, x-client-info, apikey, content-type/);
  assert.match(fn, /req\.method === "OPTIONS"/);
  // Toda respuesta JSON pasa por el helper con CORS (solo queda el suyo).
  assert.equal(fn.match(/Response\.json\(/g).length, 1);
  assert.match(fn, /headers: CABECERAS_CORS/);
});

// El non-2xx genérico de supabase-js esconde el motivo en error.context.
{
  try {
    const cuerpo = { error: "faltan-secretos-vapid", faltan: ["VAPID_SUBJECT"], enviadas: 0 };
    const errorHttp = {
      message: "Edge Function returned a non-2xx status code",
      context: { clone: () => ({ json: async () => cuerpo }) },
    };
    assert.deepEqual(await extraerMotivoFuncion(errorHttp, null), {
      ok: false,
      motivo: "faltan-secretos-vapid",
      faltan: ["VAPID_SUBJECT"],
      detalle: undefined,
      status: undefined,
    });
    const supabaseFalso = {
      functions: { invoke: async () => ({ data: null, error: errorHttp }) },
    };
    assert.equal((await enviarPrueba(supabaseFalso, "dueno")).motivo, "faltan-secretos-vapid");
    const rechazo = {
      functions: {
        invoke: async () => ({
          data: { enviadas: 0, error: "envio-rechazado", status: 401 },
          error: null,
        }),
      },
    };
    const resultado = await enviarPrueba(rechazo, "dueno");
    assert.equal(resultado.motivo, "envio-rechazado");
    assert.equal(resultado.status, 401);
    // Éxito real manda: enviadas>=1 con error de lectura (CORS/red) es ok,
    // no el falso «función no disponible» tras llegar la notificación.
    const exitoConErrorLectura = {
      functions: {
        invoke: async () => ({
          data: { enviadas: 1 },
          error: { message: "Failed to send a request to the Edge Function" },
        }),
      },
    };
    assert.deepEqual(await enviarPrueba(exitoConErrorLectura, "dueno"), {
      ok: true,
      enviadas: 1,
    });
    // Sin cuerpo legible se cae a funcion-no-disponible, no al texto crudo.
    assert.equal(
      (await extraerMotivoFuncion({ message: "Edge Function returned a non-2xx status code" }, null))
        .motivo,
      "funcion-no-disponible",
    );
    checks.push("ok  la prueba enseña el motivo real, no el non-2xx genérico");
  } catch (error) {
    checks.push(`FAIL motivo de la función: ${error.message}`);
    process.exitCode = 1;
  }
}

// Execute the four Scriptable scripts with a fake ListWidget and local data.
// No real endpoint, token or device access; the Request below never opens a socket.
{
 try{
  const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
  const date=new Date(),fecha=[date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
  const snapshot={fecha,estado:"vas-bien",hoy:{queda:42.70,gastado:19.01,pctUsado:31},semana:{queda:72.03},mes:{restante:-200.02,diasRestantes:4},meta:{nombre:"Meta QA",pct:42,falta:500.25,objetivo:1000.50}};
  class ColorQA{static gray(){return new ColorQA();}static white(){return new ColorQA();}}
  for(const name of ["PanelRitmoWidget","PanelHoyWidget","PanelBloqueoWidget","PanelMetaWidget"]){
   const source=readFileSync(new URL("../scriptable/"+name+".js",import.meta.url),"utf8");
   const execute=new AsyncFunction("args","Color","ListWidget","Font","Request","config","Script",source);
   const run=async parameter=>{
    const texts=[];
    class WidgetQA{addText(t){texts.push(String(t));return {};}addStack(){return this;}addSpacer(){}layoutVertically(){}}
    const font=new Proxy({}, {get:()=>()=>({})});
    class RequestQA{async loadJSON(){return snapshot;}}
    await execute({widgetParameter:parameter},ColorQA,WidgetQA,font,RequestQA,{runsInWidget:true,widgetFamily:"medium"},{setWidget(){},complete(){}});
    return texts.join(" ");
   };
   const priv=await run("privado"),normal=await run("");
   assert.match(priv,/••••/,name+" mascara");assert.doesNotMatch(priv,/\$/u,name+" sin moneda");assert.match(normal,/\$/u,name+" sin parámetro muestra monto");
  }
  checks.push("ok  cuatro widgets Scriptable preservan la opción privado usando un motor de prueba sin red");
 }catch(error){checks.push("FAIL Widget privado: "+error.message);process.exitCode=1;}
}
console.log(checks.join("\n"));
if (process.exitCode) console.error("\n✗ verify-ritmo-push falló");
else console.log("\n✓ verify-ritmo-push en verde");
