/** Client-side CSV helpers (Pages + local). No server round-trip. */

export function escapeCsvCell(value) {
  if (value == null) return "";
  const text = String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function rowsToCsv(headers, rows) {
  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(","));
  }
  return `${lines.join("\n")}\n`;
}

export function downloadCsv(filename, csvText) {
  const blob = new Blob([csvText], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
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
    account.balance ?? "",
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
