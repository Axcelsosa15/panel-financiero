/**
 * Gastos planeados (Futuro) y cierre del día (diario de conducta).
 *
 * Las dos piezas nuevas del modo simple. Viven aquí, como funciones puras sobre
 * arreglos, para que los dos runtimes (SQLite y localStorage) apliquen las
 * mismas reglas: cada runtime carga el arreglo, llama a la función y guarda.
 *
 * Regla de oro de Futuro: planeado no es pagado. Un gasto planeado no cuenta
 * en ningún total del mes hasta que se marca como pagado; en ese momento se
 * crea UN movimiento normal y el plan queda enlazado a él.
 */
import { projectPartialPlans, activePartialEntries } from "./partialPlanLinks.js";
import { optionalUserAmount as optionalAmount, optionalDate, optionalNumber, optionalText, optionalTime } from "./fieldParsers.js";

export const PLAN_SECTIONS = new Set(["fijo", "variable", "ahorro", "deuda", "ingreso"]);
export const JOURNAL_MOODS = new Set(["planeado", "impulsivo", "ambos"]);

let idFloor = () => 0;

/**
 * Con la sincronización activa, los ids nuevos parten de la hora actual para que
 * dos aparatos sin conexión no inventen el mismo id. Sin ella, siguen 1, 2, 3…
 */
export function setIdFloor(fn) {
  idFloor = typeof fn === "function" ? fn : () => 0;
}

export function nextIdAbove(max) {
  return Math.max(max + 1, Number(idFloor()) || 0);
}

function nextId(rows) {
  return nextIdAbove(rows.reduce((max, row) => Math.max(max, Number(row.id) || 0), 0));
}

