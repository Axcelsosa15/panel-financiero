/**
 * Hoy › Patrones y Hoy › Retos: lo que se aprende de tu diario y tu libro.
 *
 * Todo aquí es de solo lectura salvo los mutadores del final, que devuelven
 * el objeto `retos` nuevo para guardarlo con patchSettings({ retos }). Nada de
 * aquí anota gasto: una compra en espera que decides hacer se anota en
 * Hoy › Anotar, por el mismo camino que cualquier otro gasto.
 *
 * Fuentes (ninguna se cambia):
 *  - state.journal.history: la marca de cada día de los últimos 90
 *    (planeado / impulsivo / ambos), escrita en Hoy › Cierre.
 *  - state.ledger: los movimientos, para ver en qué se va el dinero los días
 *    impulsivos y cuánto llevas en la categoría de un reto.
 *  - state.settings.retos: los retos y la lista de 48 h que tú creaste.
 *
 * Reglas de no romperse: fechas malas, montos raros o listas que no son listas
 * se ignoran; nada devuelve NaN y nada lanza con un estado vacío.
 */
import { RETO_DIAS, RETO_MAX_DIAS, normalizeRetos } from "../../server/retosSettings.js";
import { TXN_MOODS, TXN_MOOD_LABEL, leerMood } from "../../server/txnMood.js";
import { isTransfer as ledgerIsTransfer } from "../../server/ledgerRules.js";
import { ledgerAmountCents } from "../ledgerFilter.js";
import { exactTransferCents, transferEvidenceLookups } from "../transferEvidence.js";
import { AMOUNT_MAX } from "../../server/fieldParsers.js";

export const MIN_DIAS_PATRONES = 14;
export const ESPERA_HORAS = 48;
const MOODS = ["planeado", "impulsivo", "ambos"];
const DIAS_SEMANA = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
/** Partes del día. Las comparte la tarjeta «A qué hora gastas» de Hoy (habitos.js). */
export const FRANJAS = [
  { id: "madrugada", label: "Madrugada", from: 0, to: 5 },
  { id: "manana", label: "Mañana", from: 5, to: 12 },
  { id: "tarde", label: "Tarde", from: 12, to: 18 },
  { id: "noche", label: "Noche", from: 18, to: 24 },
];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

// --- utilidades ---------------------------------------------------------------

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function cents(value) {
  return Math.round(num(value) * 100) / 100;
}

