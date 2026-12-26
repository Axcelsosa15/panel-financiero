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
import { DAILY_COPIES, WEEKLY_COPIES, backupReminder } from "../backupHistory.js";
import { REGLAS } from "../pushClient.js";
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

export function estadoSincronizacion(sync) {
  if (!sync || !sync.state) return null;
  const texto = syncLabel(sync);
  if (!texto) return null;
  const nivel = sync.state === "ok" && sync.pending === false ? "ok" : ["error", "choose", "offline", "ok"].includes(sync.state) ? "warn" : "info";
  return { texto, nivel };
}

export function estadoCopias(copias) {
  if (!Array.isArray(copias)) return null;
  if (!copias.length) return { texto: "Todavía sin copias en este aparato", nivel: "info" };
  const ultima = copias.map((copia) => String(copia.day || "")).sort().pop();
  const cuantas = copias.length === 1 ? "1 copia" : `${copias.length} copias`;
  return { texto: ultima ? `${cuantas} · la última del ${fechaCorta(`${ultima}T12:00:00`) || ultima}` : cuantas, nivel: "ok" };
}

export function estadoRespaldo({ lastDownload = null, now = new Date(), hasData = true, syncStatus = null } = {}) {
  if (!hasData) return null;
  // La misma regla que el recordatorio de Hoy: con la nube al día el plazo es
  // de 30 días, no 7. Sin pasar la sync, esta fila avisaba a los 7 días
  // mientras el recordatorio real seguía en silencio.
  const aviso = backupReminder({ lastDownload, now, hasData, syncStatus });
  if (aviso?.never) return { texto: "Nunca lo has descargado en este aparato", nivel: "warn" };
  if (aviso) return { texto: `Hace ${aviso.days} días del último`, nivel: "warn" };
  const fecha = lastDownload ? fechaCorta(lastDownload) : null;
  return fecha ? { texto: `Último: ${fecha}`, nivel: "ok" } : null;
}

export function estadoNotificaciones(push) {
  if (!push) return null;
  if (!push.soportado) return { texto: push.esIOS && !push.instalado ? "Instala el panel en tu iPhone para recibirlas" : "Este navegador no las recibe", nivel: "info" };
  if (push.permiso === "granted") return { texto: "Permiso dado en este aparato", nivel: "ok" };
  if (push.permiso === "denied") return { texto: "Bloqueadas en este aparato", nivel: "warn" };
  return { texto: "Sin activar en este aparato", nivel: "info" };
}

export const POR_DENTRO = Object.freeze([
  {
    id: "sincronizacion",
    label: "Sincronización",
    hace: "Sube cada cambio a tu cuenta poco después de guardar y une lo que anotas en tus otros aparatos.",
    donde: "/mas",
    dondeLabel: "Ver en Más",
    estado: (ctx) => estadoSincronizacion(ctx.sync),
  },
  {
    id: "copias",
    label: "Copias diarias",
    hace: `Guarda una copia por día en este aparato: ${DAILY_COPIES} diarias y ${WEEKLY_COPIES} semanales.`,
    donde: ruta("guia", "#respaldos"),
    dondeLabel: "Ver respaldos",
    estado: (ctx) => estadoCopias(ctx.copias),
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
    donde: ruta("ajustes"),
    dondeLabel: "Elegir en Ajustes",
    estado: (ctx) => estadoNotificaciones(ctx.push),
  },
  {
    id: "cierre",
    label: "Corte del día",
    hace: "El cierre del día corta a las 5 AM, así lo que anotas después de medianoche cuenta para la noche anterior.",
    donde: ruta("cierre"),
    dondeLabel: "Ir al Cierre",
    estado: () => null,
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
