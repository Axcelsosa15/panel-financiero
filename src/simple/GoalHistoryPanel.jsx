import {useId,useRef,useState} from "react";
import {api} from "../api.js";
import {leerMonto} from "../../server/fieldParsers.js";
import {useSubmitLock} from "../useSubmitLock.js";
import {useDraftGuard} from "../draftGuard.js";
import {hrefOf} from "./routes.js";
import {money,shortDate} from "./simpleModel.js";
import {unlinkedGoalPlans} from "./goalLinks.js";
import "./goal-progress.css";

const blank = today=>({kind:"deposit",date:today||"",amount:"",note:""});
const token = ()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,"0")).join("");
const fullDate = value=>value?`${shortDate(value)} ${value.slice(0,4)}`:"Sin fecha";
const monthText = month=>new Intl.DateTimeFormat("es-US",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(month+"-01T12:00:00Z"));

/** A confirmed user entry is history only: it neither creates a financial
 * movement nor moves/applies a reservation or changes current holdings. */
export default function GoalHistoryPanel({goal,state,save}){
  const {history}=goal;
  const [form,setForm]=useState(()=>blank(state.today));
  const [adding,setAdding]=useState(false);
  const [editing,setEditing]=useState(null);
  const [full,setFull]=useState(false);
  const [problem,setProblem]=useState("");
  const [planId,setPlanId]=useState("");
  const retry=useRef(null);
  const amountRef=useRef(null);
  const errId=useId();
  const lock=useSubmitLock();
  const dirty=adding&&(editing
    ? form.kind!==editing.kind||form.date!==editing.date||String(form.amount)!==String(editing.amount)||form.note!==(editing.note||"")
    : form.amount.trim()!==""||form.note.trim()!==""||form.date!==state.today||form.kind!=="deposit");
  useDraftGuard(dirty);
  const set=patch=>{setForm(value=>({...value,...patch}));setProblem("");};
  const submit=event=>{
    event.preventDefault();
    const parsed=leerMonto(form.amount);
    if(parsed.error||parsed.value==null||parsed.value<=0){
      setProblem(parsed.error||"Escribe un monto mayor que cero");amountRef.current?.focus();return;
    }
    if(!form.date||form.date>state.today){setProblem("La fecha debe corresponder a un aporte ya realizado");return;}
    const payload={date:form.date,amount:parsed.value,kind:form.kind,note:form.note.trim()||null};
    const fingerprint=JSON.stringify(payload);
    if(!retry.current||retry.current.fingerprint!==fingerprint)retry.current={fingerprint,id:token()};
    lock.run(async()=>{
      try{
        const actionBody=editing?{editContribution:{expected:editing,next:{id:retry.current.id,...payload}}}:{addContribution:{id:retry.current.id,...payload}};
        await save(()=>api.patchInvestmentGoal(goal.id,actionBody));
        retry.current=null;setForm(blank(state.today));setAdding(false);setEditing(null);setProblem("");
      }catch{ /* save() conserva y explica el error; el mismo borrador se puede reintentar. */ }
    });
  };
  const action=fn=>lock.run(async()=>{try{await save(fn);}catch{/* save() ya enseña el error */}});
  const close=()=>{
    if(dirty&&!window.confirm("¿Descartar el borrador de aporte sin guardar?"))return;
    setForm(blank(state.today));retry.current=null;setProblem("");setAdding(false);setEditing(null);
  };
  const available=unlinkedGoalPlans(state);
  const linked=goal.linkedPlans||[];
  const next=goal.linkedUpcoming||[];
  const rows=history.rows||[];
  return <div id={`s-meta19-${goal.id}`} className="s-meta19-details s-stack-sm s-goal-history">
    <h3>Avance y aportes</h3>
    <p className="s-muted">El acumulado de la meta es la valoración de {goal.investmentAccountId==null?"la cartera completa":"la cuenta de inversión asociada"}. El historial de aportes y retiros lo confirmas tú; no se suma de nuevo a esa valoración ni al saldo real.</p>
    {goal.paused?<p className="s-muted">Meta pausada. No se propone ritmo ni fecha estimada mientras siga pausada; el historial se conserva.</p>:null}
    {goal.pauseUnknown?<p className="s-warn-text">Estado de pausa por confirmar. No se propone ritmo hasta que lo revises.</p>:null}
    {save?<button className="s-ghost" type="button" disabled={lock.busy} onClick={()=>action(()=>api.patchInvestmentGoal(goal.id,{paused:!goal.paused}))}>{goal.paused?"Reactivar meta":"Pausar meta"}</button>:null}
    {goal.pauseUnknown&&save?<button className="s-ghost" type="button" disabled={lock.busy} onClick={()=>action(()=>api.patchInvestmentGoal(goal.id,{paused:false}))}>Confirmar meta activa</button>:null}
    <dl className="s-goal-history-metrics">
      <div><dt>Aportado neto registrado</dt><dd>{history.total==null?"Sin registros":money(history.total,{cents:true})}</dd></div>
      <div><dt>Fecha estimada</dt><dd>{history.estimate?fullDate(history.estimate.date):goal.done?"Objetivo alcanzado":goal.paused?"Pausada":"Sin estimación"}</dd></div>
      <div><dt>Fecha objetivo</dt><dd>{fullDate(goal.date)}</dd></div>
    </dl>
    {history.estimate?<p className="s-muted">Si mantienes el ritmo neto registrado de {monthText(history.estimate.from)} a {monthText(history.estimate.to)} ({money(history.estimate.net,{cents:true})} en {history.estimate.observationDays} días), podrías alcanzar el objetivo en {history.estimate.days} días desde hoy. Es una estimación sin suponer rendimientos futuros, no la fecha objetivo.</p>:
      !goal.done&&!goal.paused&&!goal.pauseUnknown?<p className="s-muted">{history.pending?"Hay aportes por confirmar; no se calcula una fecha con evidencia incompleta.":"Para estimar una fecha hacen falta registros en los dos meses completos anteriores, un ritmo neto positivo y saldo pendiente confirmado. Sin esos datos, no se inventa una fecha."}</p>:null}
    {history.pending?<p className="s-muted" role="status">{history.pending} {history.pending===1?"aporte por confirmar":"aportes por confirmar"}. Solo se muestran importes válidos; no se usa el historial incompleto para estimar.</p>:null}
    <h4>Avance mensual · aportes netos</h4>
    <dl className="s-goal-history-metrics">{history.monthly.map(month=><div key={month.month}><dt>{monthText(month.month)}</dt><dd>{month.net==null?"Sin registros":money(month.net,{cents:true})}</dd><small>{month.count?month.count+" registros":"No equivale a $0"}</small></div>)}</dl>
    <h4>Aportes recientes</h4>
    {rows.length?<ul className="s-list s-goal-history-list">{rows.slice(0,full?rows.length:5).map(entry=><li key={entry.id}>
      <span><strong>{entry.kind==="deposit"?"Aporte":"Retiro"} · {shortDate(entry.date)}</strong>{entry.note?<small>{entry.note}</small>:null}</span>
      <strong>{entry.kind==="withdrawal"?"−":"+"}{money(entry.amount,{cents:true})}</strong>
      {save?<button type="button" className="s-ghost s-small" disabled={lock.busy||history.pending>0||adding} aria-label={`Editar registro del ${entry.date}`} onClick={()=>{retry.current=null;setEditing(entry);setForm({kind:entry.kind,date:entry.date,amount:String(entry.amount),note:entry.note||""});setAdding(true);}}>Editar</button>:null}
      {save?<button type="button" className="s-ghost s-small" disabled={lock.busy||history.pending>0||adding} aria-label={`Quitar ${entry.kind==="deposit"?"aporte":"retiro"} del ${entry.date} por ${money(entry.amount)}`} onClick={()=>{if(window.confirm("¿Quitar este registro del historial? No se modificará ningún movimiento ni saldo real."))action(()=>api.patchInvestmentGoal(goal.id,{removeContributionId:entry.id,expectedContribution:entry}));}}>Quitar</button>:null}
    </li>)}</ul>:<p className="s-muted">No hay un historial de aportes vinculado a esta meta. Registra un aporte realizado cuando lo confirmes.</p>}
    {rows.length>5?<button type="button" className="s-ghost" onClick={()=>setFull(v=>!v)}>{full?"Ver menos":`Ver los ${rows.length} registros`}</button>:null}
    {save&&!adding?<button type="button" className="s-primary" disabled={lock.busy||history.pending>0} onClick={()=>{setEditing(null);setForm(blank(state.today));setAdding(true);}}>Registrar aporte o retiro</button>:null}
    {save&&adding?<form className="s-goal-contribution-form" onSubmit={submit}>
      <h4>{editing?"Editar registro":"Nuevo registro"}</h4>
      <p className="s-muted">Confirma un aporte o retiro ya realizado. Este registro solo documenta el historial.</p>
      <label className="s-field"><span>Tipo de registro</span><select value={form.kind} onChange={e=>set({kind:e.target.value})}><option value="deposit">Aporte realizado</option><option value="withdrawal">Retiro realizado</option></select></label>
      <label className="s-field"><span>Fecha del aporte o retiro</span><input type="date" required max={state.today} value={form.date} onChange={e=>set({date:e.target.value})}/></label>
      <label className="s-field"><span>Monto realizado</span><input ref={amountRef} inputMode="decimal" required value={form.amount} placeholder="0.00" aria-invalid={Boolean(problem)} aria-describedby={problem?errId:undefined} onChange={e=>set({amount:e.target.value})}/></label>
      <label className="s-field"><span>Nota (opcional)</span><textarea rows={2} value={form.note} maxLength={240} onChange={e=>set({note:e.target.value})}/></label>
      {problem?<p className="s-problem" role="alert" id={errId}>{problem}</p>:null}
      <div className="s-actions-inline"><button type="submit" className="s-primary" disabled={lock.busy}>Guardar registro</button><button type="button" className="s-ghost" disabled={lock.busy} onClick={close}>Cancelar</button></div>
    </form>:null}
    <h4>Próximos 30 días vinculados</h4>
    {!next.length?<p className="s-muted">No hay movimientos previstos vinculados a esta meta en los próximos 30 días.</p>:null}
    {next.length?<ul className="s-list s-goal-history-list" aria-label="Previstos vinculados en los próximos 30 días">{next.map(plan=><li key={plan.id}><span><a className="s-link" href={`${hrefOf("/metas")}#plan-${plan.id}`}>{plan.name}</a><small>{shortDate(plan.dueDate)} · previsto</small></span><strong>{plan.amount==null?"Sin monto":money(plan.amount,{cents:true})}</strong></li>)}</ul>:null}
    {linked.length?<details><summary>Gestionar vínculos ({linked.length})</summary><ul className="s-list s-goal-history-list">{linked.map(plan=><li key={plan.id}><span>{plan.name}<small>{plan.dueDate?shortDate(plan.dueDate):"Sin fecha"}</small></span>{save?<button type="button" className="s-ghost s-small" disabled={lock.busy} aria-label={`Desvincular ${plan.name}`} onClick={()=>action(()=>api.patchPlan(plan.id,{investmentGoalId:null,expectedInvestmentGoalId:goal.id}))}>Desvincular</button>:null}</li>)}</ul></details>:null}
    {save&&available.length?<div className="s-goal-link-form"><label className="s-field"><span>Vincular previsto a esta meta</span><select value={planId} onChange={e=>setPlanId(e.target.value)}><option value="">Elige un previsto sin vínculo</option>{available.map(plan=><option value={plan.id} key={plan.id}>{plan.name} · {plan.dueDate?shortDate(plan.dueDate):"Sin fecha"}</option>)}</select></label><button type="button" className="s-ghost" disabled={!available.some(plan=>String(plan.id)===planId)||lock.busy} onClick={()=>lock.run(async()=>{try{await save(()=>api.patchPlan(Number(planId),{investmentGoalId:goal.id,expectedInvestmentGoalId:null}));setPlanId("");}catch{/* save() enseña el error */}})}>Vincular</button></div>:null}
    <a className="s-link" href={hrefOf("/metas/apartar")}>Ver Apartar →</a>
    <small className="s-muted">Vincular y apartar son planificación; no registran aportes ni suman automáticamente a la valoración.</small>
  </div>;
}
