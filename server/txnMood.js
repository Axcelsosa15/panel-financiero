/**
 * «¿Qué sentías?»: la emoción opcional de un gasto, elegida de un toque en
 * Hoy › Anotar. Vive en el propio movimiento (`txn.mood`), así viaja con el
 * respaldo, la importación y la nube sin tabla nueva.
 *
 * Es opcional siempre: un gasto sin emoción es un gasto normal, y un valor
 * que no está en la lista se rechaza al guardar (nunca se inventa uno).
 * Lo usan los dos runtimes (server/index.js y src/clientStore.js) y la
 * importación (server/importModel.js).
 */

export const TXN_MOODS = ["aburrido", "estresado", "feliz", "cansado", "social"];

export const TXN_MOOD_LABEL = {
  aburrido: "Aburrido",
  estresado: "Estresado",
  feliz: "Feliz",
  cansado: "Cansado",
  social: "Con gente",
};

/** null / "" → null; uno de la lista → ese; cualquier otra cosa → fail(). */
export function optionalMood(value, fail) {
  if (value == null || value === "") return null;
  const mood = String(value).trim().toLowerCase();
  if (!TXN_MOODS.includes(mood)) fail("Esa emoción no está en la lista");
  return mood;
}

/** Lectura tolerante de lo ya guardado: lo que no está en la lista cuenta como sin emoción. */
export function leerMood(value) {
  return typeof value === "string" && TXN_MOODS.includes(value) ? value : null;
}
