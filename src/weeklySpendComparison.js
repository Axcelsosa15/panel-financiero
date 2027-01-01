import { validDate } from "./financialMap.js";
const DAY=86400000;
function duration(row){
  if(!row||!validDate(row.from)||!validDate(row.to)||row.to<row.from)return 0;
  const days=(Date.parse(row.to+"T00:00:00Z")-Date.parse(row.from+"T00:00:00Z"))/DAY+1;
  return Number.isInteger(days)&&days>0&&days<=31?days:0;
}

/** Compare recorded spends over completed civil date windows. If the spans
 * differ, compare exact cents per day; round only the displayed difference.
 * A nonzero difference below a cent remains directional, not "equal". */
export function weeklySpendComparison(current,previous,today){
  const days=duration(current),priorDays=duration(previous);
  if(!days||!priorDays||!validDate(today))return null;
  if(today<current.from)return {kind:"future"};
  if(today<=current.to||today<=previous.to)return {kind:"incomplete"};
  if(typeof current.spent!=="number"||typeof previous.spent!=="number"||
      !Number.isSafeInteger(Math.round(current.spent*100))||
      !Number.isSafeInteger(Math.round(previous.spent*100)))return null;
  if(current.spent<=0&&previous.spent<=0)return null;
  const a=BigInt(Math.round(current.spent*100)),b=BigInt(Math.round(previous.spent*100));
  const delta=days===priorDays?a-b:a*BigInt(priorDays)-b*BigInt(days);
  const denominator=days===priorDays?1n:BigInt(days*priorDays);
  const absolute=delta<0n?-delta:delta;
  const rounded=(absolute*2n+denominator)/(2n*denominator);
  if(rounded>BigInt(Number.MAX_SAFE_INTEGER))return null;
  return {kind:days===priorDays?"total":"daily",direction:delta>0n?1:delta<0n?-1:0,amount:Number(rounded)/100};
}
