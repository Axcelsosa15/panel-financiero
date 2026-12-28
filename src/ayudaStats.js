import { mesLegible } from "./format.js";
import { collectDataHealth } from "./dataHealth.js";
// Lista de datos que faltan en la Guía, cada uno con el lugar donde se arregla.

export { collectDataHealth };

export function dataHealthCount(state) {
  return collectDataHealth(state).total;
}

const BUDGET_GROUPS = [
  ["ingreso", "ingresos"],
  ["variable", "variables"],
  ["ahorro", "ahorro"],
  ["deuda", "pago de deuda"],
];

function names(rows) {
  return rows.map((row) => row.name).join(", ");
}

export function collectGaps(state) {
  const gaps = [];
  const debts = state?.debts?.rows || [];
  const budget = state?.budget || {};
  const incomplete = debts.filter((debt) => debt.incomplete);
  if (incomplete.length) {
    gaps.push({
      key: "deudas",
      text: `Pasivos incompletos: ${names(incomplete)}. Les falta saldo, interés, pago mínimo o día límite.`,
      href: "#/deudas",
      link: "Completar en Pasivos",
    });
  }
  const noDue = (budget.fijo?.lines || []).filter((line) => line.dueDay == null);
  if (noDue.length) {
    gaps.push({
      key: "fijo-dia",
      text: `Gastos fijos sin día de pago: ${names(noDue)}.`,
      href: "#/presupuesto",
      link: "Poner el día en Presupuesto",
    });
  }
  for (const [group, title] of BUDGET_GROUPS) {
    if ((budget[group]?.lines || []).length === 0) {
      gaps.push({
        key: `vacio-${group}`,
        text: `El presupuesto de ${title} está vacío.`,
        href: "#/presupuesto",
        link: "Abrir Presupuesto",
      });
    }
  }
  if (state?.settings?.emergencyFund == null) {
    gaps.push({
      key: "emergencia",
      text: "El fondo de emergencia está vacío. Se llena en Movimientos.",
      href: "#/mes",
      link: "Abrir Mes",
    });
  }
  if ((state?.dashboard?.income || 0) === 0) {
    gaps.push({
      key: "ingresos",
      text: `El mes en uso (${state?.activeMonth?.label ? mesLegible(state.activeMonth.label) : "—"}) todavía no tiene ingresos.`,
      href: "#/mes",
      link: "Anotar un ingreso",
    });
  }
  return gaps;
}

// Por qué el botón «Importar» está apagado, o null si se puede usar.
export function importBlocker({ replaceAll, fileName }) {
  if (!fileName) return "Primero elige el archivo JSON.";
  if (!replaceAll) return "Marca «Reemplazar todo» para poder importar.";
  return null;
}

/**
 * Texto de confirmación de Empezar de cero, Importar y Restaurar respaldo.
 * Con la cuenta conectada estas operaciones no se quedan en «este navegador»:
 * se suben a la nube y llegan al móvil y a la computadora, así que el aviso lo
 * dice. También avisa cuando el respaldo nuevo reemplaza uno que ya había.
 * @param {"reset"|"import"|"restore"} kind
 * @param {{cloudOn?: boolean, clientStore?: boolean, backup?: {label?: string}|null, replacesBackup?: boolean}} context
 */
export function destructiveConfirm(kind, { cloudOn = false, clientStore = true, backup = null, replacesBackup = false } = {}) {
  const cloud = cloudOn ? " También se cambia en la nube y en tus otros aparatos (móvil y computadora)." : "";
  const tip = cloudOn ? " Si no descargaste el JSON hoy, cancela y toca «Descargar JSON» primero." : "";
  const older = replacesBackup && backup
    ? ` Ese respaldo reemplaza el que ya tenías${backup.label ? ` (${backup.label})` : ""}.`
    : "";
  if (kind === "restore") {
    const donde = cloudOn ? " aquí, en la nube y en tus otros aparatos" : " en este navegador";
    return `¿Restaurar el respaldo? Reemplaza lo que hay ahora${donde}. Antes se guarda una copia de lo de ahora para poder volver.`;
  }
  const lead = kind === "reset" ? "¿Empezar de cero con un hogar vacío?" : "¿Reemplazar todos los datos con este JSON?";
  const safety = clientStore
    ? ` Antes se guarda un respaldo en este navegador para poder deshacerlo.${older}`
    : " Antes se guarda una copia del hogar actual en data/backups.";
  return `${lead}${cloud}${safety}${tip}`;
}

/**
 * ¿Este aparato está conectado a la cuenta? Hay sesión (email) aunque la
 * sincronización esté en error u offline: lo que se anote se sube al volver,
 * así que los avisos destructivos deben decir que también cambia en la nube.
 * Sin sesión no hay nube, aunque el estado diga «offline» (apertura local).
 */
export function cloudOnFor(sync) {
  if (!sync?.email) return false;
  return !["signed-out", "needs-config", "off"].includes(sync.state);
}