function cents(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

/** Normaliza un plan leído de cualquier lado (JSON importado, SQLite, localStorage). */
export function normalizePlan(item, index = 0) {
  return {
    id: Number(item.id ?? index + 1),
    ...(typeof item.creationId === "string" && /^[a-f0-9]{32}$/.test(item.creationId) ? { creationId: item.creationId } : {}),
     ...(item.partialLinks != null ? {partialLinks:item.partialLinks} : {}),
    ...(item.investmentGoalId != null ? { investmentGoalId: item.investmentGoalId } : {}),
    name: String(item.name || "").trim(),
    amount: item.amount ?? null,
    dueDate: item.dueDate ?? null,
    dueTime: item.dueTime ?? null,
    accountId: item.accountId ?? null,
    saved: item.saved ?? null,
    section: PLAN_SECTIONS.has(item.section) ? item.section : "variable",
    category: item.category ?? null,
    notes: item.notes ?? null,
    paidTxnId: item.paidTxnId ?? null,
    paidDate: item.paidDate ?? null,
    sortOrder: Number(item.sortOrder ?? index + 1),
  };
}

export function normalizeJournalEntry(item, index = 0) {
  return {
    id: Number(item.id ?? index + 1),
    date: item.date ?? null,
    mood: JOURNAL_MOODS.has(item.mood) ? item.mood : null,
    note: item.note ?? null,
  };
}

export function validatePlanGoal(model,body,fail) {
  if(!Object.hasOwn(body,"investmentGoalId")||body.investmentGoalId==null)return;
  const id=body.investmentGoalId;
  if(!Number.isSafeInteger(id)||id<=0||(model.investmentGoals||[]).filter(goal=>goal.id===id).length!==1)fail("Meta de inversión no válida");
}
function readPlanFields(body, fail, current = {}) {
  const has = (key) => key in body;
  const name = has("name") ? String(body.name || "").trim() : current.name;
  if (!name) fail("Ponle nombre al gasto planeado");
  const amount = has("amount") ? optionalAmount(body.amount, fail) : current.amount ?? null;
  if (amount != null && amount < 0) fail("El monto no puede ser negativo");
  const saved = has("saved") ? optionalAmount(body.saved, fail) : current.saved ?? null;
  if (saved != null && saved < 0) fail("Lo apartado no puede ser negativo");
  const section = has("section") ? body.section : current.section || "variable";
  if (!PLAN_SECTIONS.has(section)) fail("Tipo de movimiento no válido");
  if (section === "ingreso" && saved > 0) fail("Un ingreso esperado no se puede apartar antes de recibirlo");
  return {
    ...(has("investmentGoalId") ? {investmentGoalId:body.investmentGoalId??null}:{}),
    name,
    amount,
    saved,
    section,
    dueDate: has("dueDate") ? optionalDate(body.dueDate, fail) : current.dueDate ?? null,
    dueTime: has("dueTime") ? optionalTime(body.dueTime, fail) : current.dueTime ?? null,
    accountId: has("accountId") ? body.accountId : current.accountId ?? null,
    category: has("category") ? optionalText(body.category) : current.category ?? null,
    notes: has("notes") ? optionalText(body.notes) : current.notes ?? null,
  };
}

/** Añade un plan. Devuelve el arreglo nuevo. */
export function addPlan(plans, body = {}, fail) {
  const fields = readPlanFields(body, fail);
  const sortOrder = plans.reduce((max, row) => Math.max(max, row.sortOrder || 0), 0) + 1;
  return [...plans, { id: nextId(plans), ...fields, paidTxnId: null, paidDate: null, sortOrder }];
}

export function updatePlan(plans, id, body = {}, fail, {txns=[],today=null} = {}) {
  const index = plans.findIndex((row) => row.id === Number(id));
  if (index < 0) fail("No encontré ese gasto planeado");
  const current = plans[index];
  if(Object.hasOwn(body,"expectedInvestmentGoalId")&&(current.investmentGoalId??null)!==(body.expectedInvestmentGoalId??null))fail("Cambió el vínculo de meta; vuelve a revisar.");
  if(activePartialEntries(current).length&&["amount","section","accountId","name","category"].some(key=>Object.hasOwn(body,key)&&body[key]!==current[key]))fail("Este previsto tiene vínculos de pago. Corrige primero el vínculo antes de modificar el importe, cuenta o concepto original.");
  // Calendar moves carry the displayed due date as a precondition. An already
  // confirmed or newly rescheduled plan cannot be moved by a stale drag.
  if (Object.prototype.hasOwnProperty.call(body,"expectedDueDate")) {
    if (current.paidTxnId!=null) fail("Este previsto ya fue confirmado; no se cambió la fecha.");
    if ((current.dueDate??null)!==(body.expectedDueDate??null)) fail("La fecha del previsto cambió. Actualiza el calendario antes de moverlo.");
    if(Object.prototype.hasOwnProperty.call(body,"expectedAmount")&&(current.amount??null)!==(body.expectedAmount??null))fail("El importe del previsto cambió. Actualiza el calendario antes de moverlo.");
    if(Object.hasOwn(body,"expectedProjectedAmount")){
      const projected=projectPartialPlans(plans,txns,today)[index];
      if(projected.partialComplete||projected.partialUncertain||(projected.amount??null)!==(body.expectedProjectedAmount??null))fail("Los abonos o el importe pendiente del previsto cambiaron. Actualiza el calendario antes de moverlo.");
    }
  }
  const next = [...plans];
  next[index] = { ...current, ...readPlanFields(body, fail, current) };
  return next;
}

/** Suma (o resta, si es negativo) a lo apartado sin bajar de cero. */
export function setAsidePlan(plans, id, delta, fail) {
  const index = plans.findIndex((row) => row.id === Number(id));
  if (index < 0) fail("No encontré ese gasto planeado");
  const step = optionalAmount(delta, fail, { allowNegative: true });
  if (step == null || step === 0) fail("Indica cuánto apartar");
  const current = plans[index];
  if (current.section === "ingreso") fail("No puedes apartar un ingreso que aún no recibiste");
  const next = [...plans];
  const before = optionalAmount(current.saved, fail) ?? 0;
  const nextCents = Math.max(0, Math.round(before * 100) + Math.round(step * 100));
  // The resulting balance must remain importable in both stores.
  next[index] = { ...current, saved: optionalAmount(nextCents / 100, fail) };
  return next;
}

export function removePlan(plans, id, fail) {
  if (!plans.some((row) => row.id === Number(id))) fail("No encontré ese gasto planeado");
  return plans.filter((row) => row.id !== Number(id));
}

/**
 * Prepara el pago de un plan: valida y devuelve el movimiento que hay que crear.
 * El runtime inserta el movimiento y luego llama a markPlanPaid con su id.
 * @returns {{ plan: object, txn: { section, name, amount, date, notes } }}
 */
export function planPayment(plans, id, body = {}, fail) {
  const plan = plans.find((row) => row.id === Number(id));
  if (!plan) fail("No encontré ese gasto planeado");
  if (plan.paidTxnId != null) fail("Ese gasto ya está marcado como pagado");
  if (activePartialEntries(plan).length) fail("Este previsto tiene pagos vinculados. Registra el nuevo movimiento y vincúlalo desde Planificar.");
  const amount = "amount" in body ? optionalAmount(body.amount, fail) : plan.amount;
  if (amount == null || amount <= 0) fail("Pon el monto que pagaste");
  const date = optionalDate(body.date, fail);
  if (!date) fail("Falta la fecha del pago");
  return {
    plan,
    txn: {
      section: plan.section,
      name: plan.category || (plan.section === "ingreso" ? plan.name : null),
      amount,
      date,
      time: optionalTime(body.time, fail),
      notes: plan.name,
    },
  };
}

export function markPlanPaid(plans, id, txnId, date) {
  return plans.map((row) => (row.id === Number(id) ? { ...row, paidTxnId: txnId, paidDate: date } : row));
}

/** Si se borra el movimiento de un pago, el plan vuelve a estar pendiente. */
export function unlinkDeletedTxns(plans, liveTxnIds) {
  const live = new Set(liveTxnIds);
  return plans.map((row) => (row.paidTxnId != null && !live.has(row.paidTxnId)
    ? { ...row, paidTxnId: null, paidDate: null }
    : row));
}

/** Crea o reemplaza la entrada del diario de ese día (una por día). */
export function upsertJournal(entries, body = {}, fail) {
  const date = optionalDate(body.date, fail);
  if (!date) fail("Falta el día del cierre");
  const mood = isBlank(body.mood) ? null : body.mood;
  if (mood != null && !JOURNAL_MOODS.has(mood)) fail("Elige planeado, impulsivo o ambos");
  const note = optionalText(typeof body.note === "string" ? body.note.trim() : body.note);
  if (mood == null && note == null) fail("Marca cómo te fue o escribe una nota");
  const existing = entries.find((row) => row.date === date);
  if (existing) return entries.map((row) => (row.date === date ? { ...row, mood, note } : row));
  return [...entries, { id: nextId(entries), date, mood, note }];
}

export function removeJournal(entries, date, fail) {
  if (!entries.some((row) => row.date === date)) fail("No hay cierre para ese día");
  return entries.filter((row) => row.date !== date);
}

function isBlank(value) {
  return value == null || value === "";
}

function isoOf(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseIso(text) {
  const [y, m, d] = String(text).slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

/**
 * Bloque `plans` del estado: lo planeado sin pagar, ordenado por fecha, con lo
 * que falta apartar. Lo ya pagado se queda aparte para no ensuciar la lista.
 */
export function buildPlans(plans, today, txns = []) {
  const todayIso = isoOf(today);
  // Legacy/imported values that are not executable cent amounts remain
  // unknown in the summary, not a zero valued or fully funded commitment.
  const knownAmount = value => {
    try { return optionalAmount(value, message => { throw new Error(message); }); }
    catch { return null; }
  };
  const rows = projectPartialPlans(plans || [],txns,todayIso).map((plan) => {
    const amount = knownAmount(plan.amount);
    const savedBlank = plan.saved == null || (typeof plan.saved === "string" && !plan.saved.trim());
    const saved = savedBlank ? 0 : knownAmount(plan.saved);
    const missing = plan.section === "ingreso" ? 0 : amount == null || saved == null ? null : Math.max(0, cents(amount - saved));
    const paid = plan.paidTxnId != null || plan.partialComplete===true;
    let status = "por_apartar";
    if (paid) status = "pagado";
    else if (plan.section === "ingreso") status = "esperado";
    else if (missing == null) status = "por_confirmar";
    else if (saved >= amount) status = "listo";
    else if (saved > 0) status = "parcial";
    const days = plan.dueDate ? Math.round((parseIso(plan.dueDate) - parseIso(todayIso)) / 86400000) : null;
    return { ...plan, amount, saved, missing, paid, status, days, overdue: !paid && days != null && days < 0 };
  });
  const pending = rows
    .filter((row) => !row.paid)
    .sort((a, b) => {
      if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate) || a.sortOrder - b.sortOrder;
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;
      return a.sortOrder - b.sortOrder;
    });
  const incoming = pending.filter((row) => row.section === "ingreso");
  const outgoing = pending.filter((row) => row.section !== "ingreso");
  const dated = outgoing.filter((row) => row.dueDate);
  const undated = outgoing.filter((row) => !row.dueDate);
  const sum = (list, key) => list.reduce((total, row) => total + Math.round((row[key] ?? 0) * 100), 0) / 100;
  const firstMissing = dated.find((row) => row.missing == null || row.missing > 0) || null;
  return {
    rows,
    pending,
    incoming,
    totalExpectedIncome: sum(incoming, "amount"),
    unknownExpectedIncomeAmounts: incoming.filter(row => row.amount == null).length,
    dated,
    undated,
    paid: rows.filter((row) => row.paid).sort((a, b) => String(b.paidDate).localeCompare(String(a.paidDate))),
    totalPlanned: sum(dated, "amount"),
    // PF-AUDIT-055: «Ya apartado» mide los mismos previstos con fecha que
    // «Previsto» y «Falta apartar», con lo apartado acotado al monto de cada
    // uno: Previsto − Ya apartado = Falta apartar. Lo de más y lo apartado
    // para previstos sin fecha van aparte.
    totalSaved: sum(dated.map(row => ({ saved: row.saved != null && row.amount != null ? Math.min(row.saved, row.amount) : null })), "saved"),
    // Lo apartado sin monto objetivo demuestra reserva, no cobertura.
    savedUnallocated: sum(dated.filter(row => row.amount == null), "saved"),
    unknownSavedCoverage: dated.filter(row => row.amount == null && row.saved > 0).length,
    savedExtra: sum(dated.map(row => ({ extra: row.saved != null && row.amount != null ? Math.max(0, row.saved - row.amount) : 0 })), "extra"),
    savedUndated: sum(undated, "saved"),
    totalMissing: sum(dated, "missing"),
    unknownDatedAmounts: dated.filter(row => row.amount == null).length,
    unknownDatedMissing: dated.filter(row => row.missing == null).length,
    unknownSaved: dated.filter(row => row.saved == null).length,
    unknownSavedUndated: undated.filter(row => row.saved == null).length,
    next: firstMissing,
    overdue: dated.filter((row) => row.overdue).length,
  };
}

/**
 * Bloque `journal`: los últimos siete días con su marca, cuántos días seguidos
 * llevas cerrando, el reparto planeado / impulsivo de los últimos 30 y la
 * marca de cada día de los últimos 90 (`history`).
 */
export function buildJournal(entries, today) {
  const byDate = new Map((entries || []).filter((row) => row.date).map((row) => [row.date, row]));
  const week = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
    const iso = isoOf(day);
    const entry = byDate.get(iso) || null;
    week.push({ date: iso, weekday: day.getDay(), mood: entry?.mood || null, note: entry?.note || null, closed: Boolean(entry) });
  }
  // La racha cuenta desde ayer si hoy aún no se cerró: no se pierde a media tarde.
  let streak = 0;
  let cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!byDate.has(isoOf(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (byDate.has(isoOf(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  const counts = { planeado: 0, impulsivo: 0, ambos: 0 };
  const since = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29);
  for (const row of byDate.values()) {
    const day = parseIso(row.date);
    if (day < since || day > today) continue;
    if (row.mood && row.mood in counts) counts[row.mood] += 1;
  }
  // Los últimos 90 días con marca, del más viejo al más nuevo: es lo que lee
  // Hoy › Patrones. Solo fecha y marca; la nota se queda en Cierre.
  const since90 = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 89);
  const history = [...byDate.values()]
    .filter((row) => {
      const day = parseIso(row.date);
      return day && day >= since90 && day <= today && row.mood in counts;
    })
    .map((row) => ({ date: row.date, mood: row.mood }))
    .sort((a, b) => a.date.localeCompare(b.date));
  return {
    today: byDate.get(isoOf(today)) || null,
    // Unlike week/history, the monthly report must include all dated notes.
    reportNotes: [...byDate.values()].filter(row => typeof row.note === "string" && row.note.trim() &&
      typeof row.date === "string" && row.date.length === 10 && row.date <= isoOf(today) &&
      isoOf(parseIso(row.date)) === row.date)
      .map(row => ({date:row.date,note:row.note})).sort((a,b)=>a.date.localeCompare(b.date)),
    week,
    streak,
    last30: counts,
    total: byDate.size,
    history,
  };
}
