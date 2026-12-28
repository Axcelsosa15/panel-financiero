/**
 * Detalle de una categoría del presupuesto: sus últimos meses, cómo va contra
 * el mes anterior y sus gastos más grandes. Puro y de solo lectura; se calcula
 * al abrirlo, desde los movimientos que ya están en el estado.
 *
 * Cada gasto cuenta en el mismo grupo que le da assignToBudget (finance.js).
 * server/verify-categoria-detalle.js exige que los totales coincidan.
 */
import { money, monthName } from "./simpleModel.js";
import { centsOf, num } from "../../server/financePrimitives.js";
import { isTransfer } from "../../server/ledgerRules.js";

const GASTO = ["fijo", "variable", "ahorro", "deuda"];
const MESES = 6;
const MAYORES = 5;

const blank = (value) => value == null || value === "";
const centavos = (value) => centsOf(num(value));
const suma = (txns) => txns.reduce((total, txn) => total + centavos(txn.amount), 0);
const ultimoDia = (year, month) => new Date(year, month, 0).getDate();
const iso = (year, month, day) => `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

const esGasto = (txn) => !blank(txn.amount) && !isTransfer(txn) && GASTO.includes(txn.section);

/** El grupo donde cuenta un gasto con el nombre de la categoría. */
function grupoDe(txn, lineas) {
  const cubren = lineas.filter((line) => blank(line.week) || Number(line.week) === Number(txn.week));
  // Si ninguna línea cubre su semana, sigue siendo de la categoría.
  const opciones = cubren.length ? cubren : lineas;
  if (!opciones.length || opciones.some((line) => line.group === txn.section)) return txn.section;
  return opciones[0].group;
}

/** Los gastos de un mes, o null si no hay ninguno. Plan manda sobre Historial. */
function gastosDelMes(state, year, month) {
  const filas = state.ledger
    .filter((row) => row.month.year === year && row.month.month === month)
    .sort((a, b) => (b.month.kind === "plan") - (a.month.kind === "plan"));
  for (const row of filas) {
    const gastos = (row.transactions || []).filter(esGasto);
    if (gastos.length) return gastos;
  }
  return null;
}

/**
 * @param {object} state  estado ya calculado
 * @param {{ group: string, name: string }} categoria
 * @returns null si no hay mes activo
 */
export function detalleCategoria(state, { group, name }) {
  const activo = state?.activeMonth;
  if (!activo || !Array.isArray(state.ledger)) return null;
  // En el orden de los grupos, igual que assignToBudget.
  const lineas = GASTO.flatMap((key) => (state.budget?.[key]?.lines || [])
    .filter((line) => line.name === name).map((line) => ({ group: key, week: line.week })));
  const propias = lineas.filter((line) => line.group === group);

  const meses = Array.from({ length: MESES }, (_, atras) => {
    const fecha = new Date(activo.year, activo.month - 1 - atras, 1);
    const year = fecha.getFullYear();
    const month = fecha.getMonth() + 1;
    // Para la barra del mes activo, solo el libro seleccionado es fuente.
    // No sustituir Plan vacío por Historial de la misma fecha: «Gastaste»
    // y las filas editables quedarían apuntando a libros distintos.
    const ledger = atras === 0 ? state.ledger.find(row => row.month.id === activo.id) : null;
    const actual = atras === 0 ? (ledger?.transactions || []).filter(esGasto) : null;
    const gastos = atras === 0 ? (actual.length ? actual : null) : gastosDelMes(state, year, month);
    const txns = gastos && gastos.filter((txn) => txn.name === name && grupoDe(txn, lineas) === group);
    return { year, month, txns, total: txns && suma(txns) / 100, actual: atras === 0 };
  });
  const [mes, anterior] = meses;

  const mesDeHoy = String(state.today).slice(0, 7);
  const clave = ({ year, month }) => iso(year, month, 1).slice(0, 7);
  const cerrados = meses.slice(1).filter((row) => row.txns && clave(row) < mesDeHoy);
  const gastos = (mes.txns || []).filter((txn) => centavos(txn.amount) > 0);

  return {
    meses: meses.map(({ txns, ...row }) => row),
    hayAnteriores: meses.slice(1).some((row) => row.txns),
    promedio: cerrados.length
      ? { valor: Math.round(cerrados.reduce((total, row) => total + centavos(row.total), 0) / cerrados.length) / 100, meses: cerrados.length }
      : null,
    comparacion: anterior.txns && clave(mes) <= mesDeHoy ? comparar(mes, anterior, state.today, clave(mes) === mesDeHoy) : null,
    mayores: [...gastos].sort((a, b) => centavos(b.amount) - centavos(a.amount) || b.id - a.id).slice(0, MAYORES),
    gastosDelMes: gastos.length,
    partida: propias.length > 1 || propias.some((line) => !blank(line.week)),
  };
}

/** Un mes a medias se compara hasta el mismo día; uno cerrado, completo. */
function comparar(mes, anterior, hoy, aMedias) {
  const base = { mes: mes.month, mesAntes: anterior.month };
  if (!aMedias) return cifras({ tipo: "mes-completo", ...base, dia: null, diaAntes: null, sinFecha: 0 }, mes.txns || [], anterior.txns);
  const dia = Number(String(hoy).slice(8, 10));
  const fin = ultimoDia(anterior.year, anterior.month);
  const diaAntes = dia === ultimoDia(mes.year, mes.month) ? fin : Math.min(dia, fin);
  const hasta = (txns, corte) => txns.filter((txn) => txn.date && txn.date <= corte);
  const sinFecha = [...(mes.txns || []), ...anterior.txns].filter((txn) => !txn.date).length;
  return cifras({ tipo: "mismo-dia", ...base, dia, diaAntes, sinFecha },
    hasta(mes.txns || [], hoy), hasta(anterior.txns, iso(anterior.year, anterior.month, diaAntes)));
}

function cifras(datos, ahora, antes) {
  const a = suma(ahora);
  const b = suma(antes);
  return { ...datos, ahora: a / 100, antes: b / 100, diferencia: (a - b) / 100 };
}

/**
 * La diferencia primero y las dos cifras que la explican después:
 * «$30 más que el mes pasado a esta fecha» / «Al 24 de diciembre llevas $90; …».
 */
export function textoComparacion(c) {
  const aMedias = c.tipo === "mismo-dia";
  const contra = aMedias ? "el mes pasado a esta fecha" : `en ${monthName(c.mesAntes)}`;
  return {
    titulo: c.diferencia === 0
      ? `Igual que ${contra}`
      : `${money(Math.abs(c.diferencia))} ${c.diferencia > 0 ? "más" : "menos"} que ${contra}`,
    detalle: aMedias
      ? `Al ${c.dia} de ${monthName(c.mes)} llevas ${money(c.ahora)}; al ${c.diaAntes} de ${monthName(c.mesAntes)} llevabas ${money(c.antes)}.`
      : `En ${monthName(c.mes)} gastaste ${money(c.ahora)}; en ${monthName(c.mesAntes)}, ${money(c.antes)}.`,
  };
}
