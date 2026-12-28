/**
 * Buscador del panel (arquitectura de información, cambio B, 19 dic 2026).
 * Búsqueda global de datos: asignación #26, 21 dic 2026.
 *
 * Funciones puras, sin React: arma un índice con TODAS las pantallas de
 * `src/lienzos.js` (las 32, no solo las 19 del menú clásico) y, cuando hay
 * estado, con movimientos, deudas, cuentas, categorías, gastos planeados y
 * metas. Lo usan el buscador del diseño nuevo (`Buscador.jsx`) y la paleta
 * Ctrl+K del panel completo (`commandItems.js`).
 *
 * Solo lee: no escribe nada ni toca cálculos de dinero.
 */
import { exactTransferCents } from "../transferEvidence.js";
import { FLUJOS, LIENZOS } from "../lienzos.js";
import { leerLedgerViews, ledgerViewAnchor } from "../../server/ledgerViewsSettings.js";

/**
 * Palabras extra por pantalla: cómo la buscarías aunque no sepas su nombre.
 * Son pistas, no reglas: si falta una, la pantalla igual se encuentra por su
 * nombre y por el nombre de su flujo.
 */
export const PALABRAS = {
  resumen: ["hoy", "inicio", "dia", "te queda", "senales"],
  anotar: ["gasto", "agregar", "registrar", "anotar", "gasto rapido"],
  cierre: ["diario", "journal", "impulsivo", "planeado", "cerrar el dia"],
  rutina: ["momentos", "pasos del dia"],
  patrones: ["habitos", "impulsos", "patron"],
  retos: ["48 horas", "lista de espera", "reto"],
  varios: ["lote", "varios gastos", "registrar varios"],
  pendientes: ["sin categoria", "clasificar", "asignar"],
  presupuesto: ["presupuesto", "limite", "categoria", "por categoria"],
  mes: ["semana", "dia", "calendario de vencimientos", "csv", "exportar mes"],
  movimientos: ["detalle", "ratios", "fondo de emergencia", "conciliacion", "duplicados", "semaforo", "filtros", "vistas guardadas"],
  cheque: ["cobro", "paycheck", "quincena", "repartir", "liquidez 14 dias"],
  pasivos: ["deudas", "acreedores", "pagar deuda", "cobranza", "atraso"],
  "pagos-fijos": ["vence", "recibos", "fijos", "pagado"],
  simulador: ["avalancha", "bola de nieve", "pago extra", "estrategia", "libre de deudas"],
  "resumen-metas": ["fondo de emergencia", "colchon", "metas", "etapa"],
  proximos: ["vencimientos", "planes", "futuro", "previsto", "programar"],
  apartar: ["ahorrar para", "apartado"],
  ideas: ["sin fecha", "deseos", "algun dia"],
  anual: ["ano", "historial", "mes a mes", "flujo anual"],
  cuentas: ["saldo", "bancos", "transferencias", "cuenta"],
  balance: ["patrimonio neto", "composicion", "activos"],
  capital: ["inversiones", "equity", "ahorros", "metas de inversion", "posiciones"],
  fondeo: ["prop firm", "prop firms", "evaluaciones", "trading", "pagos de fondeo"],
  panorama: ["todo junto", "resumen general", "paneles", "senales"],
  etapas: ["plan maestro", "estabilidad", "emergencia", "crecimiento"],
  categorias: ["nombres", "mapa de paginas", "grupos"],
  ajustes: ["colores", "apariencia", "conexiones", "preferencias", "actualizaciones", "notificaciones", "sincronizacion", "settings"],
  todas: ["herramientas internas", "inside tools", "por dentro", "herramientas", "fijadas"],
  reglas: ["comercio", "clasificacion", "categorizar", "reglas del banco"],
  "centro-avisos": ["notificaciones", "ocultar avisos", "posponer", "restaurar avisos", "silenciar"],
  "mapa-bancario": ["bancos", "transferencias", "tarjetas", "flujo bancario", "instituciones"],
  guia: ["ayuda", "respaldo", "exportar", "importar", "json", "excel", "empezar de cero", "nombre del hogar"],
  "mapa-financiero": ["liquidez", "liquidez diaria", "calendario", "mapa de cuentas", "proyeccion"],
  "presupuesto-completo": ["presupuesto por semana", "plan de pagos", "semanas", "lineas fijas"],
  "proximos-completo": ["cuotas", "calendario", "programar pagos"],
};

