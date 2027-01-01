/** Card boundaries invert the interpretation of recorded balances. Bind the
 * confirmation to the actual account and its linked creditors so a stale
 * selector cannot silently unlink a newly added debt. No data is written here. */
export function accountKindChangeEvidence(account,nextKind,debts=[]){
  if(!account || typeof nextKind!=="string")return null;
  const from=account.kind||"otro";
  if((from==="tarjeta")===(nextKind==="tarjeta"))return null;
  const linked=(debts||[]).filter(debt=>debt.accountId===account.id)
    .sort((a,b)=>a.id-b.id).map(debt=>[debt.id,debt.name??"",debt.currentBalance??null]);
  return {account:[account.id,account.name??"",from,nextKind,account.openingBalance??null],debtLinks:linked};
}

export function assertAccountKindChange(account,nextKind,debts,confirmation,fail){
  const expected=accountKindChangeEvidence(account,nextKind,debts);
  if(!expected){
    if(confirmation!=null)fail("El tipo de cuenta cambió desde la confirmación. Revisa la cuenta.");
    return null;
  }
  if(!confirmation||JSON.stringify(confirmation.account)!==JSON.stringify(expected.account)
      ||JSON.stringify(confirmation.debtLinks)!==JSON.stringify(expected.debtLinks))
    fail("Confirma el cambio de tipo de cuenta y sus vínculos actuales antes de guardar.");
  return expected;
}
