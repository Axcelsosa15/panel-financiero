/**
 * Escenarios del Simulador: tu plan de hoy contra lo que quieras probar.
 *
 * Un escenario es una lista de cambios: pagar más a deudas, comprar algo, dejar
 * de cobrar unas semanas, un gasto que cambia o dinero que entra. No hay fórmula
 * nueva: la deuda sale del mismo `simulate` del Simulador y el efectivo de la
 * misma proyección de Cheque (`planPaycheck`), con los cambios como salidas,
 * entradas o semanas sin cobro. Aquí solo se traduce el cambio y se lee el resultado.
 *
 * Se guardan en este aparato (localStorage), nunca en tus datos ni en Supabase.
 */
import { asDate, isoDate, simulate } from "../server/finance.js";
import { planPaycheck } from "./paycheck.js";
import { parseExtra, simulationDataQuality } from "./simuladorScenarios.js";
import { centsOf, cerrar, conDiferencia, fila, parte, saldo, salidas } from "./trazabilidad.js";

export const ESCENARIOS_KEY = "panel-financiero-simulador-escenarios-v2";
/** La primera versión: nombre, estrategia y extra. Se lee una vez para no perderla. */
const KEY_ANTERIOR = "panel-financiero-simulador-escenarios-v1";
/** Además de tu plan, que siempre está. */
export const MAX_ESCENARIOS = 2;
export const MAX_CAMBIOS = 6;
/** Lo mismo que proyecta Cheque: de hoy a 364 días. */
const ULTIMO_DIA = 364;
const MAX_MONTO = 1e6;
export const MAX_SEMANAS = 52;
const ESTRATEGIAS = ["Avalancha", "Bola de nieve"];
export const TIPOS = ["deuda", "compra", "sinCobro", "gasto", "entra"];

const cents = (n) => Math.round(Number(n) * 100);
const texto = (c) => (c / 100).toFixed(2);
const known = (value) => String(value ?? "").trim() !== "" && Number.isFinite(Number(value));
const hoyDe = (state) => asDate(state.today) || new Date();
export function masDias(iso, dias) {
  const d = asDate(iso);
  return isoDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + dias));
}
const esFecha = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && asDate(value) != null && isoDate(asDate(value)) === value;
/** Lo que se puede elegir en un cambio con fecha. */
export const limitesFecha = (state) => ({ min: state.today, max: masDias(state.today, ULTIMO_DIA) });

export const estrategiaDelPlan = (state) => (ESTRATEGIAS.includes(state?.settings?.strategy) ? state.settings.strategy : "Avalancha");
export const extraDelPlan = (state) => (known(state?.settings?.extraPayment) ? Math.max(0, Number(state.settings.extraPayment)) : 0);

/** Un cambio nuevo, con valores para ver una respuesta desde el primer toque. */
export function cambioNuevo(state, tipo) {
  const fecha = masDias(state.today, 14);
  if (tipo === "deuda") return { tipo, monto: String(extraDelPlan(state) + 100), estrategia: estrategiaDelPlan(state) };
  if (tipo === "sinCobro") return { tipo, semanas: 2, fecha };
  if (tipo === "gasto") return { tipo, monto: "100", sentido: "sube", fecha };
  return { tipo, monto: "500", fecha };
}

/** Un cambio guardado con forma segura, o null. El monto se queda como lo escribiste. */
function limpiarCambio(raw) {
  if (!raw || !TIPOS.includes(raw.tipo)) return null;
  const monto = String(raw.monto ?? "").slice(0, 20);
  const fecha = esFecha(raw.fecha) ? raw.fecha : "";
  if (raw.tipo === "deuda") return { tipo: "deuda", monto, estrategia: ESTRATEGIAS.includes(raw.estrategia) ? raw.estrategia : "Avalancha" };
  if (raw.tipo === "sinCobro") return { tipo: "sinCobro", semanas: Math.min(MAX_SEMANAS, Math.max(1, Math.round(Number(raw.semanas)) || 1)), fecha };
  if (raw.tipo === "gasto") return { tipo: "gasto", monto, sentido: raw.sentido === "baja" ? "baja" : "sube", fecha };
  return { tipo: raw.tipo, monto, fecha };
}
export function limpiarEscenario(raw) {
  const cambios = (Array.isArray(raw?.cambios) ? raw.cambios : []).map(limpiarCambio).filter(Boolean);
  // Un solo pago extra por escenario: dos serían dos totales distintos.
  const deuda = cambios.findIndex((cambio) => cambio.tipo === "deuda");
  return { cambios: cambios.filter((cambio, i) => cambio.tipo !== "deuda" || i === deuda).slice(0, MAX_CAMBIOS) };
}

