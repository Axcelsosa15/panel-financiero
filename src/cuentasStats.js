// Cuentas: actividad por cuenta, totales y revisión del formulario de transferencia.
const isCard = (account) => (account?.kind || "otro") === "tarjeta";

/** Lo que hay hoy. `balance` además trae lo ya anotado con fecha futura. */
export const balanceHoy = (account) => account?.balanceToday ?? account?.balance;

export function accountActivity(state) {
  const map = new Map();
  for (const block of state?.ledger || []) {
    for (const txn of block?.transactions || []) {
      if (txn.accountId == null) continue;
      const row = map.get(txn.accountId) || { txns: 0, transfers: 0, lastDate: null };
      if (txn.section === "transferencia" || txn.transferGroupId != null) row.transfers += 1;
      else row.txns += 1;
      if (txn.date && (!row.lastDate || txn.date > row.lastDate)) row.lastDate = txn.date;
      map.set(txn.accountId, row);
    }
  }
  return (id) => map.get(id) || { txns: 0, transfers: 0, lastDate: null };
}

export function accountTotals(accounts) {
  const rows = accounts || [];
  const liquid = rows.filter((row) => !isCard(row));
  const cards = rows.filter(isCard);
  const sum = (list, pick) => list.reduce((total, row) => total + Math.round((Number(pick(row)) || 0) * 100), 0) / 100;
  return {
    liquid: sum(liquid, balanceHoy),
    liquidOpening: sum(liquid, (row) => row.openingBalance),
    cards: sum(cards, balanceHoy),
    cardCount: cards.length,
  };
}

export function parseAmount(text) {
  const clean = String(text ?? "").replace(/[$\s]/g, "").replace(/,(?=\d{3}(\D|$))/g, "").replace(",", ".");
  if (clean === "") return null;
  const value = Number(clean);
  return Number.isFinite(value) ? value : NaN;
}

export function transferIssue({ fromId, toId, amount, accountCount }) {
  if (accountCount < 2) return "Necesitas al menos 2 cuentas para transferir.";
  if (!fromId || !toId) return "Elige de qué cuenta sale y a cuál entra.";
  if (String(fromId) === String(toId)) return "La cuenta de origen y la de destino tienen que ser distintas.";
  const value = parseAmount(amount);
  if (value == null) return "Escribe el monto.";
  if (Number.isNaN(value) || value <= 0) return "El monto tiene que ser un número mayor que cero.";
  return "";
}

export function transfersTotal(transfers) {
  return (transfers || []).reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
}
