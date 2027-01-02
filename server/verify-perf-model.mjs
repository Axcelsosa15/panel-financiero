import {waitForPageState} from "./browserWait.mjs";
import assert from "node:assert/strict";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

/** Modelo pesado compartido por las suites de rendimiento: mes plan con N filas. */
export function heavyModel(rows) {
  const model = seedToModel(initialData());
  const month = model.months.find((entry) => entry.kind === "plan") || model.months[0];
  let nextId = 1 + model.txns.reduce((top, txn) => Math.max(top, txn.id), 0);
  for (let i = 0; i < rows; i += 1) {
    model.txns.push({
      id: nextId++,
      monthId: month.id,
      week: (i % 4) + 1,
      section: i % 3 === 0 ? "fijo" : "variable",
      name: `Carga ${i}`,
      date: `${month.year}-${String(month.month).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`,
      amount: 10 + (i % 90),
      notes: null,
      paid: null,
      method: null,
      sortOrder: i,
      accountId: null,
      transferGroupId: null,
      transferLeg: null,
    });
  }
  return model;
}

/* Ayudantes de medición compartidos por las dos suites de rendimiento.
   openHoy y withPage NO van aquí: cada suite abre la página a su manera
   (la patrimonial fija el diseño y puede frenar la CPU). */

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

export function paintMs(metrics) {
  return ((metrics.RecalcStyleDuration || 0) + (metrics.LayoutDuration || 0)) * 1000;
}

/** Falla con instrucciones si la preview de Pages no está levantada en `base`. */
export async function assertPreview(base) {
  try {
    const response = await fetch(base);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  } catch (error) {
    throw new Error(
      `No hay preview en ${base} (${error.message}). `
      + "Arranca antes: VITE_BASE=/panel-financiero/ npx vite preview --host 127.0.0.1 --port 4173",
    );
  }
}

export async function metricsOf(cdp) {
  const payload = await cdp.send("Performance.getMetrics");
  return Object.fromEntries(payload.metrics.map((entry) => [entry.name, entry.value]));
}

/**
 * Recorre 8 000 px y vuelve. Es el recorrido con el que se midió el arreglo:
 * con content-visibility, las filas que no entran en esas pantallas siguen
 * sin construir. Recorrer el documento entero sí las realiza, y entonces el
 * recuento se acerca al de pintar las 360 filas.
 */
export async function scrollDocument(page) {
  return page.evaluate(async () => {
    const root = document.documentElement;
    const step = Math.max(window.innerHeight, 400);
    const limit = Math.min(8000, root.scrollHeight);
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    const start = performance.now();
    for (let top = 0; top <= limit; top += step) {
      window.scrollTo(0, top);
      void root.offsetHeight;
      await frame();
    }
    window.scrollTo(0, 0);
    void root.offsetHeight;
    await frame();
    return performance.now() - start;
  });
}

/**
 * Edita el monto de la primera fila y espera a que el guardado se vea:
 * el modelo en localStorage y el campo, después del render.
 */
export async function measureSave(page, { storageKey, saveMs }) {
  const row = page.locator(".txn").first();
  const domId = await row.getAttribute("id");
  assert.ok(domId?.startsWith("mov-"), `no encontré la fila para editar (${domId})`);
  const txnId = Number(domId.slice(4));
  const field = page.locator(`#${domId} input[aria-label="Monto"]`);
  const before = Number(String(await field.inputValue()).replace(",", "."));
  assert.ok(Number.isFinite(before), "el monto de la fila no es un número");
  const next = before + 7;
  await field.click();
  await field.fill(String(next));
  const started = Date.now();
  await field.press("Enter");
  await waitForPageState(page, ({ storageKey, id, amount }) => {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return false;
    const txn = JSON.parse(raw).txns.find((entry) => entry.id === id);
    if (!txn || Number(txn.amount) !== amount) return false;
    const input = document.querySelector(`#mov-${id} input[aria-label="Monto"]`);
    return Boolean(input) && Number(String(input.value).replace(",", ".")) === amount;
  }, { storageKey, id: txnId, amount: next }, saveMs + 1500);
  return Date.now() - started;
}
