/**
 * Snapshot de ritmo (contrato v1): el objeto pequeño que consumen el widget
 * de Scriptable, la notificación inteligente y, más adelante, el widget y
 * la Live Activity nativos. Nadie recalcula dinero fuera del panel: el panel
 * es la única fuente de verdad.
 *
 * Replica EXACTAMENTE la fórmula en producción de Hoy
 * (src/simple/hoyResumen.js → presupuestoRitmo, sobre simpleSummary):
 *   queda hoy = restante del mes ÷ días que quedan contando hoy
 *   semana    = ritmo × 7, sin pasar del restante
 *   si el mes se pasó: ritmo $0 y exceso aparte, sin negativos confusos.
 * Sin límites mensuales: estado "sin-presupuesto" y cifras en null; no se
 * inventan números, igual que hace Hoy.
 *
 * Decisión conocida: `hoy.gastado` incluye fijos, deuda y ahorro, porque es
 * el criterio actual del panel (resumenMovimientosHoy: todo lo que no es
 * ingreso ni transferencia). El día que se paga la renta el % del día
 * saltará. Si algún día se quiere un ritmo solo de gasto variable, se
 * cambia este productor, no el contrato.
 *
 * Funciones puras, probadas en server/verify-ritmo-snapshot.js.
 */
import { resumenMovimientosHoy } from "./simple/hoyResumen.js";
import { todayTxns } from "./simple/simpleModel.js";

const SPENDING = ["fijo", "variable", "ahorro", "deuda"];

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function cents(value) {
  return Math.round(num(value) * 100) / 100;
}

/**
 * El snapshot desde las cifras que Hoy ya calculó.
 * @param {object} input
 * @param {number} input.budgetTotal    Suma de límites mensuales.
 * @param {number} input.gastadoMes     Fijo+variable+ahorro+deuda del mes en curso.
 * @param {number} input.gastadoHoy     Salidas de hoy (sin ingreso ni transferencias).
 * @param {number} input.diasRestantes  Días del mes contando hoy (>= 1).
 * @param {string} input.fecha          "YYYY-MM-DD" local.
 * @param {string} input.actualizadoEn  ISO 8601.
 */
export function ritmoSnapshot(input) {
  const budget = cents(input?.budgetTotal);
  const gastadoMes = cents(input?.gastadoMes);
  const gastadoHoy = cents(input?.gastadoHoy);
  const dias = Math.floor(num(input?.diasRestantes));
  const restante = cents(budget - gastadoMes);

  const base = {
    version: 1,
    fecha: String(input?.fecha || ""),
    actualizadoEn: String(input?.actualizadoEn || ""),
    moneda: "USD",
  };

  if (budget <= 0 || dias < 1) {
    return {
      ...base,
      mes: { presupuesto: budget, gastado: gastadoMes, restante, diasRestantes: dias >= 1 ? dias : null },
      hoy: { presupuesto: null, gastado: gastadoHoy, queda: null, pctUsado: null },
      semana: { presupuesto: null, queda: null },
      manana: { presupuesto: null },
      estado: "sin-presupuesto",
      excesoMes: restante < 0 ? cents(-restante) : 0,
    };
  }

  const excesoMes = restante < 0 ? cents(-restante) : 0;
  const quedaHoy = restante <= 0 ? 0 : cents(restante / dias);
  const semana = restante <= 0 ? 0 : cents(Math.min(restante, (restante / dias) * 7));
  const presupuestoHoy = cents(gastadoHoy + quedaHoy);
  const pctUsado = presupuestoHoy > 0 ? Math.round((gastadoHoy / presupuestoHoy) * 100) : null;
  const manana = dias > 1 ? cents(Math.max(0, restante) / (dias - 1)) : null;

  const estado =
    restante < 0 || (pctUsado != null && pctUsado > 100)
      ? "pasado"
      : pctUsado != null && pctUsado >= 90
        ? "apretado"
        : "vas-bien";

  return {
    ...base,
    mes: { presupuesto: budget, gastado: gastadoMes, restante, diasRestantes: dias },
    hoy: { presupuesto: presupuestoHoy, gastado: gastadoHoy, queda: quedaHoy, pctUsado },
    semana: { presupuesto: semana, queda: semana },
    manana: { presupuesto: manana },
    estado,
    excesoMes,
  };
}

/**
 * El snapshot desde el estado completo del panel. Usa el mes EN CURSO (el de
 * hoy), no el mes activo que la persona esté mirando: el widget habla de hoy
 * aunque en el panel estés revisando otro mes. Si el mes en curso no está en
 * el plan, gastado del mes es 0 y el ritmo sale del presupuesto entero; Hoy
 * ofrece crear el mes y en cuanto exista, el snapshot se corrige solo.
 */
export function ritmoSnapshotDeEstado(state, ahora = new Date()) {
  const fecha = String(state?.today || "");
  const [year, month, day] = fecha.slice(0, 10).split("-").map(Number);
  const diasRestantes =
    year && month && day ? new Date(year, month, 0).getDate() - day + 1 : 0;
  const ledger = (state?.ledger || []).find(
    (row) => row.month?.kind === "plan" && row.month?.year === year && row.month?.month === month,
  );
  const gastadoMes = ledger ? SPENDING.reduce((total, key) => total + num(ledger[key]), 0) : 0;
  const gastadoHoy = resumenMovimientosHoy(todayTxns(state)).salio;
  return ritmoSnapshot({
    budgetTotal: state?.budgetTotal,
    gastadoMes,
    gastadoHoy,
    diasRestantes,
    fecha,
    actualizadoEn: ahora.toISOString(),
  });
}

/**
 * ¿Cambió algo material entre dos snapshots? `actualizadoEn` no cuenta: sin
 * cambio material no se sube nada ni se evalúan notificaciones.
 */
export function snapshotCambioMaterial(antes, ahora) {
  if (!antes || !ahora) return true;
  const sinHora = (s) => JSON.stringify({ ...s, actualizadoEn: "" });
  return sinHora(antes) !== sinHora(ahora);
}
