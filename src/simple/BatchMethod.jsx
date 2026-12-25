import { useImperativeHandle, useRef, useState } from "react";
import { useDraftGuard } from "../draftGuard";
import { api } from "../api";
import { appendNote, batchCategoryContext, canBatchCategory, canBatchMethod, canBatchNote, methodSignature, protectedMethodIds } from "../batchMethod";
import { money, shortDate } from "./simpleModel";
import "./batch-method.css";

const description = row => row.notes || row.name || "Sin concepto";
const methodName = value => value ?? "Sin método";
const noteName = value => value || "Sin nota";
const categoryName = value => value || "Sin categoría";

export default function BatchMethod({rows, state, save, controlRef}) {
  const [open,setOpen] = useState(() => typeof location!=="undefined"&&location.hash.endsWith("#metodos-grupo"));
  const [selected,setSelected] = useState(new Set());
  const [mode,setMode] = useState("method");
  const [value,setValue] = useState("");
  const [note,setNote] = useState("");
  const [category,setCategory] = useState("");
  const [clear,setClear] = useState(false);
  const [preview,setPreview] = useState(null);
  const [inverse,setInverse] = useState(null);
  const [busy,setBusy] = useState(false);
  const [status,setStatus] = useState("");
  const [problem,setProblem] = useState("");
  const lock = useRef(false);
  const heading = useRef(null);
  const toggle = useRef(null);
  const methods = mode === "method", categories = mode === "category", notes = mode === "append-note";
  const protectedIds = protectedMethodIds(state.settings);
  const categoryContext = batchCategoryContext(state);
  const eligibleFor = (row,option) => option==="method" ? canBatchMethod(row,protectedIds) :
    option==="category" ? canBatchCategory(row,protectedIds,categoryContext) : canBatchNote(row,protectedIds);
  const eligible = rows.filter(row => eligibleFor(row,mode));
  const target = clear ? null : value.trim();
  const addition = note.trim();
  const selectedRows = eligible.filter(row => selected.has(row.id));
  const changed = methods ? selectedRows.filter(row => (row.method ?? null) !== target) : categories ? selectedRows.filter(row=>row.name!==category) : selectedRows;
  const oversized = notes && changed.some(row => appendNote(row.notes, addition).length > 6000);
  const changeable = methods ? clear || Boolean(target) : categories ? categoryContext.namesSet.has(category) : Boolean(addition) && !oversized;
  const dirty = Boolean(open && (selected.size > 0 || value.trim() || note.trim() || category || clear || preview));
  useDraftGuard(dirty || busy);
  const review = () => {
    setProblem("");setStatus("");
    setPreview(changed.map(row => ({
      row:{...row},
      entry:{id:row.id,signature:methodSignature(row),...(methods ? {method:target} : categories ? {category} : {append:addition})},
    })));
    requestAnimationFrame(() => heading.current?.focus());
  };
  const reset = () => {setSelected(new Set());setPreview(null);setValue("");setNote("");setCategory("");setClear(false);};
  useImperativeHandle(controlRef, () => ({
    preparePeriodChange(scope = "periodo") {
      if (lock.current || busy) return false;
      if (dirty && !window.confirm(`¿Descartar la edición en grupo sin guardar y cambiar de ${scope}?`)) return false;
      reset();setProblem("");
      return true;
    },
  }));
  const changeMode = next => {
    if (next===mode) return;
    if ((methods ? value.trim() || clear : categories ? category : note.trim()) && !window.confirm("¿Descartar el texto de esta edición y cambiar de tipo?")) return;
    setValue("");setNote("");setCategory("");setClear(false);setMode(next);setSelected(current=>new Set(rows.filter(row=>current.has(row.id)&&eligibleFor(row,next)).map(row=>row.id)));setProblem("");};
  async function apply(reverse) {
    if (lock.current) return;
    lock.current = true;setBusy(true);setProblem("");setStatus("");
    try {
      const entries = reverse ? inverse.entries : preview.map(item => item.entry);
      const operation = reverse ? inverse.mode : mode;
      const isCategory = operation === "category" || operation === "undo-category";
      const isNotes = !isCategory && operation !== "method";
      const result = await save(() => api.batchMethod(entries,operation));
      setInverse(reverse ? null : {entries:result.inverse,mode:isNotes?"undo-note":isCategory?"undo-category":"method"});
      reset();setStatus(reverse ? (isNotes ? "Notas restauradas." : isCategory ? "Categorías restauradas." : "Métodos restaurados.") :
        `${isNotes ? "Nota añadida" : isCategory ? "Categoría actualizada" : "Método actualizado"} en ${entries.length} ${entries.length===1 ? "movimiento" : "movimientos"}.`);
      requestAnimationFrame(() => toggle.current?.focus());
    } catch(error) {setProblem(error.message || "No se guardó ningún movimiento.");}
    finally {lock.current=false;setBusy(false);}
  }
  if (!rows.length && !inverse && !status) return null;
  return <div id="metodos-grupo" className="s-batch-method" aria-label="Editar movimientos en grupo" role="region">
    <div className="s-actions-inline">
      <button ref={toggle} className="s-ghost" type="button" disabled={busy} aria-expanded={open} onClick={() => {
        if(open&&(selected.size||value.trim()||note.trim()||category||clear||preview)&&!window.confirm("¿Descartar la edición en grupo sin guardar?"))return;
        setOpen(!open);reset();setProblem("");
      }}>{open ? "Cerrar edición en grupo" : "Editar movimientos en grupo"}</button>
      {inverse && !preview ? <button className="s-ghost" type="button" disabled={busy||Boolean(selected.size||value.trim()||note.trim()||category||clear)} onClick={() => apply(true)}>Deshacer {inverse.mode==="method"?"métodos":inverse.mode==="undo-category"?"categorías":"notas"} ({inverse.entries.length})</button> : null}
    </div>
    {status ? <p className="s-done" role="status">{status}</p> : null}
    {problem ? <p className="s-problem" role="alert">{problem} Si cambió algún registro, cierra y revisa de nuevo.</p> : null}
    {open && !preview ? <div className="s-batch-method-editor">
      <div className="s-seg" role="group" aria-label="Tipo de edición">
        <button type="button" aria-pressed={methods} className={methods?"is-on":""} onClick={()=>changeMode("method")}>Método de pago</button>
        <button type="button" aria-pressed={notes} className={notes?"is-on":""} onClick={()=>changeMode("append-note")}>Añadir nota</button>
        <button type="button" aria-pressed={categories} className={categories?"is-on":""} onClick={()=>changeMode("category")}>Clasificar categoría</button>
      </div>
      <p className="s-hint">{methods?"Selecciona movimientos visibles de este periodo. Solo cambia el método de pago; importes, cuentas y fechas se conservan.":categories?"Clasifica gastos variables: solo categorías existentes y seguras. El gasto por categoría, sus límites y retos pueden cambiar; el importe original y el saldo total no.":"Añade el mismo texto al final de cada nota seleccionada. Se conserva lo que ya escribiste, así como importes, cuentas y fechas."}</p>
      {rows.length > eligible.length ? <p className="s-hint">{rows.length - eligible.length} movimientos protegidos o no aptos. Edítalos individualmente si corresponde.</p> : null}
      <button type="button" className="s-ghost" disabled={!eligible.length || busy} onClick={() => setSelected(eligible.every(row => selected.has(row.id)) ? new Set() : new Set(eligible.map(row=>row.id)))}>{eligible.length && eligible.every(row => selected.has(row.id)) ? "Deseleccionar todos" : "Seleccionar visibles"}</button>
      <p className="s-hint" role="status">{selectedRows.length} seleccionados de {eligible.length} aptos visibles</p>
      <ul className="s-batch-method-list">{eligible.map(row => <li key={row.id}>
        <label><input type="checkbox" checked={selected.has(row.id)} onChange={event => { const checked=event.target.checked;setSelected(current => {
          const next=new Set(current);if(checked)next.add(row.id);else next.delete(row.id);return next;
        }); }}/><span><strong>{description(row)}</strong><small>{shortDate(row.date)} · {money(row.amount,{cents:true})} · {categories ? categoryName(row.name) : methodName(row.method ?? null)}</small></span></label>
      </li>)}</ul>
      {methods ? <>
        <label className="s-batch-method-field">Nuevo método de pago<input aria-label="Nuevo método de pago" type="text" value={value} maxLength={120} disabled={clear} placeholder="ACH, débito, efectivo…" onChange={e=>setValue(e.target.value)}/></label>
        <label className="s-batch-method-check"><input type="checkbox" checked={clear} onChange={e=>setClear(e.target.checked)}/> Quitar método de los seleccionados</label>
      </> : categories ? <>
        <label className="s-batch-method-field">Categoría de destino<select aria-label="Categoría de destino" value={category} onChange={e=>setCategory(e.target.value)}>
          <option value="">Seleccionar categoría variable</option>
          {categoryContext.names.map(name=><option key={name} value={name}>{name}</option>)}
        </select></label>
        {!categoryContext.names.length ? <p className="s-hint">No hay categorías variables seguras disponibles. Revisa Categorías.</p> : null}
      </> : <>
        <label className="s-batch-method-field">Texto para añadir<textarea aria-label="Texto para añadir" value={note} maxLength={500} rows={3} placeholder="Revisado, comprobante pendiente…" onChange={e=>setNote(e.target.value)}/></label>
        <small className="s-hint">{note.length}/500 caracteres</small>
        {oversized ? <p className="s-problem" role="alert">Alguna nota superaría 6000 caracteres. Reduce el texto o deselecciona ese movimiento.</p> : null}
      </>}
      <button className="s-primary" type="button" disabled={!changeable || !changed.length || busy} onClick={review}>Revisar {changed.length} {changed.length===1 ? "cambio" : "cambios"}</button>
    </div> : null}
    {open && preview ? <div className="s-batch-method-editor">
      <h3 ref={heading} tabIndex={-1}>Confirmar {preview.length} {preview.length===1 ? "cambio" : "cambios"}</h3>
      <p className="s-hint">{categories ? `Reclasificarás ${money(preview.reduce((sum,item)=>sum+Math.round(item.row.amount*100),0)/100,{cents:true})} de gasto ya registrado. Cambia su distribución en presupuesto, límites y retos; no se crea un gasto ni se altera el saldo.` : "Se guardan juntos o ninguno. No cambian los saldos."}</p>
      <ul className="s-batch-method-list">{preview.map(({row,entry}) => <li key={row.id}>
        <strong>{description(row)}</strong><small>{shortDate(row.date)} · {money(row.amount,{cents:true})}</small>
        {methods ? <small>{methodName(row.method ?? null)} → <b>{methodName(entry.method)}</b></small> : categories ? <small>{categoryName(row.name)} → <b>{entry.category}</b></small> :
          <div className="s-batch-note-preview"><small>Antes: {noteName(row.notes)}</small><small>Después: <b>{appendNote(row.notes,entry.append)}</b></small></div>}
      </li>)}</ul>
      <div className="s-actions-inline"><button type="button" className="s-ghost" disabled={busy} onClick={()=>{setPreview(null);setProblem("");}}>Volver a editar</button>
        <button type="button" className="s-primary" disabled={busy} onClick={()=>apply(false)}>{busy ? "Guardando…" : methods ? "Aplicar métodos" : categories ? "Aplicar categorías" : "Añadir notas"}</button></div>
    </div> : null}
  </div>;
}
