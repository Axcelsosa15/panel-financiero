import { assertAccountKindChange } from "../server/accountKindChange.js";
/** Browser entity operations, separated by domain. All writes still pass
 * through the original clientStore transaction/undo/persistence functions;
 * this module never opens localStorage or writes to the cloud itself.
 */
import { ACCOUNT_KINDS, ASSET_CLASSES, BUDGET_GROUPS, GROUPS, PROP_STATUSES, isEmpty, optionalText, parseAccountName, optionalNumber as parseOptionalNumber, optionalUserAmount as parseOptionalAmount, optionalDate as parseOptionalDate, optionalDay as parseOptionalDay, optionalMonths as parseOptionalMonths } from "../server/fieldParsers.js";
import { isoDate, optionalBudgetWeek } from "../server/finance.js";
import { renameLedgerViewMethod } from "../server/ledgerViewsSettings.js";
import { assertApr, findDuplicateBudgetLine, budgetDuplicateMessage, goalsOfDeletedAccountMessage } from "../server/validation.js";
import { validatePlan } from "../server/installments.js";
import { parseDebtAccountLink, unlinkDebtsFromAccount } from "../server/debtAccountLink.js";
import { leerTopes, pruneTopesOfDeletedLine, topesLinkedToAccount } from "../server/topesSettings.js";
import { unlinkBankDirectoryAccount } from "../server/bankDirectory.js";
import { mismoNombre, duplicateCategoryIds, duplicateCategoryRenameMessage } from "../server/nombreCategoria.js";
import { stampBalanceAnchor } from "./debtBalanceAnchor.js";
import { firmaAhorros } from "./ahorroAnotado.js";
import { assertSuggestedBalance } from "./deudasStats.js";
import { applyGoalContribution, normalizeGoalPaused } from "../server/goalProgress.js";
import { assistedRecordsUsingAccount } from "../server/assistedMetadata.js";
import { forgetLedgerViewRefs } from "../server/ledgerViewsSettings.js";
import { normalizeOverdueApplied } from "./overdueApplied.js";
import { DELETED_DEBT_PAYMENTS_KEY, pendingPlansOfDebt, withDeletedDebtPayments } from "../server/deletedDebtPayments.js";
import { DEBT_PAYMENT_SECTIONS, accountsById, countsTowardDebtPaid, debtPaymentView } from "../server/ledgerRules.js";

/**
 * Renombrar un renglón arrastra sus gastos, su categoría, topes y reglas del
 * mismo grupo (como renombrar la categoría), solo cuando el cambio no es
 * ambiguo: es el único renglón con ese nombre en su grupo, el nombre nuevo no
 * existe ya en el grupo, y en «deuda» o «fijo» no es el nombre de una deuda (sus pagos
 * son de la deuda). Si no, solo cambia el renglón, como antes.
 */
export function budgetRenameCascades(model, line, name, allowDuplicate) {
  if (!line?.name || name === line.name || allowDuplicate) return false;
  const group = line.group;
  if (model.budgetLines.some((row) => row.id !== line.id && row.group === group && row.name === line.name)) return false;
  if (model.budgetLines.some((row) => row.id !== line.id && row.group === group && row.name === name)) return false;
  if ((model.categories || []).some((row) => row.group === group && row.name === name)) return false;
  if (DEBT_PAYMENT_SECTIONS.has(group) && (model.debts || []).some((debt) => debt.name === line.name || debt.name === name)) return false;
  return true;
}

