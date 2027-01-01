/**
 * Cuánto puedes gastar HOY, hasta el próximo COBRO y hasta fin de MES.
 *
 * No es otro motor: lee la proyección de planPaycheck (src/paycheck.js), la
 * misma de Cheque, y solo la resume. Es dinero en banco y efectivo; lo que
 * queda del presupuesto («Presupuesto que te queda este mes») es otra medida y no se mezcla.
 *
 * La semana (de hoy al cobro) es la unidad base:
 *   saldo real − compromisos − gastos por registrar − saldo protegido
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
import { transferEvidenceLookups } from "./transferEvidence.js";
import { planIdentityEvidence } from "./planIdentityEvidence.js";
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
  essentials: { id: "essentials", label: "tus gastos por registrar", donde: "cheque" },
  net: { id: "net", label: "tu cheque neto", donde: "cheque" },
  weekly: { id: "weekly", label: "tus gastos por semana", donde: "cheque" },
});

function liquidAccounts(state) {
  return (state?.accounts?.rows || []).filter((row) => ["efectivo", "banco"].includes(row.kind));
}

/**
 * Una cuenta sin saldo inicial no es una cuenta en $0. Se mira el saldo de hoy:
 * un depósito que todavía no llega no confirma lo que hay ahora.
 */
function saldoConocido(state) {
  return liquidAccounts(state).some((row) => known(row.openingBalance) || cents((Object.hasOwn(row, "balanceToday") ? row.balanceToday : row.balance) || 0) !== 0);
}

/**
 * Gasto variable de hoy que ya bajó el saldo líquido. Lo que paga una deuda o
 * un gasto fijo no cuenta: ese dinero ya estaba reservado, no era del día.
 */
function gastosDeHoy(state) {
  const ids = new Set(liquidAccounts(state).map((row) => row.id));
  const reservados = new Set([
    ...(state.debts?.rows || []).map((row) => row.name),
    ...(state.budget?.fijo?.lines || []).map((row) => row.name),
  ].filter(Boolean));
  const rows = [];
  for (const month of state.ledger || []) for (const txn of month.transactions || []) {
    if (txn.date !== state.today || txn.section !== "variable" || txn.transferGroupId != null) continue;
    if (txn.amount == null || !ids.has(txn.accountId) || reservados.has(txn.name)) continue;
    // Un importe que no se lee no cuenta, igual que en el saldo; se guarda para
    // que la hoja diga cuál es, en vez de dejar «Hoy» sin cifra.
    const monto = cents(txn.amount);
    rows.push({ id: txn.id, monthId: txn.monthId ?? month.month?.id ?? null, nombre: txn.name || "Gasto", monto: Number.isFinite(monto) ? monto : null });
  }
  return rows;
}

/** Una fecha que existe de verdad ("2026-02-31" no cuenta como fecha). */
function fechaValida(value) {
  const date = typeof value === "string" ? asDate(value) : null;
  return Boolean(date) && isoDate(date) === value;
}

/**
 * Previstos sin pagar. No se restan de la cifra: pueden ser el mismo gasto que
 * ya apartaste, y restarlo otra vez sería contar doble. Se enseñan aparte.
 */
function previstosPendientes(state) {
  const {accountFor} = transferEvidenceLookups(state.accounts?.rows || [], []);
  const ambiguous = planIdentityEvidence(state);
  const caja = [], tarjeta = [];
  for (const row of state.plans?.pending || []) {
    if (row.paid || row.paidTxnId != null || row.section === "ingreso") continue;
    const item = {
      date: fechaValida(row.dueDate) ? row.dueDate : null,
      monto: known(row.amount) && Number(row.amount) >= 0 ? cents(row.amount) : null,
    };
    // A uniquely assigned fixed/variable card purchase is a liability, not
    // a debit of bank or cash at its planned date. A debt payment or an
    // ambiguous/unassigned plan cannot establish that distinction: retain
    // its possible cash exposure rather than declaring money free.
    const purchase = ["fijo", "variable"].includes(row.section) &&
      accountFor(row)?.kind === "tarjeta" && !ambiguous(row);
    (purchase ? tarjeta : caja).push(item);
  }
  return { caja, tarjeta };
}

