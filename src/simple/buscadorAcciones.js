/**
 * Acciones en el buscador (lista 1, punto 21): «anotar 12 comida» o
 * «pagar Discover» abren el + ya lleno, en vez de solo llevar a una pantalla.
 *
 * Funciones puras: leen el texto y el estado y devuelven lo que el + debe
 * traer escrito. No guardan nada: el gasto se guarda cuando tocas Guardar.
 * Para agregar un verbo, suma una entrada en ACCIONES.
 */
import { expenseCategories, money } from "./simpleModel.js";
import { leerMonto as parseMonto } from "../../server/fieldParsers.js";

function plano(texto) {
  return String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** A deliberate download query, never a request to restore/import/delete. */
export function buscaDescargaRespaldo(query) {
  return /^(?:backup|respaldo(?: json)?|copia de (?:mis|tus) datos|descargar(?: (?:el|un|mi))? (?:respaldo|copia)(?: json)?|exportar (?:respaldo|json))$/.test(plano(query));
}

const MONTO = String.raw`\$?(\d{1,7}(?:[.,]\d{1,2})?)`;

function leerMonto(texto) {
  if (!texto || texto.length > 80) return null; // Reject; never truncate a money value.
  const { value, error } = parseMonto(texto);
  return !error && value > 0 ? value : null;
}

/** La opción cuyo nombre es el texto, o la única que empieza con él. */
function elegir(texto, opciones) {
  const buscado = plano(texto);
  if (!buscado) return null;
  const exactas = opciones.filter((opcion) => plano(opcion.name) === buscado);
  if (exactas.length) return exactas.length === 1 ? exactas[0] : null;
  const empiezan = opciones.filter((opcion) => plano(opcion.name).startsWith(buscado));
  if (empiezan.length === 1) return empiezan[0];
  const contienen = opciones.filter((opcion) => plano(opcion.name).includes(buscado));
  return contienen.length === 1 ? contienen[0] : null;
}

const ACCIONES = [
  {
    // «anotar 12 comida», «gasté 12.50 en gasolina», «gasto 8 café de la mañana»
    patron: new RegExp(`^(?:anotar|anota|gast[eé]|gasto)\\s+${MONTO}(?:\\s+(?:en\\s+)?(.+))?$`, "i"),
    leer(match, state) {
      const amount = leerMonto(match[1]);
      if (!amount) return null;
      const resto = (match[2] || "").trim();
      const category = elegir(resto, expenseCategories(state));
      const notes = category ? "" : resto;
      return {
        label: `Anotar ${money(amount, { cents: !Number.isInteger(amount) })}${category ? ` en ${category.name}` : ""}`,
        detail: category ? "Abre el + lleno; tú tocas Guardar" : notes ? `Con la nota «${notes}»; tú tocas Guardar` : "Abre el + con el monto; tú tocas Guardar",
        prefill: { direction: "variable", amount: String(amount), category: category || null, notes },
      };
    },
  },
  {
    // «pagar Discover», «pagué discover 40», «abonar capital one 25»
    patron: new RegExp(`^(?:pagar|paga|pagu[eé]|abonar|abona)\\s+(.+?)(?:\\s+${MONTO})?$`, "i"),
    leer(match, state) {
      const deudas = (state?.debts?.rows || []).map((row) => ({ name: row.name, group: "deuda" })).filter((row) => row.name);
      const category = elegir(match[1], deudas);
      if (!category) return null;
      const amount = leerMonto(match[2]);
      return {
        label: `Pagar ${category.name}${amount ? ` · ${money(amount, { cents: !Number.isInteger(amount) })}` : ""}`,
        detail: amount ? "Abre el + como pago de deuda; tú tocas Guardar" : "Abre el + como pago de deuda; pones el monto y Guardar",
        prefill: { direction: "deuda", amount: amount ? String(amount) : "", category, notes: "" },
      };
    },
  },
];

/** La acción que pide el texto del buscador, o null si no pide ninguna. */
export function accionDeBusqueda(query, state) {
  // Se busca sobre el texto tal cual (sin pasar a minúsculas) para que la
  // nota conserve lo que escribiste; los nombres se comparan sin acentos.
  const texto = String(query || "").replace(/\s+/g, " ").trim();
  if (!texto || !state) return null;
  for (const accion of ACCIONES) {
    const match = texto.match(accion.patron);
    if (!match) continue;
    const hecha = accion.leer(match, state);
    if (hecha) return hecha;
  }
  return null;
}

/**
 * Enlace para un atajo del iPhone (lista 1, punto 22):
 * «#/anotar?monto=12&categoria=Comida&nota=Súper» abre el + con eso escrito.
 * Todo es opcional. Devuelve null si la ruta no es /anotar. Nunca guarda:
 * lo que llega por el enlace solo llena el formulario.
 */
export function prefillDeEnlace(route, state) {
  const texto = String(route || "");
  const corte = texto.indexOf("?");
  const path = (corte === -1 ? texto : texto.slice(0, corte)).replace(/\/+$/, "");
  if (path !== "/anotar") return null;
  const params = new URLSearchParams(corte === -1 ? "" : texto.slice(corte + 1));
  const amount = leerMonto((params.get("monto") || "").trim().replace(/^\$/, ""));
  const nombre = (params.get("categoria") || "").slice(0, 80);
  const category = nombre ? elegir(nombre, expenseCategories(state)) : null;
  // Sin categoría que encaje, lo escrito queda como nota para no perderlo.
  const nota = (params.get("nota") || "").slice(0, 200).trim();
  const notes = nota || (nombre && !category ? nombre.trim() : "");
  return { direction: "variable", amount: amount ? String(amount) : "", category, notes };
}
