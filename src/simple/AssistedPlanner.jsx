import { readAssistedMetadata, candidateTransferPairs } from "../../server/assistedMetadata.js";
import { activePartialEntries, partialCandidates } from "../../server/partialPlanLinks.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import { getHouseholdGeneration } from "../clientStore.js";
import { useDraftGuard } from "../draftGuard.js";
import { SECTIONS, sectionOptions } from "../ledgerSections.js";
import { money } from "./simpleModel.js";
import { amountCents, blankPlannerRow, configuredPlannerRows, expandPlannerRows, hasPlannerContent, parsePlannerText, plannerId, plannerMatches, plannerMatchProof, plannerPeriod, paycheckPeriods, plannerSummary, plannerTrajectory, validCivilDate } from "../../server/assistedPlanning.js";
import { assistedDraftWeek, plannerDraftKey, plannerScope, readPlannerDraft, readPlannerTemplates, removePlannerTemplate, writePlannerDraft } from "./plannerDraftStorage.js";
import "./assisted-planner.css";

const PLANNING_SECTIONS=[...SECTIONS,{id:"transferencia",title:"Transferencias",group:"transferencia"}];
const fmt=value=>value==null?"Por confirmar":money(value,{cents:true});
const cadences=[["once","Una vez"],["weekly","Cada semana"],["biweekly","Cada 2 semanas"],["monthly","Cada mes"]];
const hasHash=()=>window.location.hash.endsWith("#planificador");
const emptySlots=rows=>{
  const next=[...rows];
  for(const {id} of PLANNING_SECTIONS)if(!next.some(r=>r.section===id&&!hasPlannerContent(r)))next.push(blankPlannerRow(id));
  return next;
};
function currentPending(state,period) {
  const plans=state.plans?.pending||[];
  return plans.filter(p=>validCivilDate(p.dueDate)&&p.dueDate>=period.from&&p.dueDate<=period.to);
}
function trajectoryInputs(state,entries,period) {
  const stored=state.storedPlans||state.plans?.rows||[];
  const pending=currentPending(state,period).map(p=>({...p,source:"Previsto",creationId:p.creationId||"plan:"+p.id}));
  const storedKeys=new Set([...stored.map(p=>p.creationId),...(state.plans?.transfers?.rows||[]).map(p=>p.creationId)].filter(Boolean));
  const fresh=entries.filter(e=>!storedKeys.has(e.creationId));
  let uncertain=(state.plans?.pending||[]).filter(p=>!validCivilDate(p.dueDate)||p.dueDate>=period.from&&p.dueDate<=period.to&&amountCents(p.amount)==null).length;
  const billRows=(state.upcoming?.dueRows||state.upcoming?.rows||[]).filter(p=>p.status!=="Pagado ✓"&&validCivilDate(p.date)&&p.date>=period.from&&p.date<=period.to);
  const bills=[];
  const names=[...pending,...fresh];
  for(const bill of billRows){
    if(amountCents(bill.remaining)==null){uncertain++;continue;}
    if(bill.remaining<=0)continue;
    if(names.some(e=>e.section===bill.source&&e.dueDate===bill.date&&e.name?.trim().toLowerCase()===bill.name?.trim().toLowerCase()))uncertain++;
    bills.push({creationId:"bill:"+bill.key,name:bill.name,amount:bill.remaining,section:bill.source,dueDate:bill.date,source:"Vencimiento"});
  }
  // Upcoming is a configurable forward window, not an exhaustive month.
  const date=state.today;let incompleteWindow=false;
  if(validCivilDate(date)){const horizon=new Date(date+"T00:00:00Z");horizon.setUTCDate(horizon.getUTCDate()+Number(state.upcoming?.windowDays||0));incompleteWindow=period.from<date||period.to>horizon.toISOString().slice(0,10);}
  const transfers=(state.plans?.transfers?.pending||[]).filter(p=>p.dueDate>=period.from&&p.dueDate<=period.to);
  const draftTransfers=fresh.filter(p=>p.section==="transferencia");
  const lookup=id=>(state.accounts?.rows||[]).find(a=>a.id===id);
  const liquid=a=>["banco","efectivo"].includes(a?.kind);
  const transferRows=[...transfers.map(t=>({...t,liquidDelta:t.possibleRecorded?null:t.liquidDelta})),...draftTransfers.map(t=>{
    const a=lookup(t.accountId),b=lookup(t.toAccountId);
    return {...t,liquidDelta:a&&b?(Number(liquid(b))-Number(liquid(a)))*t.amount:null};
  })];
  const boundary=transferRows.filter(t=>t.liquidDelta==null).length;
  uncertain+=Number(state.plans?.transfers?.unavailable===true);
  const known=[...pending,...fresh.filter(p=>p.section!=="transferencia"),...bills,...transferRows];
  return {known,uncertain:uncertain+Number(incompleteWindow),incompleteWindow,transferBoundary:boundary};
}