function resumen(rows) {
  if (!rows.length) return null;
  const conMonto = rows.filter((row) => row.monto != null);
  return { count: rows.length, monto: dollars(suma(conMonto)), sinMonto: rows.length - conMonto.length };
}

const suma = (rows) => rows.reduce((sum, row) => sum + (row.monto || 0), 0);

/** La misma curva si los previstos con fecha y monto fueran gastos adicionales. */
function curvaConPrevistos(puntos, rows, hoy) {
  const gastos = rows.map((row) => ({ date: row.date < hoy ? hoy : row.date, monto: row.monto || 0 }));
  const fechas = [...new Set([...puntos, ...gastos].map((row) => row.date))].sort();
  let cierre = puntos[0].close;
  return fechas.flatMap((date) => {
    const menos = suma(gastos.filter((row) => row.date <= date));
    // Hoy puede tener dos puntos: el de partida y el de lo que vence hoy.
    const delDia = puntos.filter((punto) => punto.date === date);
    if (!delDia.length) return [{ date, low: cierre - menos, close: cierre - menos }];
    cierre = delDia.at(-1).close;
    return delDia.map((punto) => ({ ...punto, low: punto.low - menos, close: punto.close - menos }));
  });
}

/**
 * Movimientos a medio anotar que cambiarían el efectivo: sin monto (el saldo
 * no los incluye) o sin fecha (no se sabe si ya pasaron).
 */
function movimientosIncompletos(state, hasta) {
  const cuentas = new Map((state.accounts?.rows || []).map((row) => [row.id, row.kind]));
  let sinMonto = 0;
  let sinFecha = 0;
  for (const month of state.ledger || []) for (const txn of month.transactions || []) {
    const kind = cuentas.get(txn.accountId);
    if (kind && !["efectivo", "banco"].includes(kind)) continue;
    const conFecha = fechaValida(txn.date);
    if (known(txn.amount)) {
      if (!conFecha && kind) sinFecha += 1;
    } else if ((!conFecha || txn.date <= hasta) && (txn.name?.trim?.() || conFecha || kind)) sinMonto += 1;
  }
  return { sinMonto, sinFecha };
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
  return puntoMasBajo(puntos, desde, hasta).saldo;
}

/** Lo mismo, con el día en que pasa (el primero, si se repite). */
function puntoMasBajo(puntos, desde, hasta) {
  let cierre = puntos[0].close;
  let fechaCierre = puntos[0].date;
  let low = null;
  let fecha = null;
  for (const punto of puntos) {
    if (punto.date > hasta) break;
    if (punto.date <= desde) { cierre = punto.close; fechaCierre = punto.date; }
    else if (low == null || punto.low < low) { low = punto.low; fecha = punto.date; }
  }
  return low == null || cierre <= low ? { saldo: cierre, fecha: fechaCierre } : { saldo: low, fecha };
}

/**
 * Cada salida del plan con su fecha y de dónde viene, hasta `hasta`. Son las
 * mismas filas que suman los compromisos: no hay otra cuenta.
 */
function salidasHasta(plan, hasta) {
  return plan.timeline.filter((row) => row.date <= hasta).flatMap((row) => row.items.map((item) => ({
    fecha: row.date, nombre: item.name, monto: item.amount, ref: item.ref || null,
  })));
}

