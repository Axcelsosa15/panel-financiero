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
import { validDate } from "../financialMap.js";
import { exactTransferCents, transferEvidenceLookups } from "../transferEvidence.js";
import { AMOUNT_MAX } from "../../server/fieldParsers.js";

const GASTO = ["fijo", "variable", "ahorro", "deuda"];
const MESES = 6;
const MAYORES = 5;

const blank = (value) => value == null || value === "";
const centavos = (value) => centsOf(num(value));
const suma = (txns) => txns.reduce((total, txn) => total + centavos(txn.amount), 0);
const ultimoDia = (year, month) => new Date(year, month, 0).getDate();
const iso = (year, month, day) => `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

const esPosibleGasto = (txn) => txn && !isTransfer(txn) && GASTO.includes(txn.section);
const esGasto = (txn) => esPosibleGasto(txn) && !blank(txn.amount);

/** El grupo donde cuenta un gasto con el nombre de la categoría. */
function grupoDe(txn, lineas) {
  const cubren = lineas.filter((line) => blank(line.week) || Number(line.week) === Number(txn.week));
  // Si ninguna línea cubre su semana, sigue siendo de la categoría.
  const opciones = cubren.length ? cubren : lineas;
  if (!opciones.length || opciones.some((line) => line.group === txn.section)) return txn.section;
  return opciones[0].group;
}

/** Plan manda sobre Historial si tiene gasto registrado o evidencia de
 * esta categoría por confirmar. Un registro sin importe no prueba ausencia. */
function filasDelMes(state, year, month, relevante) {
  const filas = state.ledger
    .filter((row) => row.month.year === year && row.month.month === month)
    .sort((a, b) => (b.month.kind === "plan") - (a.month.kind === "plan"));
  for (const row of filas) {
    const txns = row.transactions || [];
    if (txns.some(esGasto) || txns.some(relevante)) return txns;
  }
  return [];
}

/** Recorded totals stay identical to the budget. Comparisons only use unique,
 * dated, exact-cent observations in the corresponding civil month. */
function evidencia(txns, key, corte, duplicateTxn) {
  let total = 0, pendientes = 0, sinFecha = 0;
  for (const txn of txns) {
    if (!validDate(txn.date) || txn.date.slice(0, 7) !== key) {
      pendientes += 1;
      if (!txn.date) sinFecha += 1;
      continue;
    }
    if (corte && txn.date > corte) continue;
    const amount = exactTransferCents(txn.amount);
    if (amount == null || Math.abs(amount) > AMOUNT_MAX * 100 || duplicateTxn(txn) || txn.transferLeg != null || txn.transfer_leg != null || !Number.isSafeInteger(total + amount)) {
      pendientes += 1;
      continue;
    }
    total += amount;
  }
  return { total, pendientes, sinFecha };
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
  const relevante = txn => esPosibleGasto(txn) && txn.name === name && grupoDe(txn, lineas) === group;
  const { duplicateTxn } = transferEvidenceLookups([],state.ledger.flatMap(row=>row.transactions||[]));
  const mesDeHoy = String(state.today).slice(0, 7);
  const clave = ({ year, month }) => iso(year, month, 1).slice(0, 7);

  const meses = Array.from({ length: MESES }, (_, atras) => {
    const fecha = new Date(activo.year, activo.month - 1 - atras, 1);
    const year = fecha.getFullYear();
    const month = fecha.getMonth() + 1;
    // Para la barra del mes activo, solo el libro seleccionado es fuente.
    // No sustituir Plan vacío por Historial de la misma fecha: «Gastaste»
    // y las filas editables quedarían apuntando a libros distintos.
    const ledger = atras === 0 ? state.ledger.find(row => row.month.id === activo.id) : null;
    const fuente = atras === 0 ? (ledger?.transactions || []) : filasDelMes(state, year, month, relevante);
    const gastos = fuente.filter(esGasto);
    const txns = gastos.length ? gastos.filter(relevante) : null;
    const observables = fuente.filter(relevante);
    const observacion = evidencia(observables, clave({year,month}), null, duplicateTxn);
    return { year, month, txns, observables, observacion, total: txns && suma(txns) / 100, actual: atras === 0 };
  });
  const [mes, anterior] = meses;

  const cerrados = meses.slice(1).filter(row => (row.txns || row.observacion.pendientes) && clave(row) < mesDeHoy);
  const confirmados = cerrados.filter(row => row.txns && !row.observacion.pendientes);
  const gastos = (mes.txns || []).filter((txn) => centavos(txn.amount) > 0);

  return {
    meses: meses.map(({ year, month, total, actual }) => ({ year, month, total, actual })),
    hayAnteriores: meses.slice(1).some(row => row.txns || row.observacion.pendientes),
    promedio: confirmados.length
      ? { valor: Math.round(confirmados.reduce((total, row) => total + row.observacion.total, 0) / confirmados.length) / 100, meses: confirmados.length }
      : null,
    historicoPendiente: cerrados.filter(row => row.observacion.pendientes).length,
    mesPendiente: mes.observacion.pendientes,
    comparacion: (anterior.txns || anterior.observacion.pendientes) && validDate(state.today) && clave(mes) <= mesDeHoy
      ? comparar(mes, anterior, state.today, clave(mes) === mesDeHoy, duplicateTxn) : null,
    mayores: [...gastos].sort((a, b) => centavos(b.amount) - centavos(a.amount) || b.id - a.id).slice(0, MAYORES),
    gastosDelMes: gastos.length,
    partida: propias.length > 1 || propias.some((line) => !blank(line.week)),
  };
}

/** Un mes a medias se compara hasta el mismo día; uno cerrado, completo. */
function comparar(mes, anterior, hoy, aMedias, duplicateTxn) {
  const base = { mes: mes.month, mesAntes: anterior.month };
  const clave = row => iso(row.year,row.month,1).slice(0,7);
  const dia = aMedias ? Number(hoy.slice(8,10)) : null;
  const fin = ultimoDia(anterior.year, anterior.month);
  const diaAntes = aMedias ? (dia === ultimoDia(mes.year,mes.month) ? fin : Math.min(dia,fin)) : null;
  const a = evidencia(mes.observables,clave(mes),aMedias?hoy:null,duplicateTxn);
  const b = evidencia(anterior.observables,clave(anterior),aMedias?iso(anterior.year,anterior.month,diaAntes):null,duplicateTxn);
  const pendientes = a.pendientes+b.pendientes;
  return { tipo:aMedias?"mismo-dia":"mes-completo",...base,dia,diaAntes,sinFecha:a.sinFecha+b.sinFecha,
    ahora:a.total/100,antes:b.total/100,diferencia:(a.total-b.total)/100,
    ...(pendientes ? {provisional:true,pendientes} : {}) };
}

/**
 * La diferencia primero y las dos cifras que la explican después:
 * «$30 más que el mes pasado a esta fecha» / «Al 24 de diciembre llevas $90; …».
 */
export function textoComparacion(c) {
  const aMedias = c.tipo === "mismo-dia";
  const contra = aMedias ? "el mes pasado a esta fecha" : `en ${monthName(c.mesAntes)}`;
  if(c.provisional) return {
    titulo:"Comparación por confirmar",
    detalle:aMedias
      ? `Importes confirmados: al ${c.dia} de ${monthName(c.mes)}, ${money(c.ahora)}; al ${c.diaAntes} de ${monthName(c.mesAntes)}, ${money(c.antes)}.`
      : `Importes confirmados: en ${monthName(c.mes)}, ${money(c.ahora)}; en ${monthName(c.mesAntes)}, ${money(c.antes)}.`,
  };
  return {
    titulo: c.diferencia === 0
      ? `Igual que ${contra}`
      : `${money(Math.abs(c.diferencia))} ${c.diferencia > 0 ? "más" : "menos"} que ${contra}`,
    detalle: aMedias
      ? `Al ${c.dia} de ${monthName(c.mes)} llevas ${money(c.ahora)}; al ${c.diaAntes} de ${monthName(c.mesAntes)} llevabas ${money(c.antes)}.`
      : `En ${monthName(c.mes)} gastaste ${money(c.ahora)}; en ${monthName(c.mesAntes)}, ${money(c.antes)}.`,
  };
}