/** Minúsculas y sin acentos: «Límites» y «limites» son lo mismo al buscar. */
export function normaliza(text) {
  return String(text ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const FLUJO_POR_ID = new Map(FLUJOS.map((flujo) => [flujo.id, flujo]));

/** Una entrada por pantalla, en el orden de los flujos. */
export function buildSearchIndex() {
  const orden = new Map();
  FLUJOS.forEach((flujo, i) => flujo.tabs.forEach((id, j) => {
    if (!orden.has(id)) orden.set(id, i * 100 + j);
  }));
  return LIENZOS
    .map((lienzo) => {
      const flujo = FLUJO_POR_ID.get(lienzo.flow);
      const dentro = lienzo.within ? LIENZOS.find((l) => l.id === lienzo.within) : null;
      const donde = dentro ? `${flujo?.label} › ${dentro.label}` : flujo?.label || "";
      const palabras = [
        lienzo.label,
        flujo?.label,
        lienzo.toolHint,
        lienzo.nav?.label,
        ...(PALABRAS[lienzo.id] || []),
      ].filter(Boolean);
      return {
        id: lienzo.id,
        label: lienzo.label,
        where: donde,
        hint: lienzo.toolHint || "",
        path: lienzo.simple,
        rank: orden.has(lienzo.id) ? orden.get(lienzo.id) : 10_000 + (orden.get(lienzo.within) ?? 0),
        label_n: normaliza(lienzo.label),
        keys: palabras.map(normaliza),
        haystack: normaliza(palabras.join(" · ")),
      };
    })
    .sort((a, b) => a.rank - b.rank);
}

/**
 * Filtra el índice de pantallas. Cada palabra de la búsqueda tiene que aparecer
 * en el nombre o en las pistas. Primero lo que empieza igual que el nombre,
 * luego lo que lo contiene, luego una pista idéntica («liquidez» → Mapa
 * financiero antes que «liquidez 14 dias» → Cheque), luego una pista que
 * empieza así, y al final lo que solo coincide en parte.
 *
 * @param {ReturnType<typeof buildSearchIndex>} index
 * @param {string} query
 * @param {number} [limit]
 */
export function searchScreens(index, query, limit = 8) {
  const q = normaliza(query);
  if (!q) return index.slice(0, limit);
  const words = q.split(" ");
  const hits = [];
  for (const item of index) {
    if (!words.every((word) => item.haystack.includes(word) || item.label_n.includes(word))) continue;
    let score = 5;
    if (item.label_n===q) score=-1;
    else if (item.label_n.startsWith(q)) score = 0;
    else if (item.label_n.includes(q)) score = 1;
    else if (item.keys.includes(q)) score = 2;
    else if (item.keys.some((key) => key.startsWith(q))) score = 3;
    else if (item.haystack.includes(q)) score = 4;
    hits.push({ item, score });
  }
  hits.sort((a, b) => a.score - b.score || a.item.rank - b.item.rank);
  return hits.slice(0, limit).map((hit) => hit.item);
}

/** Orden de los grupos de datos en el buscador y en Ctrl+K. */
export const DATA_GROUPS = [
  { kind: "movimiento", label: "Movimientos" },
  { kind: "deuda", label: "Deudas" },
  { kind: "cuenta", label: "Cuentas" },
  { kind: "categoria", label: "Categorías" },
  { kind: "planeado", label: "Gastos planeados" },
  { kind: "meta", label: "Metas" },
  { kind: "vista", label: "Vistas de movimientos" },
];

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const GROUP_TITLE = {
  fijo: "Gasto fijo",
  variable: "Gasto variable",
  ahorro: "Ahorro",
  ingreso: "Ingreso",
  metodo: "Método de pago",
  deuda: "Deuda",
};
const ACCOUNT_KIND = {
  efectivo: "Efectivo",
  banco: "Banco",
  tarjeta: "Tarjeta",
  otro: "Otra cuenta",
};

function monthParts(year, month) {
  const y = Number(year);
  const m = Number(month);
  if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12) return null;
  return { year: y, month: m, name: MESES[m - 1] };
}

function monthFromIso(iso) {
  const match = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const parts = monthParts(match[1], match[2]);
  if (!parts) return null;
  return { ...parts, day: Number(match[3]) };
}

function dateText(iso) {
  const month = monthFromIso(iso);
  if (!month) return "";
  return `${month.day} ${month.name.slice(0, 3)} ${month.year}`;
}

function amountText(amount) {
  if (amount == null || amount === "") return "";
  const cents = exactTransferCents(amount);
  if (cents == null) return "Monto por confirmar";
  const abs = Math.abs(cents) / 100;
  const digits = Number.isInteger(abs) ? 0 : 2;
  const text = abs.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${cents < 0 ? "−" : ""}$${text}`;
}

/** «45.20», «45,20» o «45». Sin signo busca el valor absoluto; con
 * signo incluye el signo del dato. El formato impreso −$45.20 también sirve. */
export function parseAmountWord(word) {
  const match = /^([+−-])?\$?([\d.,]+)$/.exec(String(word || ""));
  if (!match || !/\d/.test(match[2])) return null;
  const raw = match[2];
  const sign = match[1] ? (match[1] === "+" ? 1 : -1) : null;
  let normalized = raw;
  let exact = false;
  if (/^\d{1,3}(?:,\d{3})+\.\d{1,2}$/.test(raw)) {
    normalized = raw.replace(/,/g, "");
    exact = true;
  } else if (/^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(raw)) {
    normalized = raw.replace(/\./g, "").replace(",", ".");
    exact = true;
  } else if (/^\d{1,3}(?:,\d{3})+$/.test(raw) || /^\d{1,3}(?:\.\d{3})+$/.test(raw)) {
    normalized = raw.replace(/[.,]/g, "");
  } else if (/^\d+[.,]\d{1,2}$/.test(raw)) {
    normalized = raw.replace(",", ".");
    exact = true;
  } else if (!/^\d+$/.test(raw)) return null;
  const value = Number(normalized);
  if (exactTransferCents(value) == null) return null;
  return { value, exact, sign };
}

function amountMatches(item, spec) {
  const cents = exactTransferCents(item.amount);
  if (cents == null || (spec.sign != null && Math.sign(cents) !== spec.sign)) return false;
  const target = exactTransferCents(spec.value);
  return target != null && (spec.exact ? Math.abs(cents) === target : Math.trunc(Math.abs(cents) / 100) === Math.trunc(target / 100));
}

function textHas(haystack, word) {
  if (!haystack.includes(word)) return false;
  if (!/^\d/.test(word)) return true;
  // La palabra puede traer metacaracteres («123(»): se escapa antes de la regex.
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^\\d])${escaped}(?:[^\\d]|$)`).test(haystack);
}

