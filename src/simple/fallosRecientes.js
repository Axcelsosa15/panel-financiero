import { amPm } from "../format.js";
import { simpleRoute } from "./routes.js";

/** Cómo se llama cada origen de fallo en la tarjeta «Fallos de la app». */
export const ORIGEN_FALLO = {
  pantalla: "Pantalla",
  codigo: "Código",
  promesa: "Tarea en segundo plano",
  sync: "Sincronización",
};

const COPIA = "Si se repite, copia el informe y pégalo en el chat.";
/**
 * Qué significa cada tipo para quien usa la app. El tipo va como «[tipo]» al
 * principio del mensaje (registroErrores.js); sin él, manda el origen.
 * peso: 3 algo no se pudo usar, 2 algo falló por dentro, 1 molesta.
 */
const TIPOS = {
  pantalla: { titulo: "Una pantalla no se pudo mostrar", peso: 3, hacer: `Toca «Volver a intentar» o recarga. Tus datos no cambian. ${COPIA}` },
  carga: { titulo: "Una parte de la app no cargó", peso: 3, hacer: `Recarga con internet para bajarla otra vez. ${COPIA}` },
  blanco: { titulo: "La app abrió en blanco", peso: 3, hacer: `Recarga con internet. ${COPIA}` },
  sync: { titulo: "La sincronización falló", peso: 3, hacer: "Revisa el estado en «Sincronizar», arriba en esta página, y toca «Sincronizar ahora»." },
  cifra: { titulo: "No se pudo explicar una cifra", peso: 2, hacer: `Falló el desglose de una cifra. ${COPIA}` },
  codigo: { titulo: "Algo falló por dentro", peso: 2, hacer: `Si una acción no respondió, repítela. ${COPIA}` },
  promesa: { titulo: "Una tarea en segundo plano falló", peso: 2, hacer: `Si algo no se guardó o no cargó, repítelo. ${COPIA}` },
  recargas: { titulo: "La app se recargó varias veces seguidas", peso: 2, hacer: `Si no recargabas tú, es un fallo: copia el informe y pégalo en el chat.` },
  congelada: { titulo: "La pantalla dejó de responder", peso: 1, hacer: `Tardó más de un segundo en contestar. ${COPIA}` },
  lenta: { titulo: "Una página tardó en abrir", peso: 1, hacer: `Puede ser la conexión. ${COPIA}` },
  salto: { titulo: "La pantalla se movió sola", peso: 1, hacer: COPIA },
  parpadeo: { titulo: "La página parpadeó al abrirla", peso: 1, hacer: COPIA },
};
const PESOS = {
  3: { texto: "Grave", clase: "is-bad" },
  2: { texto: "Medio", clase: "is-warn" },
  1: { texto: "Molesto", clase: "" },
};

function nombreDeRuta(ruta) {
  if (!ruta) return null;
  const simple = simpleRoute(ruta.replace(/^#/, "").split("#")[0]);
  if (simple?.page === "mas") return "Más";
  return simple?.tab ? `${simple.flow.label} · ${simple.tab.label}` : null;
}

/** De una fila técnica a algo que se entiende: qué pasó, cuánto importa, dónde y si sigue vivo. */
export function explicarFallo(fallo, version) {
  const [, marca, resto] = /^\[(\w+)\] (.*)$/s.exec(fallo.mensaje) || [];
  const tipo = marca && Object.hasOwn(TIPOS, marca) ? marca : Object.hasOwn(TIPOS, fallo.origen) ? fallo.origen : "codigo";
  const { titulo, peso, hacer } = TIPOS[tipo];
  return {
    ...fallo,
    tipo,
    titulo,
    peso,
    nivel: PESOS[peso],
    hacer,
    detalle: tipo === marca ? resto : fallo.mensaje,
    lugar: nombreDeRuta(fallo.ruta),
    // Sin saber la versión no se puede dar por pasado.
    vigente: !version || !fallo.versiones.length || fallo.versiones.includes(version),
  };
}

/**
 * Primero lo que sigue pasando en la versión que usas, lo más grave arriba. Lo
 * que solo pasó en versiones anteriores va aparte: no volver a verlo no prueba
 * que esté arreglado, así que no se dice «resuelto».
 */
export function diagnosticar(lista, version) {
  const fallos = lista.map((fallo) => explicarFallo(fallo, version));
  const porPeso = (a, b) => b.peso - a.peso || (a.ultima < b.ultima ? 1 : a.ultima > b.ultima ? -1 : 0);
  return {
    vigentes: fallos.filter((fallo) => fallo.vigente).sort(porPeso),
    anteriores: fallos.filter((fallo) => !fallo.vigente).sort(porPeso),
  };
}

/** Cómo va el propio registro, para no confundir «sin fallos» con «no está mirando». */
export function textoRegistro({ enEspera, envio }, conSesion) {
  const espera = enEspera ? ` ${enEspera} en espera en este aparato.` : "";
  if (envio && !envio.ok) return { mal: true, texto: `El último envío a la nube no salió (${envio.codigo || "sin detalle"}).${espera}` };
  if (!conSesion) return { mal: false, texto: `Se guardan en este aparato y suben cuando entres a tu cuenta.${espera}` };
  if (envio) return { mal: false, texto: `Último envío a la nube: ${cuandoFallo(envio.at)}.${espera}` };
  return { mal: false, texto: `Este aparato todavía no ha enviado ninguno.${espera}` };
}

/** Qué contestó «Probar el registro». */
export function textoPrueba({ ok, paso, codigo }) {
  if (ok) return "Funciona: guardó aquí, subió a la nube y se leyó de vuelta.";
  const detalle = codigo === "sin-red" ? " No hay conexión." : codigo ? ` (${codigo})` : "";
  if (paso === "aparato") return "Este navegador no deja guardar fallos. Puede estar lleno o en modo privado.";
  if (paso === "sesion") return "En este aparato funciona. Entra a tu cuenta para comprobar también la nube.";
  if (paso === "subir") return `En este aparato funciona, pero no se pudo subir a la nube.${detalle}`;
  return `Subió a la nube, pero no se pudo leer de vuelta.${detalle}`;
}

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

/** Informe para pegar en un chat o un issue: con la pila, que es lo que dice qué línea falló. */
export function textoParaCopiar(lista, version = null) {
  const lineas = lista.map((fallo) => {
    const partes = [
      ORIGEN_FALLO[fallo.origen] || fallo.origen,
      fallo.ruta || "sin pantalla",
      `${fallo.veces}x`,
      fallo.aparatos.join("/") || "aparato desconocido",
      `última ${fallo.ultima || "sin fecha"}`,
      fallo.versiones.length ? `build ${fallo.versiones.join(", ")}` : null,
    ].filter(Boolean);
    const pila = fallo.pila ? `\n${fallo.pila.split("\n").slice(0, 8).map((linea) => `    ${linea.trim()}`).join("\n")}` : "";
    return `- ${fallo.mensaje} (${partes.join(" · ")})${pila}`;
  });
  return ["Fallos del panel financiero", ...(version ? [`Versión en uso: ${version}`] : []), ...lineas].join("\n");
}
