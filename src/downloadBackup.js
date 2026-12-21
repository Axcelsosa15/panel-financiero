import { api, isClientStore } from "./api";
import { exportJsonName, rememberDownload, withFormatVersion } from "./backupHistory";

/** Descarga el JSON con fecha en el nombre y versión de formato, y anota cuándo fue. */
export async function downloadHouseholdJson() {
  let model;
  let filename = exportJsonName(new Date());
  if (isClientStore && api.exportModel) {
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
  const blob = new Blob([JSON.stringify(model, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
  rememberDownload();
}
