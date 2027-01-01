/**
 * Lee el CSV de un banco sin adivinar: lo que no queda claro se dice o se
 * pregunta. No sabe nada del hogar ni de la pantalla.
 */
import { AMOUNT_MAX } from "../../server/fieldParsers.js";
import { BANK_TEXT_MAX } from "../../server/bankTxn.js";

export const MAX_BYTES = 5 * 1024 * 1024;
export const MAX_FILAS = 3000;

/** Texto del archivo. Muchos bancos exportan en Windows-1252, no en UTF-8. */
export function textoDeArchivo(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes.length > MAX_BYTES) throw new Error("El archivo es demasiado grande (máximo 5 MB).");
  if ((bytes[0] === 0x50 && bytes[1] === 0x4b) || (bytes[0] === 0xd0 && bytes[1] === 0xcf)) throw new Error("Eso es un Excel. Descárgalo del banco como CSV.");
  if (bytes[0] === 0x25 && bytes[1] === 0x50) throw new Error("Eso es un PDF. Descárgalo del banco como CSV.");
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) {
    return new TextDecoder(bytes[0] === 0xff ? "utf-16le" : "utf-16be").decode(bytes);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function separarCeldas(texto, separador, maxFilas = Infinity, estricto = false) {
  const filas = [];
  let celdas = [];
  let celda = "";
  let comillas = false;
  let cerrada = false;
  let linea = 1;
  let inicio = 1;
  const cerrarFila = () => {
    celdas.push(celda.trim());
    if (celdas.some(Boolean)) filas.push({ linea: inicio, celdas });
    celdas = [];
    celda = "";
    cerrada = false;
  };
  for (let i = 0; i < texto.length; i += 1) {
    const c = texto[i];
    if (c === "\n") linea += 1;
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') { celda += '"'; i += 1; }
      else if (c === '"') { comillas = false; cerrada = true; }
      else celda += c;
    } else if (estricto && cerrada && c !== separador && c !== "\n" && !/^\s$/.test(c)) {
      throw new Error(`La línea ${inicio} tiene texto después de cerrar las comillas. Descarga otra vez el CSV.`);
    } else if (c === '"' && !celda.trim() && !cerrada) { comillas = true; celda = ""; }
    else if (c === separador) { celdas.push(celda.trim()); celda = ""; cerrada = false; }
    else if (c === "\n") { cerrarFila(); inicio = linea; if (filas.length >= maxFilas) return filas; }
    else if (c !== "\r") celda += c;
  }
  if (comillas) throw new Error("El archivo está cortado: hay unas comillas sin cerrar. Descárgalo otra vez.");
  cerrarFila();
  return filas;
}

// For dialect detection only, a quote can start after any possible
// separator. This prevents punctuation inside a quoted description from
// winning the count for a different dialect (including headerless files).
function separadoresPorFila(texto) {
  const posibles = [",", ";", "\t"];
  const filas = [];
  let cuenta = [0, 0, 0], inicio = true, comillas = false;
  for (let i = 0; i < texto.length && filas.length < 30; i += 1) {
    const c = texto[i];
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') i += 1;
      else if (c === '"') { comillas = false; inicio = false; }
    } else if (c === '"' && inicio) comillas = true;
    else if (c === "\n") { filas.push(cuenta); cuenta = [0, 0, 0]; inicio = true; }
    else if (posibles.includes(c)) { cuenta[posibles.indexOf(c)] += 1; inicio = true; }
    else if (c !== " ") inicio = false;
  }
  if (filas.length < 30) filas.push(cuenta);
  return filas;
}

