/** Horas locales enteras, de lunes a domingo. Sin configuración válida: 9 PM. */
export function normalizarHorarioCierre(valor) {
  if (!Array.isArray(valor) || valor.length !== 7) return null;
  const horas = Array.from(valor);
  return horas.every(hora => Number.isInteger(hora) && hora >= 7 && hora <= 23) ? horas : null;
}

/** La fecha ya está en la zona local del usuario; no usar la zona del servidor. */
export function horaCierrePorDia(horario, fechaLocal) {
  if (typeof fechaLocal !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fechaLocal)) return null;
  const fecha = new Date(fechaLocal + "T00:00:00Z");
  if (!Number.isFinite(+fecha) || fecha.toISOString().slice(0, 10) !== fechaLocal) return null;
  const horas = normalizarHorarioCierre(horario);
  return horas ? horas[(fecha.getUTCDay() + 6) % 7] : 21;
}

/** Per-device overrides are integer local hours, intentionally narrower for
 * morning to respect quiet hours. Null closure follows the household schedule. */
export function horaMananaAparato(reglas) {
  const hora=reglas?.["hora-manana"];
  return Number.isInteger(hora)&&hora>=7&&hora<=11?hora:8;
}
export function horaCierreAparato(reglas, horario, fechaLocal) {
  const hora=reglas?.["hora-cierre"];
  return Number.isInteger(hora)&&hora>=7&&hora<=23?hora:horaCierrePorDia(horario,fechaLocal);
}
/** Only known schedule values travel with a new registration or local draft. */
export function preferenciasHorario(reglas) {
  const out={};
  const manana=reglas?.["hora-manana"], cierre=reglas?.["hora-cierre"];
  if(Number.isInteger(manana)&&manana>=7&&manana<=11)out["hora-manana"]=manana;
  if(cierre===null||(Number.isInteger(cierre)&&cierre>=7&&cierre<=23))out["hora-cierre"]=cierre;
  return out;
}
