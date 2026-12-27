/**
 * Catálogo de Herramientas: una entrada por herramienta.
 *
 * Para agregar una herramienta nueva basta una entrada aquí: la página
 * Herramientas › Todas, su buscador y las fijadas leen de este registro, y
 * nada del núcleo cambia. La ruta, el nombre y la pista salen de
 * `src/lienzos.js` (la fuente única de la navegación), así que si una
 * pantalla cambia de ruta, la herramienta la sigue sola.
 *
 * `server/verify-herramientas.js` comprueba que cada entrada apunta a un
 * lienzo que existe y que ninguna herramienta de antes se queda fuera.
 */
import { lienzo } from "../lienzos.js";
import { buildSearchIndex, normaliza, searchScreens } from "../simple/buscador.js";

export const GRUPOS = Object.freeze([
  { id: "calcular", label: "Calcular y probar", hint: "Prueba un escenario antes de decidir" },
  { id: "ver", label: "Ver tu dinero", hint: "Todo junto, de un vistazo" },
  { id: "ordenar", label: "Ordenar", hint: "Categorías y lo que quedó suelto" },
  { id: "panel", label: "Tu panel", hint: "Preferencias, avisos y ayuda" },
]);

/**
 * `lienzo`: id en `src/lienzos.js`. `hint`: solo si el lienzo no trae
 * `toolHint` o si aquí hace falta decirlo de otra forma.
 */
const ENTRADAS = [
  { id: "simulador", grupo: "calcular", lienzo: "simulador" },
  { id: "cheque", grupo: "calcular", lienzo: "cheque", hint: "Plan y escenario hasta el próximo cobro" },
  { id: "etapas", grupo: "calcular", lienzo: "etapas" },
  { id: "presupuesto", grupo: "calcular", lienzo: "presupuesto", hint: "Límites de gasto por categoría" },
  { id: "apartar", grupo: "calcular", lienzo: "apartar", hint: "Organiza tus reservas y metas" },
  { id: "panorama", grupo: "ver", lienzo: "panorama" },
  { id: "mapa-financiero", grupo: "ver", lienzo: "mapa-financiero", hint: "Tus cuentas y tu liquidez día por día" },
  { id: "mapa-bancario", grupo: "ver", lienzo: "mapa-bancario", hint: "Cómo se mueve el dinero entre tus bancos" },
  { id: "anual", grupo: "ver", lienzo: "anual", hint: "Tu año, mes por mes" },
  { id: "cuentas", grupo: "ver", lienzo: "cuentas", hint: "Saldos, tarjetas y cuentas bancarias" },
  { id: "balance", grupo: "ver", lienzo: "balance", hint: "Tu patrimonio neto y su composición" },
  { id: "categorias", grupo: "ordenar", lienzo: "categorias", hint: "Crear, renombrar y quitar categorías" },
  { id: "pendientes", grupo: "ordenar", lienzo: "pendientes", hint: "Ponle categoría a lo que quedó sin ella" },
  { id: "reglas", grupo: "ordenar", lienzo: "reglas" },
  { id: "movimientos", grupo: "ordenar", lienzo: "movimientos", hint: "Revisa y edita tus movimientos, conciliación y duplicados" },
  { id: "varios", grupo: "ordenar", lienzo: "varios", hint: "Registra varios gastos juntos, incluso de pocos centavos" },
  { id: "pagos-fijos", grupo: "ordenar", lienzo: "pagos-fijos", hint: "Gestiona tus obligaciones y recibos" },
  { id: "ajustes", grupo: "panel", lienzo: "ajustes" },
  { id: "centro-avisos", grupo: "panel", lienzo: "centro-avisos", hint: "Los avisos que escondiste o pospusiste" },
  { id: "guia", grupo: "panel", lienzo: "guia", hint: "Cómo usar el panel, descargar e importar" },
];

/** Las entradas con su nombre y su ruta ya resueltos. Una entrada sin lienzo se salta. */
export const HERRAMIENTAS = Object.freeze(
  ENTRADAS.flatMap((entrada) => {
    const pantalla = lienzo(entrada.lienzo);
    if (!pantalla) return [];
    return [Object.freeze({
      id: entrada.id,
      grupo: entrada.grupo,
      lienzo: entrada.lienzo,
      label: pantalla.label,
      path: pantalla.simple,
      hint: entrada.hint || pantalla.toolHint || "",
    })];
  }),
);

/** Para las pruebas: las entradas tal como están escritas. */
export const ENTRADAS_CATALOGO = Object.freeze(ENTRADAS.map((entrada) => Object.freeze({ ...entrada })));

/** Las herramientas de un grupo, en el orden del catálogo. */
export function herramientasDe(grupo) {
  return HERRAMIENTAS.filter((herramienta) => herramienta.grupo === grupo);
}

/** Usa el mismo vocabulario y la misma relevancia que el buscador global. */
export const plano = normaliza;
const PANTALLAS = new Map(buildSearchIndex().map((entrada) => [entrada.id, entrada]));

export function buscarHerramientas(texto, lista = HERRAMIENTAS) {
  if (!normaliza(texto)) return lista.slice();
  const porId = new Map(lista.map((herramienta) => [herramienta.id, herramienta]));
  const index = lista.map((herramienta, rank) => {
    const pantalla = PANTALLAS.get(herramienta.lienzo);
    const grupo = GRUPOS.find((item) => item.id === herramienta.grupo);
    const keys = [...(pantalla?.keys || []), normaliza(herramienta.hint), normaliza(grupo?.label)];
    return { id: herramienta.id, label: herramienta.label, where: pantalla?.where || "", hint: herramienta.hint, path: herramienta.path, rank, label_n: normaliza(herramienta.label), keys, haystack: keys.join(" · ") };
  });
  return searchScreens(index, texto, lista.length).map((entrada) => porId.get(entrada.id)).filter(Boolean);
}

/** El buscador de herramientas también encuentra las funciones internas. */
export function buscarPorDentro(texto, entradas) {
  const palabras = normaliza(texto).split(" ").filter(Boolean);
  if (!palabras.length) return entradas.slice();
  return entradas.filter((entrada) => {
    const contenido = normaliza([entrada.label, entrada.hace, entrada.dondeLabel, entrada.id].join(" "));
    return palabras.every((palabra) => contenido.includes(palabra));
  });
}
