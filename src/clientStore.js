import { planBatch } from "../server/txnBatch.js";
/**
 * Client-side model + CRUD for GitHub Pages (static hosting).
 * Same finance math as the Node server; uses a session cache for authenticated Pages.
 */
import { initialData } from "../server/initial.js";
import { asDate, isoDate, compute, monthLabel, optionalBudgetWeek, weekOf } from "../server/finance.js";

const STORAGE_KEY = "panel-financiero-model-v1";
const HOUSEHOLD_ID = 1;

const SECTIONS = new Set(["ingreso", "fijo", "variable", "ahorro", "deuda"]);
const ACCOUNT_KINDS = new Set(["efectivo", "banco", "tarjeta", "otro"]);
const PROP_STATUSES = new Set(["activa", "aprobada", "pagada", "quemada"]);
const ASSET_CLASSES = new Set(["efectivo_broker", "acciones", "fondos", "crypto", "otro"]);
const GROUPS = new Set(["fijo", "variable", "ahorro", "ingreso", "metodo"]);
const BUDGET_GROUPS = new Set(["ingreso", "fijo", "variable", "ahorro", "deuda"]);

function fail(message) {
  throw new Error(message);
}

function isEmpty(value) {
  return value == null || value === "";
}

function optionalNumber(value) {
  if (isEmpty(value)) return null;
  let text = String(value).trim().replace(/\s/g, "");
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) text = text.replace(/,/g, "");
  else text = text.replace(",", ".");
  const number = Number(text);
  if (!Number.isFinite(number)) fail("Número no válido");
  return number;
}

function optionalText(value) {
  if (isEmpty(value)) return null;
  return String(value);
}

function optionalDate(value) {
  if (isEmpty(value)) return null;
  const text = String(value).slice(0, 10);
  if (text !== isoDate(asDate(text))) fail("Fecha no válida");
  return text;
}

function optionalDay(value) {
  if (isEmpty(value)) return null;
  const day = Number(value);
  if (!Number.isInteger(day) || day < 1 || day > 31) fail("El día tiene que estar entre 1 y 31");
  return day;
}

function nextId(rows) {
  let max = 0;
  for (const row of rows) {
    if (row.id > max) max = row.id;
  }
  return max + 1;
}

function seedToModel(data) {
  const household = { id: HOUSEHOLD_ID, name: data.settings.householdName || "Mi hogar" };
  const settings = {
    monthChoice: data.settings.monthChoice || "AUTO",
    extraPayment: data.settings.extraPayment ?? null,
    strategy: data.settings.strategy || "Avalancha",
    windowDays: data.settings.windowDays || 30,
    emergencyFund: data.settings.emergencyFund ?? null,
  };
  const categories = data.categories.map((category, index) => ({
    id: index + 1,
    group: category.group,
    name: category.name,
    sortOrder: category.sortOrder,
  }));
  const debts = data.debts.map((debt, index) => ({
    id: index + 1,
    name: debt.name,
    debtType: debt.debtType ?? null,
    originalBalance: debt.originalBalance ?? null,
    currentBalance: debt.currentBalance ?? null,
    apr: debt.apr ?? null,
    minPayment: debt.minPayment ?? null,
    dueDay: debt.dueDay ?? null,
    status: debt.status ?? null,
    notes: debt.notes ?? null,
    inCollection: debt.inCollection ?? null,
    collector: debt.collector ?? null,
    collectionDate: debt.collectionDate ?? null,
    settlementOffer: debt.settlementOffer ?? null,
    settlementDeadline: debt.settlementDeadline ?? null,
    decision: debt.decision ?? null,
    sourceRow: debt.sourceRow,
    sortOrder: debt.sortOrder,
  }));
  const budgetLines = data.budget.map((line, index) => ({
    id: index + 1,
    group: line.group,
    name: line.name,
    monthlyAmount: line.monthlyAmount ?? null,
    dueDay: line.dueDay ?? null,
    week: line.week == null ? null : Number(line.week),
    sortOrder: line.sortOrder,
  }));
  const months = data.months.map((month, index) => ({
    id: index + 1,
    label: month.label,
    year: month.year,
    month: month.month,
    kind: month.kind,
    sortOrder: month.sortOrder,
  }));
  const monthIds = new Map(months.map((month) => [month.label, month.id]));
  const txns = data.transactions.map((txn, index) => ({
    id: index + 1,
    monthId: monthIds.get(txn.monthLabel),
    week: txn.week,
    section: txn.section,
    name: txn.name ?? null,
    date: txn.date ?? null,
    amount: txn.amount ?? null,
    notes: txn.notes ?? null,
    paid: txn.paid ? 1 : null,
    method: txn.method ?? null,
    sortOrder: txn.sortOrder,
    accountId: null,
    transferGroupId: null,
    transferLeg: null,
  }));
  const manualPayments = data.manualPayments.map((payment, index) => ({
    id: index + 1,
    debtName: payment.debtName ?? null,
    date: payment.date ?? null,
    amount: payment.amount ?? null,
    notes: payment.notes ?? null,
    sortOrder: index + 1,
  }));
  return {
    household,
    settings,
    categories,
    debts,
    budgetLines,
    months,
    accounts: [],
    propEvals: [],
    investmentAccounts: [],
    investments: [],
    investmentGoals: [],
    savings: [],
    txns,
    manualPayments,
  };
}

