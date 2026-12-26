/**
 * Gráficos centrales (LineChart / Sparkline de src/ui.jsx): fija los arreglos
 * P0/P1 de la auditoría medida de gráficos (25 dic 2026) y la ronda P2
 * (26 dic 2026): referencias y semántica de la Sparkline, contraste de
 * `savings`/rejilla/cero y la semántica honesta de `labelEveryMin`.
 * P2-11 (margen izquierdo) quedó resuelto por el arreglo P0 y aquí solo se
 * declara/fija, no se re-toca.
 *
 * Capa A (esta suite): matemática pura de src/chartMath.js + presencia en el
 * componente de la inspección táctil, el <desc> y la medición pre-pintado.
 * Capa B: server/verify-graficos-browser.mjs (navegador real, harness y
 * pantallas reales con datos sintéticos).
 */
import { readFileSync } from "node:fs";
import {
  chartDescription,
  describeSeries,
  formatAxisValue,
  niceScale,
  sparkDescription,
  sparkGeometry,
  sparkSegments,
} from "../src/chartMath.js";
import {
  COLOR_PALETTES,
  DEFAULT_TOKENS,
  PATRIMONIAL_PALETTE,
  contrastRatio,
} from "../src/colorPalettes.js";
import { makeCheck } from "./verify-check.js";

const failures = [];
const check = makeCheck(failures);
const checkTrue = (name, value) => check(name, Boolean(value), true);
const checkDeep = (name, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  else console.log(`ok  ${name}`);
};

// --- P1-3 · Ticks con pasos limpios, no tercios del rango ---
checkDeep("nice 0–4000", niceScale(0, 4000).ticks, [0, 1000, 2000, 3000, 4000]);
checkDeep("nice negativos", niceScale(-1500, 1200).ticks, [-2000, -1000, 0, 1000, 2000]);
check("nice incluye el cero", niceScale(300, 900).ticks.includes(0), true);
for (const [lo, hi] of [[0, 4000], [-1500, 1200], [0.2, 0.5], [500, 500], [0, 0], [-3, 7], [0, 97]]) {
  const scale = niceScale(lo, hi);
  checkTrue(`nice ${lo}–${hi}: 4–6 ticks`, scale.ticks.length >= 4 && scale.ticks.length <= 6);
  const steps = scale.ticks.slice(1).map((tick, i) => Number((tick - scale.ticks[i]).toFixed(6)));
  checkTrue(`nice ${lo}–${hi}: paso uniforme`, steps.every((step) => Math.abs(step - steps[0]) < 1e-9));
  if (lo === hi && lo !== 0) checkTrue(`nice ${lo}–${hi}: constante dentro de la escala`, scale.min < lo && scale.max > hi);
  else checkTrue(`nice ${lo}–${hi}: cubre el rango con el cero`, scale.min <= Math.min(0, lo) && scale.max >= Math.max(0, hi));
}

// --- P1-7 · Rangos pequeños con decimales; constante centrada; ceros honestos ---
const small = niceScale(0.2, 0.5);
checkTrue("rango <1: decimales activos", small.decimals >= 1);
checkTrue("rango <1: paso menor que 1", small.step < 1);
checkTrue("rango <1: más de 2 ticks", small.ticks.length > 2);
const constant = niceScale(500, 500);
checkTrue("constante 500: no anclada a 0", constant.min > 0);
checkTrue("constante 500: centrada", constant.min < 500 && constant.max > 500);
checkTrue("constante 500: 500 es un tick", constant.ticks.includes(500));
const zeros = niceScale(0, 0);
checkDeep("todo ceros: eje centrado en 0", [zeros.min, zeros.max], [-1, 1]);
checkTrue("todo ceros: el 0 es un tick", zeros.ticks.includes(0));

// --- P0-1 · Formato compacto de eje: longitud acotada siempre ---
check("eje 4000", formatAxisValue(4000), "$4,000");
check("eje 100000", formatAxisValue(100000), "$100 mil");
check("eje 372000", formatAxisValue(372000), "$372 mil");
check("eje 2500000", formatAxisValue(2500000), "$2.5 M");
check("eje negativo grande", formatAxisValue(-1500000), "-$1.5 M");
check("eje chico sin compactar", formatAxisValue(-1500), "-$1,500");
checkTrue("eje extremo del Simulador sintético: ≤9 caracteres", formatAxisValue(6162396561131249000).length <= 9);
checkTrue("eje extremo negativo: ≤10 caracteres", formatAxisValue(-6162396561131249000).length <= 10);
check("eje con decimales", formatAxisValue(0.5, 1), "$0.5");

