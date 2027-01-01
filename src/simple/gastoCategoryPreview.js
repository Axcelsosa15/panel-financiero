import { exactTransferCents } from "../transferEvidence.js";
import { validDate } from "../financialMap.js";
const key=name=>String(name||"").trim().toLocaleLowerCase("es");

/** Read-only preview of a NEW variable expense against the existing caps.
 * Do not include a different selected book month, a fixed payment already
 * reserved, or a partial/ambiguous cap as if it were exact.
 * @param {any[]} rows
 * @param {string} group
 * @param {string} name
 * @param {number} amount
 * @param {{today?:string,activeMonth?:{year?:number,month?:number}}} [context]
 */
export function previewCategorySpend(rows,group,name,amount,{today,activeMonth}={}) {
  const payment=exactTransferCents(amount);
  if(group!=="variable"||!key(name)||payment==null||payment<=0||!validDate(today))return [];
  const row=(Array.isArray(rows)?rows:[]).find(r=>r?.seccion===group&&!r.nameProvisional&&key(r.categoria)===key(name));
  if(!row)return [];
  const isBookMonth=Number.isInteger(activeMonth?.year)&&Number.isInteger(activeMonth?.month)&&activeMonth.year===Number(today.slice(0,4))&&activeMonth.month===Number(today.slice(5,7));
  const out=[];
  for(const periodo of ["dia","semana","mes"]){
    if(periodo==="mes"&&!isBookMonth)continue;
    const cap=row[periodo];
    if(!cap)continue;
    const available=exactTransferCents(cap.queda);
    if(cap.limitProvisional||cap.spendProvisional||available==null||!Number.isSafeInteger(available-payment)){
      out.push({periodo,estado:"por-confirmar",restante:null});continue;
    }
    const remaining=available-payment;
    const limit=exactTransferCents(cap.tope),spent=exactTransferCents(cap.gastado);
    const evidence=limit!=null&&spent!=null&&limit-spent===available?{limite:limit/100,registrado:spent/100}:null;
    out.push({periodo,estado:remaining<0?"supera":"dentro",restante:remaining/100,...(evidence?{evidence}:{})});
  }
  return out;
}
