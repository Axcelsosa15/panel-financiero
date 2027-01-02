import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { inputNumber, money, roundHalfAway } from "./format";
import { chartDescription, formatAxisValue, niceScale, sparkDescription, sparkGeometry, sparkSegments } from "./chartMath.js";
import { themeColors } from "./themeColors";
import {decimalInputProblem} from "../server/fieldParsers.js";
import {setDraft} from "./draftGuard.js";
import "./inlineEditFeedback.css";
import {markInlineError} from "./inlineError.js";
import { validDate } from "./financialMap.js";

/** A draft flag is registered only on the actively edited cell, not on all
 * ledger rows. Midnight/AutoUpdate cannot discard a value while you type. */
function useInlineDraft(display,onSave,prepare,getDraftIdentity){
 const [text,setText]=useState(display);
 const [status,setStatus]=useState("idle");
 const [saveError,setSaveError]=useState("");
 const saving=status==="saving",failed=status==="failed",saved=status==="saved";
 // One ref per cell, with a draft token allocated only when the user edits.
 const ref=useRef(null);
 if(ref.current==null)ref.current={id:null,dirty:false,locked:false,original:display,originalIdentity:null,latest:display,mounted:true,text};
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
  if(!current.dirty){current.original=current.latest;current.originalIdentity=getDraftIdentity?.()??null;}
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
  // A draft may remain mounted even when a peer reuses the row's numeric
  // ID. Never reinterpret the old draft as an edit of the replacement.
  const identityChanged=()=>current.dirty&&getDraftIdentity&&current.originalIdentity!==getDraftIdentity();
  const rejectIdentity=()=>{setStatus("failed");setSaveError("El movimiento cambió. Descarta este borrador y revisa el movimiento antes de editarlo.");flag(true);};
  if(identityChanged()){rejectIdentity();return;}
  if(current.dirty&&current.original!==current.latest&&!window.confirm("Este valor cambió mientras lo editabas. ¿Guardar tu edición sobre el valor actualizado?")){revert();return;}
  if(identityChanged()){rejectIdentity();return;}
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
 return {text,saving,failed,saved,saveError,dirty:current.dirty,change,commit,revert};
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
export function Edit({ value, onSave, placeholder = "", kind = "text", list, label, validate, preserveRawNumber = false, getDraftIdentity }) {
  const display = kind === "number" ? (preserveRawNumber ? String(value ?? "") : inputNumber(value)) : (value ?? "");
  const issueId=useId();
  const validation=next=>validate?.(next)||(kind==="number"?decimalInputProblem(next):"");
  const {text,saving,failed,saved,saveError,dirty,change,commit,revert}=useInlineDraft(display,onSave,next=>validation(next)?{block:true}:({value:kind==="number"?(next.trim()===""?null:next.trim()):next}),getDraftIdentity);
  const issue=validation(text);
  return (
    <>
    <input
      className={`edit${failed||issue?" is-unsaved":saved?" is-saved":""}`}
      aria-invalid={Boolean(issue)||failed||undefined}
      data-inline-draft={saving?"saving":dirty?"dirty":undefined}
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
export function DateEdit({ value, onSave, label = "Fecha", className = "edit", min, max, required = true, getDraftIdentity }) {
  const shown=value||"";
  const issueId=useId();
  const rawId=useId();
  // The native date input cannot display an impossible legacy date. Keep
  // the recorded value visible until an explicit correction succeeds.
  const rawInvalid = value != null && value !== "" && !validDate(value);
  const {text,saving,failed,saved,saveError,dirty,change,commit,revert}=useInlineDraft(shown,onSave,next=>!next&&required?{skip:true}:{value:next||null},getDraftIdentity);
  const descriptions=[failed?issueId:null,rawInvalid?rawId:null].filter(Boolean).join(" ")||undefined;
  return (
    <><input className={`${className}${failed?" is-unsaved":saved?" is-saved":""}`} aria-invalid={failed||rawInvalid||undefined} data-inline-draft={saving?"saving":dirty?"dirty":undefined} aria-describedby={descriptions} aria-description={failed?"No guardado. Pulsa Enter para reintentar o Escape para descartar.":undefined} title={failed?"No guardado · Enter reintenta · Escape descarta":undefined} type="date" aria-label={label} min={min} max={max} value={text} disabled={saving}
      onChange={event=>change(event.target.value)} onBlur={commit}
      onKeyDown={event=>{
        if(event.key==="Escape"){event.preventDefault();revert();event.currentTarget.blur();return;}
        if(event.key!=="Enter")return;
        event.preventDefault();event.currentTarget.blur();
      }}/>
    {rawInvalid?<small id={rawId} className="hint cta-warn">Fecha registrada no válida: {String(value)}</small>:null}
    {failed?<InlineEditFeedback id={issueId} error={saveError} onRetry={commit} onDiscard={revert}/>:null}</>
  );
}

/**
 * Hora con borrador (PF-AUDIT-041): se guarda una vez al salir del campo o con
 * Enter, como DateEdit, no en cada tecla o giro de la rueda. Vaciarla guarda
 * «sin hora».
 */
export function TimeEdit({ value, onSave, label = "Hora", className = "edit", getDraftIdentity }) {
  const shown=value||"";
  const issueId=useId();
  const {text,saving,failed,saved,saveError,dirty,change,commit,revert}=useInlineDraft(shown,onSave,next=>({value:next||null}),getDraftIdentity);
  return (
    <><input className={`${className}${failed?" is-unsaved":saved?" is-saved":""}`} aria-invalid={failed||undefined} data-inline-draft={saving?"saving":dirty?"dirty":undefined} aria-describedby={failed?issueId:undefined} aria-description={failed?"No guardado. Pulsa Enter para reintentar o Escape para descartar.":undefined} title={failed?"No guardado · Enter reintenta · Escape descarta":undefined} type="time" step="1" aria-label={label} value={text} disabled={saving}
      onChange={event=>change(event.target.value)} onBlur={commit}
      onKeyDown={event=>{
        if(event.key==="Escape"){event.preventDefault();revert();event.currentTarget.blur();return;}
        if(event.key!=="Enter")return;
        event.preventDefault();event.currentTarget.blur();
      }}/>
    {failed?<InlineEditFeedback id={issueId} error={saveError} onRetry={commit} onDiscard={revert}/>:null}</>
  );
}

function measureChartNode(node) {
  const rect = Math.round(node.getBoundingClientRect().width);
  return rect > 0 ? Math.max(220, Math.min(1100, rect)) : null;
}

/**
 * Gráfico de líneas central.
 *
 * `labelEveryMin` es el intervalo MÍNIMO entre etiquetas del eje X, no el
 * intervalo exacto (P2-12): si el ancho no admite tantas etiquetas, el
 * intervalo efectivo crece a `max(labelEveryMin, ceil((n−1)/(capacidad−1)))`
 * y se ven menos etiquetas de las que el número sugiere. `labelEvery` es el
 * alias histórico de `labelEveryMin`; si se pasan ambos, manda
 * `labelEveryMin`. Sin ninguno, el mínimo es 1.
 */
export function LineChart({ series, labels, labelEvery, labelEveryMin, label = "Gráfico de líneas", compact = false, showPoints = false }) {
  const chartRef = useRef(null);
  const [width, setWidth] = useState(null);
  const [axisScale, setAxisScale] = useState(1);
  const [active, setActive] = useState(null);
  const measure = useCallback(node => {
    if (!node) return;
    const next = measureChartNode(node);
    if (next) setWidth(previous => previous === next ? previous : next);
    const tick = node.querySelector(".tick");
    if (tick && typeof getComputedStyle === "function") {
      const font = parseFloat(getComputedStyle(tick).fontSize);
      if (Number.isFinite(font) && font > 0) {
        const scale = Math.max(1, font / 12.8);
        setAxisScale(previous => previous === scale ? previous : scale);
      }
    }
  }, []);
  // La medición ocurre en el callback ref y en useLayoutEffect, antes del
  // primer pintado: el gráfico nunca se ve al ancho provisional (P1-5).
  const setChartRef = useCallback((node) => {
    chartRef.current = node;
    measure(node);
  }, [measure]);
  useLayoutEffect(() => { measure(chartRef.current); }, [measure]);
  useEffect(() => {
    const node = chartRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measure(node));
    observer.observe(node);
    // Text can grow while the chart viewport remains the same. Observe its
    // first tick too, so the margins follow browser text-size changes.
    const tick = node.querySelector(".tick");
    if (tick) observer.observe(tick);
    return () => observer.disconnect();
  }, [measure]);

  const seriesData = (series || []).map((item) => {
    const segments = sparkSegments(item.values);
    return { ...item, segments, points: segments.flat() };
  });
  const allValues = seriesData.flatMap((item) => item.points.map((point) => point.value));
  const hasSeries = allValues.length > 0;
  if (!hasSeries) return null;
  const scale = niceScale(Math.min(...allValues), Math.max(...allValues));
  if (!scale) return null;
  const { min, max, ticks } = scale;
  const widthFinal = width ?? 720;
  const height = (compact ? (widthFinal < 460 ? 205 : 190) : (widthFinal < 460 ? 230 : 280)) + Math.round((axisScale - 1) * 36);
  const tickLabels = ticks.map((tick) => formatAxisValue(tick, scale.decimals));
  const longestTick = Math.max(...tickLabels.map((text) => text.length));
  // Preserve the normal chart and make actual room for enlarged tick labels:
  // clip-free amounts, enough separation and fewer date ticks when needed.
  const standardLeft = Math.min(widthFinal * 0.28, Math.max(40, longestTick * 8.5 + 12));
  const pad = { l: axisScale === 1 ? standardLeft : Math.min(widthFinal * Math.min(.48, .28 + .13 * (axisScale - 1)), Math.max(40, longestTick * 8.5 * axisScale + 12)),
    r: 18, t: 18 + Math.round((axisScale - 1) * 10), b: 36 + Math.round((axisScale - 1) * 16) };
  const count = Math.max(1, ...seriesData.map((item) => (item.values || []).length));
  const plotWidth = widthFinal - pad.l - pad.r;
  const x = (index) => pad.l + (count === 1 ? plotWidth / 2 : (index * plotWidth) / (count - 1));
  const y = (value) => pad.t + ((max - value) * (height - pad.t - pad.b)) / (max - min);
  const longestLabel = Math.max(4, ...(labels || []).map(value => String(value).length));
  const labelCapacity = Math.max(2, Math.floor(plotWidth / (Math.max(54, longestLabel * 6.7 + 12) * axisScale)));
  const labelEveryFloor = labelEveryMin ?? labelEvery ?? 1;
  const interval = Math.max(labelEveryFloor, Math.ceil((count - 1) / (labelCapacity - 1)));
  const visibleTicks = (labels || []).map((_, index) => index).filter(index =>
    index < count && (index === 0 || index === count - 1 || (index % interval === 0 && count - 1 - index >= interval)));
  const visibleSet = new Set(visibleTicks);

  const pointTitle = (item, point) => `${labels?.[point.index] ?? `Punto ${point.index + 1}`}: ${money(point.value)}`;
  const pickNearest = (clientX, clientY) => {
    const node = chartRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = (clientX - rect.left) * (widthFinal / rect.width);
    const py = (clientY - rect.top) * (height / rect.height);
    let best = null;
    seriesData.forEach((item, seriesIndex) => {
      item.points.forEach((point) => {
        const distance = (x(point.index) - px) ** 2 + (y(point.value) - py) ** 2;
        if (!best || distance < best.distance) best = { distance, seriesIndex, point };
      });
    });
    if (best) setActive({ s: best.seriesIndex, index: best.point.index });
  };
  const onKeyDown = (event) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      const delta = event.key === "ArrowDown" ? 1 : -1;
      const nextSeries = active ? (active.s + delta + seriesData.length) % seriesData.length : 0;
      const first = seriesData[nextSeries]?.points[0];
      if (first) setActive({ s: nextSeries, index: first.index });
      return;
    }
    const seriesIndex = active?.s ?? 0;
    const points = seriesData[seriesIndex]?.points || [];
    if (!points.length) return;
    const position = active && active.s === seriesIndex ? points.findIndex((point) => point.index === active.index) : -1;
    let nextPosition;
    if (event.key === "Home") nextPosition = 0;
    else if (event.key === "End") nextPosition = points.length - 1;
    else if (event.key === "ArrowRight") nextPosition = position < 0 ? 0 : Math.min(points.length - 1, position + 1);
    else nextPosition = position < 0 ? points.length - 1 : Math.max(0, position - 1);
    setActive({ s: seriesIndex, index: points[nextPosition].index });
  };

  const activeItem = active ? seriesData[active.s] : null;
  const activePoint = activeItem ? activeItem.points.find((point) => point.index === active.index) : null;
  let inspect = null;
  if (activeItem && activePoint) {
    const text = `${activeItem.name} · ${labels?.[activePoint.index] ?? `Punto ${activePoint.index + 1}`}: ${money(activePoint.value)}`;
    const naturalWidth = text.length * 6.8;
    const boxWidth = Math.min(naturalWidth + 16, widthFinal - pad.r - pad.l);
    const cx = x(activePoint.index);
    const cy = y(activePoint.value);
    const boxX = Math.max(pad.l, Math.min(cx - boxWidth / 2, widthFinal - pad.r - boxWidth));
    const boxY = cy - 44 >= 4 ? cy - 44 : Math.min(cy + 14, height - pad.b - 32);
    inspect = { text, boxWidth, boxX, boxY, cx, cy, color: activeItem.color, squeeze: naturalWidth > boxWidth - 12 ? boxWidth - 12 : null };
  }

  return (
    <svg ref={setChartRef} className="chart" viewBox={`0 0 ${widthFinal} ${height}`} role="img" aria-label={label}
      tabIndex={0} onClick={(event) => pickNearest(event.clientX, event.clientY)}
      onPointerDown={(event) => pickNearest(event.clientX, event.clientY)} onKeyDown={onKeyDown}>
      <title>{label}</title>
      <desc>{chartDescription(series, labels)}</desc>
      {ticks.map((tick, tickIndex) => (
        <g key={tick}>
          <line x1={pad.l} x2={widthFinal - pad.r} y1={y(tick)} y2={y(tick)} className="gridline" />
          <text x={pad.l - 8} y={y(tick) + 4} textAnchor="end" className="tick">
            {tickLabels[tickIndex]}
          </text>
        </g>
      ))}
      {min < 0 && max > 0 && <line x1={pad.l} x2={widthFinal - pad.r} y1={y(0)} y2={y(0)} className="zero-line" />}
      {seriesData.map((item, seriesIndex) => (
        <g key={item.name}>
          {item.segments.map((segment, segmentIndex) => (
            segment.length === 1 ? (
              <circle key={segmentIndex} cx={x(segment[0].index)} cy={y(segment[0].value)} r={item.points.length === 1 ? 4 : 3.5} fill={item.color}>
                <title>{pointTitle(item, segment[0])}</title>
              </circle>
            ) : (
              <polyline
                key={segmentIndex}
                fill="none"
                stroke={item.color}
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
                strokeDasharray={item.dash || undefined}
                points={segment.map((point) => `${x(point.index)},${y(point.value)}`).join(" ")}
              />
            )
          ))}
          {showPoints && item.points.map((point) => (
            <circle key={point.index} cx={x(point.index)} cy={y(point.value)} r="3.5" fill={item.color}>
              <title>{pointTitle(item, point)}</title>
            </circle>
          ))}
          {item.points.map((point) => (
            <circle key={`hit-${point.index}`} className="chart-hit" cx={x(point.index)} cy={y(point.value)} r="12" fill="transparent"
              onPointerEnter={() => setActive({ s: seriesIndex, index: point.index })}>
              <title>{pointTitle(item, point)}</title>
            </circle>
          ))}
        </g>
      ))}
      {(labels || []).map((_, index) => (
        index < count && !visibleSet.has(index) ? (
          <line key={`minor-${index}`} className="chart-minor-tick" x1={x(index)} x2={x(index)} y1={height - pad.b} y2={height - pad.b + 5} />
        ) : null
      ))}
      {labels?.map((axisLabel, index) => (
        visibleTicks.includes(index) ? (
          <text key={`${axisLabel}-${index}`} x={x(index)} y={height - 12}
            textAnchor={count === 1 ? "middle" : index === 0 ? "start" : index === count - 1 ? "end" : "middle"} className="tick">
            {axisLabel}
          </text>
        ) : null
      ))}
      {inspect && (
        <g className="chart-inspect" pointerEvents="none">
          <line x1={inspect.cx} x2={inspect.cx} y1={pad.t} y2={height - pad.b} className="chart-inspect-line" />
          <circle cx={inspect.cx} cy={inspect.cy} r="5" fill={inspect.color} className="chart-inspect-dot" />
          <rect x={inspect.boxX} y={inspect.boxY} width={inspect.boxWidth} height="30" rx="6" className="chart-inspect-box" />
          <text x={inspect.boxX + inspect.boxWidth / 2} y={inspect.boxY + 19} textAnchor="middle" className="chart-inspect-text"
            textLength={inspect.squeeze || undefined} lengthAdjust={inspect.squeeze ? "spacingAndGlyphs" : undefined}>{inspect.text}</text>
        </g>
      )}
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
  const raw = values || [];
  const geometry = sparkGeometry(raw, width, height);
  if (!geometry) return null;
  const { segments, endPoint, zeroY } = geometry;
  return (
    <svg
      className="sparkline"
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      role="img"
      aria-label={label || "Tendencia"}
    >
      <title>{label || "Tendencia"}</title>
      <desc>{sparkDescription(raw)}</desc>
      {zeroY != null && (
        <line className="spark-zero" x1="2" x2={width - 2} y1={zeroY} y2={zeroY} />
      )}
      {segments.map((segment, segmentIndex) => (
        segment.length === 1 ? (
          <circle key={segmentIndex} cx={segment[0].x} cy={segment[0].y} r="1.8" fill={color} />
        ) : (
          <polyline
            key={segmentIndex}
            fill="none"
            stroke={color}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={segment.map((point) => `${point.x},${point.y}`).join(" ")}
          />
        )
      ))}
      <circle className="spark-end" cx={endPoint.x} cy={endPoint.y} r="3" fill={color} />
    </svg>
  );
}

export function formatPayoff(value) {
  if (value == null || value === "") return "—";
  if (typeof value === "number") return String(roundHalfAway(value, 1));
  return value;
}

