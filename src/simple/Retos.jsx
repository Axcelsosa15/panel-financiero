import { useEffect, useId, useRef, useState } from "react";
import { useDraftGuard } from "../draftGuard.js";
import { leerMonto } from "../../server/fieldParsers.js";
import { api } from "../api";
import BotonAccion from "../BotonAccion.jsx";
import { RETO_DIAS, RETO_MAX_DIAS } from "../../server/retosSettings.js";
import { hrefOf } from "./routes.js";
import { expenseCategories, money, shortDate } from "./simpleModel.js";
import {
  agregarEspera,
  crearReto,
  decidirEspera,
  editarReto, eliminarReto, marcarReto, detalleDiasReto, diasEntre, esDia,
  dejarReto,
  listaEspera,
  listaRetos,
  sugerenciaReto,
} from "./conducta.js";
import "./habits-preview19.css";

const ESTADO_RETO = {
  "en-curso": { label: "En curso", tone: "" },
  "por-empezar": { label: "Por empezar", tone: "" },
  logrado: { label: "Logrado", tone: "is-good" },
  roto: { label: "Se rompió", tone: "is-bad" },
  dejado: { label: "Dejado", tone: "" },
  "sin-datos": { label: "Por confirmar", tone: "is-warn" },
};

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

function categoriaPendiente(p) {
  if(!p.sinCategoria)return "";
  if(p.sinCategoriaMonto>0)return `${p.sinCategoriaImportesPendientes?"Al menos ":""}${money(p.sinCategoriaMonto)} sin categoría`;
  return plural(p.sinCategoria,"gasto sin categoría","gastos sin categoría");
}

function detalleReto(reto, p) {
  if(reto.tipo==="manual"&&p.dia!=null)return `Día ${p.dia}/${p.dias} · ${p.cumplidos}/${p.objetivoDias||p.dias} cumplidos${p.sinMarca?` · ${p.sinMarca} sin marca`:""}`;
  if (p.estado === "dejado") return `Desde el ${shortDate(reto.inicio)}`;
  if (p.estado === "por-empezar") return `Empieza en ${plural(p.empiezaEn, "día", "días")}`;
  if (reto.tipo === "categoria" && p.gastado!=null) {
    const base = `${reto.nombre?`${reto.categoria} · `:""}${money(p.gastado)}/${money(p.limite)}`;
    const pendiente=categoriaPendiente(p);
    const evidence=pendiente || (p.incompletos?"Datos de gasto pendientes":"");
    if (p.estado === "roto") return [base,`Exceso ${money((Math.round(p.gastado*100)-Math.round(p.limite*100))/100)}`,evidence].filter(Boolean).join(" · ");
    if (p.estado === "logrado") return `${base} · ${shortDate(p.fin)}`;
    if (p.estado === "sin-datos") return [base,evidence].filter(Boolean).join(" · ");
    return [base,p.incompletos?"restante por confirmar":`quedan ${money(p.restante)}`,evidence,plural(p.faltan,"día","días")].filter(Boolean).join(" · ");
  }
  if (p.estado === "sin-datos") {
    if (p.motivo === "cierres-incompletos") return `${shortDate(p.fin)} · ${plural(p.sinMarca, "día sin cerrar", "días sin cerrar")}`;
    return `Terminó el ${shortDate(p.fin)}`;
  }
  const sinMarca = p.sinMarca ? ` · ${plural(p.sinMarca, "día", "días")} sin cerrar` : "";
  if (p.estado === "roto") return `Se rompió el ${shortDate(p.rotoEl)} (día impulsivo en Cierre)${sinMarca}.`;
  if (p.estado === "logrado") return `${plural(p.limpios, "día planeado", "días planeados")}${sinMarca}. Terminó el ${shortDate(p.fin)}.`;
  return `Día ${p.dia} de ${p.dias} · ${plural(p.limpios, "día limpio", "días limpios")}${sinMarca}.`;
}

