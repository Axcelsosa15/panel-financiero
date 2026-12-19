import { useEffect, useRef, useState } from "react";
import { inputNumber, moneyWhole, roundHalfAway } from "./format";
import { themeColors } from "./themeColors";

export function Edit({ value, onSave, placeholder = "", kind = "text", list, label }) {
  const display = kind === "number" ? inputNumber(value) : (value ?? "");
  const [text, setText] = useState(display);
  useEffect(() => {
    setText(kind === "number" ? inputNumber(value) : (value ?? ""));
  }, [value, kind]);

  async function commit() {
    const next = text;
    if (next === display) return;
    try {
      await onSave(kind === "number" ? (next.trim() === "" ? null : next.trim()) : next);
    } catch {
      setText(display);
    }
  }

  return (
    <input
      className="edit"
      list={list}
      inputMode={kind === "number" ? "decimal" : "text"}
      placeholder={placeholder}
      aria-label={label || placeholder || "Editable"}
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => { commit(); }}
      onKeyDown={(event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        event.currentTarget.blur();
      }}
    />
  );
}

/**
 * Fecha que se guarda al salir del campo (o con Enter), no en cada tecla.
 * Al teclear el año en la computadora el navegador da fechas válidas a medio
 * escribir (0002, 0020, 0202…) y cada una se guardaba. Si el guardado falla
 * (fecha fuera del mes), el campo vuelve a la fecha que había.
 */
export function DateEdit({ value, onSave, label = "Fecha", className = "edit", min, max, required = true }) {
  const shown = value || "";
  const [text, setText] = useState(shown);
  useEffect(() => { setText(value || ""); }, [value]);

  async function commit() {
    if (text === shown) return;
    if (!text && required) { setText(shown); return; }
    try {
      await onSave(text || null);
    } catch {
      setText(shown);
    }
  }

  return (
    <input
      className={className}
      type="date"
      aria-label={label}
      min={min}
      max={max}
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => { commit(); }}
      onKeyDown={(event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        event.currentTarget.blur();
      }}
    />
  );
}

export function LineChart({ series, labels, labelEvery = 1, label = "Gráfico de líneas" }) {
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
  const height = width < 460 ? 230 : 280;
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
          <polyline
            key={item.name}
            fill="none"
            stroke={item.color}
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeDasharray={item.dash || undefined}
            points={points}
          />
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

