/**
 * Cuentas del modo simple, sacadas del estado que ya calcula finance.js.
 *
 * Aquí no hay reglas nuevas de dinero: solo se resume lo que el panel completo
 * ya sabe, en las pocas cifras que el modo simple enseña. Son funciones puras
 * para poder probarlas en Node (server/verify-simple.js).
 */

import { isTransfer } from "../../server/ledgerRules.js";
import { sumCents, centsOf, num as montoRegistro } from "../../server/financePrimitives.js";
import { validDate } from "../financialMap.js";
import { exactTransferCents } from "../transferEvidence.js";
import { budgetLineEvidence, budgetNameUncertain, budgetLineDisplay } from "../presupuestoStats.js";

const SPENDING = ["fijo", "variable", "ahorro", "deuda"];
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

function num(value) {
  return Number(value) || 0;
}

export function monthName(month) {
  return month ? MONTHS[month - 1] : "";
}

export { mesLegible } from "../format.js";

export function parseIso(text) {
  const [y, m, d] = String(text || "").slice(0, 10).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function isoOf(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** «miércoles 17 de diciembre» */
export function longDate(iso) {
  const date = parseIso(iso);
  return `${WEEKDAYS[date.getDay()]} ${date.getDate()} de ${MONTHS[date.getMonth()]}`;
}

/** «17 dic» */
export function shortDate(iso) {
  if (iso == null || iso === "") return "Sin fecha";
  if (!validDate(iso)) return "Fecha inválida";
  const date = parseIso(iso);
  return `${date.getDate()} ${MONTHS[date.getMonth()].slice(0, 3)}`;
}

export function weekdayLetter(iso) {
  return ["D", "L", "M", "X", "J", "V", "S"][parseIso(iso).getDay()];
}

export function activeLedger(state) {
  if (!state?.activeMonth) return null;
  return state.ledger.find((row) => row.month.id === state.activeMonth.id) || null;
}

/** Movimientos reales (sin las patas de transferencias). */
function realTxns(rows) {
  return (rows || []).filter((txn) => !isTransfer(txn));
}

/**
 * La cifra de arriba de Hoy: lo que queda del presupuesto del mes.
 * Gastado = lo anotado en el mes activo en fijo, variable, ahorro y deuda.
 */
export function simpleSummary(state) {
  const ledger = activeLedger(state);
  const budget = num(state?.budgetTotal);
  const spent = ledger ? SPENDING.reduce((total, key) => total + Math.round(num(ledger[key]) * 100), 0) / 100 : 0;
  const left = Math.round((budget - spent) * 100) / 100;
  return {
    hasMonth: Boolean(ledger),
    monthLabel: monthName(state?.activeMonth?.month),
    budget,
    spent,
    left,
    usedPct: budget > 0 ? Math.round((spent / budget) * 100) : null,
    over: left < 0,
    income: ledger ? num(ledger.ingreso) : 0,
  };
}

/** Lo anotado hoy (todas las secciones salvo transferencias). */
export function todayTxns(state) {
  return (state.ledger || []).filter((m) => m.month.kind === "plan").flatMap((m) => realTxns(m.transactions))
    .filter((txn) => txn.date === state.today)
    .sort((a, b) => String(b.time || "").localeCompare(String(a.time || "")) || b.id - a.id);
}

/**
 * Pendientes: gastos con monto pero sin categoría, en cualquier mes del plan.
 * Es lo que deja el Gasto rápido cuando no eliges categoría.
 */
export function pendingTxns(state) {
  const planIds = new Set((state?.months?.plan || []).map((month) => month.id));
  return (state?.ledger || [])
    .filter((row) => planIds.has(row.month.id))
    .flatMap((row) => realTxns(row.transactions))
    .filter((txn) => (txn.section === "variable" || txn.section === "fijo") && txn.amount != null && !txn.name)
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || b.id - a.id);
}

/** Categorías para elegir al anotar: primero las variables (las del día a día). */
export function expenseCategories(state) {
  const all = state?.categories || [];
  const pick = (group) => all
    .filter((category) => category.group === group)
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
    .map((category) => ({ name: category.name, group }));
  return [...pick("variable"), ...pick("fijo")];
}

/**
 * Las categorías que más usas (últimos 60 días) para ofrecerlas de un toque.
 * Si falta historial, completa con el orden de siempre.
 */
export function categoriasFrecuentes(state, opciones, cuantas = 4) {
  const desde = parseIso(state?.today);
  desde.setDate(desde.getDate() - 60);
  const planIds = new Set((state?.months?.plan || []).map((month) => month.id));
  const veces = new Map();
  for (const row of state?.ledger || []) {
    if (!planIds.has(row.month.id)) continue;
    for (const txn of realTxns(row.transactions)) {
      if (!txn.name || !validDate(txn.date) || txn.date > state.today || parseIso(txn.date) < desde) continue;
      const clave = `${txn.section}:${txn.name}`;
      veces.set(clave, (veces.get(clave) || 0) + 1);
    }
  }
  const usos = (opcion) => veces.get(`${opcion.group}:${opcion.name}`) || 0;
  // sort es estable: a igual uso, manda el orden de la lista.
  return [...opciones].sort((a, b) => usos(b) - usos(a)).slice(0, cuantas);
}

/**
 * Gastos que repites tal cual (misma categoría, monto y nota) en los últimos
 * 60 días, para anotarlos de un toque en el +. Solo cuenta los que van a una
 * de las opciones dadas y se repiten al menos 2 veces. Devuelve hasta
 * `cuantas`, del más repetido al menos; a igual uso, el más reciente primero.
 * Solo lee el estado: no guarda nada.
 */
export function plantillasFrecuentes(state, opciones, cuantas = 3) {
  const desde = parseIso(state?.today);
  desde.setDate(desde.getDate() - 60);
  const planIds = new Set((state?.months?.plan || []).map((month) => month.id));
  const porClave = new Map((opciones || []).map((opcion) => [`${opcion.group}:${opcion.name}`, opcion]));
  const vistas = new Map();
  for (const row of state?.ledger || []) {
    if (!planIds.has(row.month.id)) continue;
    for (const txn of realTxns(row.transactions)) {
      if (!txn.name || !validDate(txn.date) || txn.date > state.today || parseIso(txn.date) < desde) continue;
      const category = porClave.get(`${txn.section}:${txn.name}`);
      const exact = exactTransferCents(txn.amount);
      if (!category || exact == null || exact <= 0) continue;
      const amount = exact / 100;
      const notes = String(txn.notes || "").trim();
      const clave = `${txn.section}:${txn.name}:${amount}:${notes.toLowerCase()}`;
      const previa = vistas.get(clave);
      if (previa) {
        previa.veces += 1;
        if (txn.date > previa.ultima) previa.ultima = txn.date;
      } else {
        vistas.set(clave, { category, amount, notes, veces: 1, ultima: txn.date });
      }
    }
  }
  return [...vistas.values()]
    .filter((plantilla) => plantilla.veces >= 2)
    .sort((a, b) => b.veces - a.veces || (a.ultima < b.ultima ? 1 : a.ultima > b.ultima ? -1 : 0))
    .slice(0, cuantas);
}

/**
 * Barras editables de Presupuesto/Hoy: solo las líneas mensuales de fijo y
 * variable. "weekly" permite avisar de las líneas que se editan por semana;
 * "all" conserva todas las asignaciones para el resumen por cuenta.
 * Las que no tienen límite quedan al final.
 */
export function categoryBars(state, scope = "monthly") {
  const groups = ["variable", "fijo"];
  const bars = [];
  const identityUncertain = budgetLineEvidence(state);
  for (const group of groups) {
    for (const line of state?.budget?.[group]?.lines || []) {
      const week = line.week == null || line.week === "" ? null : Number(line.week);
      if ((scope === "monthly" && week != null) || (scope === "weekly" && week == null)) continue;
      const limit = centsOf(montoRegistro(line.monthlyAmount)) / 100;
      const spent = centsOf(montoRegistro(line.spent)) / 100;
      const identityProvisional = identityUncertain(line);
      const nameProvisional = budgetNameUncertain(line);
      const provisional = identityProvisional || nameProvisional || (line.monthlyAmount != null && line.monthlyAmount !== "" &&
        (exactTransferCents(line.monthlyAmount) == null || line.monthlyAmount < 0));
      bars.push({
        id: line.id,
        group,
        name: budgetLineDisplay(line),
        week,
        limit,
        spent,
        ...(provisional ? { limitProvisional: true } : {}),
        ...(identityProvisional ? { identityProvisional: true } : {}),
        ...(nameProvisional ? { nameProvisional: true } : {}),
        left: Math.round((limit - spent) * 100) / 100,
        pct: limit > 0 ? Math.min(100, Math.round((spent / limit) * 100)) : 0,
        over: !provisional && limit > 0 && spent > limit,
      });
    }
  }
  return bars.sort((a, b) => (b.limit > 0) - (a.limit > 0) || b.pct - a.pct);
}

/** Obligaciones (deudas y fijos) calculadas por Próximos, para Futuro y Hoy. */
export function upcomingBills(state, days = 45) {
  return (state?.upcoming?.dueRows || state?.upcoming?.rows || [])
    .filter((row) => row.days != null && row.days <= days && num(row.remaining) > 0)
    .map((row) => ({
      key: row.key,
      name: row.name,
      date: row.date,
      amount: num(row.remaining),
      days: row.days,
      overdue: row.days < 0,
      contractualLate: Boolean(row.contractualLate),
      contractualDate: row.contractualDate || null,
      ...(row.planIssue?{planIssue:true}:{}), ...(row.adjustmentFallback?{adjustmentFallback:true}:{}),
      // «Deuda» o «Gasto fijo»: Hoy enlaza cada uno a su pestaña.
      type: row.type || null,
    }));
}

/** Previsión derivada de las obligaciones canónicas, no de plans ni de movimientos.
 * La clave de cada cuota distingue homónimos y cuotas parciales. Agrupa por
 * fecha del próximo desembolso (no por el mes del contrato). Nunca escribe.
 */
export function automaticBillSummary(bills) {
  const months = new Map();
  const seen = new Set();
  let total = 0, provisional = false;
  for (const bill of bills || []) {
    const month = typeof bill.date === "string" && /^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(bill.date)
      && isoOf(parseIso(bill.date)) === bill.date ? bill.date.slice(0, 7) : null;
    const cents = Math.round(Number(bill.amount) * 100);
    if (!month || !bill.key || seen.has(bill.key) || typeof bill.amount !== "number"
      || !Number.isSafeInteger(cents) || cents <= 0 || Math.abs(bill.amount * 100 - cents) > 1e-6) {
      provisional = true;
      continue;
    }
    seen.add(bill.key);
    const group = months.get(month) || { key: month, cents: 0, count: 0 };
    group.cents += cents;
    total += cents;
    if (!Number.isSafeInteger(total) || !Number.isSafeInteger(group.cents)) provisional = true;
    group.count += 1;
    months.set(month, group);
  }
  return {
    total: provisional ? null : total / 100,
    provisional,
    months: [...months.values()].sort((a, b) => a.key.localeCompare(b.key)).map(group => ({
      key: group.key, label: `${monthName(Number(group.key.slice(5)))} ${group.key.slice(0, 4)}`,
      count: group.count, amount: provisional ? null : group.cents / 100,
    })),
  };
}

/** Los planes pendientes agrupados por mes («enero 2027»), en orden. */
export function plansByMonth(plans) {
  const groups = new Map();
  for (const plan of plans?.dated || []) {
    const date = parseIso(plan.dueDate);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    if (!groups.has(key)) {
      groups.set(key, { key, label: `${MONTHS[date.getMonth()]} ${date.getFullYear()}`, rows: [], total: 0, missing: 0, unknownAmounts: 0, unknownMissing: 0 });
    }
    const group = groups.get(key);
    group.rows.push(plan);
    if (plan.amount == null) group.unknownAmounts++;
    else group.total = (Math.round(group.total * 100) + Math.round(plan.amount * 100)) / 100;
    if (plan.missing == null) group.unknownMissing++;
    else group.missing = (Math.round(group.missing * 100) + Math.round(plan.missing * 100)) / 100;
  }
  return [...groups.values()];
}

/** Resumen de la semana para la revisión: cuánto se anotó y cómo te fue. */
export function weekReview(state) {
  const today = parseIso(state.today);
  const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6);
  const fromIso = isoOf(from);
  const txns = (state.ledger || [])
    .filter(row => row.month.kind === "plan")
    .flatMap((row) => realTxns(row.transactions))
    .filter((txn) => validDate(txn.date) && txn.date >= fromIso && txn.date <= state.today && txn.section !== "ingreso");
  const total = sumCents(txns, txn => txn.amount);
  const week = state.journal?.week || [];
  return {
    count: txns.length,
    total,
    closedDays: week.filter((day) => day.closed).length,
    impulsive: week.filter((day) => day.mood === "impulsivo" || day.mood === "ambos").length,
  };
}

export function money(value, { cents = false } = {}) {
  const number = num(value);
  // Menos de medio centavo es cero: sin signo, o saldría «−$0».
  const sign = number < 0 && Math.round(Math.abs(number) * 100) > 0 ? "−" : "";
  // Con centavos, siempre dos decimales: «$21,235.50», nunca «$21,235.5».
  const whole = !cents && Number.isInteger(Math.round(Math.abs(number) * 100) / 100);
  const text = Math.abs(number).toLocaleString("en-US", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  });
  return `${sign}$${text}`;
}
