/**
 * Patrimonio › Flujo: de dónde entró el dinero del mes, a dónde se fue y cómo
 * cerraron los últimos meses. Puro y de solo lectura: se calcula desde los
 * movimientos que ya están en el estado (state.ledger), con las mismas reglas
 * que los totales de Mes (sin transferencias, por sección).
 *
 * server/verify-flujo-dinero.js exige que cada total coincida con Mes.
 */
import { isTransfer } from "../../server/finance.js";
import { monthName } from "./simpleModel.js";
import { centsOf, num } from "../../server/financePrimitives.js";
import { AMOUNT_MAX } from "../../server/fieldParsers.js";
import { validDate } from "../financialMap.js";
import { exactTransferCents, transferEvidenceLookups } from "../transferEvidence.js";

/** Grupos de salida, en el orden de Mes. */
export const GRUPOS = [
  { id: "fijo", label: "Fijos" },
  { id: "variable", label: "Variables" },
  { id: "ahorro", label: "Ahorro" },
  { id: "deuda", label: "Pasivos" },
];

/** Cuántas fuentes o categorías se nombran antes de juntar el resto en «Otros». */
const NOMBRADAS = 4;
const MESES = 6;

/** @typedef {{ id?: number | string, name?: string | null, notes?: string | null, amount?: number | string | null, date?: string | null, section?: string, transferGroupId?: number | null, transferLeg?: string | null, transfer_leg?: string | null, transfer_group_id?: number | null }} Movimiento */
/** @typedef {{ month: { year: number, month: number, kind?: string }, transactions?: Movimiento[] }} RenglonMes */
/** @typedef {{ ledger?: RenglonMes[], activeMonth?: { year: number, month: number } | null }} Estado */
/** @typedef {{ year: number, month: number }} Mes */
/** @typedef {{ nombre: string, centavos: number, junta?: number }} Fila */

/** @param {unknown} value */
const blank = (value) => value == null || value === "";
/** @param {unknown} value */
const centavos = (value) => centsOf(num(value));
/** @param {Movimiento} txn */
const cuenta = (txn) => !blank(txn.amount) && !isTransfer(txn);
/** @param {string} texto */
const mayuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);
/** @param {Movimiento} txn */
const nombreDe = (txn) => String(txn.name || "").trim() || "Sin nombre";
const seccionesFlujo = new Set(["ingreso", ...GRUPOS.map(g=>g.id)]);
/** @param {Movimiento} txn */
const tieneRegistro = txn => !isTransfer(txn) && seccionesFlujo.has(txn.section) && Boolean(txn.name || txn.notes || !blank(txn.amount));

/** Evidencia separada de la suma registrada. No corrige ni elimina filas; el
 * importe anotado conserva la misma semántica que Mes. */
function evidenciaDelMes(state, row, mes) {
  const txns = (row?.transactions || []).filter(tieneRegistro);
  const {duplicateTxn} = transferEvidenceLookups([], (state.ledger || []).flatMap(r => r.transactions || []));
  const prefijo = `${mes.year}-${String(mes.month).padStart(2,"0")}`;
  const movimientos=txns.map(txn=>{
    const exactos=exactTransferCents(txn.amount);
    const montoIncierto=exactos==null || exactos<0 || (exactos/100)>AMOUNT_MAX;
    const fechaIncierta=!validDate(txn.date)||!txn.date.startsWith(prefijo+"-");
    const identidadIncierta=duplicateTxn(txn)||txn.transferLeg!=null||txn.transfer_leg!=null;
    return {nombre:nombreDe(txn), section:txn.section, centavos:blank(txn.amount)||exactos==null?null:exactos, fecha:fechaIncierta?null:txn.date, provisional:montoIncierto||fechaIncierta||identidadIncierta};
  });
  return {movimientos, incompleto:movimientos.some(m=>m.provisional)};
}

/** Suma por nombre, de mayor a menor, con lo que no cabe junto en «Otros». */
/**
 * @param {Movimiento[]} txns
 * @returns {Fila[]}
 */
function categoriasPositivas(txns) {
  /** @type {Map<string, number>} */
  const totales = new Map();
  for (const txn of txns) totales.set(nombreDe(txn), (totales.get(nombreDe(txn)) || 0) + centavos(txn.amount));
  const filas = [...totales].map(([nombre, total]) => ({ nombre, centavos: total }))
    .filter((fila) => fila.centavos > 0)
    .sort((a, b) => b.centavos - a.centavos || a.nombre.localeCompare(b.nombre));
  return filas;
}

