/**
 * Reglas de la notificación inteligente de ritmo: lógica pura, sin red.
 * La usa la Edge Function `ritmo-push` y la prueba
 * server/verify-ritmo-push.js. El contrato completo (anti-spam, silencio,
 * prioridades) está en docs/notificaciones-ritmo.md.
 */

export const PRIORIDAD = ["mes-exceso", "deuda-vence", "umbral-100", "gasto-grande", "umbral-80", "meta-cerca", "manana-baja", "racha-7", "manana"];

export const REGLAS_DEFECTO = {
  manana: true,
  "umbral-80": true,
  "umbral-100": true,
  "manana-baja": true,
  "mes-exceso": true,
  "gasto-grande": true,
  "meta-cerca": true,
  "deuda-vence": true,
  "racha-7": true,
};

export function dinero(n) {
  const valor = Math.abs(Number(n) || 0);
  return (
    "$" +
    valor.toLocaleString("en-US", {
      minimumFractionDigits: Number.isInteger(valor) ? 0 : 2,
      maximumFractionDigits: 2,
    })
  );
}

/** El día se pasó. `exceso` lo dice al centavo; sin él (snapshot viejo), el %. */
function pasadoHoy(snapshot) {
  return (snapshot.hoy?.exceso ?? 0) > 0 || (snapshot.hoy?.pctUsado ?? 0) > 100;
}

/**
 * El snapshot que vale para hoy: el de hoy tal cual o, si el panel no se ha
 * abierto todavía, el de ayer amanecido. No recalcula dinero: el presupuesto
 * de hoy es el «mañana» que el panel ya dejó calculado ayer. Solo dentro del
 * mismo mes y solo un día: más viejo, o de otro mes, ya no es un dato fiable
 * y devuelve null.
 */
export function snapshotParaHoy(snapshot, fechaLocal) {
  if (!snapshot) return null;
  if (snapshot.fecha === fechaLocal) return snapshot;
  const mismoMes = String(snapshot.fecha).slice(0, 7) === String(fechaLocal).slice(0, 7);
  if (!mismoMes || Date.parse(fechaLocal) - Date.parse(snapshot.fecha) !== 86400000) return null;
  const queda = snapshot.manana?.presupuesto ?? null;
  return {
    ...snapshot,
    fecha: fechaLocal,
    deAyer: true,
    mes: { ...snapshot.mes, diasRestantes: snapshot.mes.diasRestantes - 1 },
    hoy: { presupuesto: queda, gastado: 0, queda, exceso: 0, pctUsado: 0 },
  };
}

/**
 * Reglas que se disparan al pasar del snapshot anterior al nuevo (cruces).
 * Cruzar = antes debajo del umbral y ahora encima; si ya estabas encima no
 * se repite. Sin snapshot anterior no hay cruce que valga (primer guardado).
 */
export function reglasQueCruzan(antes, ahora) {
  const reglas = [];
  if (!antes || !ahora || ahora.estado === "sin-presupuesto") return reglas;
  if (antes.fecha !== ahora.fecha) return reglas; // día nuevo: manda el reloj

  const pctAntes = antes.hoy?.pctUsado ?? 0;
  const pctAhora = ahora.hoy?.pctUsado ?? 0;

  if (antes.mes.restante >= 0 && ahora.mes.restante < 0) {
    reglas.push({
      regla: "mes-exceso",
      body: `El mes se pasó por ${dinero(ahora.excesoMes)}. Tu ritmo queda en $0 hasta que entre ingreso o ajustes límites.`,
    });
  } else if (!pasadoHoy(antes) && pasadoHoy(ahora)) {
    const manana = ahora.manana?.presupuesto;
    const deMas = ahora.hoy.exceso > 0 ? `Te pasaste hoy por ${dinero(ahora.hoy.exceso)}.` : "Te pasaste hoy.";
    reglas.push({
      regla: "umbral-100",
      body:
        manana == null
          ? deMas
          : `${deMas} Mañana tu día baja a ${dinero(manana)} para compensar.`,
    });
  } else if (pctAntes < 80 && pctAhora >= 80) {
    reglas.push({
      regla: "umbral-80",
      body: `Llevas el ${pctAhora}% de tu día. Te quedan ${dinero(ahora.hoy.queda ?? 0)} para cerrar dentro de presupuesto.`,
    });
  }
  // Fase 2: cruces sobre los campos aditivos del snapshot v2. Si el campo
  // no viene (snapshot v1 o dato ausente), la regla simplemente no dispara.
  const gastoAntes = antes.gastoGrandeHoy?.pctDia ?? 0;
  const gastoAhora = ahora.gastoGrandeHoy?.pctDia ?? 0;
  if (gastoAntes < 80 && gastoAhora >= 80) {
    reglas.push({
      regla: "gasto-grande",
      body: `Un gasto de ${dinero(ahora.gastoGrandeHoy.monto)} se llevó el ${gastoAhora}% de tu día. Te quedan ${dinero(ahora.hoy.queda ?? 0)} de tu presupuesto de hoy.`,
    });
  }
  const metaAntes = antes.meta?.pct ?? 0;
  const metaAhora = ahora.meta?.pct ?? 0;
  if (ahora.meta && metaAntes < 90 && metaAhora >= 90 && metaAhora < 100) {
    reglas.push({
      regla: "meta-cerca",
      body: `${ahora.meta.nombre} va al ${metaAhora}%. Faltan ${dinero(ahora.meta.falta)} para cumplirla.`,
    });
  }
  if ((antes.rachaDias ?? 0) < 7 && (ahora.rachaDias ?? 0) >= 7) {
    reglas.push({
      regla: "racha-7",
      body: `${ahora.rachaDias} días seguidos dentro de tu ritmo. Sigue así.`,
    });
  }
  return reglas;
}

