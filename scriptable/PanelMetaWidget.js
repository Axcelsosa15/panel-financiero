// Widget de meta — tu meta principal con % y cuánto falta (Scriptable, fase 2).
// Mismo token revocable y snapshot que «Mi ritmo». Instalación: pega este
// código en un script nuevo de Scriptable, reemplaza las tres constantes
// por tu bloque de configuración (Más → Notificaciones y widget) y agrega
// el widget del tamaño indicado. El refresco lo decide iOS (15-30 min).

// ===== Pega aquí tu bloque de configuración =====
const SUPABASE_URL = "https://TU-PROYECTO.supabase.co";
const SUPABASE_ANON_KEY = "TU-CLAVE-PUBLICA";
const TOKEN_WIDGET = "TU-TOKEN";
// ===============================================

// En Editar widget → Parámetro, escribe "privado" para ocultar importes.
const OCULTAR_IMPORTES = typeof args !== "undefined" && String(args.widgetParameter || "").trim().toLowerCase() === "privado";

const URL_PANEL = "https://axcelsosa15.github.io/panel-financiero/#hoy";
const CREMA = new Color("#f7f3e8"), VERDE = new Color("#365314"),
  LIMA = new Color("#65a30d"), GRIS = new Color("#6b7280"),
  AMBAR = new Color("#d97706"), ROJO = new Color("#dc2626");
const dinero = (n) => n == null ? "—" : OCULTAR_IMPORTES ? "••••" : (n < 0 ? "−$" : "$") + Math.abs(n).toLocaleString("en-US",
  { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
const colorEstado = (e) => e === "pasado" ? ROJO : e === "apretado" ? AMBAR : LIMA;
const TITULOS = { "vas-bien": "Vas bien", apretado: "Apretado", pasado: "Pasado hoy", "sin-presupuesto": "Sin presupuesto" };

async function cargarSnapshot() {
  const req = new Request(`${SUPABASE_URL}/rest/v1/rpc/ritmo_snapshot_con_token`);
  req.method = "POST";
  req.headers = { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, "Content-Type": "application/json" };
  req.body = JSON.stringify({ p_token: TOKEN_WIDGET });
  req.timeoutInterval = 10;
  return await req.loadJSON();
}
function hoyLocal() { const d = new Date(), p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }
function baseWidget() { const w = new ListWidget(); w.backgroundColor = CREMA;
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000); w.url = URL_PANEL; return w; }
function titulo(w, texto) { const t = w.addText(texto); t.font = Font.boldSystemFont(11); t.textColor = GRIS; return t; }
function aviso(w, s) { const t = w.addText(!s ? "Sin conexión con tu panel"
  : s.estado === "sin-presupuesto" ? "Pon tus límites en el panel" : "Datos de ayer. Abre el panel.");
  t.font = Font.semiboldSystemFont(14); t.textColor = VERDE; }
async function snapshotDeHoy() { try { const s = await cargarSnapshot();
  return s && s.fecha === hoyLocal() ? s : (s || null); } catch (e) { return null; } }

async function crearWidget() {
  const w = baseWidget(); titulo(w, "TU META");
  const s = await snapshotDeHoy();
  if (!s) { aviso(w, s); return w; }
  if (!s.meta) { const t = w.addText("Crea una meta en el panel");
    t.font = Font.semiboldSystemFont(14); t.textColor = VERDE; return w; }
  const nombre = w.addText(s.meta.nombre);
  nombre.font = Font.boldSystemFont(15); nombre.textColor = VERDE; nombre.lineLimit = 2;
  const pct = w.addText(`${s.meta.pct}%`);
  pct.font = Font.heavySystemFont(32); pct.textColor = LIMA;
  const barra = w.addText("█".repeat(Math.round(s.meta.pct / 10)) + "░".repeat(10 - Math.round(s.meta.pct / 10)));
  barra.font = Font.systemFont(13); barra.textColor = LIMA;
  const falta = w.addText(`Faltan ${dinero(s.meta.falta)} de ${dinero(s.meta.objetivo)}`);
  falta.font = Font.mediumSystemFont(12); falta.textColor = GRIS;
  return w;
}

const widget = await crearWidget();
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentSmall();
Script.complete();
