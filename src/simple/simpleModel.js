/**
 * Cuentas del modo simple, sacadas del estado que ya calcula finance.js.
 *
 * Aquí no hay reglas nuevas de dinero: solo se resume lo que el panel completo
 * ya sabe, en las pocas cifras que el modo simple enseña. Son funciones puras
 * para poder probarlas en Node (server/verify-simple.js).
 */

const SPENDING = ["fijo", "variable", "ahorro", "deuda"];
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

function num(value) {
  return Number(value) || 0;
}

export function monthName(month) {
  return month ? MONTHS[month - 1] : "";
}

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
  if (!iso) return "Sin fecha";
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
  return (rows || []).filter((txn) => txn.transferGroupId == null);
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
    usedPct: budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : 0,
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
      if (!txn.name || !txn.date || txn.date > state.today || parseIso(txn.date) < desde) continue;
      const clave = `${txn.section}:${txn.name}`;
      veces.set(clave, (veces.get(clave) || 0) + 1);
    }
  }
  const usos = (opcion) => veces.get(`${opcion.group}:${opcion.name}`) || 0;
  // sort es estable: a igual uso, manda el orden de la lista.
  return [...opciones].sort((a, b) => usos(b) - usos(a)).slice(0, cuantas);
}

/**
 * Barras de Presupuesto: una por línea de gasto fijo o variable, con lo
 * gastado este mes. Las que no tienen límite quedan al final.
 */
export function categoryBars(state) {
  const groups = ["variable", "fijo"];
  const bars = [];
  for (const group of groups) {
    for (const line of state?.budget?.[group]?.lines || []) {
      const limit = num(line.monthlyAmount);
      const spent = num(line.spent);
      bars.push({
        id: line.id,
        group,
        name: line.name,
        limit,
        spent,
        left: Math.round((limit - spent) * 100) / 100,
        pct: limit > 0 ? Math.min(100, Math.round((spent / limit) * 100)) : 0,
        over: limit > 0 && spent > limit,
      });
    }
  }
  return bars.sort((a, b) => (b.limit > 0) - (a.limit > 0) || b.pct - a.pct);
}

/** Obligaciones (deudas y fijos) calculadas por Próximos, para las vistas simples. */
export function upcomingBills(state, days = 45) {
  return (state?.upcoming?.rows || [])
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
      // «Deuda» o «Gasto fijo»: Hoy enlaza cada uno a su pestaña.
      type: row.type || null,
    }));
}

/** Los planes pendientes agrupados por mes («enero 2027»), en orden. */
export function plansByMonth(plans) {
  const groups = new Map();
  for (const plan of plans?.dated || []) {
    const date = parseIso(plan.dueDate);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    if (!groups.has(key)) {
      groups.set(key, { key, label: `${MONTHS[date.getMonth()]} ${date.getFullYear()}`, rows: [], total: 0, missing: 0 });
    }
    const group = groups.get(key);
    group.rows.push(plan);
    group.total += num(plan.amount);
    group.missing += num(plan.missing);
  }
  return [...groups.values()];
}

/** Resumen de la semana para la revisión: cuánto se anotó y cómo te fue. */
export function weekReview(state) {
  const today = parseIso(state.today);
  const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6);
  const fromIso = isoOf(from);
  const txns = (state.ledger || [])
    .flatMap((row) => realTxns(row.transactions))
    .filter((txn) => txn.date && txn.date >= fromIso && txn.date <= state.today && txn.section !== "ingreso");
  const total = txns.reduce((sum, txn) => sum + num(txn.amount), 0);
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
