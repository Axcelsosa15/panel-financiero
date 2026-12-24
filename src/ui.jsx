import { useEffect, useId, useRef, useState } from "react";
import { inputNumber, money, moneyWhole, roundHalfAway } from "./format";
import { themeColors } from "./themeColors";
import {decimalInputProblem} from "../server/fieldParsers.js";
import {setDraft} from "./draftGuard.js";
import "./inlineEditFeedback.css";
import {markInlineError} from "./inlineError.js";

/** A draft flag is registered only on the actively edited cell, not on all
 * ledger rows. Midnight/AutoUpdate cannot discard a value while you type. */
function useInlineDraft(display,onSave,prepare){
 const [text,setText]=useState(display);
 const [status,setStatus]=useState("idle");
 const [saveError,setSaveError]=useState("");
 const saving=status==="saving",failed=status==="failed",saved=status==="saved";
 // One ref per cell, with a draft token allocated only when the user edits.
 const ref=useRef(null);
 if(ref.current==null)ref.current={id:null,dirty:false,locked:false,original:display,latest:display,mounted:true,text};
 const current=ref.current;
 current.latest=display;current.text=text;
 function flag(value){
  current.dirty=value;
  if(value&&current.id==null)current.id=Symbol("celda");
  if(current.id!=null)setDraft(current.id,value);
 }
 useEffect(()=>{if(!current.dirty&&!current.locked){setText(display);current.text=display;}},[display,current]);
 useEffect(()=>{current.mounted=true;return()=>{current.mounted=false;clearTimeout(current.aviso);if(current.id!=null)setDraft(current.id,false);};},[current]);
 function change(next){
  if(current.locked)return;
  if(!current.dirty)current.original=current.latest;
  current.text=next;setText(next);flag(next!==current.latest);
  if(next===current.latest||status==="saved"||status==="failed"){setStatus("idle");setSaveError("");}
 }
 function revert(){
  if(current.mounted){setText(current.latest);current.text=current.latest;setStatus("idle");setSaveError("");}
  flag(false);
 }
 async function commit(){
  if(current.locked)return;
  const next=current.text;
  if(next===current.latest){revert();return;}
  const parsed=prepare(next);
  if(parsed.skip){revert();return;}
  if(parsed.block){setStatus("idle");flag(true);return;}
  if(current.dirty&&current.original!==current.latest&&!window.confirm("Este valor cambió mientras lo editabas. ¿Guardar tu edición sobre el valor actualizado?")){revert();return;}
  current.locked=true;setStatus("saving");setSaveError("");flag(true);
  let success=false,cancelled=false,errorText="";
  try{const result=await onSave(parsed.value);cancelled=result===false;success=!cancelled;}
  catch(error){
   if(current.mounted)markInlineError(error);
   const message=typeof error?.message==="string"?error.message.trim():"";
   errorText=error?.kind==="cuota"||/almacenamiento del navegador está lleno/i.test(message)
    ?"Almacenamiento lleno. Tu edición sigue aquí; libera espacio y reintenta."
    :message||"No se pudo guardar el cambio.";
  }
  finally{
   current.locked=false;
   if(!current.mounted)flag(false);
   else if(cancelled||success||current.latest===next){
     revert();
     // Se guarda al salir, sin botón: el campo lo dice un momento.
     if(success){setStatus("saved");clearTimeout(current.aviso);current.aviso=setTimeout(()=>{if(current.mounted)setStatus(now=>now==="saved"?"idle":now);},1400);}
   }
   else{
     // Keep the unconfirmed text visibly marked. Enter retries; Escape
     // discards it. A failed write must not discard a difficult-to-type value.
     setText(next);current.text=next;setStatus("failed");setSaveError(errorText||"No se pudo guardar el cambio.");flag(true);
   }
  }
 }
 return {text,saving,failed,saved,saveError,change,commit,revert};
}

