/**
 * Registro de fallos (TD7): si algo se rompe en el teléfono, queda anotado.
 *
 * Se guarda primero en el aparato (funciona sin internet y sin sesión) y sube a
 * `panel_errors` después de una sincronización. Lleva solo texto técnico:
 * nunca el hogar, y antes de guardar se tapan montos, correos y claves.
 *
 * Nada de aquí puede romper la app, pero tampoco falla callado: el resultado
 * del último envío queda guardado y la tarjeta «Fallos de la app» lo enseña.
 *
 * La base solo acepta los orígenes de ORIGENES_NUBE y rechaza el lote entero si
 * una fila no cumple. Lo que la app distingue de más va como «[tipo]» al
 * principio del mensaje.
 */
import { errorSummary } from "./errorSummary.js";
import { isNetworkFailure } from "./sync/authMessages.js";

export const ERRORES_KEY = "panel-financiero-errores-v1";
const MAX_COLA = 20;
const MAX_VISTOS = 50;
/** Quedarse sin red no es un fallo de la app, y ResizeObserver avisa sin que nada se rompa. */
const RUIDO = /ResizeObserver loop|^Script error\.?$|AbortError|aborted/i;

const ORIGENES_NUBE = ["pantalla", "codigo", "promesa", "sync"];
/** Orígenes de la app que la base no conoce: se guardan como «codigo» con su tipo. */
const TIPO_DE_ORIGEN = { trazabilidad: "cifra" };
/** Una página o su estilo no bajó. Dice «failed to fetch», pero la pantalla queda rota. */
const TROZO = /dynamically imported module|importing a module script failed|unable to preload css/i;

