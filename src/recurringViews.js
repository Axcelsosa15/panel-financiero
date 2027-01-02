/** Existing read-only consumers. Keep recurring rows outside state.upcoming
 * (which is editable and counted by Cheque), and outside calendar due/plan
 * event types, even when numeric rule IDs coincide with obligation IDs. */
import { recurringReadExposure } from "./cashForecast.js";
import { shiftDay, validDate } from "./financialMap.js";
import { transferEvidenceLookups } from "./transferEvidence.js";

const windowDays = value => Number.isInteger(Number(value))?Math.min(366,Math.max(1,Number(value))):30;

export function recurringViewRows(state, days = state.upcoming?.windowDays ?? state.settings?.windowDays ?? 30) {
  if(!validDate(state?.today))return [];
  // Próximos' existing date contract includes today + N days.
  const horizon=shiftDay(state.today,windowDays(days));
  const exposure=recurringReadExposure(state,windowDays(days)+1);
  const accounts=state.accounts?.rows||[];
  const evidence=transferEvidenceLookups(accounts,[]);
  return exposure.rows.filter(row=>row.date>=state.today&&row.date<=horizon).map(row=>{
    const account=evidence.accountFor(row);
    return {key:"recurring:"+row.key,source:"recurring",kind:"recurring",
      ruleId:row.ruleId,name:row.name,date:row.date,section:row.section,amount:row.cents/100,
      days:Math.round((Date.parse(row.date+"T00:00:00Z")-Date.parse(state.today+"T00:00:00Z"))/86400000),
      status:"Por confirmar",readOnly:true,accountId:account?.id??null,
      overlap:row.overlap,reserveCents:row.reserveCents,
      note:row.overlap?"Posible coincidencia":null};
  });
}
