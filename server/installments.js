// One monthly obligation. Dates are local calendar dates, amounts are USD.
// A cycle override may divide an original installment, but can never change the
// contractual series or its amount. Cross-cycle dates require explicit payment links.
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const defaultFail = message => { throw new Error(message); };
const validDate = date => typeof date === "string" && /^\d{4}-\d\d-\d\d$/.test(date) &&
  Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date;
const cents = amount => Math.round(Number(amount)*100);
function cleanPart(part,fail) {
  const date=part?.date, amount=Number(part?.amount);
  if (!validDate(date)) return fail("Revisa las fechas del plan.");
  if (!(amount>0) || !Number.isSafeInteger(cents(amount)) || Math.abs(amount*100-cents(amount))>1e-6)
    return fail("Cada cuota necesita un monto positivo con hasta dos decimales.");
  return {date,amount,note:String(part.note??"").trim().slice(0,120)};
}
function templateParts(plan,month) {
  if (!Array.isArray(plan?.parts) || !plan.parts.length || plan.parts.length>31 || !MONTH.test(month)) return null;
  // A legacy malformed template is not evidence of a usable payment date.
  try { for (const part of plan.parts) cleanPart(part,defaultFail); } catch { return null; }
  const first=plan.parts[0].date.slice(0,7);
  if (plan.parts.some((part,i)=>part.date.slice(0,7)!==first || (i>0 && part.date<plan.parts[i-1].date))) return null;
  if (month<first || (!plan.repeat && month!==first)) return null;
  const [year,m]=month.split("-").map(Number);
  const last=new Date(year,m,0).getDate();
  return plan.parts.map((p,origin)=>({
    ...p, origin, date:month+"-"+String(Math.min(last,Number(p.date.slice(-2)))).padStart(2,"0")
  }));
}

/** Same exact cycle checks for persisted reads and writes. */
function cleanCycle(base,month,rows,fail=defaultFail) {
  if (!base || !Array.isArray(rows)||rows.length<1||rows.length>31) return fail("El ajuste debe conservar su ciclo.");
  const legacy=rows.every(p=>p?.origin==null);
  if (legacy && rows.length!==base.length) return fail("El ajuste no identifica las cuotas originales.");
  const clean=rows.map((p,i)=>{
    const part=cleanPart(p,fail),origin=legacy?i:p?.origin;
    if (!Number.isInteger(origin)||origin<0||origin>=base.length||part.date.slice(0,7)!==month)
      return fail("El ajuste debe conservar ciclo e importes.");
    return {...part,origin};
  });
  if (clean.some((p,i)=>i>0&&(p.date<clean[i-1].date||p.origin<clean[i-1].origin)))
    return fail("Mantén las cuotas en orden dentro de su ciclo.");
  const sums=base.map(()=>0);
  for (const p of clean) sums[p.origin]+=cents(p.amount);
  if (sums.some((sum,i)=>sum!==cents(base[i].amount))) return fail("El ajuste debe conservar el importe de cada cuota original.");
  return {clean,legacy};
}

export function validatePlan(plan,total,fail=defaultFail) {
  if (plan==null) return null;
  if (!Array.isArray(plan.parts)||!plan.parts.length||plan.parts.length>31) return fail("Usa entre 1 y 31 fechas.");
  const parts=plan.parts.map(p=>cleanPart(p,fail)).sort((a,b)=>a.date.localeCompare(b.date));
  if (parts.some(p=>p.date.slice(0,7)!==parts[0].date.slice(0,7))) return fail("Elige fechas del mismo mes.");
  if (parts.reduce((sum,p)=>sum+cents(p.amount),0)!==cents(total))
    return fail("Las cuotas deben sumar el total mensual. Ajusta el plan en Próximos.");
  const result={repeat:plan.repeat===true,parts};
  if (plan.cycles!=null) {
    if (typeof plan.cycles!=="object"||Array.isArray(plan.cycles)) return fail("Ciclos inválidos");
    const cycles={};
    for (const [month,rows] of Object.entries(plan.cycles)) {
      const base=templateParts(result,month);
      const {clean,legacy}=cleanCycle(base,month,rows,fail);
      // Keep legacy data shape if nothing was split; older exports remain readable.
      cycles[month]=legacy?clean.map(({origin,...p})=>p):clean;
    }
    result.cycles=cycles;
  }
  return result;
}

/** A valid-looking legacy template may still disagree with its parent bill. */
export function planContractIssue(plan,expectedTotal) {
  if (plan==null) return false;
  const amount=Number(expectedTotal);
  if (expectedTotal==null || expectedTotal==="" || !Number.isFinite(amount) || !(amount>0) || !Number.isSafeInteger(cents(amount)) || Math.abs(amount*100-cents(amount))>1e-6) return true;
  const first=typeof plan?.parts?.[0]?.date==="string"?plan.parts[0].date.slice(0,7):"";
  const base=templateParts(plan,first);
  return !base || base.reduce((sum,p)=>sum+cents(p.amount),0)!==cents(amount);
}

