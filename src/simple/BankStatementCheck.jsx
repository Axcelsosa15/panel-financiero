import {useId,useState} from "react";
import { useDraftGuard } from "../draftGuard.js";
import {optionalUserAmount} from "../../server/fieldParsers.js";
import {validDate} from "../financialMap.js";
import {money,shortDate} from "./simpleModel.js";
const fmt=value=>Number.isSafeInteger(value)?money(value/100,{cents:true}):"Sin confirmar";
const signed=value=>Number.isSafeInteger(value)&&value>0?"+"+fmt(value):fmt(value);
const STATUS={unobserved:"Sin comparar",matched:"Coincide con el libro",difference:"Diferencia detectada",incomplete:"No comparable",invalid:"Comparación no válida"};
function parseAmount(value){
  try {const n=optionalUserAmount(value,message=>{throw Error(message)},{allowNegative:true});
    return n==null?{error:"Escribe el saldo observado, incluso si es cero.",cents:null}:{error:"",cents:Math.round(n*100)};
  }catch(error){return {error:error.message,cents:null};}
}
/** Personal observation, temporary in the page. No save(), API or ledger mutation. */
export default function BankStatementCheck({account,today,draft,result,onDraft,onCompare,onReset,onTrace}){
  const [open,setOpen]=useState(false),[error,setError]=useState(null),id=useId();
  const fields=draft||{date:today,amount:result?.observedCents==null?"":String(result.observedCents/100)};
  const status=result?.status||"unobserved",compared=status!=="unobserved";
  const dirty=compared&&(fields.date!==result.date||parseAmount(fields.amount).cents!==result.observedCents);
  // Lo escrito frena la recarga de la actualización automática (PF-AUDIT-109).
  useDraftGuard(Boolean(open&&draft&&(!compared||dirty)));
  const change=patch=>{setError(null);onDraft({...fields,...patch});};
  const submit=event=>{
    event.preventDefault();
    if(!validDate(fields.date)||fields.date>today){setError({field:"date",message:"Elige una fecha válida hasta hoy; no puede ser futura."});return;}
    const parsed=parseAmount(fields.amount);
    if(parsed.error){setError({field:"amount",message:parsed.error});return;}
    setError(null);onCompare({date:fields.date,amountCents:parsed.cents});
  };
  const stateLabel=STATUS[status]||STATUS.unobserved;
  return <div className="mb-reconcile">
    <button type="button" className="mb-reconcile-toggle ghost" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(v=>!v)}>
      <span className="mb-reconcile-toggle-label"><svg className="mb-disclosure-chevron" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg>Conciliar saldo</span>
      {!open?<span className={`mb-reconcile-chip is-${status}`}>{dirty?"Cambios sin comparar":stateLabel}</span>:null}
    </button>
    <div id={id} hidden={!open} className="mb-reconcile-body">{open?<form noValidate onSubmit={submit} aria-label={`Comparar saldo de ${account.name}`} className="mb-reconcile-form">
      <div className="mb-reconcile-intro"><strong>Compara con tu extracto</strong><p>Temporal, solo en esta sesión. No modifica el libro ni guarda la observación.</p></div>
      <div className="mb-reconcile-fields">
        <label>Fecha del saldo observado<input type="date" aria-label="Fecha del saldo observado" value={fields.date} max={today} onChange={e=>change({date:e.target.value})} aria-invalid={error?.field==="date"||undefined} aria-describedby={error?.field==="date"?id+"-error":undefined}/></label>
        <label>Saldo observado<input type="text" inputMode="decimal" aria-label="Saldo observado" placeholder="0.00" value={fields.amount} onChange={e=>change({amount:e.target.value})} aria-invalid={error?.field==="amount"||undefined} aria-describedby={error?.field==="amount"?id+"-error":id+"-amount-help"} autoComplete="off"/></label>
      </div>
      <p className="s-muted" id={id+"-amount-help"}>{account.kind==="tarjeta"?"Tarjeta: positivo si debes, negativo si tienes saldo a favor. Un alias no tiene saldo propio.":"Usa el saldo que muestra la cuenta a esa fecha. Acepta cero y valores negativos."}</p>
      {error?<p className="s-problem" id={id+"-error"} role="alert">{error.message}</p>:null}
      <div className="mb-reconcile-actions"><button type="submit" className="s-primary">Comparar saldo</button>{compared?<button type="button" className="s-ghost ghost" onClick={()=>{onReset();setError(null);}}>Borrar comparación</button>:null}</div>
      {compared?<section className={`mb-reconcile-results is-${status}`} aria-label="Resultado de la comparación">
        <div className="mb-reconcile-result-head"><strong role="status">{stateLabel}</strong><small>{validDate(result.date)?shortDate(result.date):"Fecha no válida"}</small></div>
        {dirty?<p className="mb-notice">Cambios sin comparar. El resultado corresponde a la última comparación.</p>:null}
        <dl className="mb-reconcile-dl">
          <div><dt>Observado en extracto</dt><dd>{fmt(result.observedCents)}</dd></div>
          <div><dt>Según el libro{status==="incomplete"&&result.expectedCents!=null?" · provisional":""}</dt><dd>{fmt(result.expectedCents)}</dd></div>
          <div className="mb-reconcile-difference"><dt>Diferencia (observado − libro)</dt><dd>{result.differenceCents==null?"Sin confirmar":signed(result.differenceCents)}</dd></div>
        </dl>
        {Number.isSafeInteger(result.expectedCents)&&Number.isInteger(result.recordCount)?<p>{result.recordCount} {result.recordCount===1?"registro fechado considerado":"registros fechados considerados"} hasta esa fecha.</p>:null}
        {result.date!==today?<p>El origen del saldo muestra el libro completo hasta hoy; revisa las fechas.</p>:null}
        {result.issues?.length?<ul className="mb-reconcile-issues">{result.issues.map(issue=><li key={issue.code}>{issue.label}</li>)}</ul>:null}
        {status==="matched"?<p>Coincide en el libro, no certifica el extracto.</p>:status==="difference"?<p>Revisa los movimientos o el saldo inicial antes de ajustar cualquier dato.</p>:<p>Provisional. No hay una diferencia definitiva hasta revisar los pendientes.</p>}
        <button type="button" className="s-ghost ghost" onClick={onTrace}>Consultar origen del saldo</button>
      </section>:null}
      <p className="s-muted mb-reconcile-caveat">El saldo inicial no tiene fecha registrada. Compara solo si corresponde al inicio de este libro; una coincidencia no certifica el extracto.</p>
    </form>:null}</div>
  </div>;
}
