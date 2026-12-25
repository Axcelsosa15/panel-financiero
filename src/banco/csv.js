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

function separarCeldas(texto, separador) {
  const filas = [];
  let celdas = [];
  let celda = "";
  let comillas = false;
  let linea = 1;
  let inicio = 1;
  const cerrarFila = () => {
    celdas.push(celda.trim());
    if (celdas.some(Boolean)) filas.push({ linea: inicio, celdas });
    celdas = [];
    celda = "";
  };
  for (let i = 0; i < texto.length; i += 1) {
    const c = texto[i];
    if (c === "\n") linea += 1;
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') { celda += '"'; i += 1; }
      else if (c === '"') comillas = false;
      else celda += c;
    } else if (c === '"' && !celda.trim()) { comillas = true; celda = ""; }
    else if (c === separador) { celdas.push(celda.trim()); celda = ""; }
    else if (c === "\n") { cerrarFila(); inicio = linea; }
    else if (c !== "\r") celda += c;
  }
  if (comillas) throw new Error("El archivo está cortado: hay unas comillas sin cerrar. Descárgalo otra vez.");
  cerrarFila();
  return filas;
}

/** @returns {{ linea: number, celdas: string[] }[]} filas con algo escrito */
export function leerCsv(texto) {
  const limpio = String(texto ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const muestra = limpio.split("\n").slice(0, 30);
  // El separador bueno es el que más se repite en las primeras líneas.
  const cuenta = (s) => muestra.reduce((n, l) => n + l.split(s).length - 1, 0);
  const separador = [",", ";", "\t"].sort((a, b) => cuenta(b) - cuenta(a))[0];
  if (!cuenta(separador)) throw new Error("No parece un CSV: no encontré columnas.");
  const filas = separarCeldas(limpio, separador);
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
  const datos = filas.slice(encabezado + 1);
  const ancho = Math.max(0, ...datos.map((fila) => fila.celdas.length));
  const nombres = Array.from({ length: ancho }, (_, i) => (encabezado >= 0 && filas[encabezado].celdas[i]) || `Columna ${i + 1}`);
  const porNombre = encabezado >= 0 ? columnasPorNombre(filas[encabezado].celdas) : {};
  const columnas = completas(porNombre) ? porNombre : { ...columnasPorContenido(datos), ...porNombre };
  return { encabezado, columnas, nombres, datos, firma: nombres.map(plano).join("|") };
}

const MES = { jan: 1, ene: 1, feb: 2, mar: 3, apr: 4, abr: 4, may: 5, jun: 6, jul: 7, aug: 8, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dec: 12, dic: 12 };

/** Las partes de una fecha; `orden` es null cuando día y mes pueden ser al revés. */
export function partesFecha(valor) {
  const texto = String(valor ?? "").trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(texto) || /^(20\d{2})(\d{2})(\d{2})$/.exec(texto);
  if (m) return { y: +m[1], a: +m[2], b: +m[3], orden: "md" };
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/.exec(texto);
  if (m) return { y: +m[3] + (m[3].length === 2 ? 2000 : 0), a: +m[1], b: +m[2], orden: null };
  m = /^(\d{1,2})[-\s/]+(?:de )?(\p{L}{3})\p{L}*\.?[-\s/,]+(?:de )?(\d{4}|\d{2})(?!\d)/u.exec(texto);
  if (m && MES[m[2].toLowerCase()]) return { y: +m[3] + (m[3].length === 2 ? 2000 : 0), a: MES[m[2].toLowerCase()], b: +m[1], orden: "md" };
  m = /^(\p{L}{3})\p{L}*\.?\s+(\d{1,2}),?\s+(\d{4})(?!\d)/u.exec(texto);
  if (m && MES[m[1].toLowerCase()]) return { y: +m[3], a: MES[m[1].toLowerCase()], b: +m[2], orden: "md" };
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
    if (p.b > 12) md = true;
    else if (p.a > 12) dm = true;
    else if (p.a !== p.b) dudosas = true;
  }
  if (md && dm) return "";
  if (md) return "md";
  if (dm) return "dm";
  return dudosas ? "" : "md";
}

function fechaIso(valor, orden) {
  const p = partesFecha(valor);
  if (!p) return null;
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
    if (signos.includes(otro)) votos.add(ultimo);
    else if (signos.length > 1) votos.add(otro);
    else if (cifras.length - cifras.lastIndexOf(ultimo) - 1 !== 3) votos.add(ultimo);
  }
  return votos.size === 1 ? [...votos][0] : null;
}