const fechaBaja = (punto, floor) => ({ fecha: punto.fecha, saldo: dollars(punto.saldo), protegido: dollars(floor) });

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
    provisional: true, motivos: [], hoy: { monto: null }, semana: { monto: null }, mes: { monto: null }, previstos: null,
  };
  // Sin saldo o sin tus gastos por registrar no hay cifra segura para ningún periodo.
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
  const cuentas = liquidAccounts(state).map((row) => ({
    id: row.id, nombre: row.name || null, tipo: row.kind,
    monto: dollars(cents((Object.hasOwn(row, "balanceToday") ? row.balanceToday : row.balance) || 0)),
  }));
  const tusGastos = { essentials: dollars(cents(input.essentials)), extra: dollars(cents(input.extra || 0)) };
  const puntos = curva(plan, cash - gastos, semanal, state.today);
  const treinta = isoDate(offset(today, HORIZONTE - 1));
  const horizonte = treinta > finMes ? treinta : finMes;

  // Semana: lo más bajo que llega el saldo desde hoy, sin contar el cheque antes de que llegue.
  const margenCobro = cash - gastos - compromisos - floor;
  const netoSemana = completo ? minimoDesde(puntos, state.today, horizonte) - floor : margenCobro;
  const semanaNeta = Math.min(margenCobro, netoSemana);
  // Lo mismo si los previstos fueran aparte: cada uno baja la curva desde su fecha.
  const { caja: pendientes, tarjeta: comprasTarjeta } = previstosPendientes(state);
  const tarjetaEnPlazo = comprasTarjeta.filter(row => !row.date || row.date <= horizonte);
  const conFecha = pendientes.filter((row) => row.date && row.date <= horizonte);
  const curvaSi = curvaConPrevistos(puntos, conFecha, state.today);
  const antesCobro = conFecha.filter((row) => row.date <= input.payday);
  const semanaSi = Math.min(margenCobro - suma(antesCobro),
    completo ? minimoDesde(curvaSi, state.today, horizonte) - floor : Infinity);
  const previstosDe = (rows, si) => (rows.length ? { ...resumen(rows), siSonAdicionales: dollars(si) } : null);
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
    previstos: previstosDe(antesCobro, semanaSi),
    desglose: {
      saldo: dollars(cash), compromisos: dollars(compromisos), gastos: dollars(gastos), protegido: dollars(floor),
      margenCobro: dollars(margenCobro), despues: dollars(margenCobro - semanaNeta), neto: dollars(semanaNeta),
    },
    // De dónde sale cada renglón del desglose, para la hoja de «¿de dónde sale?».
    fuentes: {
      cuentas, salidas: salidasHasta(plan, input.payday), gastos: tusGastos,
      bajo: completo && margenCobro > semanaNeta ? fechaBaja(puntoMasBajo(puntos, state.today, horizonte), floor) : null,
    },
  };

  // Hoy: la parte del día. Lo que ya gastaste hoy vuelve antes de dividir, o
  // cada gasto encogería también el día siguiente (igual que presupuestoRitmo).
  const deHoy = gastosDeHoy(state);
  const usado = deHoy.reduce((sum, row) => sum + (row.monto ?? 0), 0);
  const parte = Math.floor((semanaNeta + usado) / dias);
  const hoyNeto = Math.min(parte - usado, Math.max(0, semanaNeta));
  const hoy = {
    monto: dollars(Math.max(0, hoyNeto)),
    parte: dollars(Math.max(0, parte)),
    gastado: dollars(usado),
    pasado: dollars(parte >= 0 && usado > 0 ? Math.max(0, usado - parte) : 0),
    desglose: { semana: dollars(semanaNeta), gastado: dollars(usado), dias, parte: dollars(parte), neto: dollars(hoyNeto) },
    fuentes: { gastos: deHoy.map((row) => ({ ...row, monto: row.monto == null ? null : dollars(row.monto) })) },
  };

  // Mes: lo mismo, pero se puede esperar a los cheques que llegan antes de fin de mes.
  let mes = { monto: null, hasta: finMes };
  let mesSi = null;
  if (completo) {
    const dentro = puntos.filter((punto) => punto.date <= finMes);
    const cobros = dentro.filter((punto) => punto.payday);
    const porCobrar = cobros.reduce((sum, punto) => sum + punto.deposit, 0);
    const salidas = dentro.reduce((sum, punto) => sum + punto.cost, 0);
    const margenMes = dentro.at(-1).close - floor;
    const mesNeto = minimoDesde(puntos, finMes, horizonte) - floor;
    mesSi = minimoDesde(curvaSi, finMes, horizonte) - floor;
    mes = {
      hasta: finMes,
      monto: dollars(Math.max(0, mesNeto)),
      falta: dollars(Math.max(0, -mesNeto)),
      porCobrar: dollars(porCobrar),
      cobros: cobros.length,
      previstos: previstosDe(conFecha.filter((row) => row.date <= finMes), mesSi),
      desglose: {
        saldo: dollars(cash), porCobrar: dollars(porCobrar), compromisos: dollars(salidas),
        gastos: dollars(gastos + semanal * cobros.length), protegido: dollars(floor),
        margenMes: dollars(margenMes), despues: dollars(margenMes - mesNeto), neto: dollars(mesNeto),
      },
      fuentes: {
        cuentas, salidas: salidasHasta(plan, finMes), gastos: { ...tusGastos, semanal: dollars(semanal), cobros: cobros.length },
        cobros: cobros.map((punto) => ({ fecha: punto.date, monto: dollars(punto.deposit) })),
        bajo: margenMes > mesNeto ? fechaBaja(puntoMasBajo(puntos, finMes, horizonte), floor) : null,
      },
    };
  }

  // Cada previsto en un solo plazo. Todos los que tienen fecha pesan en la
  // semana y en el mes: la semana también guarda para lo que vence después.
  const corte = input.payday > finMes ? input.payday : finMes;
  const previstos = conFecha.length || pendientes.some((row) => !row.date) || tarjetaEnPlazo.length ? {
    cobro: resumen(antesCobro),
    mes: resumen(conFecha.filter((row) => row.date > input.payday && row.date <= finMes)),
    despues: resumen(conFecha.filter((row) => row.date > corte)),
    corte,
    sinFecha: resumen(pendientes.filter((row) => !row.date)),
    ...(tarjetaEnPlazo.length ? { tarjeta: resumen(tarjetaEnPlazo) } : {}),
    // Los que ninguna cuenta puede incluir, cada uno una sola vez.
    sinContar: { sinFecha: pendientes.filter((row) => !row.date).length, sinMonto: resumen(conFecha)?.sinMonto || 0 },
    si: suma(conFecha) > 0 ? { semana: dollars(semanaSi), mes: mesSi == null ? null : dollars(mesSi) } : null,
  } : null;

  // Motivos para no tomar la cifra como firme. Los previstos llevan su propio
  // texto con importes, así que el aviso genérico del motor no se repite.
  // El motor avisa de una deuda o un gasto fijo incompletos con su nombre a
  // secas; aquí se dice qué le falta, para que «Renta» no quede como un acertijo.
  const deudas = new Set((state.debts?.rows || []).map((row) => row.name).filter(Boolean));
  const fijos = new Set((state.budget?.fijo?.lines || []).map((row) => row.name).filter(Boolean));
  const claro = (text) => (deudas.has(text) ? `${text}: falta su saldo, su pago mínimo o su fecha; no se reserva`
    : fijos.has(text) ? `${text}: falta su monto o su fecha; no se reserva`
      : text === "Deuda sin nombre" || text === "Gasto sin nombre" ? `${text}: no se reserva`
        : text);
  const motivos = (plan.warnings || []).filter((text) => !/^Hay previstos pendientes/.test(text)).map(claro);
  if(state.plans?.transfers?.unavailable||state.plans?.transfers?.pending?.some(t=>(t.uncertain||t.liquidBoundary)&&(!fechaValida(t.dueDate)||t.dueDate<=horizonte)))motivos.push("Transferencias previstas con efecto posible en saldo líquido: revisa las cuentas origen y destino");
  const sinCuenta = state.accounts?.withoutAccount || 0;
  if (sinCuenta) motivos.push(sinCuenta === 1 ? "1 movimiento sin cuenta: no cambia el saldo hasta que indiques cuál es" : `${sinCuenta} movimientos sin cuenta: no cambian el saldo hasta que indiques cuál es la de cada uno`);
  const { sinMonto, sinFecha } = movimientosIncompletos(state, horizonte);
  if (sinMonto) motivos.push(`${sinMonto === 1 ? "1 movimiento sin monto" : `${sinMonto} movimientos sin monto`}: el saldo no lo${sinMonto === 1 ? "" : "s"} incluye`);
  if (sinFecha) motivos.push(`${sinFecha === 1 ? "1 movimiento sin fecha" : `${sinFecha} movimientos sin fecha`}: no se sabe si ya salió del saldo de hoy`);
  if (!completo) motivos.push(`Falta ${faltan.map((row) => row.label).join(" y ")}: la cifra no revisa lo que vence después del cobro`);
  return { ...base, provisional: motivos.length > 0 || Boolean(previstos), motivos, previstos, hoy, semana, mes };
}
