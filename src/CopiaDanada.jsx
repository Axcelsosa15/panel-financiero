import { useState } from "react";
import { isClientStore } from "./api";
import { downloadDamagedCopy } from "./downloadBackup";
import { readDamagedText } from "./storageSafety";

/**
 * Lo guardado no se puede leer. Antes se mandaba a la consola del navegador,
 * que el iPhone no tiene; ahora se descarga aquí mismo.
 */
export default function CopiaDanada({ className }) {
  const [hay] = useState(() => isClientStore && Boolean(readDamagedText()));
  if (!hay) return null;
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        try {
          downloadDamagedCopy();
        } catch (error) {
          alert(error.message || "No se pudo descargar");
        }
      }}
    >
      Descargar copia dañada
    </button>
  );
}
