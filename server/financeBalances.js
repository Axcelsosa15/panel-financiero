/** Account, transfer and patrimonial projections (read-only). */
import { isTransfer, isCardAccount } from "./ledgerRules.js";
import { centsOf, num, isBlank, sumCents } from "./financePrimitives.js";

const FLOW_SECTIONS = new Set(["ingreso", "fijo", "variable", "ahorro", "deuda"]);

/**
 * Account balances. Tarjeta stores amount owed:
 * - compra (fijo/variable) increases owed
 * - pago deuda / transfer in decreases owed
 * - transfer out (cash advance) increases owed
 * Liquid kinds use normal cash math; totalLiquid excludes tarjeta.
 *
 * `balance` y `totalLiquid` son lo PREVISTO: incluyen lo ya anotado con fecha
 * futura (Cheque y el Mapa parten de ahí y lo revierten). `balanceToday` y
 * `totalLiquidToday` son lo de hoy: eso es lo que se enseña como disponible.
 */
export function accountEffect(txn, card) {
  const amount = centsOf(num(txn.amount));
  if (isTransfer(txn)) {
    if (txn.transferLeg === "out") return card ? amount : -amount;
    if (txn.transferLeg === "in") return card ? -amount : amount;
    return 0;
  }
  if (txn.section === "ingreso") return amount;
  if (!FLOW_SECTIONS.has(txn.section)) return 0;
  if (card && (txn.section === "fijo" || txn.section === "variable")) return amount;
  return -amount; // en una tarjeta, deuda / ahorro es un abono
}

export function buildAccounts(model, txns, todayIso) {
  const accounts = Array.isArray(model.accounts) ? model.accounts : [];
  const txnsByAccount=new Map();
  for(const txn of txns){if(isBlank(txn.amount)||txn.accountId==null)continue;if(!txnsByAccount.has(txn.accountId))txnsByAccount.set(txn.accountId,[]);txnsByAccount.get(txn.accountId).push(txn);}
  const futureKeys = new Set();
  const rows = [...accounts]
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.id - b.id)
    .map((account) => {
      const card = isCardAccount(account);
      let balance = centsOf(num(account.openingBalance));
      let future = 0;
      for (const txn of txnsByAccount.get(account.id)||[]) {
        const effect = accountEffect(txn, card);
        balance += effect;
        // Sin fecha no se puede decir que sea futuro: cuenta hoy.
        if (!txn.date || txn.date <= todayIso) continue;
        future += effect;
        // Una transferencia son dos filas y un solo movimiento.
        if (!card) futureKeys.add(isTransfer(txn) && txn.transferGroupId != null ? `g:${txn.transferGroupId}` : `t:${txn.id}`);
      }
      return {
        id: account.id,
        name: account.name,
        kind: account.kind || "otro",
        openingBalance: account.openingBalance ?? null,
        sortOrder: account.sortOrder,
        balance:balance/100,
        balanceToday:(balance-future)/100,
      };
    });
  const knownAccountIds = new Set(rows.map(row => row.id));
  const withoutAccount = txns.filter((txn) => !isTransfer(txn) && !isBlank(txn.amount) && !knownAccountIds.has(txn.accountId)).length;
  // Líquido = todo excepto tarjeta (la tarjeta es deuda/crédito, no cash).
  const liquidRows = rows.filter((row) => !isCardAccount(row));
  return {
    rows,
    totalLiquid: sumCents(liquidRows, (row) => row.balance),
    totalLiquidToday: sumCents(liquidRows, (row) => row.balanceToday),
    futureCount: futureKeys.size,
    withoutAccount,
  };
}