// --- P1-4 · Sparkline: el hueco se conserva, no se comprime el tiempo ---
const gapSegments = sparkSegments([100, 200, NaN, 400, 300, 500]);
check("sparkline con NaN: dos segmentos", gapSegments.length, 2);
checkDeep("sparkline con NaN: índices originales", gapSegments.map((s) => s.map((p) => p.index)), [[0, 1], [3, 4, 5]]);
check("sparkline sin hueco: un segmento", sparkSegments([100, 200, 400]).length, 1);
checkDeep("sparkline NaN al inicio", sparkSegments([NaN, 10, 20]).map((s) => s.map((p) => p.index)), [[1, 2]]);
checkDeep("sparkline NaN al final", sparkSegments([10, 20, NaN]).map((s) => s.map((p) => p.index)), [[0, 1]]);
checkDeep("sparkline punto aislado entre huecos", sparkSegments([NaN, 10, NaN]).map((s) => s.map((p) => p.index)), [[1]]);
checkDeep("sparkline todo huecos", sparkSegments([NaN, null, "x"]), []);

// --- P1-8 · <desc> con primero/último/mínimo/máximo por serie ---
const desc = describeSeries("Flujo", [900, -350, 1200], ["Jul", "Ago", "Sep"]);
checkTrue("desc nombra la serie", desc.startsWith("Flujo:"));
checkTrue("desc trae primero con período", desc.includes("primero Jul: $900"));
checkTrue("desc trae último", desc.includes("último Sep: $1,200"));
checkTrue("desc trae mínimo", desc.includes("mínimo Ago: -$350"));
checkTrue("desc trae máximo", desc.includes("máximo Sep: $1,200"));
checkTrue("desc de gráfico combina series", chartDescription([{ name: "A", values: [1, 2] }, { name: "B", values: [3, 4] }], ["Ene", "Feb"]).includes("B:"));
checkTrue("desc sparkline avisa el hueco", sparkDescription([100, NaN, 300]).includes("Sin dato en 1 posición"));
checkTrue("desc sparkline sin hueco no inventa aviso", !sparkDescription([100, 300]).includes("Sin dato"));

