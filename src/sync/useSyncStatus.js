import { useEffect, useState } from "react";
import { getStatus, subscribe } from "./cloud.js";

export default function useSyncStatus() {
  const [status, setStatus] = useState(getStatus);
  useEffect(() => subscribe(setStatus), []);
  return status;
}

export function syncLabel(status) {
  switch (status.state) {
    case "ok": return status.pending === true ? "Cambios pendientes" : status.pending === false ? "Sincronizado" : "Estado sin confirmar";
    case "syncing": return "Sincronizando…";
    case "offline": return "Sin internet: se sube al volver";
    case "error": return "Sin sincronizar";
    case "choose": return "Elige qué datos usar";
    case "signed-out": return "Sincronización: entra a tu cuenta";
    case "needs-config": return "Sincronización apagada";
    default: return "";
  }
}

// Nunca confundir una última confirmación (pasada) con el estado de hoy.
export function syncLastConfirmed(status) {
  if (!["ok", "offline", "error", "syncing", "choose"].includes(status?.state)) return null;
  const iso = status.lastSync;
  const date = typeof iso === "string" ? new Date(iso) : null;
  if (!date || !Number.isFinite(date.getTime()) || date.toISOString() !== iso) return "Sin sincronización confirmada en este aparato.";
  const day = date.toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" });
  const time = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
  return `Última confirmación: ${day} · ${time}`;
}

export function syncPendingText(status) {
  if (!["ok", "offline", "error", "syncing", "choose"].includes(status?.state)) return null;
  return status.pending === true ? "Hay cambios por subir."
    : status.pending === false ? "No hay cambios locales pendientes."
      : "No se sabe si quedan cambios por subir.";
}