export function buildInvestments(model) {
  const accountRows = [...(Array.isArray(model.investmentAccounts) ? model.investmentAccounts : [])]
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.id - b.id);
  const accountById = new Map(accountRows.map((account) => [account.id, account]));

  const rows = [...(Array.isArray(model.investments) ? model.investments : [])]
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.id - b.id)
    .map((row) => {
      const investmentAccountId = row.investmentAccountId ?? null;
      const account = investmentAccountId != null ? accountById.get(investmentAccountId) : null;
      return {
        id: row.id,
        name: row.name || "",
        assetClass: row.assetClass || "otro",
        currentValue: row.currentValue ?? null,
        costBasis: row.costBasis ?? null,
        notes: row.notes ?? null,
        sortOrder: row.sortOrder,
        investmentAccountId,
        accountName: account?.name || null,
        gain: row.currentValue != null && row.costBasis != null ? num(row.currentValue) - num(row.costBasis) : null,
      };
    });

  const accounts = accountRows.map((account) => {
    const holdings = rows.filter((row) => row.investmentAccountId === account.id);
    return {
      id: account.id,
      name: account.name || "",
      notes: account.notes ?? null,
      sortOrder: account.sortOrder,
      totalValue: holdings.reduce((sum, row) => sum + centsOf(num(row.currentValue)), 0)/100,
      count: holdings.length,
    };
  });

  const portfolioValue = rows.reduce((sum, row) => sum + centsOf(num(row.currentValue)), 0)/100;
  const goalRows = [...(Array.isArray(model.investmentGoals) ? model.investmentGoals : [])]
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.id - b.id)
    .map((goal) => {
      const investmentAccountId = goal.investmentAccountId ?? null;
      const account = investmentAccountId != null ? accountById.get(investmentAccountId) : null;
      // Compare the same cent totals shown for the portfolio and its accounts.
      const scopeCents = investmentAccountId == null
        ? centsOf(portfolioValue)
        : rows.filter((row) => row.investmentAccountId === investmentAccountId)
          .reduce((sum, row) => sum + centsOf(num(row.currentValue)), 0);
      const scopeValue = scopeCents / 100;
      const targetAmount = goal.targetAmount ?? null;
      const targetCents = targetAmount == null ? null : centsOf(targetAmount);
      const progressPct = targetCents != null && targetCents > 0 ? scopeCents / targetCents : null;
      const remaining = targetCents == null ? null : (targetCents - scopeCents) / 100;
      return {
        id: goal.id,
        name: goal.name || "",
        targetAmount,
        targetDate: goal.targetDate ?? null,
        investmentAccountId,
        accountName: account?.name || null,
        notes: goal.notes ?? null,
        sortOrder: goal.sortOrder,
        scopeValue,
        progressPct,
        remaining,
      };
    });

  const totalValue = portfolioValue;
  const totalCost = rows.reduce((sum, row) => sum + centsOf(num(row.costBasis)), 0)/100;
  // Sin costo (o sin valor de hoy) no se sabe si ganó o perdió: no entra en la ganancia.
  const withBoth = rows.filter((row) => row.currentValue != null && row.costBasis != null);
  const gainCost = withBoth.reduce((sum, row) => sum + centsOf(num(row.costBasis)), 0)/100;
  return {
    rows,
    totalValue,
    totalCost: withBoth.length ? totalCost : null,
    totalGain: withBoth.length ? withBoth.reduce((sum, row) => sum + centsOf(num(row.currentValue)) - centsOf(num(row.costBasis)), 0)/100 : null,
    gainCost: withBoth.length ? gainCost : null,
    withoutGain: rows.length - withBoth.length,
    count: rows.length,
    accounts: { rows: accounts, count: accounts.length },
    goals: { rows: goalRows, count: goalRows.length },
  };
}

/** Ahorros: yield buckets on Equity (not liquid cuentas, not ledger section ahorro). */
export function buildSavings(model) {
  const rows = [...(Array.isArray(model.savings) ? model.savings : [])]
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.id - b.id)
    .map((row) => {
      const balance = row.balance ?? null;
      const apr = row.apr ?? null;
      const annualYield = balance != null && apr != null ? num(balance) * num(apr) : null;
      return {
        id: row.id,
        name: row.name || "",
        balance,
        apr,
        notes: row.notes ?? null,
        sortOrder: row.sortOrder,
        annualYield,
      };
    });
  const withBalance = rows.filter((row) => !isBlank(row.balance));
  const totalBalance = withBalance.reduce((sum, row) => sum + centsOf(Number(row.balance)), 0)/100;
  const withApr = withBalance.filter((row) => !isBlank(row.apr));
  const totalAnnualYield = withApr.reduce((sum, row) => sum + num(row.annualYield), 0);
  // Solo promedia las cuentas con tasa: no saber la tasa no es ganar 0%.
  const balanceWithApr = sumCents(withApr, (row) => row.balance);
  const weightedApr = balanceWithApr
    ? withApr.reduce((sum, row) => sum + Number(row.balance) * num(row.apr), 0) / balanceWithApr
    : null;
  let bestYield = null;
  for (const row of withApr) {
    if (Number(row.balance) <= 0) continue;
    if (!bestYield || num(row.apr) > num(bestYield.apr)) {
      bestYield = { name: row.name, apr: row.apr, balance: row.balance };
    }
  }
  return {
    rows,
    totalBalance,
    totalAnnualYield: withApr.length ? totalAnnualYield : null,
    weightedApr,
    withoutApr: withBalance.length - withApr.length,
    bestYield,
    count: rows.length,
  };
}