function InlineEditFeedback({id,error,onRetry,onDiscard}) {
 return <div className="inline-edit-feedback" id={id}>
  <small className="hint cta-warn" role="status">No guardado. {error}</small>
  <div className="inline-edit-feedback-actions">
   <button type="button" className="ghost" onClick={onRetry}>Reintentar</button>
   <button type="button" className="ghost" onClick={onDiscard}>Descartar</button>
  </div>
 </div>;
}
export function Edit({ value, onSave, placeholder = "", kind = "text", list, label, validate }) {
  const display = kind === "number" ? inputNumber(value) : (value ?? "");
  const issueId=useId();
  const validation=next=>validate?.(next)||(kind==="number"?decimalInputProblem(next):"");
  const {text,saving,failed,saved,saveError,change,commit,revert}=useInlineDraft(display,onSave,next=>validation(next)?{block:true}:({value:kind==="number"?(next.trim()===""?null:next.trim()):next}));
  const issue=validation(text);
  return (
    <>
    <input
      className={`edit${failed||issue?" is-unsaved":saved?" is-saved":""}`}
      aria-invalid={Boolean(issue)||failed||undefined}
      aria-describedby={issue||failed?issueId:undefined}
      aria-description={failed&&!issue?"No guardado. Pulsa Enter para reintentar o Escape para descartar.":undefined}
      title={issue|| (failed?"No guardado · Enter reintenta · Escape descarta":undefined)}
      list={list}
      inputMode={kind === "number" ? "decimal" : "text"}
      placeholder={placeholder}
      aria-label={label || placeholder || "Editable"}
      value={text}
      disabled={saving}
      onChange={event=>change(event.target.value)}
      onBlur={commit}
      onKeyDown={event=>{
        if(event.key==="Escape"){event.preventDefault();revert();event.currentTarget.blur();return;}
        if(event.key!=="Enter")return;
        event.preventDefault();event.currentTarget.blur();
      }}
    />
    {issue?<small id={issueId} className="hint cta-warn" role="status">{issue}</small>:failed?<InlineEditFeedback id={issueId} error={saveError} onRetry={commit} onDiscard={revert}/>:null}
    </>
  );
}

/** Fecha que se guarda al salir del campo (o con Enter), no en cada tecla. */
export function DateEdit({ value, onSave, label = "Fecha", className = "edit", min, max, required = true }) {
  const shown=value||"";
  const issueId=useId();
  const {text,saving,failed,saved,saveError,change,commit,revert}=useInlineDraft(shown,onSave,next=>!next&&required?{skip:true}:{value:next||null});
  return (
    <><input className={`${className}${failed?" is-unsaved":saved?" is-saved":""}`} aria-invalid={failed||undefined} aria-describedby={failed?issueId:undefined} aria-description={failed?"No guardado. Pulsa Enter para reintentar o Escape para descartar.":undefined} title={failed?"No guardado · Enter reintenta · Escape descarta":undefined} type="date" aria-label={label} min={min} max={max} value={text} disabled={saving}
      onChange={event=>change(event.target.value)} onBlur={commit}
      onKeyDown={event=>{
        if(event.key==="Escape"){event.preventDefault();revert();event.currentTarget.blur();return;}
        if(event.key!=="Enter")return;
        event.preventDefault();event.currentTarget.blur();
      }}/>
    {failed?<InlineEditFeedback id={issueId} error={saveError} onRetry={commit} onDiscard={revert}/>:null}</>
  );
}

