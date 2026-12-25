import { amPm } from "../format.js";

/** Cómo se llama cada origen de fallo en la tarjeta «Fallos de la app». */
export const ORIGEN_FALLO = {
  pantalla: "Pantalla",
  codigo: "Código",
  promesa: "Tarea en segundo plano",
  sync: "Sincronización",
};

/** «25 dic, 7:40 AM»: fecha corta y hora de 12 horas, en la hora del aparato. */
export function cuandoFallo(iso) {
  const fecha = new Date(iso);
  if (!iso || Number.isNaN(fecha.getTime())) return "sin fecha";
  const texto = new Intl.DateTimeFormat("es-US", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(fecha);
  return amPm(texto).replace(/\.(?=,|\s)/, "");
}

/** Texto plano para pegar en un chat o un issue: una línea por fallo. */
export function textoParaCopiar(lista) {
  const lineas = lista.map((fallo) => {
    const partes = [
      ORIGEN_FALLO[fallo.origen] || fallo.origen,
      fallo.ruta || "sin pantalla",
      `${fallo.veces}x`,
      fallo.aparatos.join("/") || "aparato desconocido",
      `última ${fallo.ultima || "sin fecha"}`,
      fallo.versiones.length ? `build ${fallo.versiones.join(", ")}` : null,
    ].filter(Boolean);
    return `- ${fallo.mensaje} (${partes.join(" · ")})`;
  });
  return ["Fallos del panel financiero", ...lineas].join("\n");
}