/**
 * @param {Fila[]} filas
 * @param {string} otros
 */
function porNombre(filas, otros) {
  if (filas.length <= NOMBRADAS + 1) return filas;
  const resto = filas.slice(NOMBRADAS).reduce((total, fila) => total + fila.centavos, 0);
  return [...filas.slice(0, NOMBRADAS), { nombre: otros, centavos: resto, junta: filas.length - NOMBRADAS }];
}

/** El renglón del ledger de ese mes. Plan manda sobre Historial, como en el resto del marco. */
/**
 * @param {Estado} state
 * @param {number} year
 * @param {number} month
 * @returns {RenglonMes | null}
 */
function filaDelMes(state, year, month) {
  return (state.ledger || [])
    .filter((row) => row.month?.year === year && row.month?.month === month)
    .sort((a, b) => Number(b.month.kind === "plan") - Number(a.month.kind === "plan"))[0] || null;
}

/** @param {RenglonMes | null} row */
function totales(row) {
  const txns = (row?.transactions || []).filter(txn=>cuenta(txn)&&seccionesFlujo.has(txn.section));
  /** @param {string} section */
  const suma = (section) => txns.filter((txn) => txn.section === section).reduce((total, txn) => total + centavos(txn.amount), 0);
  const ingreso = suma("ingreso");
  const grupos = Object.fromEntries(GRUPOS.map((grupo) => [grupo.id, suma(grupo.id)]));
  const salio = GRUPOS.reduce((total, grupo) => total + grupos[grupo.id], 0);
  return { txns, ingreso, grupos, salio, queda: ingreso - salio };
}

/** Meses con renglón en el ledger, del más nuevo al más viejo, sin repetir. */
/**
 * @param {Estado} state
 * @returns {Mes[]}
 */
export function mesesConFlujo(state) {
  /** @type {Map<string, Mes>} */
  const vistos = new Map();
  for (const row of state?.ledger || []) {
    const { year, month } = row.month || {};
    if (!year || !month) continue;
    vistos.set(`${year}-${month}`, { year, month });
  }
  return [...vistos.values()].sort((a, b) => b.year - a.year || b.month - a.month);
}

/**
 * El flujo de un mes.
 * @param {Estado} state  estado ya calculado
 * @param {Mes | null} [mes]  por defecto, el mes activo
 * @returns null si no hay mes
 */
export function flujoDelMes(state, mes) {
  const elegido = mes || (state?.activeMonth ? { year: state.activeMonth.year, month: state.activeMonth.month } : null);
  if (!elegido) return null;
  const row = filaDelMes(state, elegido.year, elegido.month);
  const t = totales(row);
  const evidencia=evidenciaDelMes(state,row,elegido);
  const entradas = porNombre(categoriasPositivas(t.txns.filter(txn=>txn.section==="ingreso")), "Otras entradas");
  const grupos = GRUPOS.map(grupo=>{
    const filas=categoriasPositivas(t.txns.filter(txn=>txn.section===grupo.id));
    return {...grupo, centavos:t.grupos[grupo.id], categorias:porNombre(filas,"Otras"),
      agrupadas:filas.length>NOMBRADAS+1?filas.slice(NOMBRADAS).map(c=>c.nombre):[]};
  }).filter(grupo=>grupo.centavos>0);
  return {
    year: elegido.year,
    month: elegido.month,
    etiqueta: `${mayuscula(monthName(elegido.month))} ${elegido.year}`,
    ingreso: t.ingreso,
    salio: t.salio,
    queda: t.queda,
    entradas,
    grupos,
    // Un cero anotado es distinto de no tener movimientos. Un nombre con
    // importe ausente tampoco certifica un mes en equilibrio.
    vacio: evidencia.movimientos.length === 0,
    ...evidencia,
    // Sankey solo admite magnitudes positivas y composición completa.
    graficoDisponible: t.ingreso>=0 && GRUPOS.every(g=>t.grupos[g.id]>=0) &&
      entradas.reduce((n,e)=>n+e.centavos,0)===t.ingreso &&
      grupos.every(g=>g.categorias.reduce((n,c)=>n+c.centavos,0)===g.centavos) &&
      Math.max(t.ingreso,t.salio)>0,
  };
}

