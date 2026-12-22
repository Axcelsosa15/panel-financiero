/**
 * Deudas › encabezado: las 3 cifras de arriba de Pasivos.
 *
 *  - Total que debes: suma de saldos mayores que 0.
 *  - Mínimo del mes: suma de los mínimos de esas mismas deudas (una deuda
 *    saldada no pide mínimo).
 *  - Libre en: fecha en que quedas sin deudas con la estrategia elegida en
 *    el Simulador (Avalancha o Bola de nieve) y el mismo pago extra mensual.
 *
 * Debajo, las tres estrategias (Avalancha, Bola de nieve, Híbrida) con el
 * mismo pago extra, para que la fecha de arriba y la de abajo cuadren.
 * Se usa el mismo simulate() de finance.js que el Simulador: la fecha de la
 * estrategia elegida es la misma que muestra el Simulador.
 *
 * Una deuda sin APR o sin mínimo se calcula como el Simulador (cuenta 0) y
 * se nombra en «faltan» para que la completes.
 *
 * Solo lee. Nunca lanza: con basura da cifras en 0 y la fecha en null.
 */
import { asDate, simulate } from "../../server/finance.js";
import {simulationDataQuality} from "../simuladorScenarios.js";

export const ESTRATEGIAS = ["Avalancha", "Bola de nieve", "Híbrida"];

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

const cents = (value) => Math.round(num(value) * 100);

/** La que guarda Ajustes/Simulador; cualquier otra cosa es Avalancha, igual que finance.js. */
export function estrategiaElegida(settings) {
  return settings?.strategy === "Bola de nieve" ? "Bola de nieve" : "Avalancha";
}

function inicio(today) {
  const date = asDate(today);
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  return new Date(date.getFullYear(), date.getMonth() + 1, 1);
}

export function encabezadoDeudas(state) {
  const rows = Array.isArray(state?.debts?.rows) ? state.debts.rows : [];
  const activas = rows.filter((d) => d && d.name && num(d.currentBalance) > 0);
  const estrategia = estrategiaElegida(state?.settings);
  const extra = Math.max(0, num(state?.settings?.extraPayment));
  const total = activas.reduce((s, d) => s + cents(d.currentBalance), 0) / 100;
  const minimo = activas.reduce((s, d) => s + Math.max(0, cents(d.minPayment)), 0) / 100;
  const dataQuality=simulationDataQuality(state);
  const base = { saldosDesconocidos:dataQuality.unknownBalance, provisional:dataQuality.provisional, vacio: !activas.length, total, minimo, estrategia, extra, count: activas.length, libre: null, meses: null, faltan: [], opciones: [] };
  if (!activas.length) return base;

  const faltan = activas
    .filter((d) => d.apr == null || d.apr === "" || !Number.isFinite(Number(d.apr)) || Number(d.apr) < 0 || !(num(d.minPayment) > 0))
    .map((d) => String(d.name));
  // Igual que el Simulador: un APR o mínimo sin anotar cuenta como 0, y se avisa.
  base.faltan = faltan;

  try {
    const start = inicio(state?.today);
    if (!start) return base;
    const opciones = ESTRATEGIAS.map((strategy) => {
      const sim = simulate({ debts: activas, strategy, extra, start });
      return {
        strategy,
        elegida: strategy === estrategia,
        meses: sim.months ?? null,
        libre: sim.months ? sim.freeLabel : null,
        interes: sim.months!=null && Number.isFinite(sim.interest) ? Math.round(sim.interest * 100) / 100 : null,
      };
    });
    const elegida = opciones.find((o) => o.elegida);
    return { ...base, opciones, libre: elegida?.libre ?? null, meses: elegida?.meses ?? null };
  } catch {
    return base;
  }
}