/** Los guardados, o uno vacío para empezar. Nunca lanza. */
export function leerEscenarios(state, storage = globalThis.localStorage) {
  const leer = (key) => {
    try { const rows = JSON.parse(storage?.getItem(key) || "null"); return Array.isArray(rows) && rows.length ? rows : null; } catch { return null; }
  };
  const guardados = leer(ESCENARIOS_KEY);
  if (guardados) return guardados.slice(0, MAX_ESCENARIOS).map(limpiarEscenario);
  const antes = (leer(KEY_ANTERIOR) || [])
    .filter((row) => known(row?.extra) && !(Number(row.extra) === extraDelPlan(state) && row.estrategia === estrategiaDelPlan(state)))
    .slice(0, MAX_ESCENARIOS)
    .map((row) => limpiarEscenario({ cambios: [{ tipo: "deuda", monto: row.extra, estrategia: row.estrategia }] }));
  return antes.length ? antes : [{ cambios: [] }];
}
/** Guarda en este aparato. False si no se pudo (modo privado, sin espacio). */
export function guardarEscenarios(rows, storage = globalThis.localStorage) {
  try {
    if (!storage) return false;
    storage.setItem(ESCENARIOS_KEY, JSON.stringify(rows.slice(0, MAX_ESCENARIOS).map(limpiarEscenario)));
    return true;
  } catch {
    return false;
  }
}

/** Centavos de un monto escrito («$1,250», «75,5»); vacío es 0 y null es que no se entiende. */
export function montoDe(value) {
  const limpio = parseExtra(value);
  if (limpio === "") return 0;
  const c = limpio == null || Number(limpio) > MAX_MONTO ? null : centsOf(limpio);
  return c;
}
/** Qué le falta a un cambio para poder calcularse, en palabras; null si está bien. */
export function problemaDe(state, cambio) {
  if (cambio.tipo !== "sinCobro" && montoDe(cambio.monto) == null) return "Escribe un importe válido, con hasta 2 decimales y máximo $1,000,000.";
  if (cambio.tipo === "deuda") return null;
  const { min, max } = limitesFecha(state);
  if (!esFecha(cambio.fecha)) return "Elige una fecha.";
  if (cambio.fecha < min) return "Esa fecha ya pasó. Elige otra.";
  if (cambio.fecha > max) return "Elige una fecha dentro de los próximos 12 meses.";
  return null;
}

/** El mismo día de cada mes desde `fecha` hasta el fin de la proyección (el 31 pasa al último día). */
function cadaMes(state, fecha) {
  const d = asDate(fecha), { max } = limitesFecha(state), dias = [];
  for (let i = 0; i < 13; i += 1) {
    const ultimo = new Date(d.getFullYear(), d.getMonth() + i + 1, 0).getDate();
    const dia = isoDate(new Date(d.getFullYear(), d.getMonth() + i, Math.min(d.getDate(), ultimo)));
    if (dia > max) break;
    dias.push(dia);
  }
  return dias;
}

const inicioDeuda = (state) => { const d = hoyDe(state); return new Date(d.getFullYear(), d.getMonth() + 1, 1); };

/**
 * El pago extra como salida de efectivo: el día 1 de cada mes desde el que
 * viene, mientras quede deuda. El último mes se reserva entero, que es lo prudente.
 */
export function salidasDelExtra(state, extra, meses) {
  const c = cents(extra), base = inicioDeuda(state);
  if (!(c > 0)) return [];
  const tope = meses == null ? 12 : Math.min(12, Math.max(0, meses));
  return Array.from({ length: tope }, (_, i) => ({ date: isoDate(new Date(base.getFullYear(), base.getMonth() + i, 1)), name: "Pago extra a deudas", amount: texto(c) }));
}

function queFaltaEnCheque(cheque) {
  return [["cash", "tu saldo de banco y efectivo"], ["net", "tu cheque neto"], ["weekly", "tus gastos por semana"], ["essentials", "tus gastos hasta cobrar"]]
    .filter(([key]) => !known(cheque?.[key])).map(([, label]) => label);
}

/** El saldo más bajo de cada renglón de la proyección, antes y después de lo que entra ese día. */
function puntos(state, cheque, plan) {
  const semanal = cents(cheque.weekly);
  const inicio = cents(cheque.cash) - cents(cheque.essentials) - cents(cheque.extra || 0);
  return [{ date: state.today, antes: inicio, low: inicio, close: inicio }, ...plan.timeline.map((row) => {
    const close = cents(row.balance);
    const antes = close - cents(row.deposit) - cents(row.entrada || 0) + (row.payday ? semanal : 0);
    return { date: row.date, row, antes, low: Math.min(antes, close), close };
  })];
}

