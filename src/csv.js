/** Client-side CSV helpers (Pages + local). No server round-trip. */

/** Un número simple («-12.50», «+3») se queda como número en la hoja de cálculo. */
const PLAIN_NUMBER = /^[-+]?\d+(?:[.,]\d+)?$/;
/** Lo que Excel, Sheets o LibreOffice leen como fórmula si va al principio de la celda. */
const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * Escapa una celda para CSV. Si el texto empieza como una fórmula («=HYPERLINK(...)»,
 * «+cmd», «@SUM»), se le pone un apóstrofo delante para que la hoja lo muestre como
 * texto y no lo ejecute al abrir el archivo (inyección de fórmulas, CWE-1236).
 */
import { balanceHoy } from "./cuentasStats.js";
import { BOM, descargar } from "./descargar.js";

export function escapeCsvCell(value) {
  if (value == null) return "";
  let text = String(value);
  if (typeof value === "string" && FORMULA_START.test(text) && !PLAIN_NUMBER.test(text)) text = `'${text}`;
  if (/[",\n\r\t]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function rowsToCsv(headers, rows) {
  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(","));
  }
  return `${lines.join("\n")}\n`;
}

/** El archivo lleva BOM para que Excel lea bien tildes y ñ; Sheets y Numbers lo ignoran. */
export function csvParaDescargar(csvText) {
  const text = String(csvText ?? "");
  return text.startsWith(BOM) ? text : BOM + text;
}

export function downloadCsv(filename, csvText) {
  descargar(csvParaDescargar(csvText), filename, "text/csv;charset=utf-8");
}

export function monthTxnsToRows(ledger) {
  const txns = (ledger?.transactions || []).filter(
    (txn) => txn.section !== "transferencia" && !txn.transferGroupId,
  );
  return txns.map((txn) => [
    txn.week,
    txn.section,
    txn.date || "",
    txn.name || "",
    txn.amount ?? "",
    txn.paid === 1 ? "1" : "",
    txn.method || "",
    txn.notes || "",
    txn.time || "",
    txn.accountId ?? "",
  ]);
}

export function balanceAccountsToRows(accounts) {
  return (accounts || []).map((account) => [
    account.name,
    account.kind || "",
    balanceHoy(account) ?? "",
  ]);
}

export function balanceInvestmentsToRows(investments) {
  return (investments || []).map((row) => [
    row.name,
    row.accountName || "",
    row.assetClass || "",
    row.currentValue ?? "",
    row.costBasis ?? "",
  ]);
}