function clone(value) {
  return structuredClone(value);
}

function migrateModel(model) {
  if (!Array.isArray(model.accounts)) model.accounts = [];
  if (!Array.isArray(model.propEvals)) model.propEvals = [];
  if (!Array.isArray(model.investmentAccounts)) model.investmentAccounts = [];
  if (!Array.isArray(model.investments)) model.investments = [];
  if (!Array.isArray(model.investmentGoals)) model.investmentGoals = [];
  if (!Array.isArray(model.savings)) model.savings = [];
  for (const txn of model.txns || []) {
    if (!("accountId" in txn)) txn.accountId = null;
    if (!("transferGroupId" in txn)) txn.transferGroupId = null;
    if (!("transferLeg" in txn)) txn.transferLeg = null;
  }
  for (const row of model.investments) {
    if (!("investmentAccountId" in row)) row.investmentAccountId = null;
  }
  for (const line of model.budgetLines || []) {
    if (!("week" in line)) line.week = null;
    else if (line.week != null) line.week = Number(line.week);
  }
  return model;
}

let remote = null;
let cached = null;
let revision = 0;
let pending = false;
let session = 0;
let locked = false;

export function lockStore() {
  session++;
  locked = true;
  cached = null;
  remote = null;
  revision = 0;
}

export function validateModel(input) {
  const model = clone(input);
  const object = value => value && typeof value === "object" && !Array.isArray(value);
  if (!object(model?.household) || typeof model.household.name !== "string" || !object(model.settings)) fail("Hogar no válido");
  for (const key of ["emergencyFund", "extraPayment", "windowDays"]) {
    if (model.settings[key] != null && !Number.isFinite(model.settings[key])) fail("Ajuste numérico inválido");
  }
  const optional = ["accounts", "propEvals", "investmentAccounts", "investments", "investmentGoals", "savings"];
  const required = ["months", "debts", "categories", "budgetLines", "txns", "manualPayments"];
  for (const key of [...required, ...optional]) {
    if (optional.includes(key) && !(key in model)) continue;
    const rows = model[key];
    if (!Array.isArray(rows)) fail("Falta una lista válida de " + key);
    const seen = new Set();
    for (const row of rows) {
      if (!object(row) || !Number.isSafeInteger(row.id) || row.id <= 0 || seen.has(row.id)) fail("Identificador inválido en " + key);
      seen.add(row.id);
      for (const value of Object.values(row)) {
        if (value !== null && !["number","string","boolean"].includes(typeof value)) fail("Campo inválido en " + key);
      }
      if (row.name != null && typeof row.name !== "string") fail("Nombre no válido");
      for (const field of ["amount","currentBalance","originalBalance","apr","minPayment","monthlyAmount","openingBalance","settlementOffer","cost","payoutAmount","targetAmount","currentValue","costBasis","balance"]) {
        if (row[field] != null && !Number.isFinite(row[field])) fail("Importe inválido en " + key);
      }
    }
  }
  const months = new Set(model.months.map(m => m.id));
  if (model.txns.some(t => !months.has(t.monthId))) fail("Movimiento sin mes");
  migrateModel(model);
  const accounts = new Set(model.accounts.map(row => row.id));
  const investments = new Set(model.investmentAccounts.map(row => row.id));
  for (const row of [...model.investments, ...model.investmentGoals]) {
    if (row.investmentAccountId != null && !investments.has(row.investmentAccountId)) fail("Cuenta de inversión inexistente");
  }
  for (const txn of model.txns) {
    if (txn.accountId != null && !accounts.has(txn.accountId)) fail("Cuenta de movimiento inexistente");
    if (!SECTIONS.has(txn.section) && txn.section !== "transferencia") fail("Sección desconocida");
    if (![1,2,3,4].includes(txn.week)) fail("Semana no válida");
  }
  const groups = new Map();
  for (const row of model.txns) {
    if (row.section !== "transferencia" && row.transferGroupId == null && row.transferLeg == null) continue;
    const key = row.transferGroupId;
    if (row.section !== "transferencia" || !Number.isSafeInteger(key) || key < 1 ||
        row.accountId == null || !(row.amount > 0)) fail("Transferencia inválida");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  for (const legs of groups.values()) {
    const a = legs.find(row => row.transferLeg === "out");
    const b = legs.find(row => row.transferLeg === "in");
    if (legs.length !== 2 || !a || !b || a.accountId === b.accountId ||
        ["amount", "date", "week", "monthId"].some(key => a[key] !== b[key])) {
      fail("Transferencia incompleta o descuadrada");
    }
  }
  statePayload(model);
  return model;
}

export function findDuplicates(txns) {
  const seen = new Map(), pairs = [];
  for (const t of txns) {
    if (!t.date || !t.name || t.amount == null || t.transferGroupId != null || t.section === "transferencia") continue;
    const key = JSON.stringify([t.date, t.section, t.name.trim().toLowerCase(), t.amount, t.accountId ?? null]);
    if (seen.has(key)) pairs.push([seen.get(key), t]);
    else seen.set(key, t);
  }
  return pairs;
}

export function previewBackup(input) {
  const model = validateModel(input);
  const { balance } = statePayload(model);
  return {
    model,
    revision,
    counts: [model.debts.length, model.accounts.length, model.txns.length, findDuplicates(model.txns).length],
    amounts: [balance.debts, balance.liquid, balance.savings, balance.investments, balance.netWorth],
  };
}

export function connectStore(adapter, latest) {
  const next = latest ? validateModel(latest.model) : seedToModel(initialData());
  session++;
  locked = false;
  cached = next;
  revision = latest?.revision ?? 0;
  remote = adapter;
}

export function currentRevision() {
  return revision;
}

export async function refreshStore() {
  if (!remote || pending) fail("Espera a que termine el guardado.");
  const epoch = session;
  const start = revision;
  const source = remote;
  const latest = await source.read();
  if (session !== epoch || pending || revision !== start || remote !== source) fail("El panel cambió durante la consulta. Vuelve a sincronizar.");
  if (!latest && start === 0) return false;
  if (!Number.isSafeInteger(latest?.revision) || latest.revision < start) fail("Versión remota inválida. Se conservó la vista actual.");
  if (latest.revision === start) return false;
  connectStore(source, latest);
  return true;
}

export function previewLegacy() {
  const raw = legacyData();
  if (raw === null) fail("No hay datos anteriores en este navegador.");
  try {
    return previewBackup(JSON.parse(raw));
  } catch {
    fail("No se pudo interpretar la copia local. Se conservó intacta.");
  }
}

export function legacyData() {
  return localStorage.getItem(STORAGE_KEY);
}

function loadModel() {
  if (locked) fail("Sesión cerrada");
  if (remote) return clone(cached);
  const raw = legacyData();
  if (raw !== null) return validateModel(JSON.parse(raw));
  return seedToModel(initialData());
}

async function commit(model, result) {
  if (locked) fail("Sesión cerrada");
  const epoch = session;
  if (pending) fail("Hay otro guardado en curso. Espera y vuelve a intentar.");
  const payload = result ?? statePayload(model);
  if (remote) {
    pending = true;
    try {
      await remote.insert(revision + 1, model);
      if (session !== epoch) fail("La sesión cambió durante el guardado.");
      cached = model;
      revision++;
    } finally { pending = false; }
  } else {
    const raw = legacyData();
    if (raw !== null) localStorage.setItem(STORAGE_KEY + "-previous", raw);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(model));
  }
  return payload;
}

