import { clientApi } from "./clientStore";
import { readStorageStatus, requestPersistentStorage } from "./persistentStorage.js";

const useClientStore = import.meta.env.VITE_CLIENT_STORE === "1";

/**
 * Identificador de la acción del usuario en curso.
 * Va en cada petición para que el servidor agrupe un gesto (p. ej. «quitar 12
 * movimientos» = 12 DELETE) en un solo deshacer, con una sola foto previa.
 */
let undoGroup = null;

async function request(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(undoGroup ? { "X-Undo-Group": undoGroup } : {}),
      ...(options.headers || {}),
    },
    body: options.body == null ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }
  if (!response.ok) throw new Error(data?.error || "No se pudo guardar");
  return data;
}

const serverApi = {
  isClientStore: false,
  beginUndoGroup: (group) => { undoGroup = group || null; },
  undo: () => request("/api/undo", { method: "POST" }),
  clearUndo: () => request("/api/undo/clear", { method: "POST" }),
  state: () => request("/api/state"),
  abrir: () => request("/api/state"),
  ensureCurrentPlanMonth: () => null,
  importModel: (model, options = {}) => request("/api/import", { method: "POST", body: { model, ...options } }),
  reviewDuplicate: (body) => request("/api/reconciliation/reviews", { method: "POST", body }),
  patchSettings: (body) => request("/api/settings", { method: "PATCH", body }),
  saveBankDirectory: (body) => request("/api/bank-directory", { method: "PUT", body }),
  editInstallment: (body) => request("/api/installments/change", { method:"POST", body }),
  createDebt: (body) => request("/api/debts", { method: "POST", body }),
  patchDebt: (id, body) => request(`/api/debts/${id}`, { method: "PATCH", body }),
  deleteDebt: (id) => request(`/api/debts/${id}`, { method: "DELETE" }),
  createCategory: (body) => request("/api/categories", { method: "POST", body }),
  patchCategory: (id, body) => request(`/api/categories/${id}`, { method: "PATCH", body }),
  deleteCategory: (id) => request(`/api/categories/${id}`, { method: "DELETE" }),
  createBudget: (body) => request("/api/budget", { method: "POST", body }),
  patchBudget: (id, body) => request(`/api/budget/${id}`, { method: "PATCH", body }),
  deleteBudget: (id) => request(`/api/budget/${id}`, { method: "DELETE" }),
  createMonth: (body) => request("/api/months", { method: "POST", body }),
  deleteMonth: (id) => request(`/api/months/${id}`, { method: "DELETE" }),
  createTxn: (body) => request("/api/txns", { method: "POST", body }),
  batchMethod: (entries, mode = "method") => request("/api/txns/batch-method", { method: "POST", body: { entries, mode } }),
  patchTxn: (id, body, expected) => request(`/api/txns/${id}`, { method: "PATCH", body: expected===undefined?body:{...body,expected} }),
  deleteTxn: (id, expected) => request(`/api/txns/${id}`, { method: "DELETE", body: expected===undefined?undefined:{expected} }),
  // Una sola petición: el servidor valida y aplica el lote completo.
  deleteTxns: async (ids, expected) => ids?.length ? request("/api/txns/batch-delete", { method: "POST", body: { ids, expected } }) : null,
  patchTxns: async (ids, body, expected) => ids?.length ? request("/api/txns/batch-patch", { method: "POST", body: { ids, patch: body, expected } }) : null,
  createAccount: (body) => request("/api/accounts", { method: "POST", body }),
  patchAccount: (id, body) => request(`/api/accounts/${id}`, { method: "PATCH", body }),
  deleteAccount: (id) => request(`/api/accounts/${id}`, { method: "DELETE" }),
  createPropEval: (body) => request("/api/prop-evals", { method: "POST", body }),
  patchPropEval: (id, body) => request(`/api/prop-evals/${id}`, { method: "PATCH", body }),
  deletePropEval: (id) => request(`/api/prop-evals/${id}`, { method: "DELETE" }),
  createInvestmentAccount: (body) => request("/api/investment-accounts", { method: "POST", body }),
  patchInvestmentAccount: (id, body) => request(`/api/investment-accounts/${id}`, { method: "PATCH", body }),
  deleteInvestmentAccount: (id) => request(`/api/investment-accounts/${id}`, { method: "DELETE" }),
  createInvestmentGoal: (body) => request("/api/investment-goals", { method: "POST", body }),
  patchInvestmentGoal: (id, body) => request(`/api/investment-goals/${id}`, { method: "PATCH", body }),
  deleteInvestmentGoal: (id) => request(`/api/investment-goals/${id}`, { method: "DELETE" }),
  createInvestment: (body) => request("/api/investments", { method: "POST", body }),
  patchInvestment: (id, body) => request(`/api/investments/${id}`, { method: "PATCH", body }),
  deleteInvestment: (id) => request(`/api/investments/${id}`, { method: "DELETE" }),
  createSaving: (body) => request("/api/savings", { method: "POST", body }),
  patchSaving: (id, body) => request(`/api/savings/${id}`, { method: "PATCH", body }),
  deleteSaving: (id) => request(`/api/savings/${id}`, { method: "DELETE" }),
  createTransfer: (body) => request("/api/transfers", { method: "POST", body }),
  deleteTransfer: (groupId) => request(`/api/transfers/${groupId}`, { method: "DELETE" }),
  createPayment: (body) => request("/api/payments", { method: "POST", body }),
  patchPayment: (id, body) => request(`/api/payments/${id}`, { method: "PATCH", body }),
  deletePayment: (id) => request(`/api/payments/${id}`, { method: "DELETE" }),
  createPlan: (body) => request("/api/plans", { method: "POST", body }),
  createAssistedPlans: (entries, _generation, reviewedProof,templates=[]) => request("/api/plans/assisted", { method:"POST", body:{entries,reviewedProof,templates} }),
  unlinkAssistedPartial: (planId,operation,expectedTxnId) => request("/api/plans/unlink-partial",{method:"POST",body:{planId,operation,expectedTxnId}}),
  retireAssistedRecord: (kind,id) => request("/api/plans/retire-assisted",{method:"POST",body:{kind,id}}),
  linkAssistedTransfer: (body) => request("/api/plans/link-transfer",{method:"POST",body}),
  unlinkAssistedTransfer: (id,operation,outId,inId) => request("/api/plans/unlink-transfer",{method:"POST",body:{id,operation,outId,inId}}),
  linkAssistedPartial: (body) => request("/api/plans/link-partial",{method:"POST",body}),
  linkAssistedExisting: (id, txnId) => request(`/api/plans/${id}/link-existing`,{method:"POST",body:{txnId}}),
  patchPlan: (id, body) => request(`/api/plans/${id}`, { method: "PATCH", body }),
  setAsidePlan: (id, amount) => request(`/api/plans/${id}/aside`, { method: "POST", body: { amount } }),
  payPlan: (id, body) => request(`/api/plans/${id}/pay`, { method: "POST", body }),
  deletePlan: (id) => request(`/api/plans/${id}`, { method: "DELETE" }),
  saveJournal: (body) => request("/api/journal", { method: "PUT", body }),
  deleteJournal: (date) => request(`/api/journal/${date}`, { method: "DELETE" }),
  changeSubscription: (body) => request("/api/subscriptions/action", { method: "POST", body }),
  previewSubscriptionPlan: (body) => request("/api/subscriptions/plan-preview", { method: "POST", body }),
  createSubscriptionPlan: (body) => request("/api/subscriptions/plan", { method: "POST", body }),
  createRecurring: (body) => request("/api/recurring", { method: "POST", body }),
  patchRecurring: (id, body) => request(`/api/recurring/${id}`, { method: "PATCH", body }),
  deleteRecurring: (id) => request(`/api/recurring/${id}`, { method: "DELETE" }),
  proposeRecurringDrafts: (body) => request("/api/recurring/propose", { method: "POST", body }),
  confirmRecurringDraft: (id) => request(`/api/recurring/drafts/${id}/confirm`, { method: "POST" }),
  skipRecurringDraft: (id) => request(`/api/recurring/drafts/${id}/skip`, { method: "POST" }),
  listBackupCopies: () => request("/api/backups").then((data) => data?.copies || []),
  restoreBackupCopy: (id) => request(`/api/backups/${encodeURIComponent(id)}/restore`, { method: "POST" }),
  // Storage API del navegador: el hogar local vive en SQLite, pero la UI
  // sigue en el navegador. Mismos métodos que Pages, sin pasar por Express.
  storageStatus: () => readStorageStatus(),
  requestPersistentStorage: () => requestPersistentStorage(),
};

export const api = useClientStore ? clientApi : serverApi;
export const isClientStore = useClientStore;
