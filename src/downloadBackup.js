import { api, isClientStore } from "./api";
import { exportJsonName, rememberDownload, withFormatVersion } from "./backupHistory";
import { readDamagedText, readPriorDamagedText } from "./storageSafety";

// StorageEvent only reaches other documents, not the mounted page that exported.
export const BACKUP_DOWNLOAD_EVENT = "panel-backup-download-recorded";

/** Descarga el JSON con fecha en el nombre y versión de formato, y anota cuándo fue. */
export async function downloadHouseholdJson() {
  let model;
  let filename = exportJsonName(new Date());
  if (isClientStore && "exportModel" in api && typeof api.exportModel === "function") {
    model = withFormatVersion(api.exportModel());
  } else {
    const response = await fetch("/api/export.json");
    if (!response.ok) throw new Error("No se pudo exportar");
    const data = await response.json();
    model = withFormatVersion(data);
    const header = response.headers.get("Content-Disposition") || "";
    const match = /filename="([^"]+)"/.exec(header);
    if (match) filename = match[1];
  }
  descargar(JSON.stringify(model, null, 2), filename, "application/json");
  if (rememberDownload()) window.dispatchEvent(new Event(BACKUP_DOWNLOAD_EVENT));
}

function descargar(text, filename, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  // iPhone pregunta antes de descargar: soltarlo ya dejaría el archivo vacío.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Lo que no se puede leer, tal cual está guardado. */
export function downloadDamagedCopy() {
  const text = readDamagedText();
  if (!text) throw new Error("Lo guardado ya se puede leer: toca «Reintentar».");
  descargar(text, exportJsonName(new Date()).replace(".json", "-danado.json"), "application/json");
}

/** Descarga la copia apartada anterior si aún existe y es distinta. */
export function downloadPriorDamagedCopy() {
  const text=readPriorDamagedText();
  if(!text)throw new Error("La copia anterior ya no está disponible como archivo distinto. Conserva la copia actual y toca Reintentar.");
  descargar(text,exportJsonName(new Date()).replace(".json","-danado-anterior.json"),"application/json");
}