function tokenMatches(item, word) {
  const amount = parseAmountWord(word);
  if (amount) return amountMatches(item, amount) || (amount.sign == null && textHas(item.haystack, word));
  if (MESES.includes(word)) return item.month?.name === word || textHas(item.haystack, word);
  if (/^(19|20)\d{2}$/.test(word)) return String(item.month?.year || "") === word || textHas(item.haystack, word);
  return textHas(item.haystack, word);
}

function entry(partial) {
  const bits = [partial.label, partial.where, partial.dateText, ...(partial.extra || [])].filter(Boolean);
  return {
    kind: partial.kind,
    id: `${partial.kind}:${partial.recordId}`,
    recordId: partial.recordId,
    label: partial.label,
    label_n: normaliza(partial.label),
    where: partial.where || "",
    amount: partial.amount ?? null,
    amountText: partial.amountText ?? amountText(partial.amount),
    date: partial.date || "",
    dateText: partial.dateText || "",
    month: partial.month || null,
    path: partial.path,
    classic: partial.classic,
    haystack: normaliza(bits.join(" ")),
  };
}

function txnTitle(txn) {
  return txn.notes || txn.name || (txn.section === "ingreso" ? "Ingreso" : txn.section === "transferencia" || txn.transferGroupId != null ? "Transferencia" : "Gasto");
}

/**
 * Índice de datos del hogar: movimientos de todos los meses (plan e historial),
 * deudas, cuentas, categorías, gastos planeados y metas. No escribe nada.
 */