function tituloReto(reto) {
  return reto.nombre || (reto.tipo === "categoria"
    ? `Tope de ${money(reto.limite)} en ${reto.categoria} · ${reto.dias} días`
    : `${reto.dias} días sin gastos impulsivos`);
}

const emptyForm=today=>({tipo:"sin-impulsos",dias:7,categoria:"",limite:"",nombre:"",regla:"",inicio:today||"",fin:"",objetivoDias:""});
const blankDraft=today=>{const form=emptyForm(today);return {value:form,original:form,editId:null};};
const isWritten=({value,original})=>JSON.stringify(value)!==JSON.stringify(original);
const dayLabels={"cumplido":"Cumplido","no-cumplido":"No cumplido","sin-marca":"Sin marca",futuro:"Pendiente","sin-movimientos":"Sin movimientos registrados",registrado:"Registrado","por-confirmar":"Por confirmar"};

function RetoRow({reto,progreso,state,busy,guardar,edit}) {
  const [open,setOpen]=useState(false),[limit,setLimit]=useState(14);
  const days=open?detalleDiasReto(reto,state):[];
  const ordered=[...days.filter(d=>d.status!=="futuro").reverse(),...days.filter(d=>d.status==="futuro")];
  const visible=ordered.slice(0,limit);
  const refs=progreso.sinCategoriaRefs||[];
  const planIds=new Set((state.months?.plan||[]).map(month=>month.id));
  const canAssign=refs.some(ref=>ref.canAssign&&planIds.has(ref.monthId));
  const reviewRef=refs[0];
  return <li className="s-reto19-row">
    <button type="button" className="s-reto19-main" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>
      <strong>{tituloReto(reto)} <span aria-hidden="true">{open?"⌃":"⌄"}</span></strong>
      <small>{detalleReto(reto,progreso)}</small>
      <span className={`s-pill ${ESTADO_RETO[progreso.estado]?.tone||""}`}>{ESTADO_RETO[progreso.estado]?.label}</span>
      {progreso.dia!=null?<span className="s-bar is-thin" role="img" aria-label={`Día ${progreso.dia} de ${progreso.dias}`}><span style={{"--llena":`${Math.round(progreso.dia/progreso.dias*100)}%`}}/></span>:null}
    </button>
    {open?<div className="s-reto19-days">
    <span className="s-reto19-actions">
      <button type="button" className="s-ghost s-small" disabled={busy} onClick={()=>edit(reto)}>Editar</button>
      <button type="button" className="s-ghost s-small" disabled={busy} onClick={()=>{if(window.confirm(`¿Eliminar el reto «${tituloReto(reto)}» y su historial? Los movimientos financieros se conservan.`))guardar(()=>eliminarReto(state,reto.id));}}>Eliminar</button>
      {progreso.estado==="en-curso"||progreso.estado==="por-empezar"?<button type="button" className="s-ghost s-small" disabled={busy} onClick={()=>guardar(()=>dejarReto(state,reto.id))}>Dejar</button>:null}
    </span>
      {reto.regla?<p>{reto.regla}</p>:null}
      {reto.tipo==="manual"&&progreso.dia!=null?<p className="s-muted">{plural(progreso.noCumplidos||0,"día no cumplido","días no cumplidos")} · {plural(progreso.faltan||0,"día pendiente","días pendientes")}</p>:null}
      {reto.tipo==="categoria"&&progreso.incompletos?<p className="s-muted">Faltan datos de gasto para confirmar el resultado.{canAssign?<> <a className="s-link" href={hrefOf("/plan/pendientes")}>Clasificar gastos →</a></>:reviewRef?<> <a className="s-link" href={hrefOf(`/mes/${reviewRef.monthId}#mov-${reviewRef.id}`)}>Revisar gasto →</a></>:null}</p>:null}
      <p className="s-muted">{reto.tipo==="manual"?"Marca cada día según tu regla. Nada se registra sin tu acción.":reto.tipo==="categoria"?"Gastos registrados de la categoría; el tope aplica al reto completo.": "Se mide con la marca del Cierre; sin cierre no significa cumplido."}</p>
      <ul className="s-list">{visible.map(row=><li key={row.date}><span><strong>{shortDate(row.date)}</strong><small>{dayLabels[row.status]}{row.amount!=null&&row.status!=="sin-movimientos"&&(!row.incompletos||row.amount>0)?` · ${row.incompletos?"Registrado ":""}${money(row.amount)}`:""}{row.sinCategoria?` · ${categoriaPendiente(row)}`:""}</small></span>
        {reto.tipo==="manual"&&row.status!=="futuro"&&!reto.dejado?<span className="s-reto19-actions">
          <button type="button" className="s-ghost s-small" aria-label={`Cumplido ${row.date}`} aria-pressed={row.status==="cumplido"} disabled={busy} onClick={()=>guardar(()=>marcarReto(state,reto.id,row.date,row.status==="cumplido"?null:true))}>Sí</button>
          <button type="button" className="s-ghost s-small" aria-label={`No cumplido ${row.date}`} aria-pressed={row.status==="no-cumplido"} disabled={busy} onClick={()=>guardar(()=>marcarReto(state,reto.id,row.date,row.status==="no-cumplido"?null:false))}>No</button>
        </span>:null}
        {row.movimientos?.length?<ul className="s-reto19-moves">{row.movimientos.map(move=><li key={move.id}><span>{move.notes||move.name}</span><strong>{money(move.amount)}</strong></li>)}</ul>:null}
      </li>)}</ul>
      {visible.length<days.length?<button className="s-ghost" type="button" onClick={()=>setLimit(v=>v+14)}>Ver más días</button>:null}
      {reto.tipo==="categoria"?<a className="s-link" href={hrefOf("/plan/movimientos")}>Revisar movimientos de la categoría →</a>:null}
    </div>:null}
  </li>;
}

