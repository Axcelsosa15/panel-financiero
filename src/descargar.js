/**
 * Una sola forma de descargar un archivo hecho en el navegador (AUD-057).
 * iPhone pregunta antes de descargar: soltar el enlace enseguida dejaría el
 * archivo vacío, así que se suelta al minuto. Antes solo el JSON esperaba;
 * el Excel y el CSV lo soltaban en la misma vuelta.
 * @param {BlobPart} contenido texto o bytes
 * @param {string} filename
 * @param {string} type
 */
export function descargar(contenido, filename, type) {
  const url = URL.createObjectURL(new Blob([contenido], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Marca de orden de bytes UTF-8: sin ella Excel lee «SecciÃ³n» en vez de «Sección» (AUD-059). */
export const BOM = "\uFEFF";