function requireAccount(model, value) {
  if (isEmpty(value)) return null;
  const id = Number(value);
  if (!Number.isInteger(id) || !model.accounts.some((account) => account.id === id)) fail("Cuenta no válida");
  return id;
}

function requireInvestmentAccount(model, value) {
  if (isEmpty(value)) return null;
  const id = Number(value);
  if (!Number.isInteger(id) || !model.investmentAccounts.some((account) => account.id === id)) {
    fail("Cuenta de inversión no válida");
  }
  return id;
}

function statePayload(model, extra = {}) {
  const state = compute(model, new Date());
  return {
    ...state,
    household: model.household,
    settings: model.settings,
    manualPayments: model.manualPayments,
    ...extra,
  };
}

function renameUses(model, oldName, newName, { section = null } = {}) {
  if (!oldName || oldName === newName) return;
  if (section) {
    for (const txn of model.txns) {
      if (txn.section === section && txn.name === oldName) txn.name = newName;
    }
    for (const line of model.budgetLines) {
      if (line.group === section && line.name === oldName) line.name = newName;
    }
    return;
  }
  for (const txn of model.txns) {
    if (txn.name === oldName) txn.name = newName;
  }
  for (const payment of model.manualPayments) {
    if (payment.debtName === oldName) payment.debtName = newName;
  }
  for (const line of model.budgetLines) {
    if (line.name === oldName) line.name = newName;
  }
  for (const category of model.categories) {
    if (category.name === oldName) category.name = newName;
  }
}

function mutate(fn) {
  const model = loadModel();
  const result = fn(model);
  return commit(model, result);
}