/** Deuda que vence en exactamente 3 días (reloj de las 8 AM). */
export function reglaDeudaVence(snapshot, fechaLocal) {
  const deuda = snapshot?.deudaProxima;
  if (!deuda?.fecha || !fechaLocal) return null;
  const dias = Math.round((Date.parse(deuda.fecha) - Date.parse(fechaLocal)) / 86400000);
  if (dias !== 3) return null;
  const minimo = deuda.minimo != null ? ` Mínimo ${dinero(deuda.minimo)}.` : "";
  return {
    regla: "deuda-vence",
    body: `${deuda.nombre} vence en 3 días (${deuda.fecha}).${minimo}`,
  };
}

/**
 * Resumen de las 8:00 AM, con el snapshot de hoy o el de ayer (y entonces lo
 * dice). Con el mes ya pasado no sale: de eso avisa mes-exceso.
 * Habla de presupuesto, no de «puedes gastar»: eso lo dice «Para gastar» con
 * el dinero que hay en el banco, y puede ser $0 con presupuesto de sobra.
 */
export function reglaManana(ultimo, fechaLocal) {
  const snapshot = snapshotParaHoy(ultimo, fechaLocal);
  if (!snapshot || snapshot.estado === "sin-presupuesto") return null;
  if (snapshot.hoy?.queda == null || snapshot.mes.restante < 0) return null;
  const dias = snapshot.mes.diasRestantes;
  return {
    regla: "manana",
    body: `De tu presupuesto quedan ${dinero(snapshot.hoy.queda)} para hoy y ${dinero(snapshot.mes.restante)} para el mes${dias ? ` (${dias} ${dias === 1 ? "día" : "días"})` : ""}.${snapshot.deAyer ? " Con lo anotado hasta ayer." : ""}`,
  };
}

export { horaCierrePorDia, normalizarHorarioCierre, horaMananaAparato, horaCierreAparato } from "./horarioCierre.js";

/** Reminder at the configured hour. A verified closed entry suppresses
 * the reminder. Old snapshots lack journal evidence and keep the original
 * conditional pace warning; never invent that a legacy day is unfinished. */
export function reglaCierre(snapshot, fechaLocal) {
  if (!snapshot || snapshot.fecha !== fechaLocal || snapshot.cierreCompletado === true) return null;
  const pendiente = snapshot.cierreCompletado === false;
  const hoy = snapshot.hoy?.presupuesto;
  const manana = snapshot.manana?.presupuesto;
  const baja = snapshot.estado !== "sin-presupuesto" && hoy != null && manana != null && hoy > 0 && manana < hoy * 0.8;
  if (baja) return {
    regla: "manana-baja",
    body: `Mañana tu día baja a ${dinero(manana)} (hoy era ${dinero(hoy)}) por lo gastado hoy.${pendiente?" Puedes cerrar tu día cuando estés listo.":""}`,
  };
  return pendiente ? {regla:"manana-baja",body:"Tu cierre de hoy está pendiente. Repasa tu día cuando estés listo."}:null;
}

/**
 * Mes en exceso pendiente de avisar (para tras el silencio nocturno). Si te
 * pasaste anoche, a las 7 AM el snapshot todavía es el de ayer: `deAyer` le
 * dice a la función que confirme que ayer no se avisó ya.
 */
export function reglaMesExcesoPendiente(ultimo, fechaLocal) {
  const snapshot = snapshotParaHoy(ultimo, fechaLocal);
  if (!snapshot || !(snapshot.mes.restante < 0)) return null;
  return {
    regla: "mes-exceso",
    deAyer: Boolean(snapshot.deAyer),
    body: `El mes se pasó por ${dinero(snapshot.excesoMes)}. Tu ritmo queda en $0 hasta que entre ingreso o ajustes límites.`,
  };
}

/** Silencio 10:00 PM – 7:00 AM en la hora local de la suscripción. */
export function enSilencio(horaLocal) {
  return horaLocal >= 22 || horaLocal < 7;
}

