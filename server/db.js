import { normalizeSubscriptionBook, SUBSCRIPTION_BOOK_KEY, assertSubscriptionBookPreserved } from "./subscriptionBook.js";
import { normalizeBankDirectory } from "./bankDirectory.js";
import { normalizeBalanceAnchor } from "../src/debtBalanceAnchor.js";
import { normalizeOverdueApplied } from "../src/overdueApplied.js";
import { normalizeDraft, normalizeRecurring } from "./recurring.js";
import { normalizeInstallmentHistory } from "./installments.js";
import { reconciliationSettings,reconciliationStorage } from "./reconciliationReviews.js";
import { leerMood } from "./txnMood.js";
import { leerRetos } from "./retosSettings.js";
import { leerTopes } from "./topesSettings.js";
import { leerReglas } from "./reglasSettings.js";
import { leerLedgerViews } from "./ledgerViewsSettings.js";
import { DELETED_DEBT_PAYMENTS_KEY, leerPagosDeudasBorradas } from "./deletedDebtPayments.js";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const defaultPath = path.join(here, "..", "data", "panel.db");

export function databasePath() {
  return process.env.DB_PATH || defaultPath;
}

export function openDb(file = databasePath()) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS household (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (
      household_id INTEGER PRIMARY KEY,
      month_choice TEXT NOT NULL DEFAULT 'AUTO',
      extra_payment REAL,
      strategy TEXT NOT NULL DEFAULT 'Avalancha',
      window_days INTEGER NOT NULL DEFAULT 30,
      emergency_fund REAL
    );
    CREATE TABLE IF NOT EXISTS category (
      id INTEGER PRIMARY KEY,
      household_id INTEGER NOT NULL,
      grp TEXT NOT NULL,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS debt (
      id INTEGER PRIMARY KEY,
      household_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      debt_type TEXT,
      original_balance REAL,
      current_balance REAL,
      apr REAL,
      min_payment REAL,
      due_day INTEGER,
      status TEXT,
      notes TEXT,
      in_collection TEXT,
      collector TEXT,
      collection_date TEXT,
      settlement_offer REAL,
      settlement_deadline TEXT,
      decision TEXT,
      overdue_override REAL,
      overdue_months INTEGER,
      source_row INTEGER NOT NULL,
      sort_order INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS budget_line (
      id INTEGER PRIMARY KEY,
      household_id INTEGER NOT NULL,
      grp TEXT NOT NULL,
      name TEXT NOT NULL,
      monthly_amount REAL,
      due_day INTEGER,
      week INTEGER,
      sort_order INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS month (
      id INTEGER PRIMARY KEY,
      household_id INTEGER NOT NULL,
      label TEXT NOT NULL,
      year INTEGER NOT NULL,
      month INTEGER NOT NULL,
      kind TEXT NOT NULL,
      sort_order INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS txn (
      id INTEGER PRIMARY KEY,
      household_id INTEGER NOT NULL,
      month_id INTEGER NOT NULL,
      week INTEGER NOT NULL,
      section TEXT NOT NULL,
      name TEXT,
      txn_date TEXT,
      txn_time TEXT,
      mood TEXT,
      amount REAL,
      notes TEXT,
      paid INTEGER,
      method TEXT,
      sort_order INTEGER NOT NULL,
      account_id INTEGER,
      transfer_group_id INTEGER,
      transfer_leg TEXT
    );
    CREATE TABLE IF NOT EXISTS account (
      id INTEGER PRIMARY KEY,
      household_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'otro',
      opening_balance REAL,
      sort_order INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS prop_eval (
      id INTEGER PRIMARY KEY,
      household_id INTEGER NOT NULL,
      firm_name TEXT NOT NULL,
      label TEXT,
      cost REAL,
      purchase_date TEXT,
      status TEXT NOT NULL DEFAULT 'activa',
      payout_amount REAL,
      payout_date TEXT,
      notes TEXT,
      sort_order INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS investment_account (
      id INTEGER PRIMARY KEY,
      household_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      notes TEXT,
      sort_order INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS investment (
      id INTEGER PRIMARY KEY,
      household_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      asset_class TEXT NOT NULL DEFAULT 'otro',
      current_value REAL,
      cost_basis REAL,
      notes TEXT,
      sort_order INTEGER NOT NULL,
      investment_account_id INTEGER
    );
    CREATE TABLE IF NOT EXISTS investment_goal (
      id INTEGER PRIMARY KEY,
      household_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      target_amount REAL,
      target_date TEXT,
      investment_account_id INTEGER,
      notes TEXT,
      sort_order INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS saving (
      id INTEGER PRIMARY KEY,
      household_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      balance REAL,
      apr REAL,
      notes TEXT,
      sort_order INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS manual_payment (
      id INTEGER PRIMARY KEY,
      household_id INTEGER NOT NULL,
      debt_name TEXT,
      pay_date TEXT,
      amount REAL,
      notes TEXT,
      sort_order INTEGER NOT NULL
    );
  `);
  migrateSchema(db);
  seedIfEmpty(db);
  return db;
}

function migrateSchema(db) {
  const settingsCols = new Set(db.prepare("PRAGMA table_info(settings)").all().map((column) => column.name));
  if (!settingsCols.has("installment_history_json")) db.exec("ALTER TABLE settings ADD COLUMN installment_history_json TEXT");
  if (!settingsCols.has("reconciliation_json")) db.exec("ALTER TABLE settings ADD COLUMN reconciliation_json TEXT");
  if (!settingsCols.has("paycheck_json")) db.exec("ALTER TABLE settings ADD COLUMN paycheck_json TEXT");
  if (!settingsCols.has("retos_json")) db.exec("ALTER TABLE settings ADD COLUMN retos_json TEXT");
  if (!settingsCols.has("topes_json")) db.exec("ALTER TABLE settings ADD COLUMN topes_json TEXT");
  if (!settingsCols.has("bank_directory_json")) db.exec("ALTER TABLE settings ADD COLUMN bank_directory_json TEXT");
  if (!settingsCols.has("reglas_json")) db.exec("ALTER TABLE settings ADD COLUMN reglas_json TEXT");
  if (!settingsCols.has("ledger_views_json")) db.exec("ALTER TABLE settings ADD COLUMN ledger_views_json TEXT");
  if (!settingsCols.has("pagos_deudas_borradas_json")) db.exec("ALTER TABLE settings ADD COLUMN pagos_deudas_borradas_json TEXT");
  if (!settingsCols.has("assisted_planning_json")) db.exec("ALTER TABLE settings ADD COLUMN assisted_planning_json TEXT");
  if (!settingsCols.has("subscriptions_v1_json")) db.exec("ALTER TABLE settings ADD COLUMN subscriptions_v1_json TEXT");
  const txnCols = new Set(db.prepare("PRAGMA table_info(txn)").all().map((column) => column.name));
  if (!txnCols.has("txn_time")) db.exec("ALTER TABLE txn ADD COLUMN txn_time TEXT");
  if (!txnCols.has("mood")) db.exec("ALTER TABLE txn ADD COLUMN mood TEXT");
  if (!txnCols.has("account_id")) db.exec("ALTER TABLE txn ADD COLUMN account_id INTEGER");
  if (!txnCols.has("transfer_group_id")) db.exec("ALTER TABLE txn ADD COLUMN transfer_group_id INTEGER");
  if (!txnCols.has("transfer_leg")) db.exec("ALTER TABLE txn ADD COLUMN transfer_leg TEXT");
  if (!txnCols.has("creation_id")) db.exec("ALTER TABLE txn ADD COLUMN creation_id TEXT");
  db.exec(`
    CREATE TABLE IF NOT EXISTS investment_account (
      id INTEGER PRIMARY KEY,
      household_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      notes TEXT,
      sort_order INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS investment_goal (
      id INTEGER PRIMARY KEY,
      household_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      target_amount REAL,
      target_date TEXT,
      investment_account_id INTEGER,
      notes TEXT,
      sort_order INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS saving (
      id INTEGER PRIMARY KEY,
      household_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      balance REAL,
      apr REAL,
      notes TEXT,
      sort_order INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS plan (
      id INTEGER PRIMARY KEY,
      household_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      amount REAL,
      due_date TEXT,
      saved REAL,
      section TEXT NOT NULL,
      category TEXT,
      notes TEXT,
      paid_txn_id INTEGER,
      paid_date TEXT,
      sort_order INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS journal (
      id INTEGER PRIMARY KEY,
      household_id INTEGER NOT NULL,
      entry_date TEXT NOT NULL,
      mood TEXT,
      note TEXT
    );
    CREATE TABLE IF NOT EXISTS recurring (
      id INTEGER PRIMARY KEY,
      household_id INTEGER NOT NULL,
      kind TEXT NOT NULL,
      cadence TEXT,
      name TEXT NOT NULL,
      amount REAL,
      section TEXT NOT NULL,
      category TEXT,
      notes TEXT,
      method TEXT,
      account_id INTEGER,
      start_date TEXT,
      day_of_month INTEGER,
      weekday INTEGER,
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL,
      creation_id TEXT
    );
    CREATE TABLE IF NOT EXISTS recurring_draft (
      id INTEGER PRIMARY KEY,
      household_id INTEGER NOT NULL,
      recurring_id INTEGER NOT NULL,
      month_id INTEGER NOT NULL,
      txn_id INTEGER,
      draft_date TEXT NOT NULL,
      amount REAL,
      section TEXT NOT NULL,
      name TEXT,
      notes TEXT,
      method TEXT,
      account_id INTEGER,
      status TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      creation_id TEXT
    );
  `);
  const goalCols=new Set(db.prepare("PRAGMA table_info(investment_goal)").all().map(column=>column.name));
  if(!goalCols.has("paused"))db.exec("ALTER TABLE investment_goal ADD COLUMN paused INTEGER");
  if(!goalCols.has("contributions_json"))db.exec("ALTER TABLE investment_goal ADD COLUMN contributions_json TEXT");
  if(!goalCols.has("creation_id"))db.exec("ALTER TABLE investment_goal ADD COLUMN creation_id TEXT");
  const planCols = new Set(db.prepare("PRAGMA table_info(plan)").all().map((col) => col.name));
  if (!planCols.has("account_id")) db.exec("ALTER TABLE plan ADD COLUMN account_id INTEGER");
  if (!planCols.has("due_time")) db.exec("ALTER TABLE plan ADD COLUMN due_time TEXT");
  if (!planCols.has("creation_id")) db.exec("ALTER TABLE plan ADD COLUMN creation_id TEXT");
  if (!planCols.has("investment_goal_id")) db.exec("ALTER TABLE plan ADD COLUMN investment_goal_id INTEGER");
  if (!planCols.has("partial_links_json")) db.exec("ALTER TABLE plan ADD COLUMN partial_links_json TEXT");
  const invCols = new Set(db.prepare("PRAGMA table_info(investment)").all().map((column) => column.name));
  if (!invCols.has("investment_account_id")) {
    db.exec("ALTER TABLE investment ADD COLUMN investment_account_id INTEGER");
  }
  const budgetCols = new Set(db.prepare("PRAGMA table_info(budget_line)").all().map((column) => column.name));
  if (!budgetCols.has("week")) db.exec("ALTER TABLE budget_line ADD COLUMN week INTEGER");
  const debtCols = new Set(db.prepare("PRAGMA table_info(debt)").all().map((column) => column.name));
  if (!debtCols.has("plan")) db.exec("ALTER TABLE debt ADD COLUMN plan TEXT");
  if (!budgetCols.has("plan")) db.exec("ALTER TABLE budget_line ADD COLUMN plan TEXT");
  if (!debtCols.has("overdue_override")) db.exec("ALTER TABLE debt ADD COLUMN overdue_override REAL");
  if (!debtCols.has("overdue_months")) db.exec("ALTER TABLE debt ADD COLUMN overdue_months INTEGER");
  if (!debtCols.has("account_id")) db.exec("ALTER TABLE debt ADD COLUMN account_id INTEGER");
  if (!debtCols.has("balance_confirmed_at")) db.exec("ALTER TABLE debt ADD COLUMN balance_confirmed_at TEXT");
  if (!debtCols.has("balance_confirmed_txn_id")) db.exec("ALTER TABLE debt ADD COLUMN balance_confirmed_txn_id INTEGER");
  if (!debtCols.has("balance_confirmed_pay_id")) db.exec("ALTER TABLE debt ADD COLUMN balance_confirmed_pay_id INTEGER");
  if (!debtCols.has("balance_confirmed_txn_keys")) db.exec("ALTER TABLE debt ADD COLUMN balance_confirmed_txn_keys TEXT");
  if (!debtCols.has("balance_confirmed_pay_keys")) db.exec("ALTER TABLE debt ADD COLUMN balance_confirmed_pay_keys TEXT");
  if (!debtCols.has("balance_anchor_evidence")) db.exec("ALTER TABLE debt ADD COLUMN balance_anchor_evidence TEXT");
  if (!debtCols.has("overdue_applied")) db.exec("ALTER TABLE debt ADD COLUMN overdue_applied TEXT");
}

function seedIfEmpty(db) {
  const row = db.prepare("SELECT COUNT(*) AS n FROM household").get();
  if (row.n > 0) return;
  const seed = JSON.parse(fs.readFileSync(path.join(here, "seed-data.json"), "utf8"));
  const hid = 1;
  db.exec("BEGIN");
  try {
    db.prepare("INSERT INTO household (id, name) VALUES (?, ?)").run(hid, seed.settings.householdName || "Mi hogar");
    db.prepare(`INSERT INTO settings (household_id, month_choice, extra_payment, strategy, window_days, emergency_fund)
      VALUES (?, ?, ?, ?, ?, ?)`).run(
      hid,
      seed.settings.monthChoice || "AUTO",
      seed.settings.extraPayment,
      seed.settings.strategy || "Avalancha",
      seed.settings.windowDays || 30,
      seed.settings.emergencyFund,
    );
    const insertCat = db.prepare("INSERT INTO category (household_id, grp, name, sort_order) VALUES (?, ?, ?, ?)");
    for (const category of seed.categories) insertCat.run(hid, category.group, category.name, category.sortOrder);
    const insertDebt = db.prepare(`INSERT INTO debt (
      household_id, name, debt_type, original_balance, current_balance, apr, min_payment, due_day,
      status, notes, in_collection, collector, collection_date, settlement_offer, settlement_deadline,
      decision, source_row, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const debt of seed.debts) {
      insertDebt.run(
        hid, debt.name, debt.debtType, debt.originalBalance, debt.currentBalance, debt.apr, debt.minPayment,
        debt.dueDay, debt.status, debt.notes, debt.inCollection, debt.collector, debt.collectionDate,
        debt.settlementOffer, debt.settlementDeadline, debt.decision, debt.sourceRow, debt.sortOrder,
      );
    }
    const insertBudget = db.prepare(`INSERT INTO budget_line (household_id, grp, name, monthly_amount, due_day, week, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?)`);
    for (const line of seed.budget) {
      insertBudget.run(hid, line.group, line.name, line.monthlyAmount, line.dueDay, line.week ?? null, line.sortOrder);
    }
    const insertMonth = db.prepare(`INSERT INTO month (household_id, label, year, month, kind, sort_order)
      VALUES (?, ?, ?, ?, ?, ?)`);
    for (const month of seed.months) insertMonth.run(hid, month.label, month.year, month.month, month.kind, month.sortOrder);
    const monthIds = new Map(db.prepare("SELECT id, label FROM month WHERE household_id = ?").all(hid).map((month) => [month.label, month.id]));
    const insertTxn = db.prepare(`INSERT INTO txn (
      household_id, month_id, week, section, name, txn_date, amount, notes, paid, method, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const txn of seed.transactions) {
      insertTxn.run(
        hid, monthIds.get(txn.monthLabel), txn.week, txn.section, txn.name, txn.date, txn.amount,
        txn.notes, txn.paid, txn.method, txn.sortOrder,
      );
    }
    const insertPay = db.prepare(`INSERT INTO manual_payment (household_id, debt_name, pay_date, amount, notes, sort_order)
      VALUES (?, ?, ?, ?, ?, ?)`);
    seed.manualPayments.forEach((payment, index) => {
      insertPay.run(hid, payment.debtName, payment.date, payment.amount, payment.notes, index + 1);
    });
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function parsePaycheck(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Preserve malformed legacy metadata for read-only disclosure; never
 * silently replace an unreadable history with an empty confirmed one. */
export function readGoalMetadata(row) {
  const out={};
  if(typeof row.creation_id==="string"&&/^[a-f0-9]{32}$/.test(row.creation_id))out.creationId=row.creation_id;
  if(row.paused!=null) out.paused=row.paused===0?false:row.paused===1?true:row.paused;
  if(row.contributions_json!=null){
    try{out.contributions=JSON.parse(row.contributions_json);}
    catch{out.contributions=row.contributions_json;}
  }
  return out;
}
export function goalMetadataValues(row){
  return [Object.hasOwn(row,"paused") ? row.paused===true?1:row.paused===false?0:row.paused : null,
    Object.hasOwn(row,"contributions") ? JSON.stringify(row.contributions) : null,row.creationId??null];
}

export function loadModel(db, householdId = 1) {
  const household = { ...db.prepare("SELECT id, name FROM household WHERE id = ?").get(householdId) };
  const settingsRow = { ...db.prepare("SELECT * FROM settings WHERE household_id = ?").get(householdId) };
  return {
    household,
    settings: {
      monthChoice: settingsRow.month_choice,
      extraPayment: settingsRow.extra_payment,
      strategy: settingsRow.strategy,
      windowDays: settingsRow.window_days,
      emergencyFund: settingsRow.emergency_fund,
      paycheck: parsePaycheck(settingsRow.paycheck_json),
      ...(leerRetos(parsePaycheck(settingsRow.retos_json)) ? { retos: leerRetos(parsePaycheck(settingsRow.retos_json)) } : {}),
      ...(leerTopes(parsePaycheck(settingsRow.topes_json)) ? { topes: leerTopes(parsePaycheck(settingsRow.topes_json)) } : {}),
      ...(leerReglas(parsePaycheck(settingsRow.reglas_json)) ? { reglas: leerReglas(parsePaycheck(settingsRow.reglas_json)) } : {}),
      ...(leerLedgerViews(parsePaycheck(settingsRow.ledger_views_json)) ? { ledgerViews: leerLedgerViews(parsePaycheck(settingsRow.ledger_views_json)) } : {}),
      ...(leerPagosDeudasBorradas(parsePaycheck(settingsRow.pagos_deudas_borradas_json)) ? { [DELETED_DEBT_PAYMENTS_KEY]: leerPagosDeudasBorradas(parsePaycheck(settingsRow.pagos_deudas_borradas_json)) } : {}),
      ...(settingsRow.bank_directory_json ? {bankDirectory:normalizeBankDirectory(JSON.parse(settingsRow.bank_directory_json),db.prepare("SELECT id FROM account WHERE household_id=?").all(householdId))} : {}),
      ...(settingsRow.installment_history_json ? { installmentHistory: normalizeInstallmentHistory(parsePaycheck(settingsRow.installment_history_json)) } : {}),
      ...(settingsRow.reconciliation_json ? reconciliationSettings(parsePaycheck(settingsRow.reconciliation_json)) : {}),
      ...(settingsRow.assisted_planning_json ? {assistedPlanning:JSON.parse(settingsRow.assisted_planning_json)}:{}),
      ...(settingsRow.subscriptions_v1_json != null ? {[SUBSCRIPTION_BOOK_KEY]:normalizeSubscriptionBook(JSON.parse(settingsRow.subscriptions_v1_json))}:{}),
    },
    categories: db.prepare("SELECT id, grp, name, sort_order AS sortOrder FROM category WHERE household_id = ? ORDER BY sort_order, id").all(householdId).map((row) => ({
      id: row.id, group: row.grp, name: row.name, sortOrder: row.sortOrder,
    })),
    debts: db.prepare(`SELECT id, plan, name, debt_type AS debtType, original_balance AS originalBalance,
      current_balance AS currentBalance, apr, min_payment AS minPayment, due_day AS dueDay, status, notes,
      in_collection AS inCollection, collector, collection_date AS collectionDate, settlement_offer AS settlementOffer,
      settlement_deadline AS settlementDeadline, decision, overdue_override AS overdueOverride,
      overdue_months AS overdueMonths, account_id AS accountId, source_row AS sourceRow, sort_order AS sortOrder,
      balance_confirmed_at AS balanceConfirmedAt, balance_confirmed_txn_id AS balanceConfirmedTxnId,
      balance_confirmed_pay_id AS balanceConfirmedPayId,
      balance_confirmed_txn_keys AS balanceConfirmedTxnKeys, balance_confirmed_pay_keys AS balanceConfirmedPayKeys,
      balance_anchor_evidence AS balanceAnchorEvidence, overdue_applied AS overdueApplied
      FROM debt WHERE household_id = ? ORDER BY sort_order, id`).all(householdId).map((row) => ({
      ...row,
      plan: JSON.parse(row.plan),
      ...normalizeBalanceAnchor(row),
      overdueApplied: normalizeOverdueApplied(row.overdueApplied),
    })),
    budgetLines: db.prepare(`SELECT id, plan, grp AS grp, name, monthly_amount AS monthlyAmount, due_day AS dueDay, week, sort_order AS sortOrder
      FROM budget_line WHERE household_id = ? ORDER BY sort_order, id`).all(householdId).map((row) => ({
      id: row.id, plan: JSON.parse(row.plan), group: row.grp, name: row.name, monthlyAmount: row.monthlyAmount, dueDay: row.dueDay,
      week: row.week == null ? null : Number(row.week), sortOrder: row.sortOrder,
    })),
    months: db.prepare(`SELECT id, label, year, month, kind, sort_order AS sortOrder FROM month WHERE household_id = ?`).all(householdId).map((row) => ({ ...row })),
    accounts: db.prepare(`SELECT id, name, kind, opening_balance AS openingBalance, sort_order AS sortOrder
      FROM account WHERE household_id = ? ORDER BY sort_order, id`).all(householdId).map((row) => ({ ...row })),
    propEvals: db.prepare(`SELECT id, firm_name AS firmName, label, cost, purchase_date AS purchaseDate, status,
      payout_amount AS payoutAmount, payout_date AS payoutDate, notes, sort_order AS sortOrder
      FROM prop_eval WHERE household_id = ? ORDER BY sort_order, id`).all(householdId).map((row) => ({ ...row })),
    investmentAccounts: db.prepare(`SELECT id, name, notes, sort_order AS sortOrder
      FROM investment_account WHERE household_id = ? ORDER BY sort_order, id`).all(householdId).map((row) => ({ ...row })),
    investments: db.prepare(`SELECT id, name, asset_class AS assetClass, current_value AS currentValue,
      cost_basis AS costBasis, notes, sort_order AS sortOrder, investment_account_id AS investmentAccountId
      FROM investment WHERE household_id = ? ORDER BY sort_order, id`).all(householdId).map((row) => ({ ...row })),
    investmentGoals: db.prepare(`SELECT id, name, target_amount AS targetAmount, target_date AS targetDate,
      investment_account_id AS investmentAccountId, notes, sort_order AS sortOrder, paused, contributions_json, creation_id
      FROM investment_goal WHERE household_id = ? ORDER BY sort_order, id`).all(householdId).map((row) => {
        const {paused,contributions_json,creation_id,...goal}=row;
        return {...goal,...readGoalMetadata({paused,contributions_json,creation_id})};
      }),
    savings: db.prepare(`SELECT id, name, balance, apr, notes, sort_order AS sortOrder
      FROM saving WHERE household_id = ? ORDER BY sort_order, id`).all(householdId).map((row) => ({ ...row })),
    txns: db.prepare(`SELECT id, month_id AS monthId, week, section, name, txn_date AS date, txn_time AS time, mood, amount, notes, paid, method, sort_order AS sortOrder,
      account_id AS accountId, transfer_group_id AS transferGroupId, transfer_leg AS transferLeg, creation_id AS creationId
      FROM txn WHERE household_id = ?`).all(householdId).map(({creationId,...row}) => ({ ...row, ...(creationId!=null?{creationId}:{}), mood: leerMood(row.mood) })),
    manualPayments: db.prepare(`SELECT id, debt_name AS debtName, pay_date AS date, amount, notes, sort_order AS sortOrder
      FROM manual_payment WHERE household_id = ?`).all(householdId).map((row) => ({ ...row })),
    plans: db.prepare(`SELECT id, name, amount, due_date AS dueDate, due_time AS dueTime, account_id AS accountId, saved, section, category, notes,
      paid_txn_id AS paidTxnId, paid_date AS paidDate, sort_order AS sortOrder, creation_id AS creationId, investment_goal_id AS investmentGoalId, partial_links_json AS partialLinksJson
      FROM plan WHERE household_id = ? ORDER BY sort_order, id`).all(householdId).map(({creationId,investmentGoalId,partialLinksJson,...row}) => ({ ...row,...(partialLinksJson!=null?{partialLinks:JSON.parse(partialLinksJson)}:{}),...(creationId!=null?{creationId}:{}),...(investmentGoalId!=null?{investmentGoalId}:{}) })),
    journal: db.prepare(`SELECT id, entry_date AS date, mood, note
      FROM journal WHERE household_id = ? ORDER BY entry_date`).all(householdId).map((row) => ({ ...row })),
    recurring: db.prepare(`SELECT id, kind, cadence, name, amount, section, category, notes, method,
      account_id AS accountId, start_date AS startDate, day_of_month AS dayOfMonth, weekday, active,
      sort_order AS sortOrder, creation_id AS creationId
      FROM recurring WHERE household_id = ? ORDER BY sort_order, id`).all(householdId)
      .map((row, index) => normalizeRecurring({ ...row, active: row.active !== 0 }, index)),
    recurringDrafts: db.prepare(`SELECT id, recurring_id AS recurringId, month_id AS monthId, txn_id AS txnId,
      draft_date AS date, amount, section, name, notes, method, account_id AS accountId, status,
      sort_order AS sortOrder, creation_id AS creationId
      FROM recurring_draft WHERE household_id = ? ORDER BY sort_order, id`).all(householdId)
      .map((row, index) => normalizeDraft(row, index)),
  };
}

/** Wipe household rows and rewrite from a normalized export-shaped model (replace-all). */
/**
 * Corre fn dentro de una transacción SQLite.
 * node:sqlite (DatabaseSync) no trae helper de transacciones, así que se hace a mano.
 * Un endpoint que escribe en más de una tabla tiene que pasar por aquí: si falla a
 * medias, el hogar queda consistente en vez de con una transferencia de una sola pata.
 */
export function tx(db, fn) {
  db.exec("BEGIN");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // Si el ROLLBACK falla, el error original es el que importa.
    }
    throw error;
  }
}

export function replaceModel(db, model, householdId = 1) {
  const bankDirectory=model.settings.bankDirectory==null?null:normalizeBankDirectory(model.settings.bankDirectory,model.accounts);
  const hid = householdId;
  const subscriptions=Object.hasOwn(model.settings,SUBSCRIPTION_BOOK_KEY)
    ? normalizeSubscriptionBook(model.settings[SUBSCRIPTION_BOOK_KEY]) : null;
  db.exec("BEGIN");
  try {
    // A v1 backup/new client cannot erase subscription records it did not
    // carry. Verify inside this transaction before the first destructive write.
    const previousSubscriptions=db.prepare("SELECT subscriptions_v1_json FROM settings WHERE household_id=?").get(hid)?.subscriptions_v1_json;
    if(previousSubscriptions!=null)assertSubscriptionBookPreserved(
      {[SUBSCRIPTION_BOOK_KEY]:JSON.parse(String(previousSubscriptions))},
      subscriptions ? {[SUBSCRIPTION_BOOK_KEY]:subscriptions} : {},
    );
    for (const table of [
      "txn",
      "manual_payment",
      "plan",
      "journal",
      "recurring_draft",
      "recurring",
      "budget_line",
      "category",
      "debt",
      "month",
      "account",
      "prop_eval",
      "investment",
      "investment_goal",
      "investment_account",
      "saving",
      "settings",
      "household",
    ]) {
      db.prepare(`DELETE FROM ${table} WHERE ${table === "household" ? "id" : "household_id"} = ?`).run(hid);
    }

    // Always use householdId; JSON ids must not orphan children on hid.
    db.prepare("INSERT INTO household (id, name) VALUES (?, ?)").run(hid, model.household.name);
    db.prepare(`INSERT INTO settings (household_id, month_choice, extra_payment, strategy, window_days, emergency_fund, paycheck_json, reconciliation_json, installment_history_json, retos_json, topes_json, bank_directory_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      hid,
      model.settings.monthChoice || "AUTO",
      model.settings.extraPayment,
      model.settings.strategy || "Avalancha",
      model.settings.windowDays || 30,
      model.settings.emergencyFund,
      model.settings.paycheck ? JSON.stringify(model.settings.paycheck) : null,
      reconciliationStorage(model.settings),
      model.settings.installmentHistory ? JSON.stringify(model.settings.installmentHistory) : null,
      model.settings.retos ? JSON.stringify(model.settings.retos) : null,
      model.settings.topes ? JSON.stringify(model.settings.topes) : null,
      bankDirectory ? JSON.stringify(bankDirectory) : null,
    );
    if (model.settings.reglas) db.prepare("UPDATE settings SET reglas_json = ? WHERE household_id = ?").run(JSON.stringify(model.settings.reglas), hid);
    if (model.settings.ledgerViews) db.prepare("UPDATE settings SET ledger_views_json = ? WHERE household_id = ?").run(JSON.stringify(model.settings.ledgerViews), hid);
    const deletedDebtPayments = leerPagosDeudasBorradas(model.settings[DELETED_DEBT_PAYMENTS_KEY]);
    if (deletedDebtPayments) db.prepare("UPDATE settings SET pagos_deudas_borradas_json = ? WHERE household_id = ?").run(JSON.stringify(deletedDebtPayments), hid);
    if (model.settings.assistedPlanning) db.prepare("UPDATE settings SET assisted_planning_json = ? WHERE household_id = ?").run(JSON.stringify(model.settings.assistedPlanning), hid);
    if (subscriptions) db.prepare("UPDATE settings SET subscriptions_v1_json = ? WHERE household_id = ?").run(JSON.stringify(subscriptions), hid);

    const insertCat = db.prepare("INSERT INTO category (id, household_id, grp, name, sort_order) VALUES (?, ?, ?, ?, ?)");
    for (const category of model.categories) {
      insertCat.run(category.id, hid, category.group, category.name, category.sortOrder);
    }

    const insertDebt = db.prepare(`INSERT INTO debt (
      id, household_id, name, debt_type, original_balance, current_balance, apr, min_payment, due_day,
      status, notes, in_collection, collector, collection_date, settlement_offer, settlement_deadline,
      decision, overdue_override, overdue_months, account_id, source_row, sort_order,
      balance_confirmed_at, balance_confirmed_txn_id, balance_confirmed_pay_id,
      balance_confirmed_txn_keys, balance_confirmed_pay_keys, balance_anchor_evidence, overdue_applied
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const debt of model.debts) {
      insertDebt.run(
        debt.id, hid, debt.name, debt.debtType, debt.originalBalance, debt.currentBalance, debt.apr, debt.minPayment,
        debt.dueDay, debt.status, debt.notes, debt.inCollection, debt.collector, debt.collectionDate,
        debt.settlementOffer, debt.settlementDeadline, debt.decision, debt.overdueOverride ?? null,
        debt.overdueMonths ?? null, debt.accountId ?? null, debt.sourceRow, debt.sortOrder,
        debt.balanceConfirmedAt ?? null, debt.balanceConfirmedTxnId ?? null, debt.balanceConfirmedPayId ?? null,
        debt.balanceConfirmedTxnKeys ? JSON.stringify(debt.balanceConfirmedTxnKeys) : null,
        debt.balanceConfirmedPayKeys ? JSON.stringify(debt.balanceConfirmedPayKeys) : null,
        debt.balanceAnchorEvidence ? JSON.stringify(debt.balanceAnchorEvidence) : null,
        debt.overdueMonths != null && normalizeOverdueApplied(debt.overdueApplied) ? JSON.stringify(normalizeOverdueApplied(debt.overdueApplied)) : null,
      );
    }

    for (const debt of model.debts) if (debt.plan) db.prepare("UPDATE debt SET plan=? WHERE id=?").run(JSON.stringify(debt.plan), debt.id);
    const insertBudget = db.prepare(`INSERT INTO budget_line (id, household_id, grp, name, monthly_amount, due_day, week, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const line of model.budgetLines) {
      insertBudget.run(line.id, hid, line.group, line.name, line.monthlyAmount, line.dueDay, line.week ?? null, line.sortOrder);
      if (line.plan) db.prepare("UPDATE budget_line SET plan=? WHERE id=?").run(JSON.stringify(line.plan), line.id);
    }

    const insertMonth = db.prepare(`INSERT INTO month (id, household_id, label, year, month, kind, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?)`);
    for (const month of model.months) {
      insertMonth.run(month.id, hid, month.label, month.year, month.month, month.kind, month.sortOrder);
    }

    const insertAccount = db.prepare(`INSERT INTO account (id, household_id, name, kind, opening_balance, sort_order)
      VALUES (?, ?, ?, ?, ?, ?)`);
    for (const account of model.accounts) {
      insertAccount.run(account.id, hid, account.name, account.kind, account.openingBalance, account.sortOrder);
    }

    const insertProp = db.prepare(`INSERT INTO prop_eval (
      id, household_id, firm_name, label, cost, purchase_date, status, payout_amount, payout_date, notes, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const row of model.propEvals) {
      insertProp.run(
        row.id, hid, row.firmName, row.label, row.cost, row.purchaseDate, row.status,
        row.payoutAmount, row.payoutDate, row.notes, row.sortOrder,
      );
    }

    const insertInvAcc = db.prepare(`INSERT INTO investment_account (id, household_id, name, notes, sort_order)
      VALUES (?, ?, ?, ?, ?)`);
    for (const row of model.investmentAccounts) {
      insertInvAcc.run(row.id, hid, row.name, row.notes, row.sortOrder);
    }

    const insertInv = db.prepare(`INSERT INTO investment (
      id, household_id, name, asset_class, current_value, cost_basis, notes, sort_order, investment_account_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const row of model.investments) {
      insertInv.run(
        row.id, hid, row.name, row.assetClass, row.currentValue, row.costBasis,
        row.notes, row.sortOrder, row.investmentAccountId,
      );
    }

    const insertGoal = db.prepare(`INSERT INTO investment_goal (
      id, household_id, name, target_amount, target_date, investment_account_id, notes, sort_order, paused, contributions_json, creation_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const row of model.investmentGoals) {
      insertGoal.run(
        row.id, hid, row.name, row.targetAmount, row.targetDate, row.investmentAccountId, row.notes, row.sortOrder, ...goalMetadataValues(row),
      );
    }

    const insertSaving = db.prepare(`INSERT INTO saving (id, household_id, name, balance, apr, notes, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?)`);
    for (const row of model.savings) {
      insertSaving.run(row.id, hid, row.name, row.balance, row.apr, row.notes, row.sortOrder);
    }

    const insertTxn = db.prepare(`INSERT INTO txn (
      id, household_id, month_id, week, section, name, txn_date, amount, notes, paid, method, sort_order,
      account_id, transfer_group_id, transfer_leg, txn_time, mood, creation_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const txn of model.txns) {
      insertTxn.run(
        txn.id, hid, txn.monthId, txn.week, txn.section, txn.name, txn.date, txn.amount,
        txn.notes, txn.paid, txn.method, txn.sortOrder, txn.accountId, txn.transferGroupId, txn.transferLeg, txn.time ?? null,
        leerMood(txn.mood),txn.creationId??null,
      );
    }

    const insertPay = db.prepare(`INSERT INTO manual_payment (id, household_id, debt_name, pay_date, amount, notes, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?)`);
    for (const payment of model.manualPayments) {
      insertPay.run(payment.id, hid, payment.debtName, payment.date, payment.amount, payment.notes, payment.sortOrder);
    }

    writePlans(db, model.plans || [], hid);
    writeJournal(db, model.journal || [], hid);
    writeRecurring(db, model.recurring || [], hid);
    writeRecurringDrafts(db, model.recurringDrafts || [], hid);

    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/** Inserta los gastos planeados (las filas del hogar ya deben estar borradas). */
export function writePlans(db, plans, hid = 1) {
  const insert = db.prepare(`INSERT INTO plan (id, household_id, name, amount, due_date, saved, section, category, notes,
    paid_txn_id, paid_date, sort_order, account_id, due_time, creation_id, investment_goal_id, partial_links_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const plan of plans) {
    insert.run(plan.id, hid, plan.name, plan.amount ?? null, plan.dueDate ?? null, plan.saved ?? null, plan.section,
      plan.category ?? null, plan.notes ?? null, plan.paidTxnId ?? null, plan.paidDate ?? null, plan.sortOrder, plan.accountId ?? null, plan.dueTime ?? null,plan.creationId??null,plan.investmentGoalId??null,plan.partialLinks?JSON.stringify(plan.partialLinks):null);
  }
}

export function writeJournal(db, entries, hid = 1) {
  const insert = db.prepare("INSERT INTO journal (id, household_id, entry_date, mood, note) VALUES (?, ?, ?, ?, ?)");
  for (const entry of entries) insert.run(entry.id, hid, entry.date, entry.mood ?? null, entry.note ?? null);
}

export function writeRecurring(db, rows, hid = 1) {
  const insert = db.prepare(`INSERT INTO recurring (id, household_id, kind, cadence, name, amount, section, category, notes,
    method, account_id, start_date, day_of_month, weekday, active, sort_order, creation_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const row of rows) {
    insert.run(row.id, hid, row.kind, row.cadence ?? null, row.name, row.amount ?? null, row.section, row.category ?? null,
      row.notes ?? null, row.method ?? null, row.accountId ?? null, row.startDate ?? null, row.dayOfMonth ?? null,
      row.weekday ?? null, row.active === false ? 0 : 1, row.sortOrder, row.creationId ?? null);
  }
}

export function writeRecurringDrafts(db, rows, hid = 1) {
  const insert = db.prepare(`INSERT INTO recurring_draft (id, household_id, recurring_id, month_id, txn_id, draft_date, amount,
    section, name, notes, method, account_id, status, sort_order, creation_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const row of rows) {
    insert.run(row.id, hid, row.recurringId, row.monthId, row.txnId ?? null, row.date, row.amount ?? null, row.section,
      row.name ?? null, row.notes ?? null, row.method ?? null, row.accountId ?? null, row.status, row.sortOrder, row.creationId ?? null);
  }
}

export const HOUSEHOLD_ID = 1;
