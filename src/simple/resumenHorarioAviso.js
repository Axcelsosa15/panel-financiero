/** Más muestra el horario guardado; el único editor vive en Ajustes. */
import { normalizarHorarioCierre } from "../../supabase/functions/ritmo-push/horarioCierre.js";
import { getStorage, isModelShape, STORAGE_KEY } from "../storageSafety.js";

const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const textoHora = hora => `${hora % 12 || 12} ${hora < 12 ? "AM" : "PM"}`;

export function resumenHorarioAviso(settings) {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return null;
  if (settings.cierrePorDia == null) return "9 PM todos los días (predeterminado).";
  const horas = normalizarHorarioCierre(settings.cierrePorDia);
  if (!horas) return null;
  if (horas.every(hora => hora === horas[0])) return `${textoHora(horas[0])} todos los días.`;
  return horas.map((hora, indice) => `${DIAS[indice]} ${textoHora(hora)}`).join(" · ");
}

/** @param {{ storage?: Pick<Storage,"getItem"> }} [options] */
export function leerResumenHorarioAviso({ storage } = {}) {
  try {
    const text = getStorage(storage)?.getItem(STORAGE_KEY);
    if (!text) return null;
    const model = JSON.parse(text);
    return isModelShape(model) ? resumenHorarioAviso(model.settings) : null;
  } catch {
    return null;
  }
}