/**
 * Hoy › Retos. Guarda solo lo que decides (retos y la lista de 48 h) en tus
 * ajustes. Nunca anota un gasto: si decides comprar, lo anotas en Anotar.
 */
export default function Retos({ state, save, onQuickAdd }) {
  const [now,setNow] = useState(()=>new Date());
  useEffect(()=>{const timer=setInterval(()=>setNow(new Date()),60000);return ()=>clearInterval(timer)},[]);
  const retos = listaRetos(state);
  const espera = listaEspera(state, now);
  const sugerencia = sugerenciaReto(state);
  const categories = expenseCategories(state);
  const [busy, setBusy] = useState(false);
  const [draft,setDraft]=useState(()=>blankDraft(state.today));
  const {editId}=draft;
  const retoEscrito=isWritten(draft);
  // Un formulario nuevo y vacío sigue a hoy; un borrador real conserva su
  // período, incluso si su inicio era la fecha sugerida al escribirlo.
  const form=editId==null&&!retoEscrito?emptyForm(state.today):draft.value;
  const reset=()=>setDraft(blankDraft(state.today));
  const formRef=useRef(null),nameRef=useRef(null),busyRef=useRef(false);
  const focusForm=()=>{
    // Focus inside the user's gesture (important for iPhone's keyboard),
    // then position the editor after React has applied the draft fields.
    nameRef.current?.focus({preventScroll:true});
    requestAnimationFrame(()=>formRef.current?.scrollIntoView({block:"nearest"}));
  };
  const edit= reto=>{
    if(editId===reto.id){focusForm();return;}
    if(retoEscrito&&
      !window.confirm("Hay cambios sin guardar en el formulario de reto. ¿Descartarlos para editar otro?"))return;
    const next={tipo:reto.tipo,dias:reto.dias,categoria:reto.categoria?`${reto.seccion}:${reto.categoria}`:"",limite:reto.limite==null?"":String(reto.limite),nombre:reto.nombre||"",regla:reto.regla||"",inicio:reto.inicio,fin:"",objetivoDias:reto.objetivoDias==null?"":String(reto.objetivoDias)};
    setDraft({value:next,original:next,editId:reto.id});setCapProblem("");focusForm();
  };
  const [want, setWant] = useState({ nombre: "", monto: "" });
  const [capProblem,setCapProblem]=useState(""),[wantProblem,setWantProblem]=useState("");
  const capProblemId=useId(),wantProblemId=useId(),capRef=useRef(null),wantRef=useRef(null);
  const set = (patch) => setDraft(current=>{
    const base=current.editId==null&&!isWritten(current)?blankDraft(state.today):current;
    return {...base,value:{...base.value,...patch}};
  });
  // Algo a medio escribir frena la recarga de la actualización automática (PF-AUDIT-109).
  useDraftGuard(retoEscrito || Boolean(want.nombre.trim() || String(want.monto).trim()) || busy);

  const guardar = async (build) => {
    if(busyRef.current)return false;
    busyRef.current=true;setBusy(true);
    try {
      await save(async () => api.patchSettings({ retos: build() }));
      return true;
    } catch {
      return false; // save() enseña el error.
    } finally {
      busyRef.current=false;setBusy(false);
    }
  };

  const empezar = async (event) => {
    event.preventDefault();
    const picked = categories.find((option) => `${option.group}:${option.name}` === form.categoria) ||
      (editId!=null&&form.categoria===`${retos.find(r=>r.reto.id===editId)?.reto.seccion}:${retos.find(r=>r.reto.id===editId)?.reto.categoria}`?{name:retos.find(r=>r.reto.id===editId)?.reto.categoria,group:retos.find(r=>r.reto.id===editId)?.reto.seccion}:null);
    const parsed=form.tipo==="categoria"?leerMonto(form.limite):{value:null,error:""};
    if(form.tipo==="categoria"&&(parsed.error||parsed.value==null)){
      setCapProblem(parsed.error||"Escribe un monto para el reto");capRef.current?.focus();return;
    }
    setCapProblem("");
    const dias=form.fin&&esDia(form.fin)&&esDia(form.inicio)?diasEntre(form.inicio,form.fin)+1:Number(form.dias);
    if(!esDia(form.inicio)||!Number.isInteger(dias)||dias<1||dias>RETO_MAX_DIAS){setCapProblem("Revisa las fechas o duración del reto");return;}
    const objetivoDias=form.tipo==="manual"&&form.objetivoDias!==""?Number(form.objetivoDias):undefined;
    if(objetivoDias!=null&&(!Number.isInteger(objetivoDias)||objetivoDias<1||objetivoDias>dias)){setCapProblem("El número de días a cumplir debe caber dentro de la duración");return;}
    const fields={tipo:form.tipo,dias,inicio:form.inicio,objetivoDias,nombre:form.nombre.trim()||undefined,regla:form.regla.trim()||undefined,
      ...(form.tipo==="categoria"?{categoria:picked?.name,seccion:picked?.group||"variable",limite:parsed.value}:{})};
    const current=retos.find(r=>r.reto.id===editId)?.reto;
    if(current&&(current.tipo!==fields.tipo||current.inicio!==fields.inicio||current.dias!==fields.dias||(current.regla||"")!==(fields.regla||"")||current.categoria!==fields.categoria||current.limite!==fields.limite||current.objetivoDias!==fields.objetivoDias)
      &&!window.confirm("Cambiar la regla o el período recalcula el avance automático y reinicia las marcas manuales si cambia su criterio. ¿Guardar?"))return;
    const ok=await guardar(()=>editId!=null?editarReto(state,editId,fields):crearReto(state,fields));
    if(ok)reset();
  };

  const esperar = async (event) => {
    event.preventDefault();
    if (!want.nombre.trim()) return;
    const parsed=leerMonto(want.monto);
    if(parsed.error){setWantProblem(parsed.error);wantRef.current?.focus();return;}
    setWantProblem("");
    const ok = await guardar(() => agregarEspera(state, { nombre: want.nombre, monto: parsed.value }, new Date()));
    if (ok) setWant({ nombre: "", monto: "" });
  };

  const activos = retos.filter(({ progreso }) => progreso.estado === "en-curso" || progreso.estado === "por-empezar");
  const pasados = retos.filter(({ progreso }) => !(progreso.estado === "en-curso" || progreso.estado === "por-empezar"));
  const canStart = form.tipo === "manual" ? Boolean(form.nombre.trim()&&form.regla.trim()) : form.tipo === "sin-impulsos" || (form.categoria && form.limite !== "");

  return (
    <div className="s-stack s-retos">
      <div className="s-page-actions s-reto19-cta">
        <p className="s-muted">Retos y espera de 48 h. No registran gastos automáticamente.</p>
        <button type="button" className="s-primary" disabled={busy||editId!=null} onClick={focusForm}>Crear el mío</button>
        {editId!=null?<small className="s-muted">Guarda o cancela la edición para crear otro reto.</small>:null}
      </div>

      {sugerencia && activos.length===0 ? (
        <section className="s-card s-reto-sugerido" aria-labelledby="s-reto-sug">
          <header className="s-card-head"><h2 id="s-reto-sug">Reto sugerido</h2></header>
          <p>
            {sugerencia.motivo === "subio"
              ? <>Esta semana van <strong>{money(sugerencia.semana)}</strong> en {sugerencia.categoria}; tu semana normal es {money(sugerencia.promedio)}.</>
              : <>{sugerencia.categoria} ya se pasó del plan este mes.</>}
            {" "}Prueba 7 días con tope de {money(sugerencia.limite)}.
          </p>
          <div className="s-actions-inline">
            <button type="button" className="s-primary" disabled={busy} onClick={() => guardar(() => crearReto(state, { tipo: "categoria", dias: 7, categoria: sugerencia.categoria, seccion: sugerencia.seccion, limite: sugerencia.limite }))}>
              Empezar este reto
            </button>
          </div>
        </section>
      ) : null}

      {!sugerencia && activos.length===0?<section className="s-card s-soft" aria-labelledby="s-reto-template">
        <h2 id="s-reto-template">Plantilla para empezar</h2>
        <p>Prueba 7 días sin gastos impulsivos. Se mide con tus cierres diarios; no presupone cuánto gastaste.</p>
        <button type="button" className="s-ghost" disabled={busy} onClick={()=>guardar(()=>crearReto(state,{tipo:"sin-impulsos",dias:7}))}>Empezar 7 días</button>
      </section>:null}
      <section className="s-card" aria-labelledby="s-retos-activos">
        <header className="s-card-head">
          <h2 id="s-retos-activos">Tus retos</h2>
          <a className="s-link" href={hrefOf("/hoy/patrones")}>Ver patrones →</a>
        </header>
        {activos.length ? (
          <ul className="s-list s-reto-list">
            {activos.map(({reto,progreso})=><RetoRow key={reto.id} {...{reto,progreso,state,busy,guardar,edit}}/>)}
          </ul>
        ) : (
          <p className="s-empty">No tienes retos activos. Empieza uno abajo.</p>
        )}

        <form ref={formRef} className="s-plan-form s-reto-form" onSubmit={empezar}>
          <h3 className="s-reto19-full">{editId!=null?"Editar reto":"Crear el mío"}</h3>
          <div className="s-seg" role="group" aria-label="Tipo de reto">
            <button type="button" className={form.tipo === "sin-impulsos" ? "is-on" : ""} aria-pressed={form.tipo === "sin-impulsos"} onClick={() => {setCapProblem("");set({ tipo: "sin-impulsos" });}}>Sin impulsos</button>
            <button type="button" className={form.tipo === "categoria" ? "is-on" : ""} aria-pressed={form.tipo === "categoria"} onClick={() => set({ tipo: "categoria" })}>Tope en una categoría</button>
            <button type="button" className={form.tipo === "manual" ? "is-on" : ""} aria-pressed={form.tipo === "manual"} onClick={() => {setCapProblem("");set({tipo:"manual"})}}>Personal · manual</button>
          </div>
          <label className="s-field">
            <span>Nombre {form.tipo==="manual"?"":"(opcional)"}</span>
            <input ref={nameRef} value={form.nombre} maxLength={80} required={form.tipo==="manual"} onChange={e=>set({nombre:e.target.value})} placeholder="Mi reto"/>
          </label>
          {form.tipo==="manual"?<label className="s-field s-reto19-full"><span>Regla personal (qué se considera cumplido)</span><textarea rows={2} maxLength={240} value={form.regla} required onChange={e=>set({regla:e.target.value})} placeholder="Ej. Preparar comida en casa"/></label>:null}
          <label className="s-field"><span>Inicio</span><input type="date" value={form.inicio} required onChange={e=>set({inicio:e.target.value})}/></label>
          <label className="s-field">
            <span>Cuántos días</span>
            {form.tipo==="manual"||form.nombre.trim()?<input type="number" min="1" max={RETO_MAX_DIAS} value={form.dias} onChange={e=>set({dias:e.target.value,fin:""})}/>:<select value={form.dias} onChange={(event) => set({ dias: Number(event.target.value) })}>
              {RETO_DIAS.map((dias) => <option key={dias} value={dias}>{dias} días</option>)}
            </select>}
          </label>
          {form.tipo==="manual"||form.nombre.trim()?<label className="s-field"><span>O fecha objetivo</span><input type="date" min={form.inicio} value={form.fin} onChange={e=>set({fin:e.target.value,dias:esDia(e.target.value)&&esDia(form.inicio)?diasEntre(form.inicio,e.target.value)+1:form.dias})}/></label>:null}
          {form.tipo==="manual"?<>
            <label className="s-field"><span>Criterio de cumplimiento</span><select value={form.objetivoDias===""?"todos":"conteo"} onChange={e=>set({objetivoDias:e.target.value==="todos"?"":"1"})}><option value="todos">Todos los días</option><option value="conteo">Cantidad de días del período</option></select></label>
            {form.objetivoDias!==""?<label className="s-field"><span>Días a cumplir</span><input type="number" min="1" max={form.dias} value={form.objetivoDias} onChange={e=>set({objetivoDias:e.target.value||"1"})}/></label>:null}
          </>:null}
          {form.tipo === "categoria" ? (
            <>
              <label className="s-field">
                <span>Categoría</span>
                <select value={form.categoria} onChange={(event) => set({ categoria: event.target.value })} required>
                  <option value="">Elige una</option>
                  {form.categoria&&!categories.some(option=>`${option.group}:${option.name}`===form.categoria)?<option value={form.categoria}>{form.categoria.split(":").slice(1).join(":")} (guardada)</option>:null}
                  {categories.map((option) => (
                    <option key={`${option.group}:${option.name}`} value={`${option.group}:${option.name}`}>{option.name}{option.group === "fijo" ? " (fijo)" : ""}</option>
                  ))}
                </select>
              </label>
              <label className="s-field">
                <span>Tope para todo el reto</span>
                <input ref={capRef} inputMode="decimal" value={form.limite} aria-invalid={Boolean(capProblem)} aria-describedby={capProblem?capProblemId:undefined} onChange={(event) => {setCapProblem("");set({ limite: event.target.value });}} placeholder="0" required />
                {capProblem?<span className="s-problem" role="alert" id={capProblemId}>{capProblem}</span>:null}
              </label>
            </>
          ) : null}
          {capProblem && form.tipo!=="categoria"?<p className="s-problem s-reto19-full" role="alert">{capProblem}</p>:null}
          <div className="s-actions">
            {editId!=null?<button type="button" className="s-ghost" onClick={()=>{reset();setCapProblem("");}}>Cancelar</button>:null}
            <BotonAccion type="submit" className="s-primary" ocupado={busy} textoOcupado="Guardando…" disabled={!canStart}>{editId!=null?"Guardar cambios":"Empezar reto"}</BotonAccion>
          </div>
        </form>
      </section>

      <section className="s-card" aria-labelledby="s-espera-title">
        <header className="s-card-head">
          <h2 id="s-espera-title">Espera 48 horas</h2>
          {espera.noCompradas ? <span className="s-muted">Te ahorraste {money(espera.ahorrado)}</span> : null}
        </header>
        <p className="s-muted">Anota lo que te dan ganas de comprar. Pasadas 48 horas decides. Si lo compras, lo anotas en Anotar como cualquier gasto.</p>
        <form className="s-add-line" onSubmit={esperar}>
          <input aria-label="Qué quieres comprar" value={want.nombre} maxLength={80} onChange={(event) => setWant((w) => ({ ...w, nombre: event.target.value }))} placeholder="Tenis, audífonos…" />
          <input ref={wantRef} aria-label="Cuánto cuesta" inputMode="decimal" value={want.monto} aria-invalid={Boolean(wantProblem)} aria-describedby={wantProblem?wantProblemId:undefined} onChange={(event) => {setWantProblem("");setWant((w) => ({ ...w, monto: event.target.value }));}} placeholder="$ (opcional)" />
          <button type="submit" className="s-ghost" disabled={busy || !want.nombre.trim()}>Esperar 48 h</button>
          {wantProblem?<p className="s-problem" role="alert" id={wantProblemId} style={{flexBasis:"100%",minWidth:0,margin:0}}>{wantProblem}</p>:null}
        </form>
        {espera.items.length ? (
          <ul className="s-list s-espera-list">
            {espera.items.map(({ item, estado, horasFaltan }) => (
              <li key={item.id} className={`is-${estado}`}>
                <span className="s-list-main">
                  <strong>{item.nombre}</strong>
                  <small>
                    {estado === "esperando" ? `Faltan ${plural(horasFaltan, "hora", "horas")} para decidir`
                      : estado === "decide" ? "Ya puedo decidir: pasaron 48 horas. ¿Todavía lo quieres?"
                        : estado === "comprar" ? "Decidiste comprarlo: anota el importe real cuando lo pagues"
                          : `No lo compraste${item.decidido ? ` (${shortDate(item.decidido)})` : ""}`}
                  </small>
                </span>
                {item.monto != null ? <span className="s-amount-out">{money(item.monto)}</span> : null}
                <span className="s-row-actions s-espera-actions">
                  {estado === "decide" ? (
                    <>
                      <button type="button" className="s-ghost s-small" disabled={busy} onClick={() => guardar(() => decidirEspera(state, item.id, "no"))}>No lo compro</button>
                      <button type="button" className="s-ghost s-small" disabled={busy} onClick={() => guardar(() => decidirEspera(state, item.id, "comprar"))}>Lo compro</button>
                    </>
                  ) : null}
                  {estado === "comprar" ? (onQuickAdd ? (
                    <button type="button" className="s-ghost s-small s-espera-anotar" disabled={busy} aria-label={`Anotar ${item.nombre}`} onClick={() => onQuickAdd("variable", { direction: "variable", amount: "", category: null, notes: item.nombre })}>Anotar</button>
                  ) : <a className="s-ghost s-small s-espera-anotar" href={hrefOf("/hoy/anotar")}>Anotar</a>) : null}
                  {estado === "comprar" || estado === "no" ? (
                    <button type="button" className="s-link-btn s-espera-cambiar" disabled={busy} onClick={() => guardar(() => decidirEspera(state, item.id, null))}>Cambiar</button>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      {pasados.length ? (
        <section className="s-card s-soft" aria-labelledby="s-retos-pasados">
          <header className="s-card-head"><h2 id="s-retos-pasados">Retos anteriores</h2></header>
          <ul className="s-list">
            {pasados.map(({reto,progreso})=><RetoRow key={reto.id} {...{reto,progreso,state,busy,guardar,edit}}/>)}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