export function LineChart({ series, labels, labelEvery = 1, label = "Gráfico de líneas", compact = false, showPoints = false }) {
  const chartRef = useRef(null);
  const [width, setWidth] = useState(720);
  const all = (series || []).flatMap(item => item.values.map(Number));
  const hasSeries = Boolean(series?.length && series[0].values.length && all.every(Number.isFinite));
  useEffect(() => {
    if (!hasSeries || !chartRef.current) return;
    const node = chartRef.current;
    const measure = () => {
      const next = Math.max(220, Math.min(1100, Math.round(node.getBoundingClientRect().width)));
      setWidth(previous => previous === next ? previous : next);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasSeries]);
  if (!hasSeries) return null;
  const height = compact ? (width<460?205:190) : (width < 460 ? 230 : 280);
  let min = Math.min(0, ...all);
  let max = Math.max(0, ...all);
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  if (max - min < 1) max = min + 1;
  const pad = { l: Math.min(width * .47, Math.max(62, Math.max(moneyWhole(min).length, moneyWhole(max).length) * 7 + 12)), r: 18, t: 18, b: 36 };
  const count = series[0].values.length;
  const plotWidth = width - pad.l - pad.r;
  const x = (index) => pad.l + (count === 1 ? plotWidth / 2 : (index * plotWidth) / (count - 1));
  const y = (value) => pad.t + ((max - value) * (height - pad.t - pad.b)) / (max - min);
  const span = max - min;
  const ticks = span <= 1 ? [min, max] : [0, 1, 2, 3].map((step) => min + (span * step) / 3);
  const longestLabel = Math.max(4, ...(labels || []).map(value => String(value).length));
  const labelCapacity = Math.max(2, Math.floor(plotWidth / Math.max(54, longestLabel * 6.7 + 12)));
  const interval = Math.max(labelEvery, Math.ceil((count - 1) / (labelCapacity - 1)));
  const visibleTicks = (labels || []).map((_, index) => index).filter(index =>
    index < count && (index === 0 || index === count - 1 || (index % interval === 0 && count - 1 - index >= interval)));
  return (
    <svg ref={chartRef} className="chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      <title>{label}</title>
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={pad.l} x2={width - pad.r} y1={y(tick)} y2={y(tick)} className="gridline" />
          <text x={pad.l - 8} y={y(tick) + 4} textAnchor="end" className="tick">
            {moneyWhole(tick).replace("$", "$")}
          </text>
        </g>
      ))}
      {min < 0 && max > 0 && <line x1={pad.l} x2={width - pad.r} y1={y(0)} y2={y(0)} className="zero-line" />}
      {series.map((item) => {
        const points = item.values.map((value, index) => `${x(index)},${y(Number(value))}`).join(" ");
        return item.values.length === 1 ? (
          <circle key={item.name} cx={x(0)} cy={y(Number(item.values[0]))} r="4" fill={item.color} />
        ) : (
          <g key={item.name}><polyline
            fill="none"
            stroke={item.color}
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeDasharray={item.dash || undefined}
            points={points}
          />{showPoints&&item.values.map((value,index)=><circle key={index} cx={x(index)} cy={y(Number(value))} r="3.5" fill={item.color}><title>{labels?.[index]||index+1}: {money(value)}</title></circle>)}</g>
        );
      })}
      {labels?.map((axisLabel, index) => (
        visibleTicks.includes(index) ? (
          <text key={`${axisLabel}-${index}`} x={x(index)} y={height - 12}
            textAnchor={count === 1 ? "middle" : index === 0 ? "start" : index === count - 1 ? "end" : "middle"} className="tick">
            {axisLabel}
          </text>
        ) : null
      ))}
    </svg>
  );
}

export function Legend({ series }) {
  return (
    <div className="legend">
      {series.map((item) => (
        <span key={item.name}>
          <i aria-hidden="true" style={{ borderTopColor: item.color, borderTopStyle: item.dash ? "dashed" : "solid" }} />
          {item.name}
        </span>
      ))}
    </div>
  );
}

/** Compact trend polyline for KPI / Balance strips. */
export function Sparkline({ values, color = themeColors.primary, width = 120, height = 36, label }) {
  const nums = (values || []).map(Number).filter((value) => Number.isFinite(value));
  if (nums.length < 2) return null;
  let min = Math.min(...nums);
  let max = Math.max(...nums);
  if (max - min < 1e-9) {
    min -= 1;
    max += 1;
  }
  const pad = 2;
  const points = nums
    .map((value, index) => {
      const x = pad + (index * (width - pad * 2)) / (nums.length - 1);
      const y = pad + ((max - value) * (height - pad * 2)) / (max - min);
      return `${x},${y}`;
    })
    .join(" ");
  return (
    <svg
      className="sparkline"
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      role="img"
      aria-label={label || "Tendencia"}
    >
      <polyline fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" points={points} />
    </svg>
  );
}

export function formatPayoff(value) {
  if (value == null || value === "") return "—";
  if (typeof value === "number") return String(roundHalfAway(value, 1));
  return value;
}