/** @returns {{ linea: number, celdas: string[] }[]} filas con algo escrito */
export function leerCsv(texto) {
  const limpio = String(texto ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  // Parse complete logical rows, rather than count punctuation in physical
  // lines. A description can contain commas, semicolons, tabs and newlines.
  // A known header also outranks a decimal separator in the amount column.
  const conteo = separadoresPorFila(limpio);
  const candidatos = [",", ";", "\t"].flatMap((separador, indice) => {
    try {
      const muestra = separarCeldas(limpio, separador, 30);
      const anchos = new Map();
      for (const fila of conteo) {
        const ancho = fila[indice] + 1;
        if (ancho > 1) anchos.set(ancho, (anchos.get(ancho) || 0) + 1);
      }
      if (!anchos.size) return [];
      const frecuencias = [...anchos].map(([ancho, cantidad]) => cantidad * (ancho - 1));
      const conocido = muestra.slice(0, 15).some(({ celdas }) => completas(columnasPorNombre(celdas)));
      return [{ separador, conocido, puntos: Math.max(...frecuencias) }];
    } catch { return []; }
  }).sort((a, b) => Number(b.conocido) - Number(a.conocido) || b.puntos - a.puntos);
  if (!candidatos.length) {
    // Preserve the existing, more useful error for an unterminated quote.
    for (const s of [",", ";", "\t"]) separarCeldas(limpio, s, 30);
    throw new Error("No parece un CSV: no encontré columnas.");
  }
  const [mejor, otro] = candidatos;
  if (otro && mejor.conocido === otro.conocido && mejor.puntos === otro.puntos) {
    throw new Error("No queda claro qué separa las columnas. Descarga el archivo otra vez como CSV.");
  }
  const filas = separarCeldas(limpio, mejor.separador, Infinity, true);
  if (filas.length > MAX_FILAS) throw new Error(`El archivo trae más de ${MAX_FILAS.toLocaleString("en-US")} filas. Descarga un periodo más corto.`);
  return filas;
}

const plano = (texto) => String(texto ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Nombres conocidos por columna, del más seguro al menos. */
const NOMBRES = {
  fecha: [/^(transaction|trans|purchase) date$/, /^fecha (de )?(la )?(operacion|transaccion|compra|movimiento)$/, /^(date|fecha)$/, /^(posting|posted|post|booking) date$/, /^fecha\b/, /\bdate$/],
  texto: [/^(transaction )?description$/, /^(descripcion|concepto|comercio)\b/, /^(payee|merchant|name|narrative|original description|movimiento)$/, /^(detalle|memo)/],
  // Antes que cargo, abono y monto: «Credit Debit Indicator» no es un abono y «Amount Debit» no es el monto.
  tipo: [/^(credit debit|debit credit|cargo abono|credito debito|debito credito)\b/, /^(transaction )?type$/, /^(tipo|details)\b/],
  cargo: [/^(amount )?(debits?|withdrawals?|money out|paid out)\b/, /^((monto|importe) (de |del )?)?(cargos?|retiros?|debitos?|debe|salidas?)\b/],
  abono: [/^(amount )?(credits?|deposits?|money in|paid in)\b/, /^((monto|importe) (de |del )?)?(abonos?|depositos?|creditos?|haber|entradas?)\b/],
  monto: [/^(transaction )?amount\b/, /^(monto|importe|cantidad|valor)\b/],
};

function columnasPorNombre(celdas) {
  const nombres = celdas.map(plano);
  const columnas = {};
  const usadas = new Set();
  for (const [campo, reglas] of Object.entries(NOMBRES)) {
    for (const regla of reglas) {
      const i = nombres.findIndex((nombre, k) => !usadas.has(k) && regla.test(nombre));
      if (i < 0) continue;
      columnas[campo] = i;
      usadas.add(i);
      break;
    }
  }
  // Chase checking exports carry both Details (CREDIT/DEBIT) and Type
  // (e.g. DEBIT_CARD). The latter describes the channel, not the direction.
  // Prefer Details only for this recognizable header; keep the ordinary
  // Type mapping and signed contradiction guard for other banks and formats.
  const details = nombres.indexOf("details");
  const chaseChecking = ["details","posting date","description","amount","type","balance"].every(name=>nombres.filter(value=>value===name).length===1);
  if (chaseChecking && columnas.tipo===nombres.indexOf("type") && !usadas.has(details)) columnas.tipo=details;
  return columnas;
}

const completas = (c) => c.fecha != null && c.texto != null && (c.monto != null || c.cargo != null || c.abono != null);

/** Sin encabezado (Wells Fargo): se mira qué trae cada columna. */
function columnasPorContenido(filas) {
  const con = filas.filter((fila) => fila.celdas.some((celda) => partesFecha(celda))).slice(0, 20);
  if (!con.length) return {};
  const ancho = Math.max(...con.map((fila) => fila.celdas.length));
  const columnas = [...Array(ancho).keys()];
  const todas = (i, prueba) => con.every((fila) => prueba(fila.celdas[i] || ""));
  const fecha = columnas.find((i) => todas(i, (v) => partesFecha(v)));
  const monto = columnas.find((i) => i !== fecha && todas(i, (v) => /\d[.,]\d{2}\)?-?$/.test(v)));
  const largo = (i) => con.reduce((n, fila) => n + (fila.celdas[i] || "").replace(/[^\p{L}]/gu, "").length, 0);
  const texto = columnas.filter((i) => i !== fecha && i !== monto).sort((a, b) => largo(b) - largo(a))[0];
  return Object.fromEntries(Object.entries({ fecha, texto, monto }).filter(([, i]) => i != null));
}

/**
 * Dónde está cada cosa. Los avisos que algunos bancos ponen antes del
 * encabezado se saltan.
 * @returns {{ encabezado: number, columnas: object, nombres: string[], datos: object[], firma: string }}
 */
export function reconocer(filas) {
  let encabezado = filas.slice(0, 15).findIndex((fila) => completas(columnasPorNombre(fila.celdas)));
  // Un encabezado con nombres raros: varias palabras y ninguna cifra, justo antes de la primera fecha.
  if (encabezado < 0) {
    const primera = filas.findIndex((fila) => fila.celdas.some((celda) => partesFecha(celda)));
    const antes = filas[primera - 1];
    if (antes && antes.celdas.filter(Boolean).length >= 3 && !antes.celdas.some((celda) => /\d/.test(celda))) encabezado = primera - 1;
  }
  // An unquoted thousands separator or misplaced delimiter may shift the
  // amount cell and leave extra data. Never read a truncated amount as real.
  const anchoEncabezado = encabezado >= 0 ? filas[encabezado].celdas.length : null;
  const datos = filas.slice(encabezado + 1).map(fila =>
    anchoEncabezado != null && fila.celdas.slice(anchoEncabezado).some(Boolean)
      ? { ...fila, columnasExtra: true } : fila);
  const ancho = Math.max(0, ...datos.map((fila) => fila.celdas.length));
  const nombres = Array.from({ length: ancho }, (_, i) => (encabezado >= 0 && filas[encabezado].celdas[i]) || `Columna ${i + 1}`);
  const porNombre = encabezado >= 0 ? columnasPorNombre(filas[encabezado].celdas) : {};
  const columnas = completas(porNombre) ? porNombre : { ...columnasPorContenido(datos), ...porNombre };
  // Only an unambiguous, explicit transaction-ID header is evidence here;
  // account/card/check numbers and arbitrary row numbers are never inferred.
  const ids = encabezado < 0 ? [] : nombres.flatMap((name, i) => /^(transaction (id|number)|id de transaccion|numero de transaccion)$/.test(plano(name)) ? [i] : []);
  if (ids.length === 1) columnas.identidad = ids[0];
  return { encabezado, columnas, nombres, datos, firma: nombres.map(plano).join("|") };
}

const MES = Object.fromEntries([
  ["jan","january","ene","enero"], ["feb","february","febrero"],
  ["mar","march","marzo"], ["apr","april","abr","abril"], ["may","mayo"],
  ["jun","june","junio"], ["jul","july","julio"], ["aug","august","ago","agosto"],
  ["sep","sept","september","septiembre","set","setiembre"], ["oct","october","octubre"],
  ["nov","november","noviembre"], ["dec","december","dic","diciembre"],
].flatMap((names,i)=>names.map(name=>[name,i+1])));

// Some statements append a real timestamp to their posting date. Accept
// only a complete, syntactically valid clock; arbitrary suffixes must not
// become a different, apparently valid civil date.
function sufijoFecha(sufijo) {
  if (!sufijo) return true;
  const m = /^(?:T| +)(\d{1,2}):([0-5]\d)(?::([0-5]\d)(?:\.\d+)?)?(?: *(AM|PM))?(?: *(Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d))?$/i.exec(sufijo);
  if (!m) return false;
  const hora = Number(m[1]);
  return m[4] ? hora >= 1 && hora <= 12 : hora <= 23;
}

/** Las partes de una fecha; `orden` es null cuando día y mes pueden ser al revés. */
export function partesFecha(valor) {
  const texto = String(valor ?? "").trim();
  let m = /^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(.*)$/.exec(texto);
  if (m && sufijoFecha(m[5])) return { y: +m[1], a: +m[3], b: +m[4], orden: "md" };
  m = /^(20\d{2})(\d{2})(\d{2})$/.exec(texto);
  if (m) return { y: +m[1], a: +m[2], b: +m[3], orden: "md" };
  m = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})(.*)$/.exec(texto);
  if (m && sufijoFecha(m[5])) return { y: +m[4] + (m[4].length === 2 ? 2000 : 0), a: +m[1], b: +m[3], orden: null };
  m = /^(\d{1,2})[-\s/]+(?:de )?(\p{L}+)\.?[-\s/,]+(?:de )?(\d{4}|\d{2})(.*)$/iu.exec(texto);
  if (m && Object.hasOwn(MES,m[2].toLowerCase()) && sufijoFecha(m[4])) return { y: +m[3] + (m[3].length === 2 ? 2000 : 0), a: MES[m[2].toLowerCase()], b: +m[1], orden: "md" };
  m = /^(\p{L}+)\.?\s+(\d{1,2}),?\s+(\d{4})(.*)$/u.exec(texto);
  if (m && Object.hasOwn(MES,m[1].toLowerCase()) && sufijoFecha(m[4])) return { y: +m[3], a: MES[m[1].toLowerCase()], b: +m[2], orden: "md" };
  return null;
}