export function buildDataIndex(state) {
  if (!state) return [];
  const months = [...(state.months?.plan || []), ...(state.months?.history || [])];
  const monthById = new Map(months.map((month) => [month.id, month]));
  const accounts = state.accounts?.rows || [];
  const accountName = new Map(accounts.map((account) => [account.id, account.name]));
  const rows = [];

  for (const block of state.ledger || []) {
    const month = block.month || monthById.get(block.monthId) || {};
    for (const txn of block.transactions || []) {
      if (txn?.id == null) continue;
      const when = monthFromIso(txn.date) || monthParts(month.year, month.month);
      const monthId = txn.monthId ?? month.id;
      if (monthId == null) continue;
      rows.push(entry({
        kind: "movimiento",
        recordId: txn.id,
        label: txnTitle(txn),
        where: month.label || (when ? `${when.name} ${when.year}` : ""),
        amount: txn.amount,
        date: txn.date || "",
        dateText: dateText(txn.date),
        month: when,
        extra: [txn.name, txn.notes, txn.method, accountName.get(txn.accountId), txn.section],
        path: `/plan/mes/${monthId}#mov-${txn.id}`,
        classic: `/mes/${monthId}#mov-${txn.id}`,
      }));
    }
  }

  for (const debt of state.debts?.rows || []) {
    if (debt?.id == null || !debt.name) continue;
    const when = monthFromIso(debt.nextDue);
    rows.push(entry({
      kind: "deuda",
      recordId: debt.id,
      label: debt.name,
      where: "Pasivos",
      amount: debt.currentBalance,
      date: debt.nextDue || "",
      dateText: dateText(debt.nextDue),
      month: when,
      extra: [debt.debtType, debt.status, debt.collector, "deuda", "acreedor"],
      path: `/plan/pasivos#deuda-${debt.id}`,
      classic: `/deudas#deuda-${debt.id}`,
    }));
  }

  for (const account of accounts) {
    if (account?.id == null || !account.name) continue;
    // An explicit missing opening/current balance is not a known number.
    // Older snapshots with only a recorded balance label it as such.
    const unknownOpening = Object.hasOwn(account, "openingBalance") && exactTransferCents(account.openingBalance) == null;
    const hasToday = Object.hasOwn(account, "balanceToday");
    const saldo = unknownOpening ? null : hasToday ? account.balanceToday : account.balance;
    const unknown = exactTransferCents(saldo) == null;
    rows.push(entry({
      kind: "cuenta",
      recordId: account.id,
      label: account.name,
      where: `${ACCOUNT_KIND[account.kind] || "Cuenta"}${!hasToday && !unknown ? " · Saldo registrado" : ""}`,
      amount: unknown ? null : saldo,
      amountText: unknown ? "Saldo de hoy por confirmar" : undefined,
      extra: ["cuenta", account.kind, ACCOUNT_KIND[account.kind]],
      path: `/patrimonio#cuenta-${account.id}`,
      classic: `/cuentas#cuenta-${account.id}`,
    }));
  }

  for (const category of state.categories || []) {
    if (category?.id == null || !category.name) continue;
    rows.push(entry({
      kind: "categoria",
      recordId: category.id,
      label: category.name,
      where: GROUP_TITLE[category.group] || "Categoría",
      extra: ["categoria", category.group, GROUP_TITLE[category.group]],
      path: `/herramientas/categorias#cat-item-${category.id}`,
      classic: `/categorias#cat-item-${category.id}`,
    }));
  }

  const plans = state.plans?.rows || [
    ...(state.plans?.dated || []),
    ...(state.plans?.undated || []),
    ...(state.plans?.incoming || []),
    ...(state.plans?.paid || []),
  ];
  const seenPlans = new Set();
  for (const plan of plans) {
    if (plan?.id == null || seenPlans.has(plan.id)) continue;
    seenPlans.add(plan.id);
    const when = monthFromIso(plan.dueDate || plan.paidDate);
    const dated = Boolean(plan.dueDate);
    rows.push(entry({
      kind: "planeado",
      recordId: plan.id,
      label: plan.name || "Gasto planeado",
      where: plan.paid ? "Confirmado" : dated ? "Próximos" : "Sin fecha",
      amount: plan.amount,
      date: plan.dueDate || plan.paidDate || "",
      dateText: dateText(plan.dueDate || plan.paidDate),
      month: when,
      extra: [plan.category, plan.notes, plan.section, "planeado", "previsto"],
      // Un ingreso esperado sin fecha vive en Próximos (incoming), no en Ideas.
      path: dated || plan.paid || plan.section === "ingreso" ? `/metas#plan-${plan.id}` : `/metas/ideas#plan-${plan.id}`,
      classic: dated || plan.paid || plan.section === "ingreso" ? `/metas#plan-${plan.id}` : `/metas/ideas#plan-${plan.id}`,
    }));
  }

  for (const view of leerLedgerViews(state.settings?.ledgerViews) || []) {
    rows.push(entry({
      kind: "vista",
      recordId: view.id,
      label: view.name,
      where: "Movimientos",
      extra: ["vista", "filtro", "movimientos", view.filter?.query, view.filter?.sectionId],
      path: `/plan/movimientos#${ledgerViewAnchor(view.id)}`,
      classic: `/detalle#${ledgerViewAnchor(view.id)}`,
    }));
  }

  for (const goal of state.investments?.goals?.rows || []) {
    if (goal?.id == null || !goal.name) continue;
    const when = monthFromIso(goal.targetDate);
    rows.push(entry({
      kind: "meta",
      recordId: goal.id,
      label: goal.name,
      where: goal.accountName || "Capital",
      amount: goal.targetAmount,
      date: goal.targetDate || "",
      dateText: dateText(goal.targetDate),
      month: when,
      extra: [goal.notes, "meta", "objetivo"],
      path: `/patrimonio/capital#goal-${goal.id}`,
      classic: `/equity#goal-${goal.id}`,
    }));
  }

  return rows;
}

