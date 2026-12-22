/**
 * Ensayo de restauración (paso del nivel 4 de madurez).
 *
 * Toma un respaldo JSON (el que baja Ajustes › «Descargar respaldo JSON») y lo
 * restaura de mentira, en memoria, por el mismo camino que la app de Pages
 * (clientApi.importModel con «Reemplazar todo»). Luego compara:
 *
 *  1. cuántas filas hay de cada cosa antes y después;
 *  2. los totales de movimientos por sección, en centavos;
 *  3. las cifras que calcula el panel (KPIs, balance, presupuesto);
 *  4. que exportar lo restaurado y volver a importarlo da lo mismo;
 *  5. que el respaldo de deshacer devuelve el hogar que había antes.
 *
 * No usa la red, no toca Supabase ni el navegador, y no escribe el archivo.
 * Sirve para ensayar con los datos reales en tu propia computadora:
 *
 *   node server/ensayo-restauracion.js ~/Downloads/panel-financiero-AAAA-MM-DD.json
 *
 * Sin archivo, ensaya con el hogar inventado de server/seed-data.json.
 * Sale con código 1 si algo no cuadra, y dice qué. No imprime montos ni
 * nombres: solo conteos y si cada cifra coincide.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

/** Nombres viejos que Importar todavía acepta para una lista. */
const ALIAS = { budgetLines: "budget", txns: "transactions" };
const LISTAS = ["cycleHistory", "categories", "debts", "budgetLines", "months", "accounts", "propEvals", "investmentAccounts", "investments", "investmentGoals", "savings", "txns", "manualPayments", "plans", "journal"];
const CIFRAS = ["kpis", "balance", "equity", "budgetTotal", "budgetSpent", "budgetIncome", "annual"];

function memoria() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
  };
}

const centavos = (n) => Math.round(Number(n || 0) * 100);

/** Filas que trae el archivo para una lista (con su nombre viejo, si lo usa). */
function filasDelArchivo(raw, lista) {
  const rows = raw?.[lista] ?? (ALIAS[lista] ? raw?.[ALIAS[lista]] : undefined);
  return Array.isArray(rows) ? rows.length : 0;
}

/**
 * El mensaje de Importar puede citar nombres y montos del archivo
 * («Deuda «X»: monto no válido («123»)»). El informe promete no enseñarlos,
 * así que se quitan lo citado y las cifras y queda solo el tipo de problema.
 */
export function motivoSinDatos(message) {
  return String(message || "")
    .replace(/«[^»]*»/g, "«…»")
    .replace(/"[^"]*"/g, "\"…\"")
    .replace(/\d+([.,]\d+)?/g, "#")
    .slice(0, 160) || "sin detalle";
}

function totalesPorSeccion(model) {
  const out = {};
  for (const t of model.txns || []) out[t.section || "(sin sección)"] = (out[t.section || "(sin sección)"] || 0) + centavos(t.amount);
  return out;
}

