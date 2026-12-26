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