/** "md" (mes/día), "dm" (día/mes) o "" si ninguna fecha del archivo lo aclara. */
export function ordenFechas(valores) {
  let md = false;
  let dm = false;
  let dudosas = false;
  for (const valor of valores) {
    const p = partesFecha(valor);
    if (!p || p.orden) continue;
    const validaMd = civilIso(p,"md") != null, validaDm = civilIso(p,"dm") != null;
    if (validaMd && !validaDm) md = true;
    else if (validaDm && !validaMd) dm = true;
    else if (validaMd && validaDm && p.a !== p.b) dudosas = true;
  }
  if (md && dm) return "";
  if (md) return "md";
  if (dm) return "dm";
  return dudosas ? "" : "md";
}

function fechaIso(valor, orden) {
  const p = partesFecha(valor);
  return p ? civilIso(p,orden) : null;
}

function civilIso(p, orden) {
  const [mes, dia] = (p.orden || orden) === "dm" ? [p.b, p.a] : [p.a, p.b];
  const fecha = new Date(Date.UTC(p.y, mes - 1, dia));
  if (p.y < 2000 || p.y > 2100 || fecha.getUTCMonth() !== mes - 1 || fecha.getUTCDate() !== dia) return null;
  return fecha.toISOString().slice(0, 10);
}