/**
 * Los últimos meses, del más nuevo al más viejo: lo que entró, lo que salió
 * (fijos, variables y pasivos), lo apartado y el sobrante.
 * Un mes sin renglón en el ledger sale con `sinDatos`.
 * @param {Estado} state
 * @param {Mes | null} [mes]
 * @param {number} [cuantos]
 */
export function historialFlujo(state, mes, cuantos = MESES) {
  const base = mes || (state?.activeMonth ? { year: state.activeMonth.year, month: state.activeMonth.month } : null);
  if (!base) return [];
  return Array.from({ length: cuantos }, (_, atras) => {
    const fecha = new Date(base.year, base.month - 1 - atras, 1);
    const year = fecha.getFullYear();
    const month = fecha.getMonth() + 1;
    const row = filaDelMes(state, year, month);
    const t = totales(row);
    const evidencia=evidenciaDelMes(state,row,{year,month});
    const gastos = t.salio - t.grupos.ahorro;
    return {
      year,
      month,
      etiqueta: `${mayuscula(monthName(month).slice(0, 3))} ${year}`,
      sinDatos: evidencia.movimientos.length===0,
      incompleto: evidencia.incompleto,
      ingreso: t.ingreso,
      gastos,
      ahorro: t.grupos.ahorro,
      queda: t.queda,
      // Parte de lo que entró que se apartó; null si no entró nada.
      tasaAhorro: t.ingreso > 0 ? Math.round((t.grupos.ahorro / t.ingreso) * 1000) / 10 : null,
    };
  });
}

/**
 * Las cajas y bandas del diagrama, en unidades del viewBox. Tres columnas:
 * entradas → «Entró» → grupos (y «Sobrante» cuando sobra). Si salió más de lo
 * que entró, la diferencia aparece a la izquierda como «Faltante», para que las
 * dos orillas midan lo mismo.
 * @param {ReturnType<typeof flujoDelMes>} flujo
 * @param {{ alto?: number, hueco?: number, minimo?: number }} [opciones]
 */
export function diagramaFlujo(flujo, { alto = 220, hueco = 8, minimo = 3 } = {}) {
  if (!flujo || flujo.vacio || !flujo.graficoDisponible) return null;
  const izquierda = flujo.entradas.map((e) => ({ id: `e:${e.nombre}`, nombre: e.nombre, centavos: e.centavos, tipo: "ingreso" }));
  if (flujo.queda < 0) izquierda.push({ id: "falto", nombre: "Faltante", centavos: -flujo.queda, tipo: "falto" });
  const derecha = flujo.grupos.map((g) => ({ id: `g:${g.id}`, nombre: g.label, centavos: g.centavos, tipo: g.id }));
  if (flujo.queda > 0) derecha.push({ id: "queda", nombre: "Sobrante", centavos: flujo.queda, tipo: "queda" });
  const total = Math.max(flujo.ingreso, flujo.salio);
  /** @param {Array<{ id: string, nombre: string, centavos: number, tipo: string }>} nodos */
  const columna = (nodos) => {
    const libre = alto - hueco * Math.max(0, nodos.length - 1);
    let y = 0;
    return nodos.map((nodo) => {
      const h = Math.max(minimo, (nodo.centavos / total) * libre);
      const caja = { ...nodo, y, h };
      y += h + hueco;
      return caja;
    });
  };
  const izq = columna(izquierda);
  const der = columna(derecha);
  const centro = { id: "entro", nombre: "Entró", centavos: total, y: 0, h: Math.max(...[...izq, ...der].map((n) => n.y + n.h)) };
  // Bandas: cada caja de un lado ocupa en el centro una franja proporcional.
  const bandas = [];
  /** @type {Array<[string, typeof izq]>} */
  const lados = [["izq", izq], ["der", der]];
  for (const [lado, nodos] of lados) {
    let y = 0;
    for (const nodo of nodos) {
      const grosor = (nodo.centavos / total) * centro.h;
      bandas.push({ lado, id: nodo.id, tipo: nodo.tipo, desde: nodo.y, alto: nodo.h, centro: y, grosorCentro: grosor });
      y += grosor;
    }
  }
  return { izquierda: izq, derecha: der, centro, bandas, alto: centro.h };
}