export const clientApi = {
  isClientStore: true,

  exportModel() {
    return clone(loadModel());
  },

  restore(model, expected = revision) {
    if (expected !== revision) fail("Hay cambios desde la vista previa. Revisa la copia otra vez.");
    return commit(validateModel(model));
  },

  resetToSeed() {
    const model = seedToModel(initialData());
    return commit(model);
  },

  state() {
    return Promise.resolve(statePayload(loadModel()));
  },

  patchSettings(body = {}) {
    return Promise.resolve(mutate((model) => {
      if ("monthChoice" in body) {
        let monthChoice = String(body.monthChoice || "AUTO");
        if (monthChoice !== "AUTO") {
          const month = model.months.find((row) => row.label === monthChoice && row.kind === "plan");
          if (!month) fail("Ese mes no está en el plan");
        }
        model.settings.monthChoice = monthChoice;
      }
      if ("extraPayment" in body) {
        const extra = optionalNumber(body.extraPayment);
        if (extra != null && extra < 0) fail("El pago extra no puede ser negativo");
        model.settings.extraPayment = extra;
      }
      if ("strategy" in body) {
        if (!["Avalancha", "Bola de nieve"].includes(body.strategy)) fail("Estrategia no válida");
        model.settings.strategy = body.strategy;
      }
      if ("windowDays" in body) {
        const days = Number(body.windowDays);
        if (!Number.isInteger(days) || days < 1 || days > 366) fail("La ventana tiene que estar entre 1 y 366 días");
        model.settings.windowDays = days;
      }
      if ("emergencyFund" in body) {
        const emergency = optionalNumber(body.emergencyFund);
        if (emergency != null && emergency < 0) fail("El fondo no puede ser negativo");
        model.settings.emergencyFund = emergency;
      }
      if ("householdName" in body) {
        const name = String(body.householdName || "").trim();
        if (!name) fail("El hogar necesita un nombre");
        model.household.name = name;
      }
    }));
  },

  createDebt(body = {}) {
    return Promise.resolve(mutate((model) => {
      const name = String(body.name || "").trim();
      if (!name) fail("Escribe el nombre de la deuda");
      if (model.debts.some((debt) => debt.name === name)) fail("Ya existe una deuda con ese nombre");
      const sourceRow = Math.max(17, ...model.debts.map((debt) => debt.sourceRow || 0)) + 1;
      const sortOrder = Math.max(0, ...model.debts.map((debt) => debt.sortOrder || 0)) + 1;
      model.debts.push({
        id: nextId(model.debts),
        name,
        debtType: null,
        originalBalance: null,
        currentBalance: null,
        apr: null,
        minPayment: null,
        dueDay: null,
        status: null,
        notes: null,
        inCollection: null,
        collector: null,
        collectionDate: null,
        settlementOffer: null,
        settlementDeadline: null,
        decision: null,
        sourceRow,
        sortOrder,
      });
    }));
  },

  patchDebt(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const debt = model.debts.find((row) => row.id === Number(id));
      if (!debt) fail("No encontré esa deuda");
      if ("name" in body) {
        const name = String(body.name || "").trim();
        if (!name) fail("El nombre no puede quedar vacío");
        if (model.debts.some((row) => row.name === name && row.id !== debt.id)) fail("Ya existe una deuda con ese nombre");
        if (name !== debt.name) renameUses(model, debt.name, name);
        debt.name = name;
      }
      if ("debtType" in body) debt.debtType = optionalText(body.debtType);
      if ("originalBalance" in body) debt.originalBalance = optionalNumber(body.originalBalance);
      if ("currentBalance" in body) debt.currentBalance = optionalNumber(body.currentBalance);
      if ("apr" in body) debt.apr = optionalNumber(body.apr);
      if ("minPayment" in body) debt.minPayment = optionalNumber(body.minPayment);
      if ("dueDay" in body) debt.dueDay = optionalDay(body.dueDay);
      if ("status" in body) debt.status = optionalText(body.status);
      if ("notes" in body) debt.notes = optionalText(body.notes);
      if ("inCollection" in body) {
        if (isEmpty(body.inCollection)) debt.inCollection = null;
        else if (!["No", "Sí"].includes(body.inCollection)) fail("En colección usa Sí o No");
        else debt.inCollection = body.inCollection;
      }
      if ("collector" in body) debt.collector = optionalText(body.collector);
      if ("collectionDate" in body) debt.collectionDate = optionalDate(body.collectionDate);
      if ("settlementOffer" in body) debt.settlementOffer = optionalNumber(body.settlementOffer);
      if ("settlementDeadline" in body) debt.settlementDeadline = optionalDate(body.settlementDeadline);
      if ("decision" in body) debt.decision = optionalText(body.decision);
    }));
  },

  deleteDebt(id) {
    return Promise.resolve(mutate((model) => {
      model.debts = model.debts.filter((debt) => debt.id !== Number(id));
    }));
  },

  createCategory(body = {}) {
    return Promise.resolve(mutate((model) => {
      const group = body.group;
      const name = String(body.name || "").trim();
      if (!GROUPS.has(group)) fail("Grupo de categoría no válido");
      if (!name) fail("Escribe el nombre");
      if (model.categories.some((category) => category.group === group && category.name === name)) fail("Esa categoría ya existe");
      const sortOrder = Math.max(0, ...model.categories.filter((category) => category.group === group).map((category) => category.sortOrder || 0)) + 1;
      model.categories.push({ id: nextId(model.categories), group, name, sortOrder });
    }));
  },

  patchCategory(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const category = model.categories.find((row) => row.id === Number(id));
      if (!category) fail("No encontré esa categoría");
      const name = String(body.name || "").trim();
      if (!name) fail("El nombre no puede quedar vacío");
      if (name !== category.name) {
        if (model.categories.some((row) => row.group === category.group && row.name === name && row.id !== category.id)) {
          fail("Esa categoría ya existe");
        }
        if (category.group === "metodo") {
          for (const txn of model.txns) {
            if (txn.method === category.name) txn.method = name;
          }
        } else {
          renameUses(model, category.name, name, { section: category.group });
        }
      }
      category.name = name;
    }));
  },

  deleteCategory(id) {
    return Promise.resolve(mutate((model) => {
      model.categories = model.categories.filter((category) => category.id !== Number(id));
    }));
  },

  createBudget(body = {}) {
    return Promise.resolve(mutate((model) => {
      const group = body.group;
      const name = String(body.name || "").trim();
      if (!BUDGET_GROUPS.has(group)) fail("Grupo de presupuesto no válido");
      if (!name) fail("Escribe la categoría");
      const week = "week" in body ? optionalBudgetWeek(body.week) : null;
      if ("week" in body && body.week != null && body.week !== "" && week == null) {
        fail("La semana tiene que ser 1, 2, 3 o 4");
      }
      const sortOrder = Math.max(0, ...model.budgetLines.filter((line) => line.group === group).map((line) => line.sortOrder || 0)) + 1;
      model.budgetLines.push({
        id: nextId(model.budgetLines),
        group,
        name,
        monthlyAmount: optionalNumber(body.monthlyAmount),
        dueDay: group === "fijo" ? optionalDay(body.dueDay) : null,
        week,
        sortOrder,
      });
    }));
  },

  patchBudget(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const line = model.budgetLines.find((row) => row.id === Number(id));
      if (!line) fail("No encontré esa línea");
      const name = "name" in body ? String(body.name || "").trim() : line.name;
      if (!name) fail("La categoría no puede quedar vacía");
      line.name = name;
      if ("monthlyAmount" in body) line.monthlyAmount = optionalNumber(body.monthlyAmount);
      if (line.group === "fijo" && "dueDay" in body) line.dueDay = optionalDay(body.dueDay);
      if ("week" in body) {
        const week = optionalBudgetWeek(body.week);
        if (body.week != null && body.week !== "" && week == null) fail("La semana tiene que ser 1, 2, 3 o 4");
        line.week = week;
      }
    }));
  },

  deleteBudget(id) {
    return Promise.resolve(mutate((model) => {
      model.budgetLines = model.budgetLines.filter((line) => line.id !== Number(id));
    }));
  },

  createMonth(body = {}) {
    return Promise.resolve(mutate((model) => {
      const year = Number(body.year);
      const month = Number(body.month);
      const kind = body.kind === "history" ? "history" : "plan";
      if (!Number.isInteger(year) || year < 2000 || year > 2100) fail("Año no válido");
      if (!Number.isInteger(month) || month < 1 || month > 12) fail("Mes no válido");
      const label = kind === "history" ? `Hist ${monthLabel(year, month)}` : monthLabel(year, month);
      if (model.months.some((row) => row.label === label)) fail("Ese mes ya existe");
      const sortOrder = year * 100 + month + (kind === "history" ? 100000 : 0);
      const created = { id: nextId(model.months), label, year, month, kind, sortOrder };
      model.months.push(created);
      return statePayload(model, { createdMonthId: created.id });
    }));
  },

  deleteMonth(id) {
    return Promise.resolve(mutate((model) => {
      const monthId = Number(id);
      model.txns = model.txns.filter((txn) => txn.monthId !== monthId);
      model.months = model.months.filter((month) => month.id !== monthId);
    }));
  },

  createAccount(body = {}) {
    return Promise.resolve(mutate((model) => {
      const name = String(body.name || "").trim();
      if (!name) fail("Ponle nombre a la cuenta");
      const kind = body.kind || "otro";
      if (!ACCOUNT_KINDS.has(kind)) fail("Tipo de cuenta no válido");
      const sortOrder = Math.max(0, ...model.accounts.map((account) => account.sortOrder || 0)) + 1;
      model.accounts.push({
        id: nextId(model.accounts),
        name,
        kind,
        openingBalance: optionalNumber(body.openingBalance),
        sortOrder,
      });
    }));
  },

  patchAccount(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const account = model.accounts.find((row) => row.id === Number(id));
      if (!account) fail("No encontré esa cuenta");
      if ("name" in body) {
        const name = String(body.name || "").trim();
        if (!name) fail("Ponle nombre a la cuenta");
        account.name = name;
      }
      if ("kind" in body) {
        if (!ACCOUNT_KINDS.has(body.kind)) fail("Tipo de cuenta no válido");
        account.kind = body.kind;
      }
      if ("openingBalance" in body) account.openingBalance = optionalNumber(body.openingBalance);
    }));
  },

  deleteAccount(id) {
    return Promise.resolve(mutate((model) => {
      const accountId = Number(id);
      if (!model.accounts.some((account) => account.id === accountId)) fail("No encontré esa cuenta");
      if (model.txns.some((txn) => txn.accountId === accountId)) {
        fail("Quita o cambia los movimientos de esa cuenta antes de borrarla");
      }
      model.accounts = model.accounts.filter((account) => account.id !== accountId);
    }));
  },

  createPropEval(body = {}) {
    return Promise.resolve(mutate((model) => {
      const firmName = String(body.firmName || "").trim();
      if (!firmName) fail("Pon el nombre de la prop firm");
      const status = body.status || "activa";
      if (!PROP_STATUSES.has(status)) fail("Estado no válido");
      const sortOrder = Math.max(0, ...model.propEvals.map((row) => row.sortOrder || 0)) + 1;
      model.propEvals.push({
        id: nextId(model.propEvals),
        firmName,
        label: optionalText(body.label),
        cost: optionalNumber(body.cost),
        purchaseDate: optionalDate(body.purchaseDate),
        status,
        payoutAmount: optionalNumber(body.payoutAmount),
        payoutDate: optionalDate(body.payoutDate),
        notes: optionalText(body.notes),
        sortOrder,
      });
    }));
  },

  patchPropEval(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const row = model.propEvals.find((item) => item.id === Number(id));
      if (!row) fail("No encontré esa evaluación");
      if ("firmName" in body) {
        const firmName = String(body.firmName || "").trim();
        if (!firmName) fail("Pon el nombre de la prop firm");
        row.firmName = firmName;
      }
      if ("label" in body) row.label = optionalText(body.label);
      if ("cost" in body) row.cost = optionalNumber(body.cost);
      if ("purchaseDate" in body) row.purchaseDate = optionalDate(body.purchaseDate);
      if ("status" in body) {
        if (!PROP_STATUSES.has(body.status)) fail("Estado no válido");
        row.status = body.status;
      }
      if ("payoutAmount" in body) row.payoutAmount = optionalNumber(body.payoutAmount);
      if ("payoutDate" in body) row.payoutDate = optionalDate(body.payoutDate);
      if ("notes" in body) row.notes = optionalText(body.notes);
    }));
  },

  deletePropEval(id) {
    return Promise.resolve(mutate((model) => {
      const before = model.propEvals.length;
      model.propEvals = model.propEvals.filter((row) => row.id !== Number(id));
      if (model.propEvals.length === before) fail("No encontré esa evaluación");
    }));
  },

  createInvestmentAccount(body = {}) {
    return Promise.resolve(mutate((model) => {
      const name = String(body.name || "").trim();
      if (!name) fail("Ponle nombre a la cuenta de inversión");
      const sortOrder = Math.max(0, ...model.investmentAccounts.map((row) => row.sortOrder || 0)) + 1;
      model.investmentAccounts.push({
        id: nextId(model.investmentAccounts),
        name,
        notes: optionalText(body.notes),
        sortOrder,
      });
    }));
  },

  patchInvestmentAccount(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const row = model.investmentAccounts.find((item) => item.id === Number(id));
      if (!row) fail("No encontré esa cuenta de inversión");
      if ("name" in body) {
        const name = String(body.name || "").trim();
        if (!name) fail("Ponle nombre a la cuenta de inversión");
        row.name = name;
      }
      if ("notes" in body) row.notes = optionalText(body.notes);
    }));
  },

  deleteInvestmentAccount(id) {
    return Promise.resolve(mutate((model) => {
      const accountId = Number(id);
      const before = model.investmentAccounts.length;
      model.investmentAccounts = model.investmentAccounts.filter((row) => row.id !== accountId);
      if (model.investmentAccounts.length === before) fail("No encontré esa cuenta de inversión");
      for (const row of model.investments) {
        if (row.investmentAccountId === accountId) row.investmentAccountId = null;
      }
      for (const goal of model.investmentGoals) {
        if (goal.investmentAccountId === accountId) goal.investmentAccountId = null;
      }
    }));
  },

  createInvestmentGoal(body = {}) {
    return Promise.resolve(mutate((model) => {
      const name = String(body.name || "").trim();
      if (!name) fail("Ponle nombre a la meta");
      const targetAmount = optionalNumber(body.targetAmount);
      if (targetAmount == null || targetAmount <= 0) fail("La meta necesita un monto mayor que cero");
      const sortOrder = Math.max(0, ...model.investmentGoals.map((row) => row.sortOrder || 0)) + 1;
      model.investmentGoals.push({
        id: nextId(model.investmentGoals),
        name,
        targetAmount,
        targetDate: optionalDate(body.targetDate),
        investmentAccountId: requireInvestmentAccount(model, body.investmentAccountId),
        notes: optionalText(body.notes),
        sortOrder,
      });
    }));
  },

  patchInvestmentGoal(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const row = model.investmentGoals.find((item) => item.id === Number(id));
      if (!row) fail("No encontré esa meta");
      if ("name" in body) {
        const name = String(body.name || "").trim();
        if (!name) fail("Ponle nombre a la meta");
        row.name = name;
      }
      if ("targetAmount" in body) {
        const targetAmount = optionalNumber(body.targetAmount);
        if (targetAmount == null || targetAmount <= 0) fail("La meta necesita un monto mayor que cero");
        row.targetAmount = targetAmount;
      }
      if ("targetDate" in body) row.targetDate = optionalDate(body.targetDate);
      if ("investmentAccountId" in body) row.investmentAccountId = requireInvestmentAccount(model, body.investmentAccountId);
      if ("notes" in body) row.notes = optionalText(body.notes);
    }));
  },

  deleteInvestmentGoal(id) {
    return Promise.resolve(mutate((model) => {
      const before = model.investmentGoals.length;
      model.investmentGoals = model.investmentGoals.filter((row) => row.id !== Number(id));
      if (model.investmentGoals.length === before) fail("No encontré esa meta");
    }));
  },

  createInvestment(body = {}) {
    return Promise.resolve(mutate((model) => {
      const name = String(body.name || "").trim();
      if (!name) fail("Ponle nombre a la inversión");
      const assetClass = body.assetClass || "otro";
      if (!ASSET_CLASSES.has(assetClass)) fail("Clase de activo no válida");
      const sortOrder = Math.max(0, ...model.investments.map((row) => row.sortOrder || 0)) + 1;
      model.investments.push({
        id: nextId(model.investments),
        name,
        assetClass,
        currentValue: optionalNumber(body.currentValue),
        costBasis: optionalNumber(body.costBasis),
        notes: optionalText(body.notes),
        sortOrder,
        investmentAccountId: requireInvestmentAccount(model, body.investmentAccountId),
      });
    }));
  },

  patchInvestment(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const row = model.investments.find((item) => item.id === Number(id));
      if (!row) fail("No encontré esa inversión");
      if ("name" in body) {
        const name = String(body.name || "").trim();
        if (!name) fail("Ponle nombre a la inversión");
        row.name = name;
      }
      if ("assetClass" in body) {
        if (!ASSET_CLASSES.has(body.assetClass)) fail("Clase de activo no válida");
        row.assetClass = body.assetClass;
      }
      if ("currentValue" in body) row.currentValue = optionalNumber(body.currentValue);
      if ("costBasis" in body) row.costBasis = optionalNumber(body.costBasis);
      if ("notes" in body) row.notes = optionalText(body.notes);
      if ("investmentAccountId" in body) row.investmentAccountId = requireInvestmentAccount(model, body.investmentAccountId);
    }));
  },

  deleteInvestment(id) {
    return Promise.resolve(mutate((model) => {
      const before = model.investments.length;
      model.investments = model.investments.filter((row) => row.id !== Number(id));
      if (model.investments.length === before) fail("No encontré esa inversión");
    }));
  },

  createSaving(body = {}) {
    return Promise.resolve(mutate((model) => {
      const name = String(body.name || "").trim();
      if (!name) fail("Ponle nombre al ahorro");
      const sortOrder = Math.max(0, ...model.savings.map((row) => row.sortOrder || 0)) + 1;
      model.savings.push({
        id: nextId(model.savings),
        name,
        balance: optionalNumber(body.balance),
        apr: optionalNumber(body.apr),
        notes: optionalText(body.notes),
        sortOrder,
      });
    }));
  },

  patchSaving(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const row = model.savings.find((item) => item.id === Number(id));
      if (!row) fail("No encontré ese ahorro");
      if ("name" in body) {
        const name = String(body.name || "").trim();
        if (!name) fail("Ponle nombre al ahorro");
        row.name = name;
      }
      if ("balance" in body) row.balance = optionalNumber(body.balance);
      if ("apr" in body) row.apr = optionalNumber(body.apr);
      if ("notes" in body) row.notes = optionalText(body.notes);
    }));
  },

  deleteSaving(id) {
    return Promise.resolve(mutate((model) => {
      const before = model.savings.length;
      model.savings = model.savings.filter((row) => row.id !== Number(id));
      if (model.savings.length === before) fail("No encontré ese ahorro");
    }));
  },

  createTransfer(body = {}) {
    return Promise.resolve(mutate((model) => {
      const fromAccountId = requireAccount(model, body.fromAccountId);
      const toAccountId = requireAccount(model, body.toAccountId);
      if (fromAccountId == null || toAccountId == null) fail("Elige cuenta de origen y destino");
      if (fromAccountId === toAccountId) fail("Origen y destino tienen que ser distintas");
      const amount = optionalNumber(body.amount);
      if (amount == null || amount <= 0) fail("El monto tiene que ser mayor que cero");
      const monthId = Number(body.monthId);
      const month = model.months.find((row) => row.id === monthId);
      if (!month) fail("Mes no válido");
      const date = optionalDate(body.date);
      let week = Number(body.week);
      if (date) {
        const fromDate = weekOf(asDate(date), month.year, month.month);
        if (fromDate) week = fromDate;
      }
      if (![1, 2, 3, 4].includes(week)) fail("Semana no válida");
      const notes = optionalText(body.notes);
      const fromName = model.accounts.find((account) => account.id === fromAccountId).name;
      const toName = model.accounts.find((account) => account.id === toAccountId).name;
      const transferGroupId = Math.max(0, ...model.txns.map((txn) => txn.transferGroupId || 0)) + 1;
      const sortOrder = Math.max(0, ...model.txns.filter((txn) => txn.monthId === monthId && txn.week === week && txn.section === "transferencia").map((txn) => txn.sortOrder || 0)) + 1;
      model.txns.push({
        id: nextId(model.txns),
        monthId,
        week,
        section: "transferencia",
        name: `→ ${toName}`,
        date,
        amount,
        notes,
        paid: null,
        method: null,
        sortOrder,
        accountId: fromAccountId,
        transferGroupId,
        transferLeg: "out",
      });
      model.txns.push({
        id: nextId(model.txns),
        monthId,
        week,
        section: "transferencia",
        name: `← ${fromName}`,
        date,
        amount,
        notes,
        paid: null,
        method: null,
        sortOrder: sortOrder + 1,
        accountId: toAccountId,
        transferGroupId,
        transferLeg: "in",
      });
    }));
  },

  deleteTransfer(groupId) {
    return Promise.resolve(mutate((model) => {
      const id = Number(groupId);
      const before = model.txns.length;
      model.txns = model.txns.filter((txn) => txn.transferGroupId !== id);
      if (model.txns.length === before) fail("No encontré esa transferencia");
    }));
  },

  createTxn(body = {}) {
    return Promise.resolve(mutate((model) => {
      const monthId = Number(body.monthId);
      const week = Number(body.week);
      const section = body.section;
      if (!model.months.some((month) => month.id === monthId)) fail("Mes no válido");
      if (![1, 2, 3, 4].includes(week)) fail("Semana no válida");
      if (!SECTIONS.has(section)) fail("Sección no válida");
      const sortOrder = Math.max(0, ...model.txns.filter((txn) => txn.monthId === monthId && txn.week === week && txn.section === section).map((txn) => txn.sortOrder || 0)) + 1;
      model.txns.push({
        id: nextId(model.txns),
        monthId,
        week,
        section,
        name: optionalText(body.name),
        date: optionalDate(body.date),
        amount: optionalNumber(body.amount),
        notes: optionalText(body.notes),
        paid: body.paid ? 1 : null,
        method: optionalText(body.method),
        sortOrder,
        accountId: requireAccount(model, body.accountId),
        transferGroupId: null,
        transferLeg: null,
      });
    }));
  },

  patchTxn(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const txn = model.txns.find((row) => row.id === Number(id));
      if (!txn) fail("No encontré ese movimiento");
      if (txn.transferGroupId != null) {
        const legs = model.txns.filter((row) => row.transferGroupId === txn.transferGroupId);
        if ("amount" in body) {
          const amount = optionalNumber(body.amount);
          if (amount == null || amount <= 0) fail("El monto tiene que ser mayor que cero");
          for (const leg of legs) leg.amount = amount;
        }
        if ("date" in body || "week" in body || "notes" in body) {
          const week = "week" in body ? Number(body.week) : txn.week;
          if (![1, 2, 3, 4].includes(week)) fail("Semana no válida");
          for (const leg of legs) {
            leg.week = week;
            if ("date" in body) leg.date = optionalDate(body.date);
            if ("notes" in body) leg.notes = optionalText(body.notes);
          }
        }
        return;
      }
      const week = "week" in body ? Number(body.week) : txn.week;
      if (![1, 2, 3, 4].includes(week)) fail("Semana no válida");
      txn.week = week;
      if ("name" in body) txn.name = optionalText(body.name);
      if ("date" in body) txn.date = optionalDate(body.date);
      if ("amount" in body) txn.amount = optionalNumber(body.amount);
      if ("notes" in body) txn.notes = optionalText(body.notes);
      if ("paid" in body) txn.paid = body.paid ? 1 : null;
      if ("method" in body) txn.method = optionalText(body.method);
      if ("accountId" in body) txn.accountId = requireAccount(model, body.accountId);
    }));
  },

  async batchTxns(ids, action) {
    return mutate(model => {
      const targets = planBatch(model.txns, ids, action);
      if (action === "delete") model.txns = model.txns.filter(row => !targets.has(row.id));
      else for (const row of model.txns) if (targets.has(row.id)) row.paid = 1;
    });
  },

  deleteTxn(id) {
    return Promise.resolve(mutate((model) => {
      const txn = model.txns.find((row) => row.id === Number(id));
      if (!txn) fail("No encontré ese movimiento");
      if (txn.transferGroupId != null) {
        model.txns = model.txns.filter((row) => row.transferGroupId !== txn.transferGroupId);
      } else {
        model.txns = model.txns.filter((row) => row.id !== Number(id));
      }
    }));
  },

  createPayment(body = {}) {
    return Promise.resolve(mutate((model) => {
      const sortOrder = Math.max(0, ...model.manualPayments.map((payment) => payment.sortOrder || 0)) + 1;
      model.manualPayments.push({
        id: nextId(model.manualPayments),
        debtName: optionalText(body.debtName),
        date: optionalDate(body.date),
        amount: optionalNumber(body.amount),
        notes: optionalText(body.notes),
        sortOrder,
      });
    }));
  },

  patchPayment(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const payment = model.manualPayments.find((row) => row.id === Number(id));
      if (!payment) fail("No encontré ese pago");
      if ("debtName" in body) payment.debtName = optionalText(body.debtName);
      if ("date" in body) payment.date = optionalDate(body.date);
      if ("amount" in body) payment.amount = optionalNumber(body.amount);
      if ("notes" in body) payment.notes = optionalText(body.notes);
    }));
  },

  deletePayment(id) {
    return Promise.resolve(mutate((model) => {
      model.manualPayments = model.manualPayments.filter((payment) => payment.id !== Number(id));
    }));
  },
};
