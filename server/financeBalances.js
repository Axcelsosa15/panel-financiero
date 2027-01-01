/** Account, transfer and patrimonial projections (read-only). */
import { isTransfer, isCardAccount } from "./ledgerRules.js";
import { centsOf, num, isBlank, sumCents } from "./financePrimitives.js";
import { propCashEvidence, countsAsPassed, propFinished } from "../src/propFirmsStats.js";
import { transferEvidenceLookups, transferEvidenceGroups, verifiedTransferPair, duplicateCreationIdentity } from "../src/transferEvidence.js";
import { validDate } from "../src/financialMap.js";
import { AMOUNT_MAX } from "./fieldParsers.js";
import { ahorroSinSumar } from "../src/ahorroAnotado.js";

const FLOW_SECTIONS = new Set(["ingreso", "fijo", "variable", "ahorro", "deuda"]);

/**
 * Account balances. Tarjeta stores amount owed:
 * - compra (fijo/variable) increases owed
 * - pago deuda / transfer in / ingreso (reembolso) decreases owed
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
  // En una tarjeta, un ingreso (reembolso, devolución, cashback) es un abono:
  // baja lo que se debe. Sumarlo subía la deuda (sprint I, AUD-014).
  if (txn.section === "ingreso") return card ? -amount : amount;
  if (!FLOW_SECTIONS.has(txn.section)) return 0;
  if (card && (txn.section === "fijo" || txn.section === "variable")) return amount;
  return -amount; // en una tarjeta, deuda / ahorro es un abono
}

export function buildAccounts(model, txns, todayIso) {
  const accounts = Array.isArray(model.accounts) ? model.accounts : [];
  const repeatedAccountCreation=duplicateCreationIdentity(accounts);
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
        ...(repeatedAccountCreation(account)?{identityUncertain:true}:{}),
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

// Persisted legacy values must be finite, nonnegative, exact cents. A
// recorded valuation can remain visible for repair but cannot certify P/L.
function investmentCents(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > AMOUNT_MAX) return null;
  const cents = Math.round(value * 100);
  return Math.abs(value * 100 - cents) <= 1e-6 ? cents || 0 : null;
}

export function buildInvestments(model) {
  const accountRows = [...(Array.isArray(model.investmentAccounts) ? model.investmentAccounts : [])]
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.id - b.id);
  // Only an exact, unique account identity can own a position. A damaged
  // legacy link belongs in the unassigned subtotal, not in two accounts.
  const accountIdCounts = new Map();
  for(const account of accountRows)accountIdCounts.set(account.id,(accountIdCounts.get(account.id)||0)+1);
  const accountById = new Map(accountRows.filter(account=>Number.isSafeInteger(account.id)&&account.id>0&&accountIdCounts.get(account.id)===1).map(account => [account.id, account]));

  const rows = [...(Array.isArray(model.investments) ? model.investments : [])]
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.id - b.id)
    .map((row) => {
      const investmentAccountId = row.investmentAccountId ?? null;
      const account = investmentAccountId != null ? accountById.get(investmentAccountId) : null;
      const valueCents = investmentCents(row.currentValue);
      const costCents = investmentCents(row.costBasis);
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
        gain: valueCents != null && costCents != null ? (valueCents - costCents) / 100 : null,
      };
    });

  const holdingsByAccount=new Map(),unassignedRows=[];
  for(const row of rows){
    if(!accountById.has(row.investmentAccountId)){unassignedRows.push(row);continue;}
    if(!holdingsByAccount.has(row.investmentAccountId))holdingsByAccount.set(row.investmentAccountId,[]);
    holdingsByAccount.get(row.investmentAccountId).push(row);
  }
  // Same exact registered-cent arithmetic as the existing portfolio total;
  // invalid or missing valuations remain marked provisional, never rewritten.
  const summarize=holdings=>({
    totalValue:holdings.reduce((sum,row)=>sum+centsOf(num(row.currentValue)),0)/100,
    count:holdings.length,
    withoutValue:holdings.filter(row=>investmentCents(row.currentValue)==null).length,
  });
  const accounts = accountRows.map((account) => {
    const valid=accountById.get(account.id)===account;
    const holdings = valid?(holdingsByAccount.get(account.id)||[]):[];
    return {
      id: account.id,
      name: account.name || "",
      notes: account.notes ?? null,
      sortOrder: account.sortOrder,
      ...summarize(holdings),
      ...(!valid?{identityProvisional:true}:{}),
    };
  });
  const unassigned={...summarize(unassignedRows),orphanCount:unassignedRows.filter(row=>row.investmentAccountId!=null).length};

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
        ...(Object.hasOwn(goal,"paused") ? {paused:goal.paused}:{}),
        ...(Object.hasOwn(goal,"contributions") ? {contributions:goal.contributions}:{}),
        scopeValue,
        progressPct,
        remaining,
      };
    });

  const totalValue = portfolioValue;
  const withCost = rows.filter(row => investmentCents(row.costBasis) != null);
  const totalCost = withCost.reduce((sum, row) => sum + investmentCents(row.costBasis), 0)/100;
  // Sin costo o valor válido no se sabe si ganó o perdió; un cero explícito sí cuenta.
  const withBoth = rows.filter(row => row.gain != null);
  const gainCost = withBoth.reduce((sum, row) => sum + investmentCents(row.costBasis), 0)/100;
  return {
    rows,
    totalValue,
    totalCost: withCost.length ? totalCost : null,
    withoutCost: rows.length - withCost.length,
    withoutValue: rows.filter(row=>investmentCents(row.currentValue)==null).length,
    totalGain: withBoth.length ? withBoth.reduce((sum, row) => sum + investmentCents(row.currentValue) - investmentCents(row.costBasis), 0)/100 : null,
    gainCost: withBoth.length ? gainCost : null,
    withoutGain: rows.length - withBoth.length,
    count: rows.length,
    accounts: { rows: accounts, count: accounts.length, unassigned },
    goals: { rows: goalRows, count: goalRows.length },
  };
}

/**
 * Ahorros: yield buckets on Equity (not liquid cuentas, not ledger section ahorro).
 * `pendingLedger` (PF-AUDIT-005): ahorro anotado desde una cuenta líquida que
 * todavía no figura en el saldo escrito de Ahorros; el patrimonio lo avisa.
 */