/** Centavos con signo; null si está vacío; NaN si no se puede leer con certeza. */
export function leerCentavos(valor, decimal) {
  const texto = String(valor ?? "").trim();
  if (!texto) return null;
  const negativo = /^\(.*\)$/.test(texto) || /^[^\d]*[-−–]/.test(texto) || /[-−–]\s*$/.test(texto) || /\bDR\b\.?$/i.test(texto);
  const cifras = texto.replace(/[^\d.,]/g, "");
  if (!/\d/.test(cifras) || /\d\s+\d/.test(texto) || /[a-z]{4,}/i.test(texto)) return NaN;
  if (/[.,]/.test(cifras) && !decimal) return NaN;
  const miles = decimal === "," ? "." : ",";
  if (cifras.includes(miles) && !new RegExp(`^\\d{1,3}(\\${miles}\\d{3})+(\\${decimal}\\d*)?$`).test(cifras)) return NaN;
  const numero = Number(cifras.replaceAll(miles, "").replace(decimal, "."));
  const centavos = Math.round(numero * 100);
  if (!Number.isFinite(numero) || numero > AMOUNT_MAX || Math.abs(centavos - numero * 100) > 1e-6) return NaN;
  return negativo ? -centavos : centavos;
}

/** La descripción sin tarjetas, cuentas ni referencias largas. */
export function textoLimpio(crudo) {
  return String(crudo ?? "").replace(/(?:\b[xX]+|[#*•]+)?\d[\d-]{3,}/g, " ").replace(/\s+/g, " ").replace(/^[\s:;,.#*-]+|[\s:;,#*-]+$/g, "").slice(0, BANK_TEXT_MAX).trim();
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
function sentidoTipo(value) {
  const tipo = plano(value); // también Débito, Crédito y Comisión
  const sale = SALE.test(tipo), entra = ENTRA.test(tipo);
  return sale === entra ? 0 : sale ? -1 : 1;
}
const signoExplicito = value => /^[^\d]*[+\-−–]|[+\-−–]\s*$|^\(.*\)$|\b(?:CR|DR)\b\.?$/i.test(String(value ?? "").trim());

/**
 * Las filas del archivo, ya con fecha, centavos con signo y huella.
 * @param {object[]} datos      filas de reconocer()
 * @param {{ columnas: object, orden: string, alReves: boolean }} config
 * @returns {{ filas: object[], malas: { linea: number, motivo: string }[], sinMonto: number, sinSigno: boolean }}
 *   `sinMonto` cuenta las filas con fecha y sin monto: un saldo inicial o una columna mal elegida.
 */
export function leerFilas(datos, { columnas, orden, alReves = false }) {
  const { fecha, texto, tipo } = columnas;
  const dosColumnas = columnas.monto == null;
  const campos = dosColumnas ? [columnas.cargo, columnas.abono].filter((i) => i != null) : [columnas.monto];
  const decimal = separadorDecimal(datos.flatMap((fila) => campos.map((i) => fila.celdas[i])));
  const leidas = [];
  const malas = [];
  let sinMonto = 0;
  for (const { linea, celdas } of datos) {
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
    leidas.push({ linea, fecha: dia, centavos, crudo: celdas[texto] || "", tipo: tipo == null ? "" : celdas[tipo] || "", explicito: !dosColumnas && signoExplicito(celdas[columnas.monto]) });
  }
  // Montos sin signo (Capital One): el sentido lo da la columna de tipo,
  // incluso si descargamos un solo movimiento. En archivos con signo no
  // reescribir el signo por inferencia: una contradicción requiere revisión.
  const sinSignoArchivo = !dosColumnas && leidas.length > 0 && leidas.every(fila => fila.centavos > 0 && !fila.explicito);
  const sinSigno = sinSignoArchivo && tipo == null;
  const vistas = new Map();
  const filas = [];
  for (const { linea, fecha: dia, centavos, crudo, tipo: tipoFila } of leidas) {
    const sentido = dosColumnas ? 0 : sentidoTipo(tipoFila);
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
    filas.push({ linea, fecha: dia, centavos: firmado, crudo, texto: textoLimpio(crudo), ref: `b1:${base}:${vez}` });
  }
  return { filas, malas, sinMonto, sinSigno };
}