// --- Componente: inspección táctil, medición pre-pintado y títulos (P0-2/P1-5) ---
const ui = readFileSync(new URL("../src/ui.jsx", import.meta.url), "utf8");
checkTrue("LineChart mide en useLayoutEffect (pre-pintado)", ui.includes("useLayoutEffect"));
checkTrue("LineChart mide en el callback ref", ui.includes("setChartRef") && ui.includes("useCallback"));
checkTrue("LineChart no nace a 720 en un useEffect", !ui.includes("useState(720)"));
checkTrue("LineChart trae <desc> accesible", ui.includes("<desc>{chartDescription(series, labels)}</desc>"));
checkTrue("Sparkline trae <desc> accesible", ui.includes("<desc>{sparkDescription(raw)}</desc>"));
checkTrue("inspección: capa chart-inspect presente", ui.includes("chart-inspect"));
checkTrue("inspección: área de acierto de 24px (r=12)", ui.includes('r="12"'));
checkTrue("inspección: navegación con teclado", ui.includes("ArrowRight") && ui.includes("tabIndex={0}"));
checkTrue("marcas menores del eje X (P1-6)", ui.includes("chart-minor-tick"));
checkTrue("margen izquierdo topado al 28% (P0-1)", ui.includes("widthFinal * 0.28"));
checkTrue("la rama de 1 punto lleva <title>", /segment.length === 1[\s\S]{0,400}<title>\{pointTitle/.test(ui));
const css = readFileSync(new URL("../src/designSystem.css", import.meta.url), "utf8");
checkTrue("CSS de inspección y marcas menores", css.includes(".chart-inspect-box") && css.includes(".chart-minor-tick") && css.includes(".chart-hit"));

// --- P2-9 · Sparkline: punto final, línea de cero al cruzar y color por KPI ---
const cross = sparkGeometry([-100, 50, -20, 80]);
checkTrue("spark que cruza: zeroY dentro del lienzo", cross.zeroY > 2 && cross.zeroY < 34);
check("spark que cruza: zeroY en la escala (y(0)=16.2222)", Number(cross.zeroY.toFixed(4)), 16.2222);
checkDeep("spark punto final: es el último dato", [cross.endPoint.index, cross.endPoint.value], [3, 80]);
checkDeep("spark punto final: coordenadas del último punto", [cross.endPoint.x, cross.endPoint.y], [118, 2]);
check("spark sin cruce: sin línea de cero", sparkGeometry([100, 200, 300]).zeroY, null);
check("spark todo ceros: no inventa línea de cero", sparkGeometry([0, 0, 0]).zeroY, null);
check("spark con 1 dato: no se dibuja", sparkGeometry([5]), null);
check("spark hueco al final: el punto final es el último dato real", sparkGeometry([100, 200, NaN]).endPoint.index, 1);
checkDeep("spark con hueco: coordenadas idénticas a la proyección P1-4",
  sparkGeometry([100, 200, NaN, 400, 300, 500]).segments.map((s) => s.map((p) => `${p.x},${p.y}`).join(" ")),
  ["2,34 25.2,26", "71.6,10 94.8,18 118,2"]);
checkTrue("Sparkline dibuja el punto final visible (r=3)", ui.includes('className="spark-end"') && ui.includes('r="3"'));
checkTrue("Sparkline dibuja la línea de cero solo al cruzar", ui.includes('className="spark-zero"') && ui.includes("zeroY != null"));
const balanceSrc = readFileSync(new URL("../src/pages/Balance.jsx", import.meta.url), "utf8");
checkTrue("Balance: la deuda usa el token negativo", balanceSrc.includes("values={debtSpark} color={themeColors.negative}"));
checkTrue("Balance: el flujo conserva el primario", balanceSrc.includes("values={flowSpark} color={themeColors.primary}"));

// --- P2-10 · savings ≥4.5:1 en las 14 paletas; rejilla ~1.6:1 y cero ≥3.5:1 ---
for (const palette of [...COLOR_PALETTES, PATRIMONIAL_PALETTE]) {
  const ratio = contrastRatio(palette.tokens.savings, palette.tokens.surface);
  checkTrue(`savings ${palette.id}: ${ratio.toFixed(2)}:1 ≥ 4.5:1 contra su superficie`, ratio >= 4.5);
}
function mixHex(aHex, bHex, t) {
  const parse = (h) => [0, 2, 4].map((i) => Number.parseInt(h.slice(1).substr(i, 2), 16));
  const a = parse(aHex);
  const b = parse(bHex);
  return `#${a.map((v, i) => Math.round(v * (1 - t) + b[i] * t).toString(16).padStart(2, "0")).join("")}`;
}
const gridMatch = css.match(/--chart-gridline:\s*color-mix\(in srgb, var\(--border\) ([\d.]+)%, var\(--text-secondary\)\)/);
checkTrue("token de rejilla de gráficos definido (acotado a .chart/.sparkline)", Boolean(gridMatch));
if (gridMatch) {
  const gridHex = mixHex(DEFAULT_TOKENS.border, DEFAULT_TOKENS.textSecondary, 1 - Number(gridMatch[1]) / 100);
  const gridRatio = contrastRatio(gridHex, DEFAULT_TOKENS.surface);
  checkTrue(`rejilla por defecto: ${gridRatio.toFixed(2)}:1 en la banda 1.5–1.8:1`, gridRatio >= 1.5 && gridRatio <= 1.8);
}
const zeroMatch = css.match(/--chart-zero:\s*color-mix\(in srgb, var\(--text-secondary\) ([\d.]+)%, var\(--surface\)\)/);
checkTrue("token de cero de gráficos definido (acotado a .chart/.sparkline)", Boolean(zeroMatch));
if (zeroMatch) {
  const zeroHex = mixHex(DEFAULT_TOKENS.textSecondary, DEFAULT_TOKENS.surface, 1 - Number(zeroMatch[1]) / 100);
  const zeroRatio = contrastRatio(zeroHex, DEFAULT_TOKENS.surface);
  checkTrue(`línea de cero por defecto: ${zeroRatio.toFixed(2)}:1 ≥ 3.5:1`, zeroRatio >= 3.5);
}
checkTrue("la rejilla usa el token de gráficos", css.includes(".chart .gridline { stroke: var(--chart-gridline); }"));
checkTrue("la línea de cero usa el token de gráficos", css.includes(".chart .zero-line { stroke: var(--chart-zero);"));
checkTrue("las marcas menores usan el token de gráficos", css.includes(".chart .chart-minor-tick { stroke: var(--chart-gridline);"));
checkTrue("la Sparkline pinta su cero con el token de gráficos", css.includes(".sparkline .spark-zero { stroke: var(--chart-zero);"));
checkTrue("el divisor global --ds-divider no se tocó", css.includes("--ds-divider: color-mix(in srgb, var(--border) 80%, var(--surface));"));

// --- P2-12 · labelEveryMin: nombre honesto, alias compatible, precedencia ---
checkTrue("LineChart acepta labelEveryMin", ui.includes("labelEveryMin"));
checkTrue("labelEveryMin manda sobre el alias labelEvery", ui.includes("labelEveryMin ?? labelEvery ?? 1"));
checkTrue("la semántica de mínimo está documentada en el componente", ui.includes("intervalo MÍNIMO entre etiquetas"));
checkTrue("los llamadores siguen con labelEvery (compatibilidad)", balanceSrc.includes("labelEvery={"));

// --- P2-11 · Ya resuelto por P0: se fija, no se re-toca ---
checkTrue("P2-11 fijo: margen izquierdo mínimo 40px y tope 28%", ui.includes("Math.max(40, longestTick * 8.5 + 12)") && ui.includes("widthFinal * 0.28"));

if (failures.length) {
  console.error("\nChart checks failed:");
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}
console.log("\nAll chart checks passed.");
