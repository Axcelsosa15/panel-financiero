/**
 * Escenarios lado a lado en el Simulador: deuda y efectivo juntos.
 *
 * Cada escenario es una estrategia y un pago extra al mes. De la deuda dice lo
 * mismo que el Simulador (el mismo `simulate` del servidor, con el mismo
 * inicio); del efectivo, corre la misma proyección de Cheque (`planPaycheck`)
 * con ese extra saliendo de tu cuenta el día 1 de cada mes, y dice el primer
 * día en que tu saldo bajaría de lo protegido. No hay fórmula nueva: solo se
 * le pasa a cada motor lo que el escenario cambia.
 *
 * Los escenarios se guardan en este aparato (localStorage), nunca en tus datos
 * ni en Supabase: probar uno no cambia tu plan real. Aplicarlo sigue siendo el
 * botón de siempre del Simulador.
 */
import { asDate, isoDate, simulate } from "../server/finance.js";
import { planPaycheck } from "./paycheck.js";

export const ESCENARIOS_KEY = "panel-financiero-simulador-escenarios-v1";
export const MAX_ESCENARIOS = 3;
/** Meses de pago extra que se miran en el efectivo: lo mismo que proyecta Cheque (365 días). */
const MESES_EFECTIVO = 12;
const ESTRATEGIAS = ["Avalancha", "Bola de nieve"];

const cents = (n) => Math.round(Number(n) * 100);
const blank = (value) => String(value ?? "").trim() === "";
const known = (value) => !blank(value) && Number.isFinite(Number(value));

function inicio(state) {
  const today = asDate(state.today) || new Date();
  return new Date(today.getFullYear(), today.getMonth() + 1, 1);
}

/** Un escenario con forma segura: nombre corto, estrategia válida y extra ≥ 0 con hasta dos decimales. */
export function limpiarEscenario(raw, index = 0) {
  const nombre = typeof raw?.nombre === "string" && raw.nombre.trim() ? raw.nombre.trim().slice(0, 40) : `Escenario ${index + 1}`;
  const estrategia = ESTRATEGIAS.includes(raw?.estrategia) ? raw.estrategia : "Avalancha";
  // Lo mismo que acepta el campo del Simulador: «$1,250», «75,5» o un número; nada negativo ni absurdo.
  const texto = typeof raw?.extra === "number" ? String(raw.extra) : String(raw?.extra ?? "").replace(/[$\s]/g, "").replace(/,(?=\d{3}(\D|$))/g, "").replace(",", ".");
  const n = Number(texto);
  const extra = texto !== "" && Number.isFinite(n) && n >= 0 && n <= 1e6 ? Math.round(n * 100) / 100 : 0;
  return { nombre, estrategia, extra };
}

/** Los escenarios guardados, o null si no hay (o no se pueden leer). Nunca lanza. */
export function leerEscenarios(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(ESCENARIOS_KEY);
    if (!raw) return null;
    const lista = JSON.parse(raw);
    if (!Array.isArray(lista) || !lista.length) return null;
    return lista.slice(0, MAX_ESCENARIOS).map(limpiarEscenario);
  } catch {
    return null;
  }
}

/** Guarda en este aparato. Devuelve false si no se pudo (modo privado, sin espacio). */
export function guardarEscenarios(lista, storage = globalThis.localStorage) {
  try {
    storage?.setItem(ESCENARIOS_KEY, JSON.stringify(lista.slice(0, MAX_ESCENARIOS).map(limpiarEscenario)));
    return true;
  } catch {
    return false;
  }
}

/** Para empezar: tu plan de hoy y el mismo con $100 más al mes. */
export function escenariosIniciales(state) {
  const estrategia = ESTRATEGIAS.includes(state?.settings?.strategy) ? state.settings.strategy : "Avalancha";
  const extra = known(state?.settings?.extraPayment) ? Math.max(0, Number(state.settings.extraPayment)) : 0;
  return [
    { nombre: "Tu plan de hoy", estrategia, extra },
    { nombre: "Con $100 más", estrategia, extra: Math.round((extra + 100) * 100) / 100 },
  ];
}

/**
 * Las salidas de efectivo del pago extra: el día 1 de cada mes desde el mes
 * que viene, mientras quede deuda. El último mes puede pagar menos; aquí se
 * reserva entero, que es lo prudente.
 */
export function salidasDelExtra(state, extra, meses) {
  const c = cents(extra);
  if (!(c > 0)) return [];
  const base = inicio(state);
  const tope = meses == null ? MESES_EFECTIVO : Math.min(MESES_EFECTIVO, Math.max(0, meses));
  return Array.from({ length: tope }, (_, i) => ({
    date: isoDate(new Date(base.getFullYear(), base.getMonth() + i, 1)),
    name: "Pago extra a deudas (escenario)",
    amount: (c / 100).toFixed(2),
  }));
}

/**
 * Lo que el efectivo dice de un escenario, con la proyección de Cheque.
 * `chequeInput` es lo de Cheque: paycheckDefaults(state) con savedScenario(state) encima.
 */
function efectivo(state, chequeInput, salidas) {
  const faltan = [];
  if (!known(chequeInput?.cash)) faltan.push("tu saldo de banco y efectivo");
  if (!known(chequeInput?.net)) faltan.push("tu cheque neto");
  if (!known(chequeInput?.weekly)) faltan.push("tus gastos por semana");
  if (!known(chequeInput?.essentials)) faltan.push("tus gastos hasta cobrar");
  if (faltan.length) return { faltan };
  const plan = planPaycheck(state, { ...chequeInput, extraOutflows: salidas });
  if (plan.error) return { faltan: [], error: plan.error };
  const anio = plan.horizons.at(-1);
  const noventa = plan.horizons.find((row) => row.days === 90);
  return {
    faltan: [],
    falta: anio?.gap || null,
    bajo90: noventa ? noventa.low : null,
    protegido: Number(chequeInput.floor || 0),
    pagado: salidas.reduce((sum, row) => sum + cents(row.amount), 0) / 100,
    meses: salidas.length,
  };
}

/**
 * Deuda y efectivo de un escenario, comparados con tu plan real.
 * @returns {{ escenario, deuda, efectivo }} o null sin deudas que simular.
 */
export function evaluarEscenario(state, chequeInput, raw, index = 0) {
  const escenario = limpiarEscenario(raw, index);
  const debts = state?.debts?.rows || [];
  if (!debts.some((debt) => Number(debt.currentBalance) > 0)) return null;
  const start = inicio(state);
  const run = simulate({ debts, strategy: escenario.estrategia, extra: escenario.extra, start });
  const real = state.simulator || simulate({ debts, strategy: state.settings?.strategy, extra: Number(state.settings?.extraPayment) || 0, start });
  const deuda = {
    meses: run.months,
    libre: run.freeLabel,
    interes: run.months == null ? null : run.interest,
    mesesAntes: run.months != null && real.months != null ? real.months - run.months : null,
    interesAhorrado: run.months != null && real.months != null ? real.interest - run.interest : null,
    alMes: run.budget,
  };
  return { escenario, deuda, efectivo: efectivo(state, chequeInput, salidasDelExtra(state, escenario.extra, run.months)) };
}