/** Tapa lo que podría ser de la persona: montos, correos, claves y lo que va tras «?». */
export function limpiar(texto) {
  return String(texto ?? "")
    .replace(/eyJ[\w-]+(\.[\w-]+)*/g, "[clave]")
    // Tokens de la sesión en un fragmento «#access_token=…» y claves en hex.
    .replace(/\b((?:access|refresh|provider)_token)=[^&\s)"']*/gi, "$1=[clave]")
    .replace(/\b[a-f0-9]{32,}\b/gi, "[clave]")
    .replace(/[^\s@"'(]+@[^\s@"')]+\.[a-z]{2,}/gi, "[correo]")
    .replace(/\?[^\s)"':]*/g, "")
    .replace(/-?\$\s?\d[\d.,]*/g, "[monto]")
    .replace(/\b\d{1,3}(,\d{3})+(\.\d+)?\b|\b\d+\.\d{1,2}\b/g, "[monto]");
}

/**
 * Nombres que puso la persona (cuentas, deudas, categorías, renglones, metas):
 * se tapan en el mensaje como «[nombre]» (AUD-070 / PF-AUDIT-074). Los
 * aprende `storageSafety` cada vez que lee o guarda el hogar; el registro
 * nunca guarda el hogar, solo esta lista en memoria.
 */
const LISTAS_CON_NOMBRE = ["accounts", "debts", "categories", "budgetLines", "savings", "investments", "investmentAccounts", "investmentGoals", "propFirms", "manualPayments", "plans", "recurring"];
let nombresDelHogar = [];
let patronesDelHogar = null;
const escapar = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function recordarNombres(model) {
  try {
    const vistos = new Set();
    const anotar = (valor) => {
      const nombre = typeof valor === "string" ? valor.trim() : "";
      if (nombre.length >= 3 && !/^\d+$/.test(nombre)) vistos.add(nombre);
    };
    for (const lista of LISTAS_CON_NOMBRE) {
      for (const fila of Array.isArray(model?.[lista]) ? model[lista] : []) {
        anotar(fila?.name);anotar(fila?.debtName);
      }
    }
    for (const fila of Array.isArray(model?.propEvals) ? model.propEvals : []) {
      anotar(fila?.firmName);anotar(fila?.label);
    }
    anotar(model?.household?.name);anotar(model?.settings?.householdName);
    for (const fila of Array.isArray(model?.txns) ? model.txns : []) {
      anotar(fila?.name);
      if (fila?.bank) anotar(fila?.notes);
    }
    // A household can contain thousands of descriptions. Keep only the
    // deduplicated strings; defer compiling the matchers until an error is
    // actually recorded, rather than recompiling them on every read/write.
    const siguientes = [...vistos];
    if (siguientes.length !== nombresDelHogar.length || siguientes.some((nombre,i)=>nombre!==nombresDelHogar[i])) {
      nombresDelHogar = siguientes;
      patronesDelHogar = null;
    }
  } catch {
    // aprender los nombres nunca rompe una lectura ni un guardado
  }
}
export function taparNombres(texto) {
  try {
    if (!patronesDelHogar) {
      const variantes = new Set(nombresDelHogar);
      // The older queue first cleaned amounts and long numbers. Learn that
      // representation too so a still-known name can be redacted on retry.
      for (const nombre of nombresDelHogar) {
        const limpio = limpiar(nombre);
        for (const variante of [limpio, limpio.replace(/\d{3,}/g, "[n]")]) {
          if (variante.length >= 3 && !/^\[(?:nombre|monto|clave|correo|n)\]$/.test(variante)) variantes.add(variante);
        }
      }
      const ordenados = [...variantes].sort((a, b) => b.length - a.length);
      patronesDelHogar = [];
      for (let i=0;i<ordenados.length;i+=128) {
        const opciones = ordenados.slice(i,i+128).map(escapar).join("|");
        patronesDelHogar.push(new RegExp(`(?<![\\p{L}\\p{N}])(?:${opciones})(?![\\p{L}\\p{N}])|\\[(?:nombre|monto|clave|correo|n|detalle privado omitido)\\]`, "giu"));
      }
    }
    let limpio = String(texto ?? "");
    const esMarca = /^\[(?:nombre|monto|clave|correo|n|detalle privado omitido)\]$/i;
    for (const patron of patronesDelHogar) limpio = limpio.replace(patron, coincidencia=>esMarca.test(coincidencia)?coincidencia:"[nombre]");
    return limpio;
  } catch {
    // One oversized or malformed pattern must never disclose the raw text.
    patronesDelHogar = null;
    return "[detalle privado omitido]";
  }
}

function redactarPendiente(fallo) {
  const limpio = conOrigenValido(fallo);
  return {...limpio, mensaje:taparNombres(limpio.mensaje),
    pila:typeof limpio.pila==="string"?taparNombres(limpio.pila):limpio.pila,
    ruta:typeof limpio.ruta==="string"?taparNombres(limpio.ruta):limpio.ruta};
}

function leer() {
  try {
    const guardado = JSON.parse(localStorage.getItem(ERRORES_KEY) || "null");
    if (Array.isArray(guardado?.cola) && guardado.vistos && typeof guardado.vistos === "object") {
      const vistos = Object.create(null);
      for (const [key,day] of Object.entries(guardado.vistos)) {
        const limpia = taparNombres(key);
        if (vistos[limpia] == null || String(day) > String(vistos[limpia])) vistos[limpia] = day;
      }
      return { ...guardado, vistos, cola: guardado.cola.filter((fallo) => typeof fallo?.mensaje === "string").map(redactarPendiente) };
    }
  } catch {
    // ilegible: se empieza de nuevo
  }
  return { cola: [], vistos: {} };
}

function guardar(registro) {
  try {
    localStorage.setItem(ERRORES_KEY, JSON.stringify(registro));
  } catch {
    // sin espacio: el hogar va primero
  }
}

const conTipo = (tipo, mensaje) => `[${tipo}] ${mensaje}`.slice(0, 300);

function conOrigenValido(fallo) {
  if (ORIGENES_NUBE.includes(fallo.origen)) return fallo;
  return { ...fallo, origen: "codigo", mensaje: conTipo(TIPO_DE_ORIGEN[fallo.origen] || "otro", fallo.mensaje) };
}

const firmaDe = (fallo) => `${fallo.origen}|${fallo.mensaje}|${fallo.ruta}`;
/** El mismo fallo sube una vez al día por versión. */
const claveSubida = (fallo) => `${firmaDe(fallo)}|${fallo.version}`;
const hoy = () => new Date().toISOString().slice(0, 10);

/** El archivo principal lleva un hash por build: dice qué versión falló. */
export function versionActual() {
  const src = document.querySelector('script[type="module"][src]')?.getAttribute("src") || "";
  return src.split("/").pop().slice(0, 60) || null;
}

/** Sin lo que va tras «?»: el atajo de anotar lleva ahí el monto y la nota. */
const rutaActual = () => limpiar(window.location.hash.split("?")[0]);

/** Las últimas pantallas visitadas: sin ellas no se sabe cómo repetir un fallo. */
const rastro = [];
function seguirRastro() {
  const ruta = rutaActual().slice(0, 60);
  if (ruta && ruta !== rastro.at(-1)) rastro.push(ruta);
  if (rastro.length > 5) rastro.shift();
}

function apuntar({ origen, mensaje, pila, limpio = false }) {
  const camino = rastro.length > 1 ? `Camino: ${rastro.join(" > ")}` : "";
  const fallo = conOrigenValido({
    ocurrio_at: new Date().toISOString(),
    origen,
    mensaje: (limpio ? mensaje : limpiar(taparNombres(mensaje))).slice(0, 300) || "Error sin mensaje",
    pila: [limpiar(taparNombres(pila)).slice(0, 1150), taparNombres(camino)].filter(Boolean).join("\n") || null,
    ruta: taparNombres(rutaActual()).slice(0, 120) || null,
    version: versionActual(),
    aparato: window.matchMedia("(max-width: 760px)").matches ? "móvil" : "computadora",
    veces: 1,
  });
  const registro = leer();
  const firma = firmaDe(fallo);
  const repetido = registro.cola.find((otro) => firmaDe(otro) === firma);
  if (repetido) {
    // La última vez y la versión donde pasó: es lo que dice si sigue vivo.
    Object.assign(repetido, { ocurrio_at: fallo.ocurrio_at, version: fallo.version, veces: Math.min(repetido.veces + 1, 100000) });
  } else {
    registro.cola = [...registro.cola, fallo].slice(-MAX_COLA);
  }
  guardar(registro);
}

/** «/assets/Cuentas-D1EFyTkf.css» → «Cuentas.css»: la huella cambia en cada versión. */
function nombreDeArchivo(texto) {
  const archivo = /([\w.-]+)\.(js|css)\b/i.exec(String(texto || "").split("/").pop());
  return archivo ? `${archivo[1].replace(/-[\w-]{8}$/, "")}.${archivo[2]}` : "";
}

function anotarTrozo(texto, pila) {
  // Sin red y sin la copia instalada es normal; con la copia, tenía que abrir.
  if (navigator.onLine === false && !navigator.serviceWorker?.controller) return;
  apuntar({ origen: "codigo", mensaje: conTipo("carga", `No cargó ${nombreDeArchivo(texto) || "una página"}`), pila });
}

/** @param {"pantalla"|"codigo"|"promesa"|"sync"|"trazabilidad"} origen */
/**
 * La pila de V8 empieza repitiendo el mensaje («Error: saldo 3400…»), que
 * sin esto subía sin tapar (AUD-070 / PF-AUDIT-074). Se cambia esa cabecera
 * por el mensaje ya limpio y se dejan las líneas «at …» como estaban.
 */
function pilaSinMensaje(error, mensaje) {
  const pila = typeof error?.stack === "string" ? error.stack : "";
  if (!pila) return pila;
  const lineas = pila.split("\n");
  const primera = lineas.findIndex((linea) => /^\s+at\s/.test(linea) || /^[^\s]*@\S+:\d+:\d+$/.test(linea));
  const resto = primera < 0 ? [] : lineas.slice(primera);
  const nombre = typeof error?.name === "string" && /^\w{1,40}$/.test(error.name) ? error.name : "Error";
  return [`${nombre}: ${mensaje}`, ...resto].join("\n");
}

export function anotarError(error, origen) {
  try {
    const crudo = errorSummary(error);
    if (TROZO.test(crudo)) { anotarTrozo(crudo, error?.stack); return; }
    if (RUIDO.test(crudo) || error?.name === "AbortError" || isNetworkFailure(error)) return;
    // En el mensaje sobran los números largos; en la pila son líneas de código.
    // Redact names before generic number/token cleaning and truncation, so
    // amounts embedded in a bank description cannot prevent the match.
    const original = error && typeof error === "object" ? error.message : error;
    const mensaje = errorSummary(limpiar(taparNombres(original))).replace(/\d{3,}/g, "[n]");
    apuntar({ origen, mensaje, pila: pilaSinMensaje(error, mensaje), limpio: true });
  } catch {
    // anotar un fallo nunca provoca otro
  }
}

/** Algo que se siente roto sin lanzar ningún error (vigilantes.js). */
export function anotarSenal(tipo, mensaje, detalle = "") {
  try {
    apuntar({ origen: "codigo", mensaje: conTipo(tipo, mensaje), pila: detalle });
  } catch {
    // anotar un fallo nunca provoca otro
  }
}

let subiendo = false;
/** Postgres rechazó los datos (22xxx y 23xxx): reintentar igual no sirve. */
const datosRechazados = (error) => /^2[23]/.test(String(error?.code || ""));

/**
 * Sube lo anotado. Si la tabla no existe o algo falla, queda para la próxima.
 * Si la base rechaza el lote, va fila por fila: una mala no frena a las demás.
 */
export async function subirErrores(supabase) {
  if (subiendo) return;
  subiendo = true;
  try {
    const { cola, vistos } = leer();
    const dia = hoy();
    // Lo que ya subió hoy espera aquí, sumando sus veces, hasta mañana.
    const listas = cola.filter((fallo) => vistos[claveSubida(fallo)] !== dia);
    if (!listas.length) return;
    const insertar = async (filas) => (await supabase.from("panel_errors").insert(filas)).error || null;
    let error;
    let subidas = [];
    const rechazadas = [];
    try {
      error = await insertar(listas);
      if (!error) subidas = listas;
      else if (datosRechazados(error)) {
        for (const fallo of listas) {
          const rechazo = await insertar([fallo]);
          if (!rechazo) subidas.push(fallo);
          else if (datosRechazados(rechazo)) rechazadas.push(fallo);
          else break;
        }
        if (subidas.length === listas.length) error = null;
      }
    } catch (fallo) {
      error = { code: isNetworkFailure(fallo) ? "sin-red" : "sin-respuesta" };
    }
    // Se vuelve a leer: pudo entrar otro fallo mientras subía.
    const ahora = leer();
    const enviadas = new Map(subidas.map((fallo) => [firmaDe(fallo), fallo.veces]));
    const marcas = [...subidas, ...rechazadas].map((fallo) => [claveSubida(fallo), dia]);
    guardar({
      cola: ahora.cola
        .map((fallo) => ({ ...fallo, veces: fallo.veces - (enviadas.get(firmaDe(fallo)) || 0) }))
        .filter((fallo) => fallo.veces > 0),
      vistos: Object.fromEntries([...Object.entries(ahora.vistos), ...marcas].slice(-MAX_VISTOS)),
      envio: { at: new Date().toISOString(), ok: !error, codigo: error ? String(error.code || "desconocido").slice(0, 40) : null },
    });
  } catch {
    // queda para la próxima
  } finally {
    subiendo = false;
  }
}

/** Cómo va el registro en este aparato: cuántos esperan y cómo salió el último envío. */
export function estadoRegistro() {
  const { cola, envio } = leer();
  return { enEspera: cola.length, envio: envio && typeof envio.at === "string" ? envio : null };
}

const PRUEBA = conTipo("prueba", "Comprobación del registro");

/**
 * Recorre la cadena de verdad: escribe en el aparato, sube una fila y la lee de
 * vuelta. Dice en qué eslabón se rompe. La fila de prueba no sale en la lista.
 * @returns {Promise<{ok: boolean, paso: "aparato"|"sesion"|"subir"|"leer"|"todo", codigo?: string}>}
 */
export async function probarRegistro(supabase) {
  const sello = new Date().toISOString();
  try {
    localStorage.setItem(`${ERRORES_KEY}.prueba`, sello);
    const vuelta = localStorage.getItem(`${ERRORES_KEY}.prueba`);
    localStorage.removeItem(`${ERRORES_KEY}.prueba`);
    if (vuelta !== sello) return { ok: false, paso: "aparato" };
  } catch {
    return { ok: false, paso: "aparato" };
  }
  if (!supabase) return { ok: false, paso: "sesion" };
  /** @type {"subir"|"leer"} */
  let paso = "subir";
  try {
    const { error } = await supabase.from("panel_errors").insert([{ ocurrio_at: sello, origen: "codigo", mensaje: PRUEBA, version: versionActual(), veces: 1 }]);
    if (error) return { ok: false, paso, codigo: String(error.code || "desconocido") };
    paso = "leer";
    const filas = await leerFallosNube(supabase, 5);
    const llego = filas.some((fila) => fila.mensaje === PRUEBA && Date.parse(fila.ocurrio_at) === Date.parse(sello));
    return llego ? { ok: true, paso: "todo" } : { ok: false, paso };
  } catch (error) {
    return { ok: false, paso, codigo: isNetworkFailure(error) ? "sin-red" : String(error?.code || "desconocido") };
  }
}

export function vigilarErrores() {
  seguirRastro();
  window.addEventListener("hashchange", seguirRastro);
  window.addEventListener("error", (event) => { if (event.error) anotarError(event.error, "codigo"); });
  window.addEventListener("unhandledrejection", (event) => anotarError(event.reason, "promesa"));
}

/** Lo anotado en este aparato que todavía no sube a la nube. */
export function fallosPendientes() {
  return leer().cola.map((fallo) => ({ ...fallo }));
}

const COLUMNAS = "ocurrio_at, origen, mensaje, pila, ruta, version, aparato, veces";

/**
 * Los fallos más recientes que ya subieron (la nube guarda 200 por persona y
 * 90 días). RLS deja ver solo los propios. Lanza si no se pudo leer: la
 * tarjeta lo dice en vez de enseñar «sin fallos».
 */
export async function leerFallosNube(supabase, limite = 50) {
  const { data, error } = await supabase
    .from("panel_errors")
    .select(COLUMNAS)
    .order("id", { ascending: false })
    .limit(limite);
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

/**
 * Junta lo del aparato y lo de la nube en una lista corta: el mismo fallo
 * (origen, mensaje y pantalla) es una fila que suma sus veces y recuerda la
 * última vez y en qué aparatos pasó. Lo más reciente va primero.
 */
export function juntarFallos(locales = [], nube = [], limite = 20) {
  const grupos = new Map();
  const sumar = (fallo, pendiente) => {
    if (!fallo || typeof fallo.mensaje !== "string" || fallo.mensaje === PRUEBA) return;
    const firma = firmaDe(fallo);
    const veces = Number.isFinite(Number(fallo.veces)) && Number(fallo.veces) > 0 ? Number(fallo.veces) : 1;
    const cuando = String(fallo.ocurrio_at || "");
    const grupo = grupos.get(firma) || {
      firma,
      origen: fallo.origen,
      mensaje: fallo.mensaje,
      ruta: fallo.ruta || null,
      ultima: cuando,
      veces: 0,
      aparatos: [],
      versiones: [],
      pila: null,
      pendiente: false,
    };
    grupo.veces += veces;
    if (cuando > grupo.ultima) grupo.ultima = cuando;
    if (fallo.aparato && !grupo.aparatos.includes(fallo.aparato)) grupo.aparatos.push(fallo.aparato);
    if (fallo.version && !grupo.versiones.includes(fallo.version)) grupo.versiones.push(fallo.version);
    if (fallo.pila && (!grupo.pila || cuando >= grupo.ultima)) grupo.pila = fallo.pila;
    if (pendiente) grupo.pendiente = true;
    grupos.set(firma, grupo);
  };
  for (const fallo of nube) sumar(fallo, false);
  for (const fallo of locales) sumar(fallo, true);
  return [...grupos.values()].sort((a, b) => (a.ultima < b.ultima ? 1 : a.ultima > b.ultima ? -1 : 0)).slice(0, limite);
}