/** El separador decimal que usa la columna; null si no se aclara o se contradice. */
export function separadorDecimal(valores) {
  const votos = new Set();
  for (const valor of valores) {
    const cifras = String(valor ?? "").replace(/[^\d.,]/g, "").replace(/[.,]$/, "");
    const signos = cifras.replace(/\d/g, "");
    if (!signos) continue;
    const ultimo = signos.at(-1);
    const otro = ultimo === "." ? "," : ".";
    const voto = signos.includes(otro) ? ultimo : signos.length > 1 ? otro :
      cifras.length - cifras.lastIndexOf(ultimo) - 1 !== 3 ? ultimo : null;
    // A broken row must not stop otherwise valid rows from establishing the
    // dialect. It will still be listed individually in «No se importan».
    if (voto && Number.isFinite(leerCentavos(valor, voto))) votos.add(voto);
  }
  return votos.size === 1 ? [...votos][0] : null;
}

/** Centavos con signo; null si está vacío; NaN si no se puede leer con certeza. */
export function leerCentavos(valor, decimal) {
  const texto = String(valor ?? "").trim();
  if (!texto) return null;
  // Only one sign and one currency marker, in positions a statement can
  // legitimately use. Do not turn punctuation/letters in the middle into
  // a different number ("1-2.00" / "1e3" / "USD 1:2" → 12 or 13).
  let cuerpo = texto;
  let signo = null;
  const tomarSigno = (valor) => {
    if (signo != null) return false;
    signo = valor;
    return true;
  };
  if (cuerpo.startsWith("(") && cuerpo.endsWith(")")) {
    tomarSigno(-1);
    cuerpo = cuerpo.slice(1, -1).trim();
  }
  const signoFinal = /(?:([+−–-])|\b(CR|DR)\.?)(?:\s*)$/i.exec(cuerpo);
  if (signoFinal) {
    if (!tomarSigno(signoFinal[1] === "+" || signoFinal[2]?.toUpperCase() === "CR" ? 1 : -1)) return NaN;
    cuerpo = cuerpo.slice(0, signoFinal.index).trim();
  }
  const inicio = /^[+−–-]/.exec(cuerpo);
  if (inicio) {
    if (!tomarSigno(inicio[0] === "+" ? 1 : -1)) return NaN;
    cuerpo = cuerpo.slice(1).trim();
  }
  // A currency symbol/code is optional; a second marker or arbitrary text
  // is not. Currency is a decoration, not part of the numerical value.
  const moneda = /^(?:US\$|RD\$|USD\b|CAD\b|EUR\b|GBP\b|MXN\b|DOP\b|[$€£¥])\s*/i.exec(cuerpo);
  if (moneda) cuerpo = cuerpo.slice(moneda[0].length).trim();
  else cuerpo = cuerpo.replace(/\s*(?:US\$|RD\$|\bUSD|\bCAD|\bEUR|\bGBP|\bMXN|\bDOP|[$€£¥])$/i, "").trim();
  // Some banks put the currency before the sign, e.g. "$-12.00".
  const trasMoneda = /^[+−–-]/.exec(cuerpo);
  if (trasMoneda) {
    if (!tomarSigno(trasMoneda[0] === "+" ? 1 : -1)) return NaN;
    cuerpo = cuerpo.slice(1).trim();
  }
  if (!/^[\d.,]+$/.test(cuerpo) || !/\d/.test(cuerpo)) return NaN;
  const cifras = cuerpo;
  if (/[.,]/.test(cifras) && !decimal) return NaN;
  const miles = decimal === "," ? "." : ",";
  if (cifras.includes(miles) && !new RegExp(`^\\d{1,3}(\\${miles}\\d{3})+(\\${decimal}\\d*)?$`).test(cifras)) return NaN;
  const normalizado = cifras.replaceAll(miles, "").replace(decimal, ".");
  // The file has decimal digits, so construct integer cents directly rather
  // than rounding with a floating tolerance. Even a tiny sub-cent is invalid.
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(normalizado)) return NaN;
  const [enteros, fraccion = ""] = normalizado.split(".");
  // Leading zeros are harmless; limit the integer length before BigInt.
  const entero = enteros.replace(/^0+/, "") || "0";
  if (entero.length > String(AMOUNT_MAX).length) return NaN;
  const centavos = BigInt(entero) * 100n + BigInt(fraccion.padEnd(2, "0"));
  if (centavos > BigInt(AMOUNT_MAX) * 100n) return NaN;
  return Number(signo === -1 ? -centavos : centavos);
}

