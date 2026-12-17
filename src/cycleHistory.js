import {validatePlan} from "../server/installments.js";

export function recordCycle(model,source,id,before,after,month){
  const debt=source==="deuda";
  const item=(debt?model.debts:model.budgetLines).find(t=>t.id===id);
  if(!item || JSON.stringify(item.plan)!==JSON.stringify(before))
    throw Error("La serie cambió. Recarga antes de continuar.");
  const plan=validatePlan(after,debt?item.minPayment:item.monthlyAmount);
  const entry={source,id,month,at:new Date().toISOString(),before,after:plan};
  model.cycleHistory=[entry,...(model.cycleHistory||[])].slice(0,30);
  item.plan=plan;
}
