import { useEffect, useState } from "react";
import { getStatus, subscribe } from "./cloud.js";

export default function useSyncStatus() {
  const [status, setStatus] = useState(getStatus);
  useEffect(() => subscribe(setStatus), []);
  return status;
}

export function syncLabel(status) {
  switch (status.state) {
    case "ok": return "Sincronizado";
    case "syncing": return "Sincronizando…";
    case "offline": return "Sin internet: se sube al volver";
    case "error": return "Sin sincronizar";
    case "choose": return "Elige qué datos usar";
    case "signed-out": return "Sincronización: entra a tu cuenta";
    case "needs-config": return "Sincronización apagada";
    default: return "";
  }
}
