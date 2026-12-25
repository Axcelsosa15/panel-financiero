/**
 * Cuánto puedes gastar HOY, hasta el próximo COBRO y hasta fin de MES.
 *
 * No es otro motor: lee la proyección de planPaycheck (src/paycheck.js), la
 * misma de Cheque, y solo la resume. Es dinero en banco y efectivo; lo que
 * queda del presupuesto («Te queda este mes») es otra medida y no se mezcla.
 *
 * La semana (de hoy al cobro) es la unidad base:
 *   saldo real − compromisos − gastos hasta cobrar − saldo protegido
 *   = margen hasta el cobro (el número de Cheque)
 *   − guardado para después del cobro
 *   = disponible neto.
 * «Guardado para después» es lo que hay que dejar hoy para que un pago que
 * vence DESPUÉS del cobro no deje la cuenta bajo tu saldo protegido. Sin esa
 * resta, la semana diría que puedes gastar dinero que la renta ya necesita.
 *
 * Los tres números salen de la misma curva de saldos, mirando desde fechas
 * cada vez más lejanas, así que siempre hoy ≤ semana ≤ mes y nada se resta dos
 * veces. El mes cuenta cheques que todavía no llegan: siempre es proyección.
 *
 * Un dato que falta nunca vale cero: el periodo que lo necesita queda sin
 * cifra (`monto: null`) y `faltan` dice cuál es.
 */
import { planPaycheck } from "./paycheck.js";
import { asDate, isoDate, roundHalfAway } from "../server/finance.js";

const cents = (n) => Math.round(roundHalfAway(Number(n), 2) * 100);
const dollars = (n) => n / 100;
const blank = (value) => String(value ?? "").trim() === "";
const known = (value) => !blank(value) && Number.isFinite(Number(value));
/** Días que se miran después de hoy para no gastar lo que ya tiene dueño (el mismo plazo de margin30). */
const HORIZONTE = 30;