export function buildEquity(investments, savings, monthAhorro) {
  const invest = num(investments.totalValue);
  const save = num(savings.totalBalance);
  const productive = invest + save;
  const goals = investments.goals?.rows || [];
  const goalsOnTrack = goals.filter((goal) => goal.progressPct != null && goal.progressPct >= 1).length;
  return {
    productive,
    investments: invest,
    savings: save,
    gain: investments.totalGain,
    estimatedAnnualYield: savings.totalAnnualYield,
    weightedSavingsApr: savings.weightedApr,
    bestYield: savings.bestYield,
    goalsOnTrack,
    goalsCount: goals.length,
    positions: investments.count,
    savingsCount: savings.count,
    monthAhorro: num(monthAhorro),
  };
}

export function buildPropFirms(model) {
  const rows = [...(Array.isArray(model.propEvals) ? model.propEvals : [])]
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.id - b.id)
    .map((row) => ({
      id: row.id,
      firmName: row.firmName || "",
      label: row.label ?? null,
      cost: row.cost ?? null,
      purchaseDate: row.purchaseDate ?? null,
      status: row.status || "activa",
      payoutAmount: row.payoutAmount ?? null,
      payoutDate: row.payoutDate ?? null,
      notes: row.notes ?? null,
      sortOrder: row.sortOrder,
    }));
  let spent = 0;
  let payouts = 0;
  let activa = 0;
  let aprobada = 0;
  let pagada = 0;
  let quemada = 0;
  for (const row of rows) {
    spent += centsOf(num(row.cost));
    if (row.status === "pagada") payouts += centsOf(num(row.payoutAmount));
    if (row.status === "activa") activa += 1;
    else if (row.status === "aprobada") aprobada += 1;
    else if (row.status === "pagada") pagada += 1;
    else if (row.status === "quemada") quemada += 1;
  }
  return {
    rows,
    spent: spent / 100,
    payouts: payouts / 100,
    net: (payouts - spent) / 100,
    activa,
    aprobada,
    pagada,
    quemada,
    passed: aprobada + pagada,
    count: rows.length,
  };
}

export function buildTransfers(txns, accounts) {
  const byId = new Map((accounts || []).map((account) => [account.id, account.name]));
  const groups = new Map();
  for (const txn of txns) {
    if (!isTransfer(txn) || txn.transferGroupId == null) continue;
    const group = groups.get(txn.transferGroupId) || { groupId: txn.transferGroupId, legs: [] };
    group.legs.push(txn);
    groups.set(txn.transferGroupId, group);
  }
  return [...groups.values()]
    .map((group) => {
      const out = group.legs.find((leg) => leg.transferLeg === "out");
      const inn = group.legs.find((leg) => leg.transferLeg === "in");
      return {
        groupId: group.groupId,
        amount: out?.amount ?? inn?.amount ?? null,
        date: out?.date || inn?.date || null,
        monthId: out?.monthId ?? inn?.monthId ?? null,
        week: out?.week ?? inn?.week ?? null,
        notes: out?.notes || inn?.notes || null,
        fromAccountId: out?.accountId ?? null,
        toAccountId: inn?.accountId ?? null,
        fromName: out?.accountId != null ? byId.get(out.accountId) || "—" : "—",
        toName: inn?.accountId != null ? byId.get(inn.accountId) || "—" : "—",
        outId: out?.id ?? null,
        inId: inn?.id ?? null,
      };
    })
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || b.groupId - a.groupId);
}
