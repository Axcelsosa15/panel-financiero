import { useEffect, useState } from "react";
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

export function LineChart({ series, labels, labelEvery = 1, label = "Gráfico de líneas" }) {
  if (!series?.length || !series[0].values.length) return null;
  const width = 720;
  const height = 280;
  const pad = { l: 72, r: 18, t: 18, b: 42 };
  const all = series.flatMap((item) => item.values.map(Number));
  let min = Math.min(0, ...all);
  let max = Math.max(...all);
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  if (max - min < 1) max = min + 1;
  const count = series[0].values.length;
  const x = (index) => pad.l + (count === 1 ? 0 : (index * (width - pad.l - pad.r)) / (count - 1));
  const y = (value) => pad.t + ((max - value) * (height - pad.t - pad.b)) / (max - min);
  const span = max - min;
  const ticks = span <= 1 ? [min, max] : [0, 1, 2, 3].map((step) => min + (span * step) / 3);
  return (
    <svg className="chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      <title>{label}</title>
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={pad.l} x2={width - pad.r} y1={y(tick)} y2={y(tick)} className="gridline" />
          <text x={pad.l - 8} y={y(tick) + 4} textAnchor="end" className="tick">
            {moneyWhole(tick).replace("$", "$")}
          </text>
        </g>
      ))}
      {series.map((item) => {
        const points = item.values.map((value, index) => `${x(index)},${y(Number(value))}`).join(" ");
        return (
          <polyline
            key={item.name}
            fill="none"
            stroke={item.color}
            strokeWidth="2.5"
            strokeDasharray={item.dash || undefined}
            points={points}
          />
        );
      })}
      {labels?.map((axisLabel, index) => (
        index % labelEvery === 0 ? (
          <text key={`${axisLabel}-${index}`} x={x(index)} y={height - 12} textAnchor="middle" className="tick">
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
          <i aria-hidden="true" style={{ background: item.color }} />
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
