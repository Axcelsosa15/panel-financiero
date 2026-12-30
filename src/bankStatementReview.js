/** Temporary statement observations, never persisted and never journaled.
 * Compare the recorded opening and dated effective ledger through the cutoff,
 * using the exact account effects and verified legs already in bankFlow.
 * Opening balances have no date in the existing model; this is a comparison
 * with the book, not proof of a reconciled statement.
 */
import {buildBankFlow} from "./bankFlow.js";
import {validDate} from "./financialMap.js";

const list=value=>Array.isArray(value)?value:[];
const max=BigInt(Number.MAX_SAFE_INTEGER);
const safe=value=>value>max||value< -max?null:Number(value);
const labels={
  "invalid-observation":"Fecha o importe del extracto no válido.",
  "unknown-opening-balance":"Falta el saldo inicial registrado.",
  "invalid-opening-balance":"El saldo inicial no es válido.",
  "missing-date":"Hay movimientos sin fecha.",
  "invalid-date":"Hay fechas inválidas en el libro.",
  "missing-amount":"Hay movimientos sin importe.",
  "invalid-amount":"Hay importes inválidos o fracciones de centavo.",
  "unknown-section":"Hay movimientos sin una clasificación válida.",
  "invalid-transfer":"Hay transferencias con patas, importes o fechas inconsistentes.",
  "possible-duplicate":"Hay posibles movimientos duplicados sin revisar.",
  "duplicate-transaction-id":"Hay identificadores repetidos en el libro.",
  "invalid-account-id":"El identificador de cuenta no es válido.",
  "invalid-transaction-id":"Hay identificadores de movimiento no válidos.",
  "duplicate-account-id":"Hay identificadores de cuenta repetidos.",
  "unassigned-account":"Hay movimientos sin cuenta que podrían afectar este saldo.",
  "orphan-account":"Hay movimientos con una cuenta no disponible.",
  "stale-exclusion":"Hay exclusiones de duplicados pendientes de revisión.",
  "balance-mismatch":"No coincide el saldo registrado hoy con las filas disponibles del libro.",
  "overflow":"El importe supera la precisión segura del panel.",
  "missing-ledger":"No está disponible el libro completo.",
};
const makeIssue=code=>({code,label:labels[code]||"Hay un registro pendiente de revisión."});
const comparable=row=>row.status==="matched"||row.status==="difference";
function aggregate(rows) {
  const known=rows.filter(comparable),result={count:known.length,totalCount:rows.length,date:null,observedCents:null,expectedCents:null,differenceCents:null};
  if(!rows.length||known.length!==rows.length||!known.every(row=>row.date===known[0].date))return result;
  const observed=safe(known.reduce((sum,row)=>sum+BigInt(row.observedCents),0n));
  const expected=safe(known.reduce((sum,row)=>sum+BigInt(row.expectedCents),0n));
  const difference=observed==null||expected==null?null:safe(BigInt(observed)-BigInt(expected));
  return difference==null?result:{...result,date:known[0].date,observedCents:observed,expectedCents:expected,differenceCents:difference};
}