/** Ensaya la restauración de `raw` y devuelve el informe; no lanza por diferencias. */
export async function ensayarRestauracion(raw, { hoy = new Date() } = {}) {
  globalThis.localStorage = memoria();
  const { clientApi, seedToModel } = await import("../src/clientStore.js");
  const { normalizeImportModel } = await import("./importModel.js");
  const { compute } = await import("./finance.js");
  const { initialData } = await import("./initial.js");

  const filas = [];
  const fallas = [];
  const revisar = (nombre, ok, detalle = "") => { filas.push({ nombre, ok }); if (!ok) fallas.push(detalle ? `${nombre}: ${detalle}` : nombre); };

  let esperado;
  try {
    esperado = normalizeImportModel(raw);
  } catch (error) {
    return { ok: false, filas, fallas: [`el respaldo no pasa la validación de Importar: ${motivoSinDatos(error.message)}. Impórtalo en una copia de la app para ver el detalle`], conteos: {} };
  }

  // Antes: un hogar distinto, con una marca, para ver que de verdad se reemplaza.
  const previo = seedToModel(initialData());
  previo.household = { ...previo.household, name: "Hogar previo del ensayo" };
  await clientApi.importModel(previo, { replace: true });
  const antesDeRestaurar = clientApi.exportModel();

  await clientApi.importModel(raw, { replace: true });
  const restaurado = clientApi.exportModel();

  // Red de seguridad: importar deja un respaldo que devuelve lo de antes.
  await clientApi.restoreBackup();
  revisar("deshacer la restauración devuelve el hogar anterior", isDeepStrictEqual(clientApi.exportModel(), antesDeRestaurar));
  await clientApi.importModel(raw, { replace: true });
  revisar("restaurar dos veces da lo mismo", isDeepStrictEqual(clientApi.exportModel(), restaurado));

  // Nada del respaldo se queda fuera (una sección que Importar no conozca).
  const alias = new Set(Object.values(ALIAS));
  const perdidas = Object.keys(raw || {}).filter((k) => {
    if (k === "formatVersion" || alias.has(k) || k in restaurado) return false;
    const v = raw[k];
    return !(Array.isArray(v) && v.length === 0) && v != null;
  });
  revisar("nada del respaldo se pierde", perdidas.length === 0, `Importar no conserva: ${perdidas.join(", ")}`);

  // Se compara contra el ARCHIVO, no contra lo normalizado: si Importar
  // descarta filas (por ejemplo un gasto planeado sin nombre), el ensayo lo dice.
  const conteos = {};
  for (const lista of LISTAS) {
    const respaldo = filasDelArchivo(raw, lista);
    const restauradas = (restaurado[lista] || []).length;
    conteos[lista] = { respaldo, restaurado: restauradas };
    revisar(`filas de ${lista}`, respaldo === restauradas, `el archivo trae ${respaldo} y se restauran ${restauradas}`);
  }
  revisar("nombre del hogar", restaurado.household?.name === esperado.household?.name);
  revisar("totales de movimientos por sección", isDeepStrictEqual(totalesPorSeccion(esperado), totalesPorSeccion(restaurado)));

  const calcEsperado = compute(esperado, hoy);
  const calcRestaurado = compute(restaurado, hoy);
  for (const cifra of CIFRAS) {
    revisar(`cifra ${cifra}`, isDeepStrictEqual(calcEsperado[cifra], calcRestaurado[cifra]));
  }

  // Ida y vuelta: exportar lo restaurado e importarlo otra vez da lo mismo.
  await clientApi.importModel({ formatVersion: 1, ...restaurado }, { replace: true });
  revisar("exportar e importar de nuevo da lo mismo", isDeepStrictEqual(clientApi.exportModel(), restaurado));

  return { ok: fallas.length === 0, filas, fallas, conteos };
}

export function informe(r, origen) {
  const lineas = [`Ensayo de restauración: ${origen}`, ""];
  const conAlgo = Object.entries(r.conteos).filter(([, c]) => c.respaldo || c.restaurado);
  if (conAlgo.length) {
    lineas.push("Filas (respaldo → restaurado):");
    for (const [lista, c] of conAlgo) lineas.push(`  ${lista}: ${c.respaldo} → ${c.restaurado}`);
    lineas.push("");
  }
  for (const f of r.filas) lineas.push(`${f.ok ? "ok " : "MAL"} ${f.nombre}`);
  lineas.push("", r.ok ? "PASS la restauración devuelve el mismo hogar" : `FALLA:\n- ${r.fallas.join("\n- ")}`);
  return lineas.join("\n");
}

async function main() {
  const archivo = process.argv[2];
  let raw;
  let origen;
  if (archivo) {
    origen = path.basename(archivo);
    raw = JSON.parse(fs.readFileSync(archivo, "utf8"));
  } else {
    origen = "hogar inventado (server/seed-data.json)";
    const { seedToModel } = await import("../src/clientStore.js");
    const seed = JSON.parse(fs.readFileSync(new URL("./seed-data.json", import.meta.url), "utf8"));
    raw = { formatVersion: 1, ...seedToModel(seed) };
  }
  const r = await ensayarRestauracion(raw);
  console.log(informe(r, origen));
  process.exitCode = r.ok ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) await main();
