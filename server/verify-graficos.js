/**
 * Gráficos centrales (LineChart / Sparkline de src/ui.jsx): fija los arreglos
 * P0/P1 de la auditoría medida de gráficos (25 dic 2026).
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
  sparkSegments,
} from "../src/chartMath.js";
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

if (failures.length) {
  console.error("\nChart checks failed:");
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}
console.log("\nAll chart checks passed.");
