/**
 * «Por dentro»: lo que el panel hace sin que se vea, una entrada por función.
 *
 * Cada entrada dice qué hace, dónde se cambia y, si se puede leer sin tocar
 * nada, cómo va en este aparato (`estado`). `estado` es una función pura: recibe
 * lo ya leído (`ctx`) y devuelve `{ texto, nivel }` o null. Nada de aquí guarda,
 * sincroniza ni calcula dinero: solo describe y lee estados que ya existen.
 *
 * Para sumar una función nueva basta otra entrada en esta lista.
 */
import { syncLabel } from "../sync/useSyncStatus.js";
import { DAILY_COPIES, WEEKLY_COPIES, backupReminder, backupCloudCurrent } from "../backupHistory.js";
import { REGLAS } from "../pushClient.js";
import { dayKey } from "../backupHistory.js";
import { CORTE_HORA, cierreDefault } from "../simple/cierreDia.js";
import { lienzo } from "../lienzos.js";

const ruta = (id, ancla = "") => {
  const pantalla = lienzo(id);
  return pantalla ? `${pantalla.simple}${ancla}` : null;
};

function fechaCorta(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("es", { day: "numeric", month: "short" });
}

function diaValido(iso) {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const date = new Date(iso + "T00:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === iso;
}

export function estadoSincronizacion(sync, now = new Date()) {
  if (!sync || !sync.state) return null;
  const texto = syncLabel(sync);
  if (!texto) return null;
  if (sync.state === "ok" && sync.pending === false) {
    if (backupCloudCurrent(sync, now)) return { texto, nivel: "ok" };
    const last = typeof sync.lastSync === "string" ? new Date(sync.lastSync) : null;
    const anterior = last && Number.isFinite(+last) && last.toISOString() === sync.lastSync && +last <= +now;
    return { texto: anterior ? "Sin cambios pendientes · confirmación hace más de 24 h" : "Sin sincronización confirmada", nivel: "warn" };
  }
  return { texto, nivel: ["error", "choose", "offline", "ok"].includes(sync.state) ? "warn" : "info" };
}

export function estadoCopias(datos, now = null, hasData = false) {
  const copias = Array.isArray(datos) ? datos : datos?.copies;
  if (!Array.isArray(copias)) return null;
  const hoy = now ? dayKey(now) : null;
  const dias = new Set();
  let incomplete = Boolean(datos?.incomplete) || Boolean(now && !hoy);
  for (const copia of copias) {
    if (!diaValido(copia?.day) || (hoy && copia.day > hoy)) { incomplete = true; continue; }
    dias.add(copia.day);
  }
  if (!dias.size) return incomplete
    ? { texto: "No se pudieron comprobar las copias", nivel: "warn" }
    : { texto: "Todavía sin copias en este aparato", nivel: hasData ? "warn" : "info" };
  const ultima = [...dias].sort().at(-1);
  const cuantas = dias.size === 1 ? "1 copia" : `${dias.size} copias`;
  return { texto: `${cuantas} · la última del ${fechaCorta(`${ultima}T12:00:00`)}${incomplete ? " · lectura parcial" : ""}`, nivel: incomplete ? "warn" : "ok" };
}

export function estadoRespaldo({ lastDownload = null, now = new Date(), hasData = true, syncStatus = null } = {}) {
  if (hasData === false) return null;
  if (hasData !== true) return { texto: "No se pudieron comprobar los datos que necesitan respaldo", nivel: "warn" };
  if (!Number.isFinite(+now)) return { texto: "Fecha del aparato sin confirmar", nivel: "warn" };
  // La misma regla que el recordatorio de Hoy: con la nube al día el plazo es
  // de 30 días, no 7. Sin pasar la sync, esta fila avisaba a los 7 días
  // mientras el recordatorio real seguía en silencio.
  const aviso = backupReminder({ lastDownload, now, hasData, syncStatus });
  if (aviso?.never) return { texto: "Sin descarga confirmada en este aparato", nivel: "warn" };
  if (aviso) return { texto: `Hace ${aviso.days} días del último`, nivel: "warn" };
  const fecha = lastDownload ? fechaCorta(lastDownload) : null;
  return fecha ? { texto: `Último: ${fecha}`, nivel: "ok" } : null;
}

export function estadoNotificaciones(push) {
  if (!push || typeof push.soportado !== "boolean") return null;
  if (push.esIOS && !push.instalado) return { texto: "Instala el panel en tu iPhone para recibirlas", nivel: "info" };
  if (!push.soportado) return { texto: "Este navegador no las recibe", nivel: "info" };
  if (push.permiso === "denied") return { texto: "Bloqueadas en este aparato", nivel: "warn" };
  if (push.permiso !== "granted") return { texto: "Sin activar en este aparato", nivel: "info" };
  if (!push.conSesion) return { texto: "Permiso dado · entra a tu cuenta", nivel: "info" };
  if (push.suscrito == null) return { texto: "Suscripción sin confirmar", nivel: "warn" };
  if (!push.suscrito) return { texto: "Permiso dado · falta activar la suscripción", nivel: "warn" };
  return { texto: "Suscripción local activa · entrega no comprobada", nivel: "info" };
}

/** El corte cambia la fecha propuesta, no la fecha de los movimientos. */
export function estadoCierre({ today = null, journal = null, now = new Date() } = {}) {
  if (!diaValido(today) || dayKey(now) !== today) return null;
  const fecha = cierreDefault(today, now);
  const dia = fecha === today ? "Hoy" : "Ayer";
  const fila = Array.isArray(journal?.week) ? journal.week.find(entry => entry?.date === fecha) : null;
  if (typeof fila?.closed !== "boolean") return { texto: `${dia}: cierre sin confirmar`, nivel: "info" };
  return { texto: `${dia}: ${fila.closed ? "cerrado" : "pendiente de cierre"}`, nivel: fila.closed ? "ok" : "info" };
}

export const POR_DENTRO = Object.freeze([
  {
    id: "sincronizacion",
    label: "Sincronización",
    hace: "Sube cada cambio a tu cuenta poco después de guardar y une lo que anotas en tus otros aparatos.",
    donde: "/mas",
    dondeLabel: "Ver en Más",
    estado: (ctx) => estadoSincronizacion(ctx.sync, ctx.now),
  },
  {
    id: "copias",
    label: "Copias diarias",
    hace: `Guarda una copia por día en este aparato: ${DAILY_COPIES} diarias y ${WEEKLY_COPIES} semanales.`,
    donde: ruta("guia", "#respaldos"),
    dondeLabel: "Ver respaldos",
    estado: (ctx) => estadoCopias(ctx.copias, ctx.now, ctx.hasData),
  },
  {
    id: "respaldo",
    label: "Respaldo descargado",
    hace: "Te recuerda descargar tu respaldo cuando pasan 7 días sin hacerlo, o 30 si tu nube está al día.",
    donde: ruta("ajustes", "#ajustes-datos"),
    dondeLabel: "Descargar en Ajustes",
    estado: (ctx) => estadoRespaldo({ lastDownload: ctx.lastDownload, now: ctx.now, hasData: ctx.hasData, syncStatus: ctx.sync }),
  },
  {
    id: "versiones",
    label: "Versiones en la nube",
    hace: "La nube guarda tus versiones recientes y una por día durante 30 días, para volver atrás si algo sale mal.",
    donde: "/mas",
    dondeLabel: "Volver a una versión en Más",
    estado: () => null,
  },
  {
    id: "revision",
    label: "Revisión de datos",
    hace: "Al guardar, la nube rechaza montos y fechas que no tienen sentido y te avisa de lo que no cuadra.",
    donde: ruta("centro-avisos"),
    dondeLabel: "Ver avisos",
    estado: () => null,
  },
  {
    id: "notificaciones",
    label: "Notificaciones",
    hace: `Hasta ${REGLAS.length} avisos: resumen de la mañana, al 80 y 100 % de tu día, gasto grande, deuda por vencer y más.`,
    donde: "/mas#s-notif-title",
    dondeLabel: "Elegir en Más",
    estado: (ctx) => estadoNotificaciones(ctx.push),
  },
  {
    id: "cierre",
    label: "Corte del día",
    hace: `Antes de las ${CORTE_HORA} AM, Cierre propone el día anterior para que puedas cerrar tu noche. Los movimientos conservan su propia fecha.`,
    donde: ruta("cierre"),
    dondeLabel: "Ir al Cierre",
    estado: estadoCierre,
  },
  {
    id: "montos",
    label: "Regla de montos",
    hace: "Todos los formularios usan la misma regla: sin negativos, sin texto y con centavos exactos.",
    donde: null,
    dondeLabel: null,
    estado: () => null,
  },
  {
    id: "deshacer",
    label: "Deshacer",
    hace: "Guarda tus últimos cambios para deshacerlos, aunque recargues la página.",
    donde: null,
    dondeLabel: null,
    estado: () => null,
  },
  {
    id: "actualizaciones",
    label: "Actualizaciones",
    hace: "Busca una versión nueva del panel y se actualiza sola cuando no estás escribiendo nada.",
    donde: ruta("ajustes"),
    dondeLabel: "Buscar en Ajustes",
    estado: () => null,
  },
]);

/** El estado de una entrada sin romper la página si algo falla al leer. */
export function estadoDe(entrada, ctx) {
  try {
    return entrada.estado(ctx || {}) || null;
  } catch {
    return null;
  }
}