/** La línea del gráfico: el punto más bajo de cada semana del año, en dólares. */
function linea(state, curva) {
  let cierre = curva[0].close, i = 0;
  return Array.from({ length: 53 }, (_, semana) => {
    const hasta = masDias(state.today, Math.min(ULTIMO_DIA, semana * 7));
    let low = null;
    for (; i < curva.length && curva[i].date <= hasta; i += 1) { low = low == null ? curva[i].low : Math.min(low, curva[i].low); cierre = curva[i].close; }
    return { date: hasta, monto: (low ?? cierre) / 100 };
  });
}

function calcular(state, cheque, cambios) {
  const pago = cambios.find((cambio) => cambio.tipo === "deuda");
  const extra = pago ? montoDe(pago.monto) / 100 : extraDelPlan(state);
  const estrategia = pago ? pago.estrategia : estrategiaDelPlan(state);
  const debts = state?.debts?.rows || [];
  const run = debts.some((debt) => Number(debt.currentBalance) > 0) ? simulate({ debts, strategy: estrategia, extra, start: inicioDeuda(state) }) : null;
  const deuda = run && { meses: run.months, libre: run.freeLabel, interes: run.months == null ? null : run.interest, centPrecisionLimited: run.centPrecisionLimited, calidad: simulationDataQuality(state), extra, estrategia };

  const salen = run ? salidasDelExtra(state, extra, run.months) : [], entran = [], sinCobro = [];
  for (const cambio of cambios) {
    const amount = cambio.tipo === "sinCobro" ? null : texto(montoDe(cambio.monto));
    if (cambio.tipo === "compra") salen.push({ date: cambio.fecha, name: "Compra que pruebas", amount });
    else if (cambio.tipo === "entra") entran.push({ date: cambio.fecha, amount });
    else if (cambio.tipo === "gasto") {
      for (const date of cadaMes(state, cambio.fecha)) (cambio.sentido === "baja" ? entran : salen).push({ date, name: "Gasto que sube", amount });
    } else if (cambio.tipo === "sinCobro") sinCobro.push({ desde: cambio.fecha, hasta: masDias(cambio.fecha, cambio.semanas * 7 - 1) });
  }
  const faltan = queFaltaEnCheque(cheque);
  if (faltan.length) return { deuda, faltan };
  const plan = planPaycheck(state, { ...cheque, extraOutflows: salen, extraInflows: entran, sinCobro });
  if (plan.error) return { deuda, faltan, error: plan.error, warnings: plan.warnings };
  const curva = puntos(state, cheque, plan);
  const anio = plan.horizons.at(-1);
  const bajo = curva.reduce((menor, punto) => (punto.low < menor.low ? punto : menor));
  const piso = cents(cheque.floor || 0);
  return {
    deuda, faltan, curva, piso, warnings: plan.warnings,
    falta: anio.gap || null,
    bajo: anio.low, fechaBajo: bajo.date,
    cuanto: Math.max(0, piso - cents(anio.low)) / 100,
  };
}

/**
 * `cheque` es lo de Cheque: paycheckDefaults(state) con savedScenario(state) encima.
 * Sin `cambios` es tu plan de hoy. Devuelve `problema` si un cambio no se puede
 * calcular; si no, deuda, faltan, error, falta, bajo, fechaBajo, cuanto y linea.
 * `falta` es el primer día del año bajo tu saldo protegido.
 */
export function evaluar(state, cheque, cambios = []) {
  if (cambios.some((cambio) => problemaDe(state, cambio))) return { problema: true };
  const r = calcular(state, cheque, cambios);
  return r.curva ? { ...r, linea: linea(state, r.curva) } : r;
}

/** El valor más grande entre 0 y `max` que cumple; −1 si ninguno. `cumple` va de sí a no. */
function mayor(max, cumple) {
  let si = -1, no = max + 1;
  while (no - si > 1) { const n = Math.floor((si + no) / 2); if (cumple(n)) si = n; else no = n; }
  return si;
}

/**
 * Si un escenario te deja corto y tu plan no, qué cambiaría la respuesta: mover
 * la compra, o el monto (o las semanas) que sí aguanta. Cada salida se prueba
 * con la proyección completa y cambia una sola cosa.
 * Devuelve una lista de salidas: index, cambio y clase («fecha», «monto» o «semanas»).
 */
