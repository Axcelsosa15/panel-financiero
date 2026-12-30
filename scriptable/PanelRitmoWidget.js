// PanelRitmoWidget.js — tu ritmo de hoy en la pantalla de inicio (Scriptable).
//
// Sin cuenta Apple Developer: Scriptable (gratis en la App Store) corre
// este JavaScript y pinta un widget de verdad. NO es Live Activity y el
// refresco lo decide iOS (típicamente cada 15–30 min, sin garantía).
//
// Instalación (guía completa en scriptable/README.md):
// 1. En el panel: Más → Notificaciones y widget → Generar token del widget.
// 2. Pega el bloque de configuración que te enseña el panel en las tres
//    constantes de abajo (URL, clave pública y token). El token solo puede
//    leer tu snapshot de ritmo; revocarlo en el panel lo apaga al instante.
// 3. Crea un script en Scriptable con todo este contenido.
// 4. Pantalla de inicio: mantener presionado → + → Scriptable → mediano
//    (o pequeño) → mantener presionado el widget → Editar widget →
//    Script: este. Funciona también en pantalla de bloqueo rectangular.

// ===== Pega aquí tu bloque de configuración =====
const SUPABASE_URL = "https://TU-PROYECTO.supabase.co";
const SUPABASE_ANON_KEY = "TU-CLAVE-PUBLICA";
const TOKEN_WIDGET = "TU-TOKEN";
// ===============================================

// Configurable (fase 2): apaga lo que no quieras ver en el mediano.
const MOSTRAR_SEMANA_Y_MES = true;
const MOSTRAR_RACHA = true;
const MOSTRAR_META = false;

// En Editar widget → Parámetro, escribe "privado" para ocultar importes.
const OCULTAR_IMPORTES = typeof args !== "undefined" && String(args.widgetParameter || "").trim().toLowerCase() === "privado";

const URL_PANEL = "https://axcelsosa15.github.io/panel-financiero/#hoy";

const dinero = (n) =>
  n == null
    ? "—"
    : OCULTAR_IMPORTES ? "••••" : (n < 0 ? "−$" : "$") +
      Math.abs(n).toLocaleString("en-US", {
        minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
        maximumFractionDigits: 2,
      });

const COLORES = {
  "vas-bien": new Color("#22c55e"),
  apretado: new Color("#f59e0b"),
  pasado: new Color("#ef4444"),
  "sin-presupuesto": Color.gray(),
};

const TITULOS = {
  "vas-bien": "Vas bien",
  apretado: "Apretado",
  pasado: "Pasado hoy",
  "sin-presupuesto": "Sin presupuesto",
};

async function cargarSnapshot() {
  const req = new Request(`${SUPABASE_URL}/rest/v1/rpc/ritmo_snapshot_con_token`);
  req.method = "POST";
  req.headers = {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    "Content-Type": "application/json",
  };
  req.body = JSON.stringify({ p_token: TOKEN_WIDGET });
  req.timeoutInterval = 10;
  return await req.loadJSON();
}

function hoyLocal() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

async function crearWidget() {
  const w = new ListWidget();
  w.backgroundColor = new Color("#171a25");
  // Sugerencia de refresco; iOS decide el momento real.
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  w.url = URL_PANEL;

  let s = null;
  try {
    s = await cargarSnapshot();
  } catch (e) {
    s = null;
  }

  const familia = config.widgetFamily || "medium";
  const titulo = w.addText("QUEDA HOY · PRESUPUESTO");
  titulo.font = Font.boldSystemFont(11);
  titulo.lineLimit = 1;
  titulo.minimumScaleFactor = 0.7;
  titulo.textColor = Color.gray();

  if (!s || s.fecha !== hoyLocal() || s.hoy?.queda == null) {
    const t = w.addText(
      !s
        ? "Sin conexión con tu panel"
        : s.estado === "sin-presupuesto"
          ? "Pon tus límites en el panel"
          : "Datos de ayer. Abre el panel.",
    );
    t.font = Font.mediumSystemFont(15);
    t.textColor = Color.white();
    return w;
  }

  const queda = w.addText(dinero(s.hoy.queda));
  queda.font = Font.heavySystemFont(familia === "small" ? 30 : 36);
  queda.textColor = Color.white();
  queda.minimumScaleFactor = 0.6;

  const estado = w.addText(
    `${TITULOS[s.estado] || s.estado} · ${s.hoy.pctUsado ?? 0}% de tu día`,
  );
  estado.font = Font.semiboldSystemFont(13);
  estado.textColor = COLORES[s.estado] || Color.white();

  if (familia !== "small" && MOSTRAR_SEMANA_Y_MES) {
    w.addSpacer(8);
    const fila = w.addStack();
    const izq = fila.addStack();
    izq.layoutVertically();
    const a = izq.addText(`7 días: ${dinero(s.semana.queda)}`);
    a.font = Font.mediumSystemFont(13);
    a.textColor = Color.white();
    const b = izq.addText(`Mes: ${dinero(s.mes.restante)}`);
    b.font = Font.mediumSystemFont(13);
    b.textColor = Color.white();
    fila.addSpacer();
    const der = fila.addStack();
    der.layoutVertically();
    const c = der.addText(`Llevas ${dinero(s.hoy.gastado)}`);
    c.font = Font.mediumSystemFont(13);
    c.textColor = Color.gray();
    if (s.mes.diasRestantes != null) {
      const d = der.addText(`Quedan ${s.mes.diasRestantes} días`);
      d.font = Font.mediumSystemFont(13);
      d.textColor = Color.gray();
    }
  }

  if (MOSTRAR_RACHA && s.rachaDias >= 2) {
    const r = w.addText(`Racha: ${s.rachaDias} días en ritmo`);
    r.font = Font.mediumSystemFont(12); r.textColor = Color.gray();
  }
  if (MOSTRAR_META && s.meta) {
    const m = w.addText(`${s.meta.nombre}: ${s.meta.pct}% · faltan ${dinero(s.meta.falta)}`);
    m.font = Font.mediumSystemFont(12); m.textColor = Color.gray();
  }
  return w;
}

const widget = await crearWidget();
if (config.runsInWidget) {
  Script.setWidget(widget);
} else {
  await widget.presentMedium();
}
Script.complete();