export default function AssistedPlanner({state,save,month,week,setWeek,leaveGuard}) {
  const scope=plannerScope(state);
  const [open,setOpen]=useState(hasHash);
  const [payWeek,setPayWeek]=useState(null);
  const lastBookWeek=useRef(week);
  useEffect(()=>{if(lastBookWeek.current!==week){lastBookWeek.current=week;setPayWeek(null);}},[week]);
  const anchorRef=useRef(null);
  const recoveredWeek=assistedDraftWeek(state,month.id);
  const recoveryRef=useRef(recoveredWeek);recoveryRef.current=recoveredWeek;
  useEffect(()=>{
    function openFromHash(){
      if(hasHash()){
        if(typeof recoveryRef.current==="string"&&recoveryRef.current.startsWith("pay:"))setPayWeek(recoveryRef.current);else if(recoveryRef.current!=null)setWeek(recoveryRef.current);
        setOpen(true);
        window.requestAnimationFrame(()=>anchorRef.current?.scrollIntoView({block:"start"}));
      }
    }
    openFromHash();window.addEventListener("hashchange",openFromHash);
    return()=>window.removeEventListener("hashchange",openFromHash);
  },[setWeek]);
  if(month.kind==="history")return null;
  return <section className="s-ap-launch" id="planificador" ref={anchorRef} aria-label="Planificación asistida">
    <div className="s-ap-launch-row">
      <div><strong>Planificar</strong><small>{recoveredWeek!=null?"Borrador recuperable · continúa cuando quieras":"Prepara una semana o todo el mes"}</small></div>
      <button type="button" className={open?"s-ghost":"s-primary"} aria-expanded={open} onClick={()=>{if(open&&leaveGuard.current&&!leaveGuard.current())return;if(!open&&typeof recoveredWeek==="string"&&recoveredWeek.startsWith("pay:"))setPayWeek(recoveredWeek);else if(!open&&recoveredWeek!=null)setWeek(recoveredWeek);setOpen(v=>!v);}}>{open?"Cerrar planificador":recoveredWeek!=null?"Continuar borrador":"Planificar"}</button>
    </div>
    {open?<><label className="s-ap-period">Periodo de planificación<select value={payWeek||"book"} onChange={e=>{if(leaveGuard.current&&!leaveGuard.current())return;setPayWeek(e.target.value==="book"?null:e.target.value);}}><option value="book">{week==="all"?"Todo el mes contable":"Semana contable "+week}</option><optgroup label="Cobro semanal · viernes a jueves">{paycheckPeriods(month).map(row=><option key={row.key} value={row.key}>{row.from} → {row.to}</option>)}</optgroup></select><small>El periodo de cobro es distinto de las cuatro semanas guardadas en Movimientos. No cambia la semana de ningún movimiento.</small></label><Planner key={String(scope)+":"+month.id+":"+(payWeek||week)} state={state} save={save} month={month} week={payWeek||week} scope={scope} leaveGuard={leaveGuard}/></>:null}
  </section>;
}
function Planner({state,save,month,week,scope,leaveGuard}) {
  const period=plannerPeriod(month,week),key=plannerDraftKey(scope,month.id,week);
  const initial=useMemo(()=>readPlannerDraft(key),[key]);
  const raw=useRef(initial.raw),writeBlocked=useRef(Boolean(initial.error));
  const [doc,setDoc]=useState(()=>({...initial.document,rows:emptySlots(initial.document.rows)}));
  const docRef=useRef(doc);
  const [storageError,setStorageError]=useState(initial.error);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false),busyRef=useRef(false);
  const mounted=useRef(true);
  const [reviewedMatches,setReviewedMatches]=useState(null);
  const [scenario,setScenario]=useState(null);
  const [legacyTemplates,setLegacyTemplates]=useState(()=>readPlannerTemplates(scope).document.rows);
  const [scenarioDate,setScenarioDate]=useState("");
  const [showDetail,setShowDetail]=useState(false);
  const [showSaved,setShowSaved]=useState(false);
  const generation=useRef(getHouseholdGeneration());
  const fields=useRef(new Map());
  const accounts=state.accounts?.rows||[];
  const metadata=readAssistedMetadata(state.settings?.assistedPlanning);
  const syncedTemplates=Object.entries(metadata?.templates||{}).filter(([,r])=>!r.deleted).map(([id,r])=>({...r,id,amount:String(r.amount),category:r.category||"",future:true,source:"Plantilla del hogar",sourceKey:"planner:"+id}));
  const templates=[...syncedTemplates,...legacyTemplates.filter(r=>!Object.hasOwn(metadata?.templates||{},r.id)).map(r=>({...r,source:"Plantilla local anterior · confirma para compartirla"}))];
  const rows=doc.rows;
  const {entries,issues}=expandPlannerRows(rows,period,accounts);
  const matches=plannerMatches(entries,state);
  const candidateProof=plannerMatchProof(entries,state);
  const duplicatesOk=reviewedMatches===candidateProof;
  const summary=plannerSummary(entries);
  const projection=trajectoryInputs(state,entries,period);
  const timeline=plannerTrajectory(projection.known,period,doc.opening,{uncertain:projection.uncertain+issues.size+matches.size});
  const knownRows=entries.filter(e=>!issues.has(e.rowId));

  const dirty=rows.some(hasPlannerContent)||Boolean(doc.input.trim()||doc.opening.trim());
  useDraftGuard(dirty&&Boolean(storageError),{navigation:true});
  useEffect(()=>{
    const canLeave=()=>!busyRef.current&&(!(dirty&&storageError)||window.confirm("Este borrador no se pudo guardar en el dispositivo. ¿Salir y perder lo que solo está en esta pantalla?"));
    leaveGuard.current=canLeave;return()=>{if(leaveGuard.current===canLeave)leaveGuard.current=null;};
  },[dirty,storageError,leaveGuard]);
  const currentScope=()=>plannerScope(state)===scope&&getHouseholdGeneration()===generation.current;
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{
    function changed(event){if(event.key===key||event.key===null){if(readPlannerDraft(key).raw!==raw.current){writeBlocked.current=true;setStorageError("El borrador cambió en otra pestaña. Cierra y vuelve a abrir para recuperar la versión nueva.");}}}
    window.addEventListener("storage",changed);return()=>window.removeEventListener("storage",changed);
  },[key]);

  function persist(next,{reset=false}={}) {
    docRef.current=next;setDoc(next);
    if(reset){setReviewedMatches(null);setScenario(null);setScenarioDate("");}
    if(!key||writeBlocked.current||!currentScope()){
      setStorageError("Borrador en memoria. No se puede confirmar su recuperación en este perfil.");
      return false;
    }
    const serial={version:1,rows:next.rows.filter(hasPlannerContent),input:next.input,opening:next.opening};
    const result=writePlannerDraft(key,serial,raw.current);
    if(!result.ok){writeBlocked.current=true;setStorageError("No se pudo guardar el borrador. Conserva la pestaña, no se confirmó ningún movimiento.");return false;}
    raw.current=result.raw;setStorageError("");return true;
  }
  function edit(patch,reset=true){return persist({...docRef.current,...patch},{reset});}
  function updateRow(id,patch){
    edit({rows:emptySlots(docRef.current.rows.map(r=>r.id===id?{...r,...patch}:r))});
  }
  function addNext(section,afterId=null) {
    const previous=docRef.current.rows;
    const blank=previous.find(r=>r.id!==afterId&&r.section===section&&!hasPlannerContent(r));
    if(blank){fields.current.get(blank.id)?.focus();return;}
    const row=blankPlannerRow(section);edit({rows:[...previous,row]});
    requestAnimationFrame(()=>fields.current.get(row.id)?.focus());
  }
  function cloneRow(row){
    const duplicate={...row,id:plannerId(),source:"Copia · confirma si es otra partida",sourceKey:null};
    edit({rows:emptySlots([...docRef.current.rows,duplicate])});requestAnimationFrame(()=>fields.current.get(duplicate.id)?.focus());
  }
  function clearRow(id){edit({rows:emptySlots(docRef.current.rows.filter(r=>r.id!==id))});}

  function prepare(){
    const present=docRef.current.rows.filter(hasPlannerContent);
    const keys=new Set(present.map(r=>r.sourceKey).filter(Boolean));
    const ids=new Set(present.map(r=>r.id));
    const suggested=configuredPlannerRows(state,period).filter(r=>!keys.has(r.sourceKey));
    const persisted=new Set([...(state.storedPlans||[]).map(p=>p.creationId),...Object.keys(metadata?.transfers||{})]);
    const future=templates.filter(r=>!ids.has(r.id)&&expandPlannerRows([r],period,accounts).entries.some(entry=>!persisted.has(entry.creationId)));
    // Stable rule IDs for this device's future planner templates; each date
    // becomes a distinct operation. Existing pending plan IDs are retained.
    if(present.length+future.length+suggested.length>190){setMessage("Hay demasiadas sugerencias para añadirlas sin perder tu borrador. Guarda o divide las filas existentes primero.");return;}
    edit({rows:emptySlots([...present,...future,...suggested])});
    setMessage(suggested.length||future.length?`${suggested.length+future.length} sugerencias para revisar. Las fechas o importes ausentes se conservan sin completar.`:"No encontré nuevas plantillas o repeticiones para este periodo.");
  }
  function parse(){
    const parsed=parsePlannerText(docRef.current.input,period);
    if(!parsed.length){setMessage("Escribe una o varias partidas primero.");return;}
    const present=docRef.current.rows.filter(hasPlannerContent);
    if(present.length+parsed.length>190){setMessage("Hay demasiadas partidas; divide el texto o guarda algunas.");return;}
    // Recoverable text is replaced only after every parsed fragment is stored.
    edit({rows:emptySlots([...present,...parsed]),input:""});setMessage(`${parsed.length} filas añadidas. Confirma importes, tipos y fechas antes de guardar.`);
  }
  async function submit(){
    if(busyRef.current||!knownRows.length||issues.has("limit")||matches.size&&!duplicatesOk||!key||writeBlocked.current||!currentScope())return;
    if(!persist(docRef.current))return;
    busyRef.current=true;setBusy(true);setMessage("");
    const approved=knownRows.map(e=>({creationId:e.creationId,name:e.name,amount:e.amount,section:e.section,dueDate:e.dueDate,category:e.category,accountId:e.accountId,...(e.section==="transferencia"?{toAccountId:e.toAccountId}:{})}));
    const savedIds=new Set(knownRows.map(e=>e.rowId));
    const approvedTemplates=docRef.current.rows.filter(r=>savedIds.has(r.id)&&r.future).map(r=>({id:r.id,name:r.name.trim(),amount:amountCents(r.amount)/100,section:r.section,date:r.date,cadence:r.cadence,category:r.section==="transferencia"?null:r.category?.trim()||null,accountId:r.accountId??null,toAccountId:r.section==="transferencia"?r.toAccountId:null}));
    try{
      await save(()=>{if(!currentScope())throw new Error("Cambió el perfil. No se guardaron las partidas.");return api.createAssistedPlans(approved,generation.current,plannerMatchProof(approved,state),approvedTemplates);});
      if(!mounted.current||!currentScope())return;
      const remain=docRef.current.rows.filter(r=>!savedIds.has(r.id));
      const clean={...docRef.current,rows:emptySlots(remain)};
      if(!persist(clean,{reset:true}))setMessage("Previstos guardados. La copia del borrador no pudo actualizarse; un reintento con las mismas identidades no duplica.");
      else setMessage(`${approved.length} ${approved.length===1?"previsto guardado":"previstos guardados"}. Ningún movimiento se cobró ni pagó; el resto del borrador se conserva.`);
      setShowSaved(true);
    }catch(error){if(mounted.current)setMessage(error?.message||"No se pudo confirmar; el borrador permite reintentar sin duplicar.");}
    finally{busyRef.current=false;if(mounted.current)setBusy(false);}
  }
  function discard(){
    if(!window.confirm("¿Descartar este borrador? No cambia los previstos ya guardados ni los movimientos reales."))return;
    if(writeBlocked.current||!currentScope()){setMessage("El borrador guardado pertenece a otra versión. Cierra y abre para no borrarla accidentalmente.");return;}
    const result=writePlannerDraft(key,null,raw.current);
    if(!result.ok){setStorageError("No se pudo descartar la copia guardada.");return;}
    raw.current=null;docRef.current={version:1,rows:emptySlots([]),input:"",opening:""};setDoc(docRef.current);setMessage("Borrador descartado.");setReviewedMatches(null);setScenario(null);setStorageError("");
  }
  async function link(plan,t){
    if(busy||!currentScope())return;
    const actual=amountCents(t.amount),remaining=amountCents(plan.amount);
    const exact=actual===remaining&&t.date===plan.dueDate&&!activePartialEntries(plan).length;
    const excess=actual>remaining;
    const message=exact?`¿Vincular el previsto «${plan.name}» con el movimiento registrado de ${fmt(t.amount)}? No se creará otro movimiento.`:
      `Previsto pendiente ${fmt(plan.amount)} (${plan.dueDate||"sin fecha"}). Movimiento real ${fmt(t.amount)} (${t.date}). ${excess?"La diferencia queda registrada como exceso de "+fmt((actual-remaining)/100)+".":"Quedará pendiente "+fmt((remaining-actual)/100)+"."} ¿Confirmas este vínculo sin crear movimientos ni cambiar fechas reales?`;
    if(!window.confirm(message))return;
    setBusy(true);
    try{await save(()=>{if(!currentScope())throw new Error("Cambió el perfil.");
      return exact?api.linkAssistedExisting(plan.id,t.id,generation.current):api.linkAssistedPartial({planId:plan.id,txnId:t.id,reviewedRemaining:remaining,reviewedActual:actual,reviewedDate:t.date,reviewedDueDate:plan.dueDate,acceptExcess:excess},generation.current);
    });setMessage("Vínculo confirmado sin crear movimientos.");}
    catch(error){setMessage(error?.message||"No se pudo vincular.");}finally{setBusy(false);}
  }
  async function unlink(plan,operation,event){
    if(busy||!currentScope()||!window.confirm("¿Quitar este vínculo? El movimiento real se conserva intacto; solo cambia la evidencia del previsto."))return;
    setBusy(true);
    try{await save(()=>api.unlinkAssistedPartial(plan.id,operation,event.txnId,generation.current));setMessage("Vínculo quitado sin cambiar movimientos.");}
    catch(error){setMessage(error?.message||"No se pudo quitar el vínculo.");}finally{setBusy(false);}
  }
  async function retire(kind,id){
    if(busy||!currentScope()||!window.confirm(kind==="templates"?"¿Quitar esta plantilla futura? Los previstos ya guardados no cambian.":"¿Quitar esta transferencia prevista? No se eliminará ningún movimiento real."))return;
    if(kind==="templates"&&!Object.hasOwn(metadata?.templates||{},id)){
      if(removePlannerTemplate(scope,id))setLegacyTemplates(readPlannerTemplates(scope).document.rows);else setMessage("No se pudo quitar la plantilla local.");return;
    }
    setBusy(true);try{await save(()=>api.retireAssistedRecord(kind,id,generation.current));setMessage("Partida retirada sin cambiar movimientos.");}catch(e){setMessage(e?.message||"No se pudo quitar");}finally{setBusy(false);}
  }
  async function linkTransfer(plan,pair){
    if(busy||!currentScope()||!window.confirm(`¿Vincular ambas patas reales de ${fmt(pair.amount/100)} del ${pair.out.date}? No se creará ninguna transferencia.`))return;
    setBusy(true);try{await save(()=>api.linkAssistedTransfer({id:plan.id,outId:pair.out.id,inId:pair.inn.id,date:pair.out.date,amount:pair.amount/100},generation.current));setMessage("Transferencia vinculada sin crear movimientos.");}catch(e){setMessage(e?.message||"No se pudo vincular");}finally{setBusy(false);}
  }
  async function unlinkTransfer(plan,operation,event){
    if(busy||!currentScope()||!window.confirm("¿Quitar vínculo? Ambas patas reales se conservan."))return;
    setBusy(true);try{await save(()=>api.unlinkAssistedTransfer(plan.id,operation,event.outId,event.inId,generation.current));setMessage("Vínculo quitado sin cambiar movimientos.");}catch(e){setMessage(e?.message||"No se pudo desvincular");}finally{setBusy(false);}
  }
  const transfers=(state.plans?.transfers?.rows||[]).filter(p=>p.dueDate>=period.from&&p.dueDate<=period.to);
  const saved=currentPending(state,period);
  const linkedPlans=(state.plans?.rows||[]).filter(p=>activePartialEntries(p).length&&(!validCivilDate(p.dueDate)||p.dueDate>=period.from&&p.dueDate<=period.to));
  const scenarioEntries=scenario?projection.known.map(e=>e.creationId===scenario.entryId?{...e,dueDate:scenario.date,scenarioAfterIncome:scenario.afterIncome===true}:e):null;
  const alternate=scenarioEntries?plannerTrajectory(scenarioEntries,period,doc.opening,{uncertain:projection.uncertain+issues.size+matches.size}):null;
  return <div className="s-ap-content">
    <header className="s-ap-heading">
      <p className="s-eyebrow">Borrador de previstos · {typeof week==="string"&&week.startsWith("pay:")?"cobro viernes–jueves":week==="all"?"todo el mes":"semana contable "+week}</p>
      <h3>Escribe ahora, confirma después</h3>
      <p className="s-hint">{period.from} a {period.to}. Las semanas del libro son días 1–7, 8–14, 15–21 y 22–fin. No crea ingresos cobrados ni gastos pagados.</p>
      {storageError?<p className="s-ap-warning" role="alert">{storageError}</p>:<small className="s-ap-saved">Borrador recuperable en este perfil y dispositivo.</small>}
    </header>
    <div className="s-ap-text">
      <label htmlFor="s-ap-natural">Prepara un borrador</label>
      <textarea id="s-ap-natural" rows="2" maxLength={10000} value={doc.input} disabled={busy} placeholder="Cobro 600 cada viernes, renta 900 el día 1 y gasolina 40 por semana" onChange={e=>edit({input:e.target.value},false)}/>
      <div className="s-ap-actions">
        <button type="button" className="s-primary" disabled={busy||!doc.input.trim()} onClick={parse}>Interpretar texto local</button>
        <button type="button" className="s-ghost" disabled={busy} onClick={prepare}>Preparar borrador de recurrentes</button>
      </div>
      <small>Solo interpreta fechas explícitas, días de la semana y frases breves. Si falta el día, queda por confirmar. No usa servicios externos.</small>
      {templates.length?<details><summary>Plantillas «Desde ahora» · {templates.length}</summary><p className="s-hint">Se guardan con el hogar y se proponen en futuros borradores; nunca se cobran solas. Las antiguas plantillas locales se comparten solo al confirmarlas.</p>{templates.map(r=><div className="s-ap-template" key={r.id}><span>{r.name} · {cadences.find(c=>c[0]===r.cadence)?.[1]}</span><button type="button" className="s-ghost" disabled={busy} onClick={()=>retire("templates",r.id)}>Quitar plantilla</button></div>)}</details>:null}
    </div>
    <div className="s-ap-summary" aria-label="Resumen del borrador">
      <div><span>Ingresos previstos</span><strong>{fmt(summary.incoming)}</strong></div>
      <div><span>Salidas previstas</span><strong>{fmt(summary.outgoing)}</strong></div>
      <div><span>Por asignar</span><strong>{fmt(summary.unassigned)}</strong></div>
    </div>
    <p className="s-hint">Resumen de las filas válidas del borrador, no de lo ya registrado. Ahorro y pago de deuda se consideran salidas; transferencias no cambian el total conjunto.</p>
    {issues.size?<p className="s-ap-warning">{issues.size} {issues.size===1?"fila requiere":"filas requieren"} revisión. Los importes del borrador anteriores excluyen esas filas.</p>:null}
    {[...(rows.some(r=>!PLANNING_SECTIONS.some(s=>s.id===r.section))?[{id:"",title:"Por clasificar"}]:[]),...PLANNING_SECTIONS].map(group=><section className="s-ap-group" key={group.id} aria-label={group.title+" del borrador"}>
      <h4>{group.title}</h4>{group.id==="transferencia"?<p className="s-hint">Origen y destino explícitos. No suma gastos ni ingresos. <a href="#/patrimonio#transferencia">Registrar una transferencia real →</a></p>:null}
      {rows.filter(r=>r.section===group.id).map((row,index)=><PlannerRow key={row.id} {...{row,index,state,entries,issues,busy,updateRow,addNext,cloneRow,clearRow,fields}}/>)}
    </section>)}
    {matches.size?<section className="s-ap-warning" aria-label="Coincidencias por revisar">
      <h4>Posibles coincidencias · {matches.size}</h4>
      {entries.filter(e=>matches.has(e.creationId)).map(e=>{const match=matches.get(e.creationId);return <p key={e.creationId}><strong>{e.name} · {e.dueDate} · {fmt(e.amount)}</strong><br/>{match.maybePlans.length} previstos, {match.recorded.length} movimientos, {match.local.length} filas parecidas. Dos partidas iguales pueden ser independientes.</p>})}
      <label className="s-ap-check"><input type="checkbox" checked={duplicatesOk} onChange={e=>setReviewedMatches(e.target.checked?candidateProof:null)}/> Revisé las coincidencias; las filas seleccionadas son partidas adicionales independientes.</label>
    </section>:null}
    <section className="s-ap-forecast" aria-label="Escenario de saldo proyectado">
      <h4>Detectar faltantes entre cobros</h4>
      <label>Saldo inicial antes de las partidas pendientes <input type="text" inputMode="decimal" placeholder="Por confirmar" value={doc.opening} onChange={e=>edit({opening:e.target.value},false)}/></label>
      <p className="s-hint">Indica saldo conocido después de movimientos ya registrados, antes de estas partidas. Solo una simulación de pendientes, borrador y vencimientos visibles; no es «dinero disponible para gastar». Las reservas no se restan otra vez sin confirmar su tratamiento. Las transferencias entre banco y efectivo se compensan; entre tipos de cuenta solo se simula su efecto en el saldo líquido cuando origen y destino son inequívocos.</p>
      {projection.transferBoundary?<p className="s-ap-warning">Hay transferencias previstas con cuentas o posibles movimientos reales por revisar. No se acreditan ni descuentan hasta confirmar su evidencia.</p>:null}
      {timeline.missingOpening?<p className="s-ap-warning">Falta un saldo inicial válido. No se puede confirmar cuándo faltaría dinero.</p>:<>
        {timeline.uncertain?<p className="s-ap-warning">Proyección parcial: {timeline.uncertain} datos, cobertura de vencimientos o coincidencias por revisar. No confirma que alcance.</p>:null}
        <div className="s-ap-summary"><div><span>Primer faltante{timeline.uncertain?" posible (parcial)":""}</span><strong>{timeline.first?`${timeline.first.date} · ${fmt(timeline.first.shortfall)}`:timeline.uncertain?"Por confirmar":"Sin faltante en el escenario"}</strong><small>{timeline.first?.items.join(" · ")}</small></div><div><span>Saldo proyectado al final</span><strong>{fmt(timeline.closing)}</strong></div></div>
        <button type="button" className="s-ghost" aria-expanded={showDetail} onClick={()=>setShowDetail(v=>!v)}>{showDetail?"Ocultar desglose":"Ver saldo por fecha"}</button>
        {showDetail?<ul className="s-ap-dates">{timeline.rows.map(r=><li key={r.date}><span>{r.date} · {r.names.join(", ")||"Sin partidas"}</span><strong>{fmt(r.closing)}</strong><small>Mínimo {fmt(r.minimum)}</small></li>)}</ul>:null}
        {projection.known.some(e=>e.section==="variable"&&!String(e.creationId).startsWith("bill:"))?<div className="s-ap-scenario">
          <h5>Probar un cambio</h5><p className="s-hint">Solo en copia temporal de un gasto variable. No cambia vencimientos ni previstos.</p>
          <label>Compra flexible<select value={scenario?.entryId||""} onChange={e=>{setScenario(e.target.value?{entryId:e.target.value,date:projection.known.find(x=>x.creationId===e.target.value).dueDate}:null);setScenarioDate("");}}><option value="">Elige una compra</option>{projection.known.filter(e=>e.section==="variable"&&!String(e.creationId).startsWith("bill:")).map(e=><option key={e.creationId} value={e.creationId}>{e.name} · {fmt(e.amount)} · {e.dueDate}</option>)}</select></label>
          {scenario?<label>Nueva fecha<input type="date" min={period.from} max={period.to} value={scenarioDate||scenario.date} onChange={e=>{setScenarioDate(e.target.value);if(validCivilDate(e.target.value)&&e.target.value>=period.from&&e.target.value<=period.to)setScenario({...scenario,date:e.target.value,afterIncome:false});}}/></label>:null}
          {scenario&&projection.known.some(e=>e.section==="ingreso"&&e.dueDate===scenario.date)?<label className="s-ap-check"><input type="checkbox" checked={scenario.afterIncome===true} onChange={e=>setScenario({...scenario,afterIncome:e.target.checked})}/> Probar la compra después del cobro de ese día (orden hipotético).</label>:null}
          {alternate?<div className="s-ap-summary" aria-label="Comparación de escenarios"><div><span>Antes · mínimo</span><strong>{fmt(timeline.minimum)}</strong></div><div><span>Después · mínimo</span><strong>{fmt(alternate.minimum)}</strong><small>{alternate.first?"Falta "+fmt(alternate.first.shortfall)+" el "+alternate.first.date:alternate.uncertain?"Riesgo por confirmar":"No falta en el escenario"}</small></div><div><span>Saldo final</span><strong>{fmt(alternate.closing)}</strong></div></div>:null}
        </div>:null}
      </>}
    </section>
    <div className="s-ap-actions s-ap-confirm">
      <button type="button" className="s-primary" disabled={busy||!knownRows.length||issues.has("limit")||matches.size>0&&!duplicatesOk||!!storageError} onClick={submit}>{busy?"Guardando…":`Guardar ${knownRows.length} ${knownRows.length===1?"previsto":"previstos"}${issues.size?(knownRows.length===1?" válido":" válidos"):""}`}</button>
      <button type="button" className="s-ghost" disabled={busy||!dirty||!!storageError} onClick={discard}>Descartar borrador</button>
    </div>
    {message?<p className="s-ap-message" role="status">{message}</p>:null}
    <section className="s-ap-existing">
      <div className="s-ap-launch-row"><h4>Previstos guardados · {saved.length}</h4><button type="button" className="s-ghost" aria-expanded={showSaved} onClick={()=>setShowSaved(v=>!v)}>{showSaved?"Ocultar":"Ver previstos"}</button></div>
      {showSaved?saved.map(plan=>{
        const candidates=partialCandidates(plan,state);
        return <div className="s-ap-existing-row" key={plan.id}><strong>{plan.name} · {fmt(plan.amount)} · {plan.dueDate}</strong>{plan.originalAmount!=null?<small>Previsto original: {fmt(plan.originalAmount)} · vinculado: {fmt(plan.partialPaid)}{plan.partialUncertain?" · evidencia por revisar":""}</small>:null}<a className="s-link" href={`#/metas/proximos#plan-${plan.id}`}>Editar en Próximos →</a>{candidates.length?<div className="s-ap-candidates"><p className="s-hint">Movimientos reales parecidos: confirma el vínculo según fecha e importe.</p>{candidates.map(t=>{
          const exact=amountCents(t.amount)===amountCents(plan.amount)&&t.date===plan.dueDate&&!activePartialEntries(plan).length;
          const reserved=plan.saved!=null&&plan.saved!==0;
          return <div key={t.id}><button type="button" className="s-ghost" disabled={busy||!exact&&reserved} onClick={()=>link(plan,t)}>Vincular movimiento #{t.id} · {fmt(t.amount)}</button><small>{t.date}{t.date!==plan.dueDate?" · fecha distinta":""}{amountCents(t.amount)!==amountCents(plan.amount)?" · importe distinto":""}{!exact&&reserved?" · revisa primero lo apartado":""}</small></div>;
        })}</div>:null}</div>;
      }):null}
      {state.plans?.transfers?.unavailable?<p className="s-ap-warning">Transferencias previstas por revisar: no se muestra un saldo supuesto.</p>:null}
      {showSaved&&transfers.length?<section className="s-ap-group" aria-label="Transferencias previstas guardadas"><h5>Transferencias previstas · {transfers.length}</h5>{transfers.map(plan=>{
        const pairs=plan.paid||plan.uncertain?[]:candidateTransferPairs(plan,{settings:state.settings,accounts,txns:(state.ledger||[]).flatMap(m=>m.transactions||[])},state.today);
        return <div key={plan.id} className="s-ap-existing-row"><strong>{plan.name} · {fmt(plan.amount)} · {plan.dueDate}</strong><span>{plan.sourceName} → {plan.destinationName}</span><small>{plan.paid?"Vinculada a transferencia real":plan.uncertain?"Evidencia por revisar":"Prevista · no afecta el presupuesto"}{plan.liquidBoundary?" · saldo líquido por revisar":""}</small>
        {pairs.map(pair=><button type="button" className="s-ghost" key={pair.out.id} disabled={busy} onClick={()=>linkTransfer(plan,pair)}>Vincular transferencia #{pair.out.id}/#{pair.inn.id} · {pair.out.date}</button>)}
        {Object.entries(plan.links||{}).filter(([,e])=>!e.revoked).map(([operation,event])=><div key={operation}><small>Dos patas #{event.outId}/#{event.inId} · {event.date}</small><button type="button" className="s-ghost" disabled={busy} onClick={()=>unlinkTransfer(plan,operation,event)}>Quitar vínculo de transferencia</button></div>)}
        <button type="button" className="s-ghost" disabled={busy} onClick={()=>retire("transfers",plan.id)}>Quitar transferencia prevista</button></div>;
      })}</section>:null}
      {showSaved&&linkedPlans.length?<div className="s-ap-group"><h5>Vínculos parciales y realizados</h5>{linkedPlans.map(plan=><div className="s-ap-existing-row" key={plan.id}><strong>{plan.name} · original {fmt(plan.originalAmount??plan.amount)}</strong><span>{plan.partialUncertain?"Evidencia por revisar":`Vinculado ${fmt(plan.partialPaid)} · pendiente ${fmt(plan.amount)}`}{plan.partialOverage>0?` · diferencia ${fmt(plan.partialOverage)}`:""}</span>{activePartialEntries(plan).map(([operation,event])=><div key={operation}><small>Movimiento #{event.txnId} · {event.date} · {fmt(event.cents/100)}</small><button type="button" className="s-ghost" disabled={busy} onClick={()=>unlink(plan,operation,event)}>Quitar vínculo #{event.txnId}</button></div>)}</div>)}</div>:null}
    </section>
  </div>;
}
function PlannerRow({row,index,state,entries,issues,busy,updateRow,addNext,cloneRow,clearRow,fields}) {
  const [details,setDetails]=useState(false),section=PLANNING_SECTIONS.find(s=>s.id===row.section),base=`s-ap-row-${row.id}`;
  const content=hasPlannerContent(row);
  const planned=entries.filter(e=>e.rowId===row.id);
  const issue=issues.get(row.id);
  return <div className="s-ap-row">
    <div className="s-ap-row-grid">
      <label className="s-ap-name" htmlFor={base+"-name"}>Concepto<input id={base+"-name"} ref={el=>{if(el)fields.current.set(row.id,el);else fields.current.delete(row.id);}} type="text" maxLength={300} placeholder="Nombre" enterKeyHint="next" disabled={busy} value={row.name} onChange={e=>updateRow(row.id,{name:e.target.value})} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();document.getElementById(base+"-amount")?.focus();}}}/></label>
      <label className="s-ap-amount" htmlFor={base+"-amount"}>Monto<input id={base+"-amount"} type="text" inputMode="decimal" enterKeyHint="next" placeholder="0.00" maxLength={30} disabled={busy} value={row.amount} onChange={e=>updateRow(row.id,{amount:e.target.value})} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();addNext(row.section,row.id);}}}/></label>
      <label className="s-ap-date" htmlFor={base+"-date"}>Fecha<input id={base+"-date"} type="date" disabled={busy} value={row.date} onChange={e=>updateRow(row.id,{date:e.target.value})}/></label>
    </div>
    {row.source?<small>{row.source}</small>:null}
    {content?<div className="s-ap-row-ops">
      <button type="button" className="s-ghost" aria-expanded={details} disabled={busy} onClick={()=>setDetails(v=>!v)}>{details?"Menos detalles":"Tipo, categoría y repetición"}</button>
      <button type="button" className="s-ghost" disabled={busy} onClick={()=>cloneRow(row)}>Copiar</button>
      <button type="button" className="s-link-btn" disabled={busy} aria-label={`Quitar fila ${row.name||index+1}`} onClick={()=>clearRow(row.id)}>Quitar</button>
    </div>:null}
    {details||!row.section||row.section==="transferencia"?<div className="s-ap-details">
      <label>Tipo<select disabled={busy} value={row.section} onChange={e=>updateRow(row.id,{section:e.target.value,category:"",toAccountId:null})}><option value="">Por clasificar</option>{PLANNING_SECTIONS.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
      {row.section!=="transferencia"?<label>Categoría<input list={base+"-cats"} disabled={busy} value={row.category} maxLength={300} onChange={e=>updateRow(row.id,{category:e.target.value})}/><datalist id={base+"-cats"}>{section?sectionOptions(state,section).map((item,i)=><option key={i} value={item}/>):null}</datalist></label>:null}
      <label>{row.section==="transferencia"?"Cuenta de origen":"Cuenta"}<select disabled={busy} value={row.accountId??""} onChange={e=>updateRow(row.id,{accountId:e.target.value?Number(e.target.value):null})}><option value="">Sin asignar</option>{(state.accounts?.rows||[]).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      {row.section==="transferencia"?<label>Cuenta de destino<select disabled={busy} value={row.toAccountId??""} onChange={e=>updateRow(row.id,{toAccountId:e.target.value?Number(e.target.value):null})}><option value="">Sin asignar</option>{(state.accounts?.rows||[]).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>:null}
      <label>Repetición<select disabled={busy} value={row.cadence} onChange={e=>updateRow(row.id,{cadence:e.target.value,future:e.target.value==="once"?false:row.future})}>{cadences.map(c=><option key={c[0]} value={c[0]}>{c[1]}</option>)}</select></label>
      <label>Aplicación<select disabled={busy||row.cadence==="once"} value={row.future?"future":"once"} onChange={e=>updateRow(row.id,{future:e.target.value==="future"})}><option value="once">Solo esta vez</option><option value="future">Desde ahora (plantilla)</option></select></label>
    </div>:null}
    {planned.length>1?<small>Fechas propuestas: {planned.map(e=>e.dueDate).join(" · ")}</small>:null}
    {issue?<p className="s-ap-row-error">{issue.join(" · ")}</p>:null}
  </div>;
}