export function buildSavings(model, txns = model?.txns, todayIso = "") {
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
    pendingLedger: ahorroSinSumar(model, txns, todayIso),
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

export function buildPropFirms(model,today=null) {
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
  let activa = 0;
  let aprobada = 0;
  let pagada = 0;
  let quemada = 0;
  for (const row of rows) {
    if (row.status === "activa") activa += 1;
    else if (row.status === "aprobada") aprobada += 1;
    else if (row.status === "pagada") pagada += 1;
    else if (row.status === "quemada") quemada += 1;
  }
  return {
    rows,
    ...propCashEvidence(rows,today),
    activa,
    aprobada,
    pagada,
    quemada,
    passed: rows.filter(row=>countsAsPassed(row,today)).length,
    finished: rows.filter(propFinished).length,
    count: rows.length,
  };
}

/** History must not trust the first pair of a malformed group. A safe removal
 * requires an unambiguous two-leg identity, independently of whether the
 * amount/date/account evidence is complete. No writing or repairing here. */
export function buildTransfers(txns,accounts) {
  accounts=accounts||[];
  const lookup=transferEvidenceLookups(accounts,txns),groups=transferEvidenceGroups(txns,isTransfer);
  const validId=id=>Number.isSafeInteger(id)&&id>0;
  const accountName=txn=>{const row=lookup.accountFor(txn);return validId(row?.id)?row.name:"—";};
  return [...groups].map(([key,legs])=>{
    const out=legs.find(t=>t.transferLeg==="out"),inn=legs.find(t=>t.transferLeg==="in");
    const id=out?.transferGroupId??inn?.transferGroupId??legs[0].transferGroupId??null;
    const deletable=validId(id)&&legs.length===2&&out!=null&&inn!=null&&out.id!==inn.id&&
      legs.every(t=>t.section==="transferencia"&&t.transferGroupId===id&&(t.transfer_group_id==null||t.transfer_group_id===id)&&validId(t.id)&&!lookup.duplicateTxn(t));
    const pair=deletable?verifiedTransferPair(legs,{...lookup,validDate}):null;
    const date=legs.find(t=>validDate(t.date))?.date??null;
    return {key,groupId:id,complete:!!pair,deletable,amount:pair?pair.amount/100:null,date,monthId:out?.monthId??inn?.monthId??legs[0].monthId,
      notes:out?.notes??inn?.notes??null,fromName:accountName(out),toName:accountName(inn),
      week:out?.week??inn?.week??null,fromAccountId:out?.accountId??null,toAccountId:inn?.accountId??null,outId:out?.id??null,inId:inn?.id??null};
  }).sort((a,b)=>String(b.date||"").localeCompare(String(a.date||""))||b.key.localeCompare(a.key,undefined,{numeric:true}));
}