function offset(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function daysBetween(from, to) {
  return Math.round((Date.UTC(to.getFullYear(), to.getMonth(), to.getDate())
    - Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) / 86400000);
}

const FALTAN = Object.freeze({
  saldo: { id: "saldo", label: "el saldo de tu cuenta de banco o efectivo", donde: "cuentas" },
  essentials: { id: "essentials", label: "tus gastos hasta cobrar", donde: "cheque" },
  net: { id: "net", label: "tu cheque neto", donde: "cheque" },
  weekly: { id: "weekly", label: "tus gastos por semana", donde: "cheque" },
});

function liquidAccounts(state) {
  return (state?.accounts?.rows || []).filter((row) => ["efectivo", "banco"].includes(row.kind));
}

/** Una cuenta sin saldo inicial ni movimientos no es una cuenta en $0. */
function saldoConocido(state) {
  return liquidAccounts(state).some((row) => known(row.openingBalance) || cents(row.balance || 0) !== 0);
}

/**
 * Gasto variable de hoy que ya bajó el saldo líquido. Lo que paga una deuda o
 * un gasto fijo no cuenta: ese dinero ya estaba reservado, no era del día.
 */
function gastadoHoy(state) {
  const ids = new Set(liquidAccounts(state).map((row) => row.id));
  const reservados = new Set([
    ...(state.debts?.rows || []).map((row) => row.name),
    ...(state.budget?.fijo?.lines || []).map((row) => row.name),
  ].filter(Boolean));
  let total = 0;
  for (const month of state.ledger || []) for (const txn of month.transactions || []) {
    if (txn.date !== state.today || txn.section !== "variable" || txn.transferGroupId != null) continue;
    if (txn.amount == null || !ids.has(txn.accountId) || reservados.has(txn.name)) continue;
    total += cents(txn.amount);
  }
  return total;
}

/**
 * Previstos sin pagar con fecha hasta `hasta`. No se restan: pueden ser el
 * mismo gasto que ya apartaste, y restarlo otra vez sería contar doble. Se
 * enseñan aparte, con lo que quedaría si fueran adicionales.
 */
function previstosHasta(state, hasta, margen) {
  const rows = (state.plans?.pending || []).filter((row) => !row.paid && row.paidTxnId == null
    && row.section !== "ingreso" && row.dueDate && row.dueDate <= hasta);
  if (!rows.length) return null;
  const conMonto = rows.filter((row) => known(row.amount) && Number(row.amount) >= 0);
  const monto = conMonto.reduce((sum, row) => sum + cents(row.amount), 0);
  return { count: rows.length, monto: dollars(monto), sinMonto: rows.length - conMonto.length, siSonAdicionales: dollars(margen - monto) };
}

/** Saldo al cierre de cada día con cambios y el punto más bajo de ese día (antes de que entre el cheque). */
function curva(plan, inicio, semanal, hoy) {
  const puntos = [{ date: hoy, low: inicio, close: inicio, cost: 0, deposit: 0 }];
  for (const row of plan.timeline) {
    const close = cents(row.balance);
    const deposit = cents(row.deposit);
    puntos.push({
      date: row.date,
      close,
      low: Math.min(close, row.payday ? close - deposit + semanal : close),
      cost: row.items.reduce((sum, item) => sum + cents(item.amount), 0),
      deposit,
      payday: row.payday,
    });
  }
  return puntos;
}

/** El saldo más bajo entre `desde` (al cierre) y `hasta`. */
function minimoDesde(puntos, desde, hasta) {
  let cierre = puntos[0].close;
  let low = null;
  for (const punto of puntos) {
    if (punto.date > hasta) break;
    if (punto.date <= desde) cierre = punto.close;
    else low = low == null ? punto.low : Math.min(low, punto.low);
  }
  return low == null ? cierre : Math.min(cierre, low);
}

/**
 * @param state  estado de compute()
 * @param input  escenario de Cheque: { ...paycheckDefaults(state), ...savedScenario(state) }
 */
export function disponibilidad(state, input) {
  const today = asDate(state.today);
  const finMes = isoDate(new Date(today.getFullYear(), today.getMonth() + 1, 0));
  const faltan = [];
  if (!saldoConocido(state) || !known(input?.cash)) faltan.push(FALTAN.saldo);
  for (const key of ["essentials", "net", "weekly"]) if (!known(input?.[key])) faltan.push(FALTAN[key]);
  const falta = (id) => faltan.some((row) => row.id === id);
  const base = {
    today: state.today, payday: input?.payday || null, finMes, faltan, error: null,
    provisional: true, motivos: [], hoy: { monto: null }, semana: { monto: null }, mes: { monto: null },
  };
  // Sin saldo o sin tus gastos hasta cobrar no hay cifra segura para ningún periodo.
  if (falta("saldo") || falta("essentials")) return base;

  // Sin cheque o sin gasto semanal todavía se sabe qué queda hasta el cobro,
  // pero no qué pasa después: la semana sale, marcada, y el mes no.
  const completo = !falta("net") && !falta("weekly");
  const plan = planPaycheck(state, { ...input, net: falta("net") ? "0" : input.net, weekly: falta("weekly") ? "0" : input.weekly });
  if (plan.error) return { ...base, error: plan.error };

  const cash = cents(input.cash);
  const gastos = cents(input.essentials) + cents(input.extra || 0);
  const floor = cents(input.floor || 0);
  const semanal = completo ? cents(input.weekly) : 0;
  const compromisos = cents(plan.due);
  const puntos = curva(plan, cash - gastos, semanal, state.today);
  const treinta = isoDate(offset(today, HORIZONTE - 1));
  const horizonte = treinta > finMes ? treinta : finMes;

  // Semana: lo más bajo que llega el saldo desde hoy, sin contar el cheque antes de que llegue.
  const margenCobro = cash - gastos - compromisos - floor;
  const netoSemana = completo ? minimoDesde(puntos, state.today, horizonte) - floor : margenCobro;
  const semanaNeta = Math.min(margenCobro, netoSemana);
  const hueco = completo ? puntos.find((punto) => punto.date <= horizonte && punto.low < floor) : null;
  const dias = daysBetween(today, asDate(input.payday));
  const semana = {
    hasta: input.payday,
    dias,
    monto: dollars(Math.max(0, semanaNeta)),
    falta: dollars(Math.max(0, -semanaNeta)),
    fechaFalta: semanaNeta < 0 ? (margenCobro < 0 ? null : hueco?.date || null) : null,
    antesDelCobro: margenCobro < 0,
    sinMirarDespues: !completo,
    previstos: previstosHasta(state, input.payday, semanaNeta),
    desglose: {
      saldo: dollars(cash), compromisos: dollars(compromisos), gastos: dollars(gastos), protegido: dollars(floor),
      margenCobro: dollars(margenCobro), despues: dollars(margenCobro - semanaNeta), neto: dollars(semanaNeta),
    },
  };

  // Hoy: la parte del día. Lo que ya gastaste hoy vuelve antes de dividir, o
  // cada gasto encogería también el día siguiente (igual que presupuestoRitmo).
  const usado = gastadoHoy(state);
  const parte = Math.floor((semanaNeta + usado) / dias);
  const hoyNeto = Math.min(parte - usado, Math.max(0, semanaNeta));
  const hoy = {
    monto: dollars(Math.max(0, hoyNeto)),
    parte: dollars(Math.max(0, parte)),
    gastado: dollars(usado),
    pasado: dollars(parte >= 0 && usado > 0 ? Math.max(0, usado - parte) : 0),
  };

  // Mes: lo mismo, pero se puede esperar a los cheques que llegan antes de fin de mes.
  let mes = { monto: null, hasta: finMes };
  if (completo) {
    const dentro = puntos.filter((punto) => punto.date <= finMes);
    const cobros = dentro.filter((punto) => punto.payday);
    const porCobrar = cobros.reduce((sum, punto) => sum + punto.deposit, 0);
    const salidas = dentro.reduce((sum, punto) => sum + punto.cost, 0);
    const margenMes = dentro.at(-1).close - floor;
    const mesNeto = minimoDesde(puntos, finMes, horizonte) - floor;
    mes = {
      hasta: finMes,
      monto: dollars(Math.max(0, mesNeto)),
      falta: dollars(Math.max(0, -mesNeto)),
      porCobrar: dollars(porCobrar),
      cobros: cobros.length,
      previstos: previstosHasta(state, finMes, mesNeto),
      desglose: {
        saldo: dollars(cash), porCobrar: dollars(porCobrar), compromisos: dollars(salidas),
        gastos: dollars(gastos + semanal * cobros.length), protegido: dollars(floor),
        margenMes: dollars(margenMes), despues: dollars(margenMes - mesNeto), neto: dollars(mesNeto),
      },
    };
  }

  // Motivos para no tomar la cifra como firme. Los previstos llevan su propio
  // texto con importes, así que el aviso genérico del motor no se repite.
  const motivos = (plan.warnings || []).filter((text) => !/^Hay previstos pendientes/.test(text));
  const sinCuenta = state.accounts?.withoutAccount || 0;
  if (sinCuenta) motivos.push(`${sinCuenta === 1 ? "1 movimiento sin cuenta" : `${sinCuenta} movimientos sin cuenta`}: no bajan el saldo hasta que indiques de dónde salieron`);
  if (!completo) motivos.push(`Falta ${faltan.map((row) => row.label).join(" y ")}: la cifra no revisa lo que vence después del cobro`);
  return { ...base, provisional: motivos.length > 0 || Boolean(semana.previstos), motivos, hoy, semana, mes };
}