export function esDia(iso) {
  if (typeof iso !== "string" || !ISO.test(iso)) return false;
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function utc(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/** "2026-12-18" + n días. */
export function sumaDias(iso, n) {
  const date = new Date(utc(iso) + n * 86400000);
  return date.toISOString().slice(0, 10);
}

export function diasEntre(from, to) {
  return Math.round((utc(to) - utc(from)) / 86400000);
}

function weekday(iso) {
  return new Date(utc(iso)).getUTCDay();
}

function key(name) {
  return String(name || "").trim().toLocaleLowerCase("es");
}

function isTransfer(txn) {
  return ledgerIsTransfer(txn) || txn?.transferLeg != null || txn?.transfer_leg != null;
}

function hoyDe(state, today) {
  const value = today ?? state?.today;
  return esDia(value) ? value : null;
}

/** Marca de cada día registrado: Map(fecha → mood). Toma `history` y, por si acaso, `week`. */
export function marcas(state) {
  const out = new Map();
  const journal = state?.journal || {};
  const rows = [
    ...(Array.isArray(journal.history) ? journal.history : []),
    ...(Array.isArray(journal.week) ? journal.week : []),
  ];
  for (const row of rows) {
    if (!row || !esDia(row.date) || !MOODS.includes(row.mood)) continue;
    out.set(row.date, row.mood);
  }
  return out;
}

function impulsivo(mood) {
  return mood === "impulsivo" || mood === "ambos";
}

/**
 * Estado de cada día registrado, el mismo para Patrones y Hábito (PF-AUDIT-051).
 * La marca de Cierre manda sobre su día. Un día sin marca con algún gasto con
 * emoción anotada (Feliz incluida, regla del 18 dic 2026) cuenta como impulsivo.
 */
function estadoDias(state, rows, desde, hasta) {
  const estado = new Map([...marcas(state)].filter(([date]) => date >= desde && date <= hasta));
  for (const row of rows) {
    if (row.mood && row.date >= desde && row.date <= hasta && !estado.has(row.date)) estado.set(row.date, "impulsivo");
  }
  return estado;
}

/** Positive, exact-cent records with valid dates/identity. Unknown rows
 * remain visible as incomplete evidence and cannot support a financial tip. */
function gastos(state, desde, hasta) {
  const out = [], pendientes = [];
  const ledger = Array.isArray(state?.ledger) ? state.ledger : [];
  const all = ledger.flatMap(bucket => Array.isArray(bucket?.transactions) ? bucket.transactions : []);
  const { duplicateTxn } = transferEvidenceLookups([], all);
  for (const bucket of ledger) {
    const y=bucket?.month?.year,m=bucket?.month?.month;
    const bucketKey = Number.isInteger(y)&&y>=1000&&y<=9999&&Number.isInteger(m)&&m>=1&&m<=12
      ? `${y}-${String(m).padStart(2,"0")}` : null;
    const relevant = !bucketKey || (bucketKey>=desde.slice(0,7)&&bucketKey<=hasta.slice(0,7));
    for (const txn of Array.isArray(bucket?.transactions) ? bucket.transactions : []) {
      if (!txn || isTransfer(txn) || !["variable","fijo"].includes(txn.section)) continue;
      const named = typeof txn.name==="string" && txn.name.trim();
      const name = named || "Sin categoría";
      const amount = exactTransferCents(txn.amount);
      if (amount != null && amount <= 0 && amount >= -AMOUNT_MAX*100) continue; // zero/refund is not positive spend
      if (!named && txn.amount==null && !txn.notes && !txn.mood) continue;
      const date=esDia(txn.date)?txn.date:null;
      if (date ? date<desde||date>hasta : !relevant) continue;
      if (!date || amount==null || amount>AMOUNT_MAX*100 || amount<0 || duplicateTxn(txn)) {
        pendientes.push({section:txn.section,name});
        continue;
      }
      out.push({date,amount:amount/100,section:txn.section,name,time:txn.time,mood:leerMood(txn.mood), named:!!named});
    }
  }
  return { rows: out, pendientes };
}

function hora(time) {
  const match = /^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?$/.exec(String(time || ""));
  if (!match) return null;
  const h = Number(match[1]), m=Number(match[2]);
  return h >= 0 && h <= 23 && m>=0 && m<=59 ? h : null;
}

// --- Patrones -------------------------------------------------------------------

/**
 * Patrones de los últimos 90 días. Con menos de 14 días registrados se queda
 * escondido (`visible: false`): dos o tres días no dicen nada y un patrón
 * falso hace más daño que ninguno.
 *
 * Un día cuenta como registrado si tiene marca de Cierre o algún gasto con la
 * emoción anotada. Cada gasto usa su propia emoción cuando la tiene; si no la
 * tiene, la marca de Cierre de su día hace de respaldo (impulsivo o ambos).
 * La marca del día manda sobre el día entero porque es la única que puede
 * decir «planeado»; un día sin marca pero con emociones anotadas cuenta como
 * impulsivo. El estado sale de `estadoDias`, la misma regla que usa Hábito.
 */
export function patrones(state, today) {
  const hoy = hoyDe(state, today);
  const vacio = { visible: false, dias: 0, faltan: MIN_DIAS_PATRONES, porDia: [], peorDia: null, categorias: [], franjas: [], promedio: null, emociones: [], conEmocion: 0, porRespaldo: 0, gastosIncompletos: 0 };
  if (!hoy) return vacio;
  const desde = sumaDias(hoy, -89);
  const {rows:enRango,pendientes}=gastos(state,desde,hoy);
  const estado = estadoDias(state, enRango, desde, hoy);
  const dias = [...estado].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const registrados = dias.length;
  if (registrados < MIN_DIAS_PATRONES) return { ...vacio, dias: registrados, faltan: MIN_DIAS_PATRONES - registrados, gastosIncompletos:pendientes.length };

  const porDia = DIAS_SEMANA.map((label, index) => ({ index, label, registrados: 0, impulsivos: 0 }));
  const impulsivos = new Set();
  const planeados = new Set();
  for (const [date, mood] of dias) {
    const slot = porDia[weekday(date)];
    slot.registrados += 1;
    if (impulsivo(mood)) {
      slot.impulsivos += 1;
      impulsivos.add(date);
    } else {
      planeados.add(date);
    }
  }
  const conDatos = porDia.filter((slot) => slot.registrados >= 2 && slot.impulsivos > 0);
  const peorDia = conDatos.length
    ? conDatos.reduce((best, slot) => (slot.impulsivos / slot.registrados > best.impulsivos / best.registrados ? slot : best))
    : null;

  // Gastos de impulso: los que tienen emoción anotada y, de los que no, los de
  // días marcados como impulsivos en Cierre.
  const conEmocion = enRango.filter((row) => row.mood);
  const porRespaldo = enRango.filter((row) => !row.mood && impulsivo(estado.get(row.date)));
  const enImpulso = [...conEmocion, ...porRespaldo];
  const porCategoria = new Map();
  for (const row of enImpulso) {
    const k = `${row.section}:${key(row.name)}`;
    const entry = porCategoria.get(k) || { name: row.name, section: row.section, total: 0, count: 0 };
    entry.total += row.amount;
    entry.count += 1;
    porCategoria.set(k, entry);
  }
  const categorias = [...porCategoria.values()]
    .map((row) => ({ ...row, total: cents(row.total) }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "es"))
    .slice(0, 5);

  const franjas = FRANJAS.map((franja) => ({ id: franja.id, label: franja.label, total: 0, count: 0 }));
  for (const row of enImpulso) {
    const h = hora(row.time);
    if (h == null) continue;
    const slot = franjas[FRANJAS.findIndex((franja) => h >= franja.from && h < franja.to)];
    slot.total += row.amount;
    slot.count += 1;
  }
  for (const slot of franjas) slot.total = cents(slot.total);

  const emociones = TXN_MOODS.map((id) => {
    const rows = conEmocion.filter((row) => row.mood === id);
    const cats = new Map();
    for (const row of rows) cats.set(row.name, (cats.get(row.name) || 0) + row.amount);
    const top = [...cats].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"))[0];
    const total = cents(rows.reduce((sum, row) => sum + row.amount, 0));
    return { id, label: TXN_MOOD_LABEL[id], total, count: rows.length, promedio: rows.length ? cents(total / rows.length) : 0, categoria: top ? top[0] : null };
  })
    .filter((row) => row.count > 0)
    .sort((a, b) => b.total - a.total || TXN_MOODS.indexOf(a.id) - TXN_MOODS.indexOf(b.id));

  /** @param {Set<string>} set @param {(row: (typeof enRango)[number]) => boolean} [filtro] */
  const total = (set, filtro = () => true) => cents(enRango.filter((row) => set.has(row.date) && filtro(row)).reduce((sum, row) => sum + row.amount, 0));
  // PF-AUDIT-051: un gasto con emoción es impulso aunque su día esté marcado
  // «planeado»; no entra en el promedio de los días planeados.
  const promedio = {
    impulsivo: impulsivos.size ? cents(total(impulsivos) / impulsivos.size) : null,
    planeado: planeados.size ? cents(total(planeados, (row) => !row.mood) / planeados.size) : null,
  };

  return {
    visible: true,
    dias: registrados,
    faltan: 0,
    impulsivos: impulsivos.size,
    porDia,
    peorDia: peorDia ? { label: peorDia.label, impulsivos: peorDia.impulsivos, registrados: peorDia.registrados } : null,
    categorias,
    franjas: franjas.some((slot) => slot.count > 0) ? franjas : [],
    promedio,
    emociones,
    conEmocion: conEmocion.length,
    porRespaldo: porRespaldo.length,
    gastosIncompletos: pendientes.length,
  };
}

/** Tarjeta Hábito: cuántos días registraste y cuántos fueron impulsivos (30 días). */
export function habito(state, today) {
  const hoy = hoyDe(state, today);
  if (!hoy) return { registrados: 0, impulsivos: 0, planeados: 0, racha: 0 };
  const desde = sumaDias(hoy, -29);
  let registrados = 0;
  let impulsivos = 0;
  for (const [, mood] of estadoDias(state, gastos(state, desde, hoy).rows, desde, hoy)) {
    registrados += 1;
    if (impulsivo(mood)) impulsivos += 1;
  }
  const racha = Math.max(0, Math.trunc(num(state?.journal?.streak)));
  return { registrados, impulsivos, planeados: registrados - impulsivos, racha };
}

// --- Retos -----------------------------------------------------------------------

/** Lo guardado, ya revisado. Nunca lanza: algo roto cuenta como vacío. */
export function retosGuardados(state) {
  try {
    return normalizeRetos(state?.settings?.retos ?? null, (message) => {
      throw new Error(message);
    }) || { retos: [], espera: [] };
  } catch {
    return { retos: [], espera: [] };
  }
}

/** Known spend and incomplete relevant rows remain separate. The ledger
 * bucket bounds undated evidence; other months do not contaminate this reto. */
function evidenciaGasto(state, { categoria, seccion }, desde, hasta) {
  const k = key(categoria);
  let total = 0;
  const movimientos=[];
  let incompletos = 0;
  let sinCategoria=0, sinCategoriaCents=0, sinCategoriaImportesPendientes=0;
  const sinCategoriaRefs=[];
  const buckets = Array.isArray(state?.ledger) ? state.ledger : [];
  const all = buckets.flatMap(bucket => Array.isArray(bucket?.transactions) ? bucket.transactions : []);
  const { duplicateTxn } = transferEvidenceLookups([], all);
  for (const bucket of buckets) {
    const y = bucket?.month?.year, m = bucket?.month?.month;
    const monthKey = Number.isInteger(y) && y >= 1000 && y <= 9999 && Number.isInteger(m) && m >= 1 && m <= 12
      ? `${y}-${String(m).padStart(2, "0")}` : null;
    const monthRelevant = !monthKey || (monthKey >= desde.slice(0, 7) && monthKey <= hasta.slice(0, 7));
    for (const txn of Array.isArray(bucket?.transactions) ? bucket.transactions : []) {
      if (!txn || isTransfer(txn) || txn.section !== seccion) continue;
      const unclassified=typeof txn.name!=="string" || !key(txn.name);
      if (!unclassified && key(txn.name) !== k) continue;
      const amount = ledgerAmountCents(txn);
      const duplicate = duplicateTxn(txn);
      if (unclassified && amount===0 && !duplicate) continue; // genuine zero cannot affect the cap
      const noteUnclassified=()=>{
        // No direct record link for ambiguous identity. A known historic
        // record still has its original book, even if Pendientes excludes it.
        const monthId=txn.monthId??bucket.month?.id;
        if(!duplicate&&Number.isSafeInteger(txn.id)&&txn.id>0&&Number.isSafeInteger(monthId)&&monthId>0)
          sinCategoriaRefs.push({id:txn.id,monthId,canAssign:!txn.name&&txn.amount!=null});
      };
      if (!esDia(txn.date)) {
        if (monthRelevant) {
          incompletos += 1;
          if (unclassified) {sinCategoria++;sinCategoriaImportesPendientes++;noteUnclassified();}
        }
        continue;
      }
      if (txn.date < desde || txn.date > hasta) continue;
      if (unclassified) {
        // Do not assign an uncategorized expense to this reto by guessing.
        // It blocks a success claim, but its exact known amount is separate.
        sinCategoria++;incompletos++;noteUnclassified();
        if(amount==null || duplicate || !Number.isSafeInteger(sinCategoriaCents+amount))sinCategoriaImportesPendientes++;
        else sinCategoriaCents+=amount;
        continue;
      }
      if (amount == null || duplicate || !Number.isSafeInteger(total + amount)) {
        incompletos += 1;
        continue;
      }
      total += amount;
      movimientos.push({id:txn.id,name:txn.name,date:txn.date,amount:amount/100,notes:txn.notes||null});
    }
  }
  return { total, incompletos, movimientos, sinCategoria, sinCategoriaMonto:sinCategoriaCents/100, sinCategoriaImportesPendientes, sinCategoriaRefs };
}

/**
 * Cómo va un reto hoy. Estados: por-empezar, en-curso, logrado, roto, dejado,
 * sin-datos (faltan cierres para confirmar el resultado o el diario ya no llega
 * tan atrás).
 */
export function progresoReto(reto, state, today) {
  const hoy = hoyDe(state, today);
  if (!reto || !hoy || !esDia(reto.inicio)) return { estado: "sin-datos" };
  const duration=Number(reto.dias);
  const dias = Number.isInteger(duration) && duration>=1 && duration<=RETO_MAX_DIAS &&
    (reto.nombre || reto.tipo==="manual" || RETO_DIAS.includes(duration)) ? duration : 7;
  const fin = sumaDias(reto.inicio, dias - 1);
  const base = { fin, dias };
  if (reto.dejado) return { ...base, estado: "dejado" };
  if (reto.inicio > hoy) return { ...base, estado: "por-empezar", empiezaEn: diasEntre(hoy, reto.inicio) };
  const hasta = fin < hoy ? fin : hoy;
  const dia = diasEntre(reto.inicio, hasta) + 1;
  const faltan = Math.max(0, diasEntre(hoy, fin));

  if(reto.tipo==="manual"){
    const marks=(Array.isArray(reto.marcas)?reto.marcas:[]).filter(m=>m.date>=reto.inicio&&m.date<=hasta);
    const cumplidos=marks.filter(m=>m.cumplido===true).length;
    const noCumplidos=marks.filter(m=>m.cumplido===false).length;
    const sinMarca=dia-cumplidos-noCumplidos;
    const objetivoDias=Number.isInteger(reto.objetivoDias)&&reto.objetivoDias>=1&&reto.objetivoDias<=dias?reto.objetivoDias:dias;
    // A count rule does not require a daily streak. Unmarked days cannot
    // prove failure unless the goal is mathematically unreachable.
    const final= cumplidos>=objetivoDias?"logrado":cumplidos+sinMarca<objetivoDias?"roto":"sin-datos";
    return {...base,dia,faltan,cumplidos,noCumplidos,sinMarca,objetivoDias,
      estado:fin<hoy ? final:"en-curso",
      motivo:sinMarca?"marcas-incompletas":null};
  }
  if (reto.tipo === "categoria") {
    const limiteCents = ledgerAmountCents({ amount: reto.limite });
    if (limiteCents == null) return { ...base, estado: "sin-datos" };
    const { total, incompletos, sinCategoria, sinCategoriaMonto, sinCategoriaImportesPendientes, sinCategoriaRefs } = evidenciaGasto(state, reto, reto.inicio, hasta);
    const limite = limiteCents / 100, gastado = total / 100;
    const restante = total > limiteCents ? 0 : incompletos ? null : (limiteCents - total) / 100;
    const out = { ...base, dia, faltan, gastado, limite, restante, incompletos, sinCategoria, sinCategoriaMonto, sinCategoriaImportesPendientes, sinCategoriaRefs };
    if (total > limiteCents) return { ...out, estado: "roto" };
    if (incompletos && fin < hoy) return { ...out, estado: "sin-datos", motivo: "gastos-incompletos" };
    return { ...out, estado: fin < hoy ? "logrado" : "en-curso" };
  }

  if (diasEntre(fin, hoy) > 89) return { ...base, estado: "sin-datos" };
  const map = marcas(state);
  let limpios = 0;
  let sinMarca = 0;
  let rotoEl = null;
  for (let i = 0; i < dia; i += 1) {
    const date = sumaDias(reto.inicio, i);
    const mood = map.get(date);
    if (!mood) {
      if (date !== hoy) sinMarca += 1;
      continue;
    }
    if (impulsivo(mood)) {
      rotoEl = date;
      break;
    }
    limpios += 1;
  }
  const out = { ...base, dia, faltan, limpios, sinMarca };
  if (rotoEl) return { ...out, estado: "roto", rotoEl };
  // Una ausencia de cierres es desconocida, no prueba días sin impulsos.
  // Reutiliza el estado neutral existente; el motivo permite explicar la falta.
  if (fin < hoy && sinMarca > 0) {
    return { ...out, estado: "sin-datos", motivo: "cierres-incompletos" };
  }
  return { ...out, estado: fin < hoy ? "logrado" : "en-curso" };
}

/** Los retos con su avance, los activos primero. */
export function listaRetos(state, today) {
  const orden = { "en-curso": 0, "por-empezar": 1, logrado: 2, roto: 3, "sin-datos": 4, dejado: 5 };
  return retosGuardados(state).retos
    .map((reto) => ({ reto, progreso: progresoReto(reto, state, today) }))
    .sort((a, b) => (orden[a.progreso.estado] ?? 9) - (orden[b.progreso.estado] ?? 9) || String(b.reto.inicio).localeCompare(String(a.reto.inicio)));
}

// --- Lista de espera de 48 h --------------------------------------------------------

function ms(value) {
  if (value instanceof Date) return value.getTime();
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}

/**
 * Una compra en espera: esperando (aún no pasan 48 h), decide (ya pasaron y no
 * has decidido), comprar (decidiste comprar: falta anotarla en Anotar) o no.
 */
export function estadoEspera(item, now) {
  const creado = ms(item?.creado);
  const ahora = ms(now);
  if (!Number.isFinite(creado) || !Number.isFinite(ahora)) return { estado: "decide", horasFaltan: 0 };
  if (item.decision === "comprar") return { estado: "comprar" };
  if (item.decision === "no") return { estado: "no" };
  const listo = creado + ESPERA_HORAS * 3600000;
  if (ahora < listo) return { estado: "esperando", horasFaltan: Math.max(1, Math.ceil((listo - ahora) / 3600000)) };
  return { estado: "decide", horasFaltan: 0 };
}

export function listaEspera(state, now) {
  const orden = { decide: 0, esperando: 1, comprar: 2, no: 3 };
  const items = retosGuardados(state).espera.map((item) => ({ item, ...estadoEspera(item, now) }));
  items.sort((a, b) => (orden[a.estado] - orden[b.estado]) || String(b.item.creado).localeCompare(String(a.item.creado)));
  const ahorrado = cents(items.filter((row) => row.estado === "no").reduce((sum, row) => sum + num(row.item.monto), 0));
  return {
    items,
    ahorrado,
    noCompradas: items.filter((row) => row.estado === "no").length,
    porDecidir: items.filter((row) => row.estado === "decide").length,
  };
}

// --- De patrón a reto ----------------------------------------------------------------

/**
 * La categoría variable que se disparó esta semana: los últimos 7 días contra
 * el promedio semanal de las 3 semanas anteriores (1.5 veces más y al menos
 * $20 de diferencia). Si ninguna se disparó, la primera partida variable que
 * ya se pasó del plan. Nada si ya tienes un reto activo en esa categoría.
 */
export function sugerenciaReto(state, today) {
  const hoy = hoyDe(state, today);
  if (!hoy) return null;
  const activos = new Set(listaRetos(state, hoy)
    .filter(({ reto, progreso }) => reto.tipo === "categoria" && (progreso.estado === "en-curso" || progreso.estado === "por-empezar"))
    .map(({ reto }) => `${reto.seccion}:${key(reto.categoria)}`));

  const inicio7 = sumaDias(hoy, -6);
  const inicio28 = sumaDias(hoy, -27);
  const semana = new Map();
  const antes = new Map();
  const {rows,pendientes}=gastos(state,inicio28,hoy);
  const inciertas = new Set(pendientes.filter(row=>row.section==="variable").map(row=>key(row.name)));
  for (const row of rows) {
    if (row.section !== "variable" || !row.named) continue;
    const k = key(row.name);
    const target = row.date >= inicio7 ? semana : antes;
    const entry = target.get(k) || { name: row.name, total: 0 };
    entry.total += Math.round(row.amount*100);
    target.set(k, entry);
  }
  let best = null;
  for (const [k, entry] of semana) {
    const prior=antes.get(k);
    if (activos.has(`variable:${k}`) || inciertas.has(k) || !prior || !Number.isSafeInteger(3*entry.total) || !Number.isSafeInteger(prior.total)) continue;
    // Compare in integer cents without prematurely rounding the weekly mean.
    const promedio = prior.total / 3;
    const brecha3 = 3*entry.total - prior.total;
    if (2*entry.total > prior.total && brecha3 >= 6000 && (!best || brecha3 > best.brecha3)) {
      best = { categoria: entry.name, semana: entry.total/100, promedio:cents(promedio/100), brecha3, limite:Math.max(0,Math.round(prior.total/300)) };
    }
  }
  if (best) {
    return {
      motivo: "subio",
      categoria: best.categoria,
      seccion: "variable",
      semana: best.semana,
      promedio: best.promedio,
      limite: best.limite,
      dias: 7,
    };
  }
  // The fallback label says "already over the month's plan". A budget
  // line's status may include a future-dated entry or belong to another
  // selected month, and a single weekly line is not the whole category.
  const [year,month]=hoy.split("-").map(Number);
  const active=state?.activeMonth;
  if(active && (active.kind==="history" || active.year!==year || active.month!==month)) return null;
  const lines=Array.isArray(state?.budget?.variable?.lines)?state.budget.variable.lines:[];
  const desdeMes=hoy.slice(0,7)+"-01";
  for(const line of lines){
    const name=typeof line?.name==="string"?line.name.trim():"", k=key(name);
    if(!name || line?.status!=="⚠ Te pasaste" || activos.has(`variable:${k}`) || inciertas.has(k))continue;
    const same=lines.filter(row=>key(row?.name)===k);
    if(same.some(row=>String(row.name||"").trim()!==name))continue;
    const amounts=same.map(row=>ledgerAmountCents({amount:row.monthlyAmount}));
    if(amounts.some(amount=>amount==null))continue;
    const cap=amounts.reduce((sum,amount)=>sum+amount,0);
    if(!Number.isSafeInteger(cap))continue;
    const observation=evidenciaGasto(state,{categoria:name,seccion:"variable"},desdeMes,hoy);
    if(observation.incompletos || observation.total<=cap)continue;
    return {
      motivo:"pasado",categoria:name,seccion:"variable",semana:null,promedio:null,
      limite:Math.max(0,Math.round(cap/400)),dias:7,
    };
  }
  return null;
}

// --- Mutadores (devuelven el objeto nuevo; nadie guarda aquí) ---------------------------

function siguienteId(list) {
  return list.reduce((max, row) => Math.max(max, num(row.id)), 0) + 1;
}

function revisa(next) {
  return normalizeRetos(next, (message) => {
    throw new Error(message);
  });
}

export function crearReto(state, { tipo, dias = 7, categoria, seccion = "variable", limite, nombre, regla, inicio, objetivoDias }, today) {
  const hoy = hoyDe(state, today);
  if (!hoy) throw new Error("No sé qué día es hoy");
  const actual = retosGuardados(state);
  const reto = { id: siguienteId(actual.retos), tipo, inicio: inicio || hoy, dias: Number(dias), dejado: false };
  if(nombre) reto.nombre=nombre;
  if(regla) reto.regla=regla;
  if(tipo==="manual") {reto.marcas=[];if(objetivoDias!=null) reto.objetivoDias=objetivoDias;}
  if (tipo === "categoria") Object.assign(reto, { categoria, seccion, limite });
  return revisa({ retos: [...actual.retos, reto], espera: actual.espera });
}

/** Editing a title preserves manual history; changing the criterion or period
 * resets those marks after the UI explains the consequence. */
export function editarReto(state,id,fields) {
  const actual=retosGuardados(state);
  const retos=actual.retos.map(row=>{
    if(row.id!==id) return row;
    const changed=row.tipo!==fields.tipo || row.inicio!==fields.inicio || row.dias!==Number(fields.dias)
      || row.regla!==(fields.regla||undefined) || row.objetivoDias!==fields.objetivoDias;
    const next={...row,...fields,dias:Number(fields.dias),id:row.id};
    if(next.tipo==="manual") next.marcas=changed?[]:(row.marcas||[]);
    else delete next.marcas;
    return next;
  });
  return revisa({retos,espera:actual.espera});
}
export function eliminarReto(state,id) {
  const actual=retosGuardados(state);
  return revisa({retos:actual.retos.filter(row=>row.id!==id),espera:actual.espera});
}
export function marcarReto(state,id,date,cumplido,today){
  const hoy=hoyDe(state,today);
  if(!hoy||!esDia(date)||date>hoy) throw new Error("Marca un día actual o anterior");
  if(cumplido!==null&&typeof cumplido!=="boolean") throw new Error("Marca no válida");
  const actual=retosGuardados(state);
  const retos=actual.retos.map(row=>{
    if(row.id!==id||row.tipo!=="manual") return row;
    if(date<row.inicio||date>sumaDias(row.inicio,row.dias-1)) throw new Error("Día fuera del reto");
    const marcas=(row.marcas||[]).filter(m=>m.date!==date);
    if(cumplido!==null) marcas.push({date,cumplido});
    return {...row,marcas};
  });
  return revisa({retos,espera:actual.espera});
}
export function detalleDiasReto(reto,state,today){
  const hoy=hoyDe(state,today);
  if(!hoy||!esDia(reto?.inicio)||!Number.isInteger(reto.dias)||reto.dias<1||reto.dias>RETO_MAX_DIAS)return [];
  const history=marcas(state), manual=new Map((reto.marcas||[]).map(m=>[m.date,m.cumplido]));
  const rows=[];
  for(let i=0;i<reto.dias;i++){
    const date=sumaDias(reto.inicio,i);
    if(date>hoy){rows.push({date,status:"futuro"});continue;}
    if(reto.tipo==="manual"){
      rows.push({date,status:manual.has(date)?manual.get(date)?"cumplido":"no-cumplido":"sin-marca"});continue;
    }
    if(reto.tipo==="categoria"){
      const obs=evidenciaGasto(state,reto,date,date);
      rows.push({date,status:obs.incompletos?"por-confirmar":obs.movimientos.length?"registrado":"sin-movimientos",amount:obs.total/100,incompletos:obs.incompletos,movimientos:obs.movimientos,sinCategoria:obs.sinCategoria,sinCategoriaMonto:obs.sinCategoriaMonto,sinCategoriaImportesPendientes:obs.sinCategoriaImportesPendientes});continue;
    }
    rows.push({date,status:history.has(date)?impulsivo(history.get(date))?"no-cumplido":"cumplido":"sin-marca"});
  }
  return rows;
}

export function dejarReto(state, id) {
  const actual = retosGuardados(state);
  return revisa({ retos: actual.retos.map((row) => (row.id === id ? { ...row, dejado: true } : row)), espera: actual.espera });
}

export function agregarEspera(state, { nombre, monto }, now) {
  const actual = retosGuardados(state);
  const creado = now instanceof Date ? now.toISOString() : String(now || "");
  const item = { id: siguienteId(actual.espera), nombre, monto: monto === "" ? null : monto, creado, decision: null, decidido: null };
  return revisa({ retos: actual.retos, espera: [...actual.espera, item] });
}

/** decision: "comprar", "no" o null (cambiar de idea: vuelve a pedir decisión). */
export function decidirEspera(state, id, decision, today) {
  const hoy = hoyDe(state, today);
  if (decision != null && !hoy) throw new Error("No sé qué día es hoy");
  const actual = retosGuardados(state);
  return revisa({
    retos: actual.retos,
    espera: actual.espera.map((row) => (row.id === id
      ? { ...row, decision: decision ?? null, decidido: decision == null ? null : hoy }
      : row)),
  });
}