export function createClientEntityApi({ mutate, mutateDestructive, nextId, nextDebtSourceRow, renameUses, fail, requireInvestmentAccount, newCreationId }) {
  const optionalNumber = value => parseOptionalNumber(value, fail);
  const optionalAmount = (value, options = undefined) => parseOptionalAmount(value, fail, options);
  const optionalDate = value => parseOptionalDate(value, fail);
  const optionalDay = value => parseOptionalDay(value, fail);
  const optionalMonths = value => parseOptionalMonths(value, fail);
  return {
    catalog: {
      createDebt(body = {}) {
        return Promise.resolve(mutate((model) => {
          const name = String(body.name || "").trim();
          if (!name) fail("Escribe el nombre de la deuda");
          if (model.debts.some((debt) => debt.name === name)) fail("Ya existe una deuda con ese nombre");
          const sourceRow = nextDebtSourceRow(model.debts);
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
            overdueOverride: null,
            overdueMonths: null,
            balanceConfirmedAt: null,
            balanceConfirmedTxnId: null,
            balanceConfirmedPayId: null,
            balanceConfirmedTxnKeys: null,
            balanceConfirmedPayKeys: null,
            balanceAnchorEvidence: null,
            sourceRow,
            sortOrder,
          });
        }));
      },

      patchDebt(id, body = {}) {
        return Promise.resolve(mutate((model) => {
          const debt = model.debts.find((row) => row.id === Number(id));
          if (!debt) fail("No encontré esa deuda");
          let interestStart = null;
          if (body.applySuggestedBalance === true) {
            if (Object.keys(body).some(key => !["currentBalance", "applySuggestedBalance"].includes(key))) fail("Confirma solo el saldo sugerido");
            interestStart = assertSuggestedBalance(model, debt.id, optionalAmount(body.currentBalance), new Date(), fail).interestStart;
          }
          if (body.confirmCurrentBalance === true) {
            if (Object.keys(body).some(key => !["currentBalance", "confirmCurrentBalance"].includes(key))
              || optionalAmount(body.currentBalance) == null || optionalAmount(body.currentBalance) !== debt.currentBalance) fail("El saldo guardado cambió. Revisa el estado de cuenta.");
          }
          if ("name" in body) {
            const name = String(body.name || "").trim();
            if (!name) fail("El nombre no puede quedar vacío");
            if (model.debts.some((row) => row.name === name && row.id !== debt.id)) fail("Ya existe una deuda con ese nombre");
            // Solo las secciones que pagan la deuda («Deuda» y «Fijo», #797): una
            // categoría, renglón o gasto variable o de ahorro con el mismo
            // nombre no es esta deuda (PF-AUDIT-115).
            if (name !== debt.name) for (const section of DEBT_PAYMENT_SECTIONS) renameUses(model, debt.name, name, { section });
            debt.name = name;
          }
          if ("debtType" in body) debt.debtType = optionalText(body.debtType);
          if ("originalBalance" in body) debt.originalBalance = optionalAmount(body.originalBalance);
          if ("currentBalance" in body) {
            debt.currentBalance = optionalAmount(body.currentBalance);
            stampBalanceAnchor(debt, model, undefined, interestStart ?? undefined);
          }
          if ("apr" in body) debt.apr = assertApr(optionalNumber(body.apr), fail);
          if ("minPayment" in body) debt.minPayment = optionalAmount(body.minPayment);
          debt.plan = validatePlan("plan" in body ? body.plan : debt.plan, debt.minPayment, fail);
          if ("dueDay" in body) debt.dueDay = optionalDay(body.dueDay);
          if ("status" in body) debt.status = optionalText(body.status);
          if ("notes" in body) debt.notes = optionalText(body.notes);
          if ("inCollection" in body) {
            if (isEmpty(body.inCollection)) debt.inCollection = null;
            else if (typeof body.inCollection !== "string" || !["No", "Sí"].includes(body.inCollection)) fail("En colección usa Sí o No");
            else debt.inCollection = body.inCollection;
          }
          if ("collector" in body) debt.collector = optionalText(body.collector);
          if ("collectionDate" in body) debt.collectionDate = optionalDate(body.collectionDate);
          if ("settlementOffer" in body) debt.settlementOffer = optionalAmount(body.settlementOffer);
          if ("settlementDeadline" in body) debt.settlementDeadline = optionalDate(body.settlementDeadline);
          if ("decision" in body) debt.decision = optionalText(body.decision);
          if ("overdueOverride" in body) debt.overdueOverride = optionalAmount(body.overdueOverride);
          if ("overdueMonths" in body) {
            debt.overdueMonths = optionalMonths(body.overdueMonths);
            // PF-AUDIT-106: solo un pago desde «Pagar» trae la marca; una edición a mano la borra.
            debt.overdueApplied = "overdueApplied" in body && debt.overdueMonths != null ? normalizeOverdueApplied(body.overdueApplied) : null;
          }
          if ("accountId" in body) debt.accountId = parseDebtAccountLink(body.accountId, model, debt.id, fail);
        }));
      },

      deleteDebt(id) {
        return Promise.resolve(mutateDestructive("debt", (model) => {
          // Un id que ya no existe falla, como en el servidor (AUD-047): si no, se
          // guardaba otra foto como «deshacer» y se perdía el del borrado real.
          const debt = model.debts.find((row) => row.id === Number(id));
          if (!debt) fail("No encontré esa deuda");
          // PF-AUDIT-020: con otra deuda del mismo nombre, previstos y pagos siguen siendo de ella.
          if (debt.name && !model.debts.some((row) => row.id !== debt.id && row.name === debt.name)) {
            const gone = new Set(pendingPlansOfDebt(model.plans, debt.name));
            if (gone.size) model.plans = model.plans.filter((plan) => !gone.has(plan));
            const accountIndex = accountsById(model.accounts);
            const paid = debtPaymentView(model.txns, { debts: model.debts, accounts: model.accounts }).filter((txn) => countsTowardDebtPaid(txn, accountIndex));
            const saved = withDeletedDebtPayments(model.settings?.[DELETED_DEBT_PAYMENTS_KEY], debt.name, { txns: paid, manualPayments: model.manualPayments });
            if (saved) model.settings = { ...model.settings, [DELETED_DEBT_PAYMENTS_KEY]: saved };
          }
          model.debts = model.debts.filter((row) => row.id !== Number(id));
        }));
      },

      createCategory(body = {}) {
        return Promise.resolve(mutate((model) => {
          const group = body.group;
          const name = String(body.name || "").trim();
          if (!GROUPS.has(group)) fail("Grupo de categoría no válido");
          if (!name) fail("Escribe el nombre");
          // Sin importar mayúsculas, como el formulario (PF-AUDIT-100).
          if (model.categories.some((category) => category.group === group && mismoNombre(category.name, name))) fail("Esa categoría ya existe");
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
            if (duplicateCategoryIds(model.categories, category.group, category.name).length) fail(duplicateCategoryRenameMessage);
            if (model.categories.some((row) => row.group === category.group && mismoNombre(row.name, name) && row.id !== category.id)) {
              fail("Esa categoría ya existe");
            }
            if (category.group === "metodo") {
              for (const txn of model.txns) {
                if (txn.method === category.name) txn.method = name;
              }
              const vistas = renameLedgerViewMethod(model.settings.ledgerViews, category.name, name);
              if (vistas.changed) model.settings.ledgerViews = vistas.views;
            } else {
              const oldName = category.name;
              renameUses(model, oldName, name, { section: category.group });
              // Un movimiento de otra sección anotado con esta categoría (por
              // ejemplo un fijo con una categoría de variables) también se renombra,
              // salvo que esa sección tenga su propia categoría o renglón de
              // presupuesto con el nombre viejo: ahí el nombre es de ella.
              // Un pago de deuda con el nombre de una deuda es de esa deuda, no de esta categoría.
              const ownName = (section) => model.categories.some((row) => row.group === section && row.name === oldName && row.id !== category.id)
                || model.budgetLines.some((line) => line.group === section && line.name === oldName)
                || (section === "deuda" && model.debts.some((debt) => debt.name === oldName));
              for (const txn of model.txns) {
                if (txn.name === oldName && txn.section !== category.group && txn.section !== "transferencia" && !ownName(txn.section)) txn.name = name;
              }
            }
          }
          category.name = name;
        }));
      },

      deleteCategory(id) {
        return Promise.resolve(mutateDestructive("category", (model) => {
          if (!model.categories.some((category) => category.id === Number(id))) fail("No encontré esa categoría");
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
          if (!body.allowDuplicate && findDuplicateBudgetLine(model.budgetLines, { name, group, week })) {
            fail(budgetDuplicateMessage());
          }
          const sortOrder = Math.max(0, ...model.budgetLines.filter((line) => line.group === group).map((line) => line.sortOrder || 0)) + 1;
          model.budgetLines.push({
            id: nextId(model.budgetLines),
            group,
            name,
            monthlyAmount: optionalAmount(body.monthlyAmount),
            plan: group === "fijo" ? validatePlan(body.plan, optionalAmount(body.monthlyAmount), fail) : null,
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
          let week = line.week;
          if ("week" in body) {
            week = optionalBudgetWeek(body.week);
            if (body.week != null && body.week !== "" && week == null) fail("La semana tiene que ser 1, 2, 3 o 4");
          }
          if (!body.allowDuplicate && ("name" in body || "week" in body)) {
            if (findDuplicateBudgetLine(model.budgetLines, { name, group: line.group, week, excludeId: line.id })) {
              fail(budgetDuplicateMessage());
            }
          }
          if (budgetRenameCascades(model, line, name, body.allowDuplicate)) renameUses(model, line.name, name, { section: line.group });
          line.name = name;
          if ("monthlyAmount" in body) line.monthlyAmount = optionalAmount(body.monthlyAmount);
          if (line.group === "fijo") line.plan = validatePlan("plan" in body ? body.plan : line.plan, line.monthlyAmount, fail);
          if (line.group === "fijo" && "dueDay" in body) line.dueDay = optionalDay(body.dueDay);
          if ("week" in body) line.week = week;
        }));
      },

      deleteBudget(id) {
        return Promise.resolve(mutateDestructive("budget", (model) => {
          const deleted = model.budgetLines.find((line) => line.id === Number(id));
          if (!deleted) fail("No encontré esa línea");
          model.budgetLines = model.budgetLines.filter((line) => line.id !== Number(id));
          // Su tope de día/semana se va con el último renglón de ese nombre.
          const leidos = model.settings.topes != null ? leerTopes(model.settings.topes) : null;
          if (deleted && leidos) { // un valor viejo ilegible se conserva tal cual
            const topes = pruneTopesOfDeletedLine(leidos, deleted, model.budgetLines);
            if (topes) model.settings.topes = topes; else delete model.settings.topes;
          }
        }));
      },
    },
    assets: {
      createAccount(body = {}) {
        return Promise.resolve(mutate((model) => {
          const name = parseAccountName(body.name, model.accounts, fail);
          const kind = body.kind || "otro";
          if (!ACCOUNT_KINDS.has(kind)) fail("Tipo de cuenta no válido");
          const sortOrder = Math.max(0, ...model.accounts.map((account) => account.sortOrder || 0)) + 1;
          model.accounts.push({
            id: nextId(model.accounts),
            creationId: newCreationId(),
            name,
            kind,
            openingBalance: optionalAmount(body.openingBalance, { allowNegative: true }),
            sortOrder,
          });
        }));
      },

      patchAccount(id, body = {}) {
        const confirmation = body.kindChangeConfirmation;
        const confirmed = confirmation != null;
        const apply = model => {
          const account = model.accounts.find((row) => row.id === Number(id));
          if (!account) fail("No encontré esa cuenta");
          if (confirmed && !("kind" in body)) fail("La confirmación no corresponde a un cambio de tipo.");
          if ("kind" in body) {
            if (typeof body.kind !== "string" || !ACCOUNT_KINDS.has(body.kind)) fail("Tipo de cuenta no válido");
            assertAccountKindChange(account,body.kind,model.debts,confirmation,fail);
          }
          if ("name" in body) {
            account.name = parseAccountName(body.name, model.accounts, fail, account);
          }
          if ("kind" in body) {
            // Una deuda solo se liga a una tarjeta: si deja de serlo, la deuda queda sin tarjeta.
            if (body.kind !== "tarjeta") unlinkDebtsFromAccount(model.debts, account.id);
            account.kind = body.kind;
          }
          if ("openingBalance" in body) account.openingBalance = optionalAmount(body.openingBalance, { allowNegative: true });
        };
        return Promise.resolve(confirmed ? mutateDestructive("accountKind",apply) : mutate(apply));
      },

      deleteAccount(id) {
        return Promise.resolve(mutateDestructive("account", (model) => {
          const accountId = Number(id);
          if (!model.accounts.some((account) => account.id === accountId)) fail("No encontré esa cuenta");
          if (topesLinkedToAccount(leerTopes(model.settings.topes), accountId).length) fail("Desvincula la cuenta de las categorías en Presupuesto antes de borrarla");
          if (model.txns.some((txn) => txn.accountId === accountId) || model.plans.some((plan) => plan.accountId === accountId)) {
            fail("Quita o cambia los movimientos y planes de esa cuenta antes de borrarla");
          }
          if (assistedRecordsUsingAccount(model.settings.assistedPlanning, accountId)) {
            fail("Quita o cambia las transferencias previstas de esa cuenta antes de borrarla");
          }
          if (model.settings.bankDirectory != null) model.settings.bankDirectory = unlinkBankDirectoryAccount(model.settings.bankDirectory, accountId);
          unlinkDebtsFromAccount(model.debts, accountId);
          { const vistas = forgetLedgerViewRefs(model.settings.ledgerViews, { accountId }); if (vistas.changed) model.settings.ledgerViews = vistas.views; }
          for (const rows of [model.recurring || [], model.recurringDrafts || []]) {
            for (const row of rows) if (row.accountId === accountId) row.accountId = null;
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
            creationId: newCreationId(),
            firmName,
            label: optionalText(body.label),
            cost: optionalAmount(body.cost),
            purchaseDate: optionalDate(body.purchaseDate),
            status,
            payoutAmount: optionalAmount(body.payoutAmount),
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
          if ("cost" in body) row.cost = optionalAmount(body.cost);
          if ("purchaseDate" in body) row.purchaseDate = optionalDate(body.purchaseDate);
          const markingPaid = row.status !== "pagada" && body.status === "pagada";
          if ("status" in body) {
            if (typeof body.status !== "string" || !PROP_STATUSES.has(body.status)) fail("Estado no válido");
            row.status = body.status;
          }
          if ("payoutAmount" in body) row.payoutAmount = optionalAmount(body.payoutAmount);
          if ("payoutDate" in body || markingPaid) {
            const payoutDate = "payoutDate" in body ? optionalDate(body.payoutDate) : row.payoutDate;
            row.payoutDate = markingPaid ? payoutDate || row.payoutDate || isoDate(new Date()) : payoutDate;
          }
          if ("notes" in body) row.notes = optionalText(body.notes);
        }));
      },

      deletePropEval(id) {
        return Promise.resolve(mutateDestructive("propEval", (model) => {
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
            creationId: newCreationId(),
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
        return Promise.resolve(mutateDestructive("investmentAccount", (model) => {
          const accountId = Number(id);
          const before = model.investmentAccounts.length;
          model.investmentAccounts = model.investmentAccounts.filter((row) => row.id !== accountId);
          if (model.investmentAccounts.length === before) fail("No encontré esa cuenta de inversión");
          // Una meta sin cuenta mide todo el portafolio: no la cambies en silencio.
          const goalsUsing = model.investmentGoals.filter((goal) => goal.investmentAccountId === accountId).map((goal) => goal.name);
          if (goalsUsing.length) fail(goalsOfDeletedAccountMessage(goalsUsing));
          for (const row of model.investments) {
            if (row.investmentAccountId === accountId) row.investmentAccountId = null;
          }
        }));
      },

      createInvestmentGoal(body = {}) {
        return Promise.resolve(mutate((model) => {
          const name = String(body.name || "").trim();
          if (!name) fail("Ponle nombre a la meta");
          const targetAmount = optionalAmount(body.targetAmount);
          if (targetAmount == null || targetAmount <= 0) fail("La meta necesita un monto mayor que cero");
          const sortOrder = Math.max(0, ...model.investmentGoals.map((row) => row.sortOrder || 0)) + 1;
          model.investmentGoals.push({
            id: nextId(model.investmentGoals),
            creationId: newCreationId(),
            name,
            targetAmount,
            targetDate: optionalDate(body.targetDate),
            investmentAccountId: requireInvestmentAccount(model, body.investmentAccountId),
            notes: optionalText(body.notes),
            sortOrder,
            ...(Object.hasOwn(body,"paused") ? {paused:normalizeGoalPaused(body.paused,fail)} : {}),
          });
        }));
      },

      patchInvestmentGoal(id, body = {}) {
        const patch = model => {
          const row = model.investmentGoals.find((item) => item.id === Number(id));
          if (!row) fail("No encontré esa meta");
          if ("addContribution" in body || "editContribution" in body || "removeContributionId" in body) {
            row.contributions=applyGoalContribution(row,body,fail);
            if(!row.creationId)row.creationId=newCreationId();
            return;
          }
          if ("paused" in body) {
            row.paused=normalizeGoalPaused(body.paused,fail);
            if(!row.creationId)row.creationId=newCreationId();
          }
          if ("name" in body) {
            const name = String(body.name || "").trim();
            if (!name) fail("Ponle nombre a la meta");
            row.name = name;
          }
          if ("targetAmount" in body) {
            const targetAmount = optionalAmount(body.targetAmount);
            if (targetAmount == null || targetAmount <= 0) fail("La meta necesita un monto mayor que cero");
            row.targetAmount = targetAmount;
          }
          if ("targetDate" in body) row.targetDate = optionalDate(body.targetDate);
          if ("investmentAccountId" in body) row.investmentAccountId = requireInvestmentAccount(model, body.investmentAccountId);
          if ("notes" in body) row.notes = optionalText(body.notes);
        };
        return Promise.resolve("removeContributionId" in body ? mutateDestructive("investmentGoal",patch) : mutate(patch));
      },

      deleteInvestmentGoal(id) {
        return Promise.resolve(mutateDestructive("investmentGoal", (model) => {
          const before = model.investmentGoals.length;
          model.investmentGoals = model.investmentGoals.filter((row) => row.id !== Number(id));
          if (model.investmentGoals.length === before) fail("No encontré esa meta");
          for (const plan of model.plans || []) if (plan.investmentGoalId === Number(id)) plan.investmentGoalId=null;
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
            creationId: newCreationId(),
            name,
            assetClass,
            currentValue: optionalAmount(body.currentValue),
            costBasis: optionalAmount(body.costBasis),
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
            if (typeof body.assetClass !== "string" || !ASSET_CLASSES.has(body.assetClass)) fail("Clase de activo no válida");
            row.assetClass = body.assetClass;
          }
          if ("currentValue" in body) row.currentValue = optionalAmount(body.currentValue);
          if ("costBasis" in body) row.costBasis = optionalAmount(body.costBasis);
          if ("notes" in body) row.notes = optionalText(body.notes);
          if ("investmentAccountId" in body) row.investmentAccountId = requireInvestmentAccount(model, body.investmentAccountId);
        }));
      },

      deleteInvestment(id) {
        return Promise.resolve(mutateDestructive("investment", (model) => {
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
            creationId: newCreationId(),
            name,
            balance: optionalAmount(body.balance),
            apr: assertApr(optionalNumber(body.apr), fail),
            notes: optionalText(body.notes),
            sortOrder,
          });
          // PF-AUDIT-005: un saldo escrito hoy ya incluye lo ahorrado hasta hoy.
          const row = model.savings.at(-1);
          if (row.balance != null) row.balanceTxnKeys = firmaAhorros(model, isoDate(new Date()));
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
          if ("balance" in body) {
            row.balance = optionalAmount(body.balance);
            // PF-AUDIT-005: guardar el saldo (aunque sea el mismo) confirma que ya
            // incluye lo ahorrado hasta hoy; lo anotado después vuelve a avisar.
            // Un saldo borrado no incluye nada: quita la firma de esa fila.
            if (row.balance != null) row.balanceTxnKeys = firmaAhorros(model, isoDate(new Date()));
            else delete row.balanceTxnKeys;
          }
          if ("apr" in body) row.apr = assertApr(optionalNumber(body.apr), fail);
          if ("notes" in body) row.notes = optionalText(body.notes);
        }));
      },

      deleteSaving(id) {
        return Promise.resolve(mutateDestructive("saving", (model) => {
          const before = model.savings.length;
          model.savings = model.savings.filter((row) => row.id !== Number(id));
          if (model.savings.length === before) fail("No encontré ese ahorro");
        }));
      },
    },
  };
}