export function reviewBankStatements(state={},observations={}) {
  const today=state.today, sourceAccounts=list(state.accounts?.rows);
  // Observations are keyed by account ID and the bank map indexes those IDs
  // canonically. Numeric/string aliases cannot identify two separate
  // statements, nor can an observation settle whichever opening came first.
  const accountsById=new Map(), duplicateAccountIds=new Set();
  for(const account of sourceAccounts){
    const key=account.id==null?null:String(account.id);
    if(accountsById.has(key))duplicateAccountIds.add(key);
    else accountsById.set(key,account);
  }
  const ledgerRows=list(state.ledger).flatMap(month=>list(month.transactions));
  const txnById=new Map();
  for(const txn of ledgerRows){const group=txnById.get(txn.id)||[];group.push(txn);txnById.set(txn.id,group);}
  const byGroup=new Map();
  for(const txn of ledgerRows)if(txn.transferGroupId!=null){const group=byGroup.get(txn.transferGroupId)||[];group.push(txn);byGroup.set(txn.transferGroupId,group);}
  const flow=validDate(today)&&Array.isArray(state.ledger)?buildBankFlow(state,{}, {from:"0001-01-01",to:today}):null;
  const byAccount=new Map(list(flow?.accounts).map(row=>[row.id,row]));
  const results=[];
  for(const [accountKey,account] of accountsById){
    const input=observations?.[account.id],row={accountId:account.id,name:account.name||"Cuenta",kind:account.kind||"otro",
      date:input?.date??null,observedCents:Number.isSafeInteger(input?.amountCents)?input.amountCents:null,
      expectedCents:null,differenceCents:null,status:"unobserved",issues:[],recordCount:0};
    results.push(row);
    if(input==null)continue;
    if(!validDate(today)||!validDate(row.date)||row.date>today||row.observedCents==null){row.status="invalid";row.issues=[makeIssue("invalid-observation")];continue;}
    if(duplicateAccountIds.has(accountKey)){
      row.status="incomplete";row.issues=[makeIssue("duplicate-account-id")];continue;
    }
    if(!Number.isSafeInteger(account.id)||account.id<=0){row.status="incomplete";row.issues=[makeIssue("invalid-account-id")];continue;}
    const issues=new Set(), relevant=txn=>!validDate(txn?.date)||txn.date<=row.date;
    const evidence=byAccount.get(account.id);
    if(!flow||!evidence){issues.add("missing-ledger");}
    if(evidence){
      // Ignore directory labels: they do not change an individual account's
      // balance. For undated or unidentified entries, don't claim a date.
      for(const e of flow.exceptions){
        if(!e.blocking||e.scope==="directory"&&e.type!=="duplicate-account-id")continue;
        if(e.type==="overflow"&&e.accountId==null)continue; // group total failure is independent
        const linked=[...(e.txnIds||[]),e.txnId].flatMap(id=>txnById.get(id)||[]);
        if(e.groupId!=null)linked.push(...(byGroup.get(e.groupId)||[]));
        const mayAffect=e.accountId===account.id||linked.some(t=>t.accountId===account.id)||
          ["unassigned-account","orphan-account"].includes(e.type)||
          (e.type==="stale-exclusion"&&e.accountId==null);
        if(!mayAffect)continue;
        // A broken pair whose other leg is dated before cutoff is not settled,
        // even if the selected account's leg carries a later date.
        const applies=linked.length?linked.some(relevant):!validDate(e.date)||e.date<=row.date;
        if(applies)issues.add(e.type);
      }
      if(!Array.isArray(state.ledger)||state.ledger.some(month=>!Array.isArray(month.transactions)))issues.add("missing-ledger");
      const opening=evidence.openingBalanceCents;
      if(opening==null)issues.add("unknown-opening-balance");
      else {
        let total=BigInt(opening);
        for(const txn of evidence.balanceTransactions){
          if(!txn.dateKnown||txn.date>row.date||txn.transfer&&!txn.verifiedTransfer||!Number.isSafeInteger(txn.deltaCents))continue;
          total+=BigInt(txn.deltaCents);row.recordCount++;
        }
        row.expectedCents=safe(total);if(row.expectedCents==null)issues.add("overflow");
      }
    }
    row.issues=[...issues].map(makeIssue);
    if(issues.size||row.expectedCents==null){row.status="incomplete";continue;}
    row.differenceCents=safe(BigInt(row.observedCents)-BigInt(row.expectedCents));
    if(row.differenceCents==null){row.status="incomplete";row.issues.push(makeIssue("overflow"));continue;}
    row.status=row.differenceCents===0?"matched":"difference";
  }
  return {accounts:results,totals:{cash:aggregate(results.filter(row=>["banco","efectivo"].includes(row.kind))),cards:aggregate(results.filter(row=>row.kind==="tarjeta"))},
    comparableCount:results.filter(comparable).length,totalCount:results.length};
}