/**
 * Datos que coinciden con el texto (sin acentos), el monto o el mes.
 * Sin texto no devuelve nada: el buscador vacío sigue mostrando pantallas.
 */
export function searchData(index, query, limit = 36) {
  const q = normaliza(query);
  if (!q) return [];
  const words = q.split(" ").filter(Boolean);
  const hits = [];
  for (const item of index) {
    // Digits inside a multi-word record name (Cuenta QA 38) are text, not
    // an isolated amount filter. Retain strict amount matching for numeric-only queries.
    if (!(words.length>1&&item.label_n.includes(q)) && !words.every((word) => tokenMatches(item, word))) continue;
    const amount = words.length === 1 ? parseAmountWord(words[0]) : null;
    let score = 4;
    if (item.label_n===q) score=-1;
    else if (item.label_n.startsWith(q)) score = 0;
    else if (item.label_n.includes(q)) score = 1;
    else if (amount?.exact && amountMatches(item, amount)) score = 2;
    else if (words.length === 1 && MESES.includes(words[0]) && item.month?.name === words[0]) score = 3;
    hits.push({ item, score });
  }
  hits.sort((a, b) => a.score - b.score || String(b.item.date || "").localeCompare(String(a.item.date || "")) || a.item.label_n.localeCompare(b.item.label_n));
  return hits.slice(0, limit).map((hit) => hit.item);
}

function screenHit(entry) {
  return {
    kind: "pantalla",
    id: `pantalla:${entry.id}`,
    recordId: entry.id,
    label: entry.label,
    where: entry.where,
    amountText: "",
    dateText: "",
    path: entry.path,
    classic: entry.path,
  };
}

/**
 * Pantallas y datos juntos, agrupados. Vacío: las primeras pantallas, como antes.
 */
// Exact record names outrank incidental matches in other groups, while
// generic queries keep the original group order.
export function orderedDataGroups(data,query){
 const q=normaliza(query);
 const exactKinds=new Set(data.filter(item=>item.label_n===q).map(item=>item.kind));
 const prefix=q.split(" ")[0];
 const hinted={cuenta:"cuenta",acreedor:"deuda",deuda:"deuda",meta:"meta",categoria:"categoria",previsto:"planeado",movimiento:"movimiento"}[prefix];
 const score=kind=>exactKinds.has(kind)?(kind===hinted?2:1):0;
 return [...DATA_GROUPS].sort((a,b)=>score(b.kind)-score(a.kind));
}

export function searchPanel(screenIndex, dataIndex, query, { perGroup = 6, screens = 8 } = {}) {
  const q = normaliza(query);
  const groups = [];
  const pages = searchScreens(screenIndex, query, screens).map(screenHit);
  if (pages.length) groups.push({ kind: "pantalla", label: "Pantallas", items: pages });
  if (q) {
    const data = searchData(dataIndex, query, Number.POSITIVE_INFINITY);
    for (const group of orderedDataGroups(data,q)) {
      const items = data.filter((item) => item.kind === group.kind).slice(0, perGroup);
      if (items.length) groups.push({ kind: group.kind, label: group.label, items });
    }
  }
  return { groups, flat: groups.flatMap((group) => group.items) };
}