/** Hora y fecha locales en una zona IANA, sin asumir la del servidor. */
export function horaYFechaEnZona(zonaHoraria, ahora = new Date()) {
  try {
    const partes = new Intl.DateTimeFormat("en-CA", {
      timeZone: zonaHoraria || "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(ahora);
    const get = (tipo) => partes.find((parte) => parte.type === tipo)?.value;
    return {
      fecha: `${get("year")}-${get("month")}-${get("day")}`,
      hora: Number(get("hour")) % 24,
      segundoDeHora: Number(get("minute")) * 60 + Number(get("second")),
      zonaValida: true,
    };
  } catch {
    return { fecha: ahora.toISOString().slice(0, 10), hora: ahora.getUTCHours(), segundoDeHora: ahora.getUTCMinutes()*60+ahora.getUTCSeconds(), zonaValida:false };
  }
}

/** Limit provider retention to the current useful local window; accepted
 * delivery is not confirmed. Morning/debt can remain for at most 2 hours,
 * closure expires at the end of its chosen hour; other alerts expire before
 * quiet hours and no later than six hours after the request. */
export function ttlAviso(regla, hora, segundoDeHora) {
  const elapsed=Number.isInteger(segundoDeHora)&&segundoDeHora>=0&&segundoDeHora<3600?segundoDeHora:3599;
  if(regla==="manana-baja")return Math.max(0,3600-elapsed-1);
  const limite=Math.max(0,(22-hora)*3600-elapsed-1);
  return Math.min(limite,regla==="manana"||regla==="deuda-vence"?7200:21600);
}

/** Ordena candidatas por prioridad y corta al cupo que quede hoy. */
export function ordenarPorPrioridad(candidatas, cupoRestante) {
  return [...candidatas]
    .sort((a, b) => PRIORIDAD.indexOf(a.regla) - PRIORIDAD.indexOf(b.regla))
    .slice(0, Math.max(0, cupoRestante));
}

/** ¿La regla está encendida en esta suscripción? */
export function reglaEncendida(reglas, regla) {
  if (reglas && typeof reglas === "object" && Object.hasOwn(reglas,regla)) return reglas[regla] === true;
  return Boolean(REGLAS_DEFECTO[regla]);
}

/**
 * Valida los tres secretos VAPID sin enseñar ningún valor: dice cuáles
 * faltan o cuál está mal formado, para que el panel lo explique en vez de
 * un 500 opaco. Limpia espacios y comillas de un pegado descuidado.
 * Devuelve { ok: true, publica, privada, subject } ya limpios, o
 * { ok: false, error: "faltan-secretos-vapid", faltan: [...] }, o
 * { ok: false, error: "vapid-invalido", detalle: "subject" |
 *   "clave-publica" | "clave-privada" }.
 */
export function validarConfigVapid({ publica, privada, subject } = {}) {
  const limpiar = (valor) => {
    if (typeof valor !== "string") return "";
    const texto = valor.trim();
    const entreComillas =
      texto.length >= 2 &&
      ((texto.startsWith('"') && texto.endsWith('"')) ||
        (texto.startsWith("'") && texto.endsWith("'")));
    return entreComillas ? texto.slice(1, -1).trim() : texto;
  };
  const limpios = {
    VAPID_PUBLIC_KEY: limpiar(publica),
    VAPID_PRIVATE_KEY: limpiar(privada),
    VAPID_SUBJECT: limpiar(subject),
  };
  const faltan = Object.entries(limpios)
    .filter(([, valor]) => !valor)
    .map(([nombre]) => nombre);
  if (faltan.length) return { ok: false, error: "faltan-secretos-vapid", faltan };

  const bytesBase64Url = (texto) => {
    if (!/^[A-Za-z0-9_-]+={0,2}$/.test(texto)) return null;
    try {
      const base64 = texto.replace(/-/g, "+").replace(/_/g, "/");
      const binario = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
      return Uint8Array.from(binario, (c) => c.charCodeAt(0));
    } catch {
      return null;
    }
  };
  const publicaBytes = bytesBase64Url(limpios.VAPID_PUBLIC_KEY);
  if (!publicaBytes || publicaBytes.length !== 65 || publicaBytes[0] !== 0x04) {
    return { ok: false, error: "vapid-invalido", detalle: "clave-publica" };
  }
  const privadaBytes = bytesBase64Url(limpios.VAPID_PRIVATE_KEY);
  if (!privadaBytes || privadaBytes.length !== 32) {
    return { ok: false, error: "vapid-invalido", detalle: "clave-privada" };
  }
  const asunto = limpios.VAPID_SUBJECT;
  const subjectValido =
    /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(asunto) || /^https:\/\/[^\s]+$/.test(asunto);
  if (!subjectValido) return { ok: false, error: "vapid-invalido", detalle: "subject" };

  return {
    ok: true,
    publica: limpios.VAPID_PUBLIC_KEY,
    privada: limpios.VAPID_PRIVATE_KEY,
    subject: asunto,
  };
}