/** La descripción sin tarjetas, cuentas ni referencias largas. */
function textoSinReferencias(crudo) {
  return String(crudo ?? "").replace(/(?:\b[xX]+|[#*•]+)?\d[\d-]{3,}/g, " ").replace(/\s+/g, " ").replace(/^[\s:;,.#*-]+|[\s:;,#*-]+$/g, "").trim();
}

export function textoLimpio(crudo) {
  return textoSinReferencias(crudo).slice(0, BANK_TEXT_MAX).trim();
}

/** No normalizar un prefijo recortado como prueba de un comercio completo. */
export function textoRecortado(crudo) {
  return textoSinReferencias(crudo).length > BANK_TEXT_MAX;
}

/** El comercio sin cifras ni signos: «SUPER 0123 #4» y «Super 0456» son el mismo. */
export function comercio(texto) {
  return plano(textoLimpio(texto)).replace(/\d+/g, " ").replace(/\s+/g, " ").trim();
}

/** Equivalence of bank source text used by the existing CSV fingerprint.
 * Keep accents, punctuation and digits; merchant matching is deliberately broader. */
export const normalizarTextoHuella = texto => String(texto ?? "").toUpperCase().replace(/\s+/g, " ").trim();

/** Huella de 53 bits (cyrb53). No es seguridad: solo distingue filas. */
function huella(texto) {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < texto.length; i += 1) {
    const c = texto.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16);
}

const SALE = /debit|debito|cargo|retiro|withdraw|compra|purchase|payment|pago|fee|comision|^dr$/i;
const ENTRA = /credit|credito|abono|deposit|ingreso|interest|refund|^cr$/i;
// «Payment»/«Pago» sale de una cuenta de banco pero entra a una tarjeta (Chase:
// Type=Payment con monto positivo). Si el archivo ya trae el signo, esa palabra
// sola no lo contradice (AUD-054); sin signo, se sigue leyendo como cargo.
const SALE_SIN_PAGO = /debit|debito|cargo|retiro|withdraw|compra|purchase|fee|comision|^dr$/i;
function sentidoTipo(value, { conSigno = false } = {}) {
  const tipo = plano(value); // también Débito, Crédito y Comisión
  const sale = (conSigno ? SALE_SIN_PAGO : SALE).test(tipo), entra = ENTRA.test(tipo);
  return sale === entra ? 0 : sale ? -1 : 1;
}
const signoExplicito = value => /^[^\d]*[+\-−–]|[+\-−–]\s*$|^\(.*\)$|\b(?:CR|DR)\b\.?$/i.test(String(value ?? "").trim());

/**
 * Las filas del archivo, ya con fecha, centavos con signo y huella.
 * @param {object[]} datos      filas de reconocer()
 * @param {{ columnas: object, orden: string, alReves?: boolean, identidad?: number }} config
 * @returns {{ filas: object[], malas: { linea: number, motivo: string }[], sinMonto: number, sinSigno: boolean }}
 *   `sinMonto` cuenta las filas con fecha y sin monto: un saldo inicial o una columna mal elegida.
 */
export function leerFilas(datos, { columnas, orden, alReves = false, identidad = columnas.identidad }) {
  // An ID repeated inside a single statement is ambiguous, even when the
  // other fields differ or one row cannot be parsed. Do not guess which row
  // to retain, or import the rest with shifted legacy occurrence references.
  // Identifiers stay in this temporary map; never include them in output.
  if (Number.isInteger(identidad) && identidad >= 0) {
    const lineasPorId = new Map();
    for (const { linea, celdas } of datos) {
      const id = String(celdas[identidad] ?? "").trim();
      if (!id) continue;
      const lineas = lineasPorId.get(id) || [];
      lineas.push(linea);
      lineasPorId.set(id, lineas);
    }
    const repetidas = [...lineasPorId.values()].filter(lineas => lineas.length > 1).flat().sort((a,b) => a-b);
    if (repetidas.length) return {
      filas: [], sinMonto: 0, sinSigno: false,
      malas: repetidas.map(linea => ({ linea, motivo: "El archivo tiene un identificador repetido. No se importó ninguna fila: descarga un extracto sin repeticiones o confirma los movimientos con tu banco." })),
    };
  }
  const { fecha, texto, tipo } = columnas;
  const dosColumnas = columnas.monto == null;
  const campos = dosColumnas ? [columnas.cargo, columnas.abono].filter((i) => i != null) : [columnas.monto];
  const decimal = separadorDecimal(datos.filter(fila => !fila.columnasExtra).flatMap((fila) => campos.map((i) => fila.celdas[i])));
  const leidas = [];
  const malas = [];
  let sinMonto = 0;
  for (const { linea, celdas, columnasExtra } of datos) {
    if (columnasExtra) { malas.push({ linea, motivo: "trae más columnas de las indicadas en el encabezado" }); continue; }
    const montos = campos.map((i) => leerCentavos(celdas[i], decimal));
    // Un total o un pie de página no son movimientos; con fecha, se avisa.
    if (montos.every((monto) => monto == null)) { if (partesFecha(celdas[fecha])) sinMonto += 1; continue; }
    if (!celdas[fecha] && !celdas[texto]) continue;
    const dia = fechaIso(celdas[fecha], orden);
    if (!dia) { malas.push({ linea, motivo: `no entiendo la fecha «${celdas[fecha] || ""}»` }); continue; }
    if (montos.some(Number.isNaN)) { malas.push({ linea, motivo: "no entiendo el monto" }); continue; }
    let centavos = montos[0];
    if (dosColumnas) {
      const cargo = columnas.cargo == null ? 0 : montos[0] || 0;
      const abono = columnas.abono == null ? 0 : montos.at(-1) || 0;
      if (cargo && abono) { malas.push({ linea, motivo: "trae cargo y abono a la vez" }); continue; }
      centavos = Math.abs(abono) - Math.abs(cargo);
    }
    if (!centavos) { malas.push({ linea, motivo: "el monto es cero" }); continue; }
    leidas.push({ linea, fecha: dia, centavos, crudo: celdas[texto] || "", tipo: tipo == null ? "" : celdas[tipo] || "", explicito: !dosColumnas && signoExplicito(celdas[columnas.monto]), identidadDeclarada: Number.isInteger(identidad) && identidad >= 0 && Boolean(String(celdas[identidad] ?? "").trim()) });
  }
  // Montos sin signo (Capital One): el sentido lo da la columna de tipo,
  // incluso si descargamos un solo movimiento. En archivos con signo no
  // reescribir el signo por inferencia: una contradicción requiere revisión.
  const sinSignoArchivo = !dosColumnas && leidas.length > 0 && leidas.every(fila => fila.centavos > 0 && !fila.explicito);
  const sinSigno = sinSignoArchivo && tipo == null;
  const vistas = new Map();
  const filas = [];
  for (const { linea, fecha: dia, centavos, crudo, tipo: tipoFila, identidadDeclarada } of leidas) {
    const sentido = dosColumnas ? 0 : sentidoTipo(tipoFila, { conSigno: !sinSignoArchivo });
    if (sinSignoArchivo && tipo != null && !sentido) {
      malas.push({ linea, motivo: "el tipo no indica con claridad si es cargo o abono" });
      continue;
    }
    const interpretado = sinSignoArchivo && sentido ? sentido * centavos : centavos;
    const firmado = alReves ? -interpretado : interpretado;
    if (sentido && Math.sign(firmado) !== sentido) {
      malas.push({ linea, motivo: "el signo del monto contradice el tipo de cargo o abono" });
      continue;
    }
    const base = huella(JSON.stringify([dia, firmado, normalizarTextoHuella(crudo)]));
    const vez = (vistas.get(base) || 0) + 1;
    vistas.set(base, vez);
    // Only the presence of a bank operation ID is needed for a cautious
    // review. Never expose or persist that raw value or change legacy refs.
    filas.push({ linea, fecha: dia, centavos: firmado, crudo, texto: textoLimpio(crudo), ref: `b1:${base}:${vez}`, ...(identidadDeclarada ? { identidadDeclarada: true } : {}) });
  }
  return { filas, malas, sinMonto, sinSigno };
}