export function salidasPosibles(state, cheque, cambios) {
  const aguanta = (rows) => { const r = calcular(state, cheque, rows); return !r.faltan.length && !r.error && !r.falta; };
  if (cambios.some((cambio) => problemaDe(state, cambio)) || !aguanta([]) || aguanta(cambios)) return [];
  const lista = [];
  cambios.forEach((cambio, index) => {
    const con = (parcial) => cambios.map((row, i) => (i === index ? { ...row, ...parcial } : row));
    const agregar = (clase, parcial) => lista.push({ index, clase, cambio: { ...cambio, ...parcial } });
    if (cambio.tipo === "compra") {
      const { max } = limitesFecha(state);
      const dias = Math.round((asDate(max).getTime() - asDate(cambio.fecha).getTime()) / 86400000);
      // Cuantos menos días falten para el tope, más tarde es: se busca el más temprano que aguanta.
      const atras = mayor(dias, (n) => aguanta(con({ fecha: masDias(max, -n) })));
      if (atras >= 0 && atras < dias) agregar("fecha", { fecha: masDias(max, -atras) });
    }
    if (cambio.tipo === "sinCobro") {
      const semanas = mayor(cambio.semanas - 1, (n) => aguanta(n ? con({ semanas: n }) : cambios.filter((_, i) => i !== index)));
      if (semanas > 0) agregar("semanas", { semanas });
    } else if (cambio.tipo !== "entra" && !(cambio.tipo === "gasto" && cambio.sentido === "baja")) {
      const monto = mayor(montoDe(cambio.monto), (n) => aguanta(con({ monto: texto(n) })));
      if (monto > 0) agregar("monto", { monto: texto(monto) });
    }
  });
  return lista;
}

/** «¿De dónde sale?» del día en que te falta: lo que entra y lo que sale hasta ese día. */
export function trazaFalta(state, cheque, r) {
  if (!r?.falta || !r.curva) return null;
  // El último punto de ese día ya tiene descontado lo que vence en él.
  const punto = r.curva.filter((row) => row.date <= r.falta).at(-1);
  // Ese día se paga antes de cobrar: si ya faltaba ahí, lo que entra ese día no cuenta.
  const cobrado = punto.antes >= r.piso;
  const total = (cobrado ? punto.close : punto.antes) / 100;
  const filas = r.curva.filter((row) => row.row && row.date <= r.falta).map((row) => row.row);
  const entraron = filas.filter((row) => cobrado || row.date < r.falta);
  const pagos = filas.flatMap((row) => row.items.map((item) => ({ fecha: row.date, nombre: item.name, monto: item.amount, ref: item.ref })));
  const sumar = (rows, pick) => rows.reduce((sum, row) => sum + cents(pick(row)), 0) / 100;
  const cuentas = (state.accounts?.rows || []).filter((row) => ["banco", "efectivo"].includes(row.kind))
    .map((row) => ({ id: row.id, nombre: row.name, tipo: row.kind, monto: row.balanceToday ?? row.balance ?? 0 }));
  const cobros = entraron.filter((row) => row.deposit);
  const entradas = entraron.filter((row) => row.entrada);
  const semanas = entraron.filter((row) => row.payday).length;
  const deprueba = pagos.filter((row) => row.ref?.tipo === "escenario");
  const tuyos = pagos.filter((row) => row.ref?.tipo !== "escenario");
  const pruebas = (clave, label, rows, signo) => (rows.length ? conDiferencia(fila(clave, label, sumar(rows, (row) => row.monto), signo, "calculado",
    rows.map((row) => parte(row.nombre, row.monto, signo, { fecha: row.fecha })), { origenLabel: "De este escenario" }), "Sin desglosar") : null);
  const gastos = cents(cheque.essentials) + cents(cheque.extra || 0);
  return cerrar("falta", "Tu saldo", r.falta, total, [
    saldo({ saldo: cheque.cash }, { cuentas }),
    cobros.length ? fila("cobros", "Cheques", sumar(cobros, (row) => row.deposit), 1, "cheque", cobros.map((row) => parte("Cobro", row.deposit, 1, { fecha: row.date, href: "#/cheque" }))) : null,
    pruebas("entradas", "Dinero que entra", entradas.map((row) => ({ nombre: "Entrada que pruebas", monto: row.entrada, fecha: row.date })), 1),
    pruebas("prueba", "Lo que pruebas", deprueba, -1),
    tuyos.length ? salidas(sumar(tuyos, (row) => row.monto), { salidas: tuyos }) : null,
    gastos ? fila("gastos", "Gastos hasta cobrar", gastos / 100, -1, "escrito") : null,
    semanas && cents(cheque.weekly) ? fila("semanal", `Gasto por semana × ${semanas}`, (cents(cheque.weekly) * semanas) / 100, -1, "escrito") : null,
  ].filter(Boolean), centsOf(total));
}