export function partsFor(plan,month,expectedTotal = undefined) {
  if (arguments.length>=3 && planContractIssue(plan,expectedTotal)) return null;
  const base=templateParts(plan,month);
  if (!base) return null;
  const override=plan.cycles?.[month];
  // Stored adjustments can predate validation. A wrong amount or origin
  // is just as unsafe as an invalid date. Keep the entire valid contractual
  // series when the override cannot establish every original cent. Read only.
  let source=base, adjustmentFallback=false;
  if (override!=null) {
    try { cleanCycle(base,month,override); source=override; }
    catch { adjustmentFallback=true; /* The malformed override remains in storage for explicit repair. */ }
  }
  return source.map((p,i)=>{
    const origin=p.origin??i;
    return {...p,origin,originalDate:base[origin]?.date??p.date,...(adjustmentFallback?{adjustmentFallback:true}:{})};
  });
}

// Allocate once per bill, then consume the credit in chronological order.
export function applyCredit(parts,paid) {
  let credit=Math.max(0,cents(paid));
  return parts.map((part,index)=>{
    const amount=cents(part.amount);
    const used=Math.min(credit,amount);
    credit-=used;
    return {...part,index,paid:used/100,remaining:(amount-used)/100};
  });
}

export function revisePart(plan,index,patch,total,cycle=patch.date?.slice(0,7)) {
  const parts=partsFor(plan,cycle,total);
  if (!parts?.[index] || patch.date?.slice(0,7)!==cycle || (index&&parts[index-1].date>patch.date)||parts[index+1]?.date<patch.date)
    throw Error("Mantén la cuota entre las fechas vecinas del mismo ciclo.");
  const changed=parts.map((p,i)=>i===index?{...p,date:patch.date,note:patch.note}:p);
  return validatePlan({...plan,cycles:{...plan.cycles,[cycle]:changed}},total);
}

/** Replace only the unpaid remainder. Never move or reallocate the already credited portion. */
export function splitRemaining(plan,cycle,index,paid,proposed,total,fail=defaultFail) {
  const parts=partsFor(plan,cycle,total),part=parts?.[index];
  const paidCents=cents(paid);
  if (!part||!Number.isSafeInteger(paidCents)||paidCents<0||paidCents>=cents(part.amount))
    return fail("Esta cuota ya no tiene saldo pendiente.");
  if (!Array.isArray(proposed)||!proposed.length||proposed.length>31)
    return fail("Indica entre 1 y 31 fechas para el saldo pendiente.");
  const replacement=proposed.map(p=>({...cleanPart(p,fail),origin:part.origin}));
  if (replacement.some(p=>p.date.slice(0,7)!==cycle)) return fail("Por ahora las fechas deben quedar dentro del ciclo original.");
  if (replacement.reduce((sum,p)=>sum+cents(p.amount),0)!==cents(part.amount)-paidCents)
    return fail("Las nuevas cuotas deben sumar exactamente el saldo pendiente.");
  if (paidCents) replacement.unshift({...part,amount:paidCents/100});
  const changed=[...parts.slice(0,index),...replacement,...parts.slice(index+1)];
  return validatePlan({...plan,cycles:{...plan.cycles,[cycle]:changed}},total,fail);
}

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function normalizeInstallmentHistory(raw,fail=()=>{}) {
  if(raw==null) return {};
  if(typeof raw!=="object"||Array.isArray(raw)){fail("Historial de cuotas no válido");return {};}
  const clean={};
  for(const [key,event] of Object.entries(raw)){
    try{
      if(!UUID.test(key)||!event||!["deuda","fijo"].includes(event.source)||
         !Number.isSafeInteger(event.id)||event.id<1||!MONTH.test(event.cycle)||
         typeof event.at!=="string"||!Number.isFinite(Date.parse(event.at))||
         !Number.isSafeInteger(event.index)||event.index<0||
         !Number.isSafeInteger(event.paidCents)||event.paidCents<0) throw Error();
      const normalize=rows=>{
        if(!Array.isArray(rows)||!rows.length||rows.length>31)throw Error();
        return rows.map(p=>{
          const part=cleanPart(p,defaultFail);
          if(part.date.slice(0,7)!==event.cycle||!Number.isInteger(p.origin)||p.origin<0||p.origin>30)throw Error();
          return {...part,origin:p.origin};
        });
      };
      const before=normalize(event.before),after=normalize(event.after);
      if(before.reduce((s,p)=>s+cents(p.amount),0)!==after.reduce((s,p)=>s+cents(p.amount),0))throw Error();
      const parents=event.parents??[];
      if(!Array.isArray(parents)||parents.some(id=>typeof id!=="string"||!UUID.test(id)||id===key))throw Error();
      clean[key]={source:event.source,id:event.id,cycle:event.cycle,index:event.index,paidCents:event.paidCents,at:event.at,before,after,parents:[...new Set(parents)]};
    }catch{fail("Evento de cuota no válido");}
  }
  return clean;
}

/** Concurrent edits of the same cycle retain both proposals in the event log. */
export function installmentHeads(raw,source,id,cycle) {
  const events=Object.entries(normalizeInstallmentHistory(raw)).filter(([,e])=>e.source===source&&e.id===id&&e.cycle===cycle);
  const superseded=new Set(events.flatMap(([,e])=>e.parents));
  return events.filter(([key])=>!superseded.has(key)).map(([key,e])=>({...e,key}));
}
export function conflictingInstallmentHeads(heads) {
  return new Set(heads.map(e=>JSON.stringify(e.after))).size>1;
}
