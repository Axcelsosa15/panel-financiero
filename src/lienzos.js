/**
 * Registro de lienzos — pasos 1 y 2 de la Opción A del ADR-001.
 *
 * «Lienzo» = cada pantalla del panel, sea pestaña del diseño nuevo o página del
 * panel clásico.
 *
 * ESTE ARCHIVO MANDA. Añadir, mover o renombrar una pantalla del menú o de las
 * pestañas se hace AQUÍ, no en las tablas: `navGroups.js` deriva de aquí
 * `NAV_GROUPS`, y `simple/routes.js` deriva `FLOWS`, `FULL_VIEWS`, `TOOL_HINTS`
 * y `EN_MAS`. `simple/links.js` come de rebote, porque deriva de
 * `FLOWS`/`FULL_VIEWS`.
 *
 * Y cuando cambies la navegación a propósito, actualiza también
 * `server/golden-nav.js` a mano: `verify-lienzos.js` compara lo derivado contra
 * esa instantánea y rompe `npm test` si no coinciden. Ese es su trabajo — que
 * un cambio de navegación sea deliberado y no un descuido.
 *
 * Lo que NO deriva de aquí, y sigue a mano: `pageFor()` en `App.jsx` (la cadena
 * de `if`), `buildDataLinks` en `dataLinks.js` y `commandItems.js`.
 *
 * Los `href` del código siguen siendo literales y seguirán siéndolo: la acción 1
 * del ADR-001 se decidió por la cáscara paralela, así que el paso 3 (resolver el
 * destino por id) queda descartado. Este registro describe la navegación; no
 * resuelve enlaces. De eso se encarga `simple/frameLinks.js` al pintar.
 *
 * Campos de un lienzo:
 *   simple   ruta de la pestaña en el diseño nuevo (siempre existe)
 *   wraps    ruta vieja que esta pestaña ENVUELVE dentro del marco
 *   akin     pestaña nativa, sin página vieja propia: la página del panel
 *            clásico que más se le parece, a la que lleva «Panel completo →»
 *   nav      cómo aparece en el menú del panel clásico, si aparece
 *   within   vista completa: dentro de qué pestaña vive
 *   toolHint pista de la pestaña en la lista de «Más»
 *   alsoIn   segunda entrada a la MISMA pantalla desde otro flujo
 *            ({ flow, simple }). No es una copia: abre la misma página vieja.
 *            La traducción de rutas viejas (/simulador) sigue yendo a la
 *            entrada principal; la segunda solo existe para no salir del flujo.
 *
 * Un lienzo tiene `wraps` o `akin`, nunca los dos.
 *
 * OJO con los nombres: en `simple/routes.js` el campo `classic` significa
 * «página parecida» (lo que aquí es `akin`) y `legacy` significa «página que
 * envuelve» (lo que aquí es `wraps`). Aquí se llaman distinto a propósito,
 * porque `classic` para las dos cosas es justo la confusión que este registro
 * viene a quitar.
 */
/**
 * Salas del menú clásico, en orden; `links` son ids de lienzo, en orden.
 *
 * Desde el 19 dic (arquitectura de información, cambio A) las salas son los
 * MISMOS seis flujos del diseño nuevo, con el mismo id y el mismo nombre: una
 * pantalla está en el mismo grupo la abras desde la barra lateral del panel
 * completo o desde las pestañas. Antes eran tres salas (Flujo, Patrimonio,
 * Herramientas) y seis pantallas caían en un grupo distinto en cada menú.
 * Simulador vive en Deudas, Etapas en Metas y Panorama en Patrimonio.
 */
export const SALAS = [
  {
    id: "hoy",
    title: "Hoy",
    blurb: "Lo que queda, lo que anotas, tu rutina y tus hábitos",
    notes: [],
    links: ["resumen"],
  },
  {
    id: "plan",
    title: "Presupuesto",
    blurb: "Límites, el mes, los movimientos y el cheque",
    notes: ["Semana y Día se abren desde Mes."],
    links: ["presupuesto-completo", "mes", "movimientos", "cheque"],
  },
  {
    id: "deudas",
    title: "Deudas",
    blurb: "Lo que debes y cómo lo pagas",
    notes: [],
    links: ["pasivos", "simulador"],
  },
  {
    id: "metas",
    title: "Metas",
    blurb: "Lo que viene y el año completo",
    notes: [],
    links: ["proximos-completo", "anual", "etapas"],
  },
  {
    id: "patrimonio",
    title: "Patrimonio",
    blurb: "Lo que tienes y tus ahorros",
    notes: [],
    links: ["cuentas", "mapa-financiero", "balance", "capital", "fondeo", "panorama"],
  },
  {
    id: "herramientas",
    title: "Herramientas",
    blurb: "Categorías, ajustes y guía",
    notes: [],
    links: ["categorias", "ajustes", "guia"],
  },
];

/** Flujos del diseño nuevo, en orden; `tabs` son ids de lienzo, en orden. */
export const FLUJOS = [
  { id: "hoy", label: "Hoy", hint: "Lo que queda, lo que anotas, tu rutina y tus hábitos", tabs: ["resumen", "anotar", "cierre", "rutina", "patrones", "retos"] },
  // «plan» se muestra como Presupuesto (mapa de pestañas, 18 dic): el id y las
  // rutas /plan/* no cambian para que ningún enlace ni marcador se rompa.
  { id: "plan", label: "Presupuesto", hint: "Varios gastos, pendientes, mes y cheque", tabs: ["varios", "pendientes", "presupuesto", "mes", "movimientos", "cheque"] },
  // Deudas sale de Plan: Pasivos es lo único que cambia de flujo. Sus rutas
  // siguen bajo /plan/* («/deudas» ya es la ruta vieja de Pasivos).
  { id: "deudas", label: "Deudas", hint: "Pasivos, pagos fijos y simulador de pagos", tabs: ["pasivos", "pagos-fijos", "simulador"] },
  { id: "metas", label: "Metas", hint: "Resumen, lo que viene y lo que apartas", tabs: ["resumen-metas", "proximos", "apartar", "ideas", "anual", "etapas"] },
  { id: "patrimonio", label: "Patrimonio", hint: "Cuentas, balance, flujo, capital y fondeo", tabs: ["cuentas", "balance", "flujo", "capital", "fondeo", "panorama"] },
  { id: "herramientas", label: "Herramientas", hint: "Todas tus herramientas, categorías, reglas, ajustes y guía", tabs: ["todas", "categorias", "reglas", "ajustes", "guia"] },
];

/** Lienzos que son «vista completa» dentro de otra pestaña, en orden. */
export const VISTAS_COMPLETAS = ["mapa-financiero", "mapa-bancario", "presupuesto-completo", "proximos-completo", "centro-avisos"];

/** Flujos que viven dentro de «Más» en el teléfono. */
export const EN_MAS = ["patrimonio", "herramientas"];

/** Un objeto por pantalla. */
export const LIENZOS = [
  { id: "resumen", label: "Mi día", flow: "hoy", simple: "/hoy", akin: "/panorama", nav: { href: "/hoy", label: "Hoy", rail: "Ho", room: "hoy" } },
  { id: "anotar", label: "Anotar", flow: "hoy", simple: "/hoy/anotar", akin: "/detalle" },
  { id: "cierre", label: "Cierre", flow: "hoy", simple: "/hoy/cierre", akin: "/detalle" },
  { id: "rutina", label: "Rutina", flow: "hoy", simple: "/rutina", akin: "/panorama" },
  { id: "patrones", label: "Patrones", flow: "hoy", simple: "/hoy/patrones", akin: "/panorama" },
  { id: "retos", label: "Retos", flow: "hoy", simple: "/hoy/retos", akin: "/panorama" },
  { id: "varios", label: "Varios gastos", flow: "plan", simple: "/plan", akin: "/mes" },
  { id: "pendientes", label: "Pendientes", flow: "plan", simple: "/plan/pendientes", akin: "/mes" },
  { id: "presupuesto", label: "Límites", flow: "plan", simple: "/plan/presupuesto", akin: "/presupuesto" },
  { id: "mes", label: "Mes", flow: "plan", simple: "/plan/mes", wraps: "/mes", nav: { href: "/mes", label: "Mes", rail: "Me", room: "plan" } },
  { id: "movimientos", label: "Movimientos", flow: "plan", simple: "/plan/movimientos", wraps: "/detalle", nav: { href: "/detalle", label: "Movimientos", rail: "Dt", room: "plan" } },
  { id: "pasivos", label: "Pasivos", flow: "deudas", simple: "/plan/pasivos", wraps: "/deudas", nav: { href: "/deudas", label: "Pasivos", rail: "Du", room: "deudas" } },
  { id: "pagos-fijos", label: "Pagos fijos", flow: "deudas", simple: "/plan/pagos-fijos", akin: "/proximos" },
  { id: "cheque", label: "Cheque", flow: "plan", simple: "/plan/cheque", wraps: "/cheque", nav: { href: "/cheque", label: "Cheque", rail: "Ch", room: "plan" } },
  { id: "resumen-metas", label: "Resumen de metas", flow: "metas", simple: "/metas/resumen", akin: "/etapas" },
  { id: "proximos", label: "Próximos", flow: "metas", simple: "/metas", akin: "/proximos" },
  { id: "apartar", label: "Apartar", flow: "metas", simple: "/metas/apartar", akin: "/proximos" },
  { id: "ideas", label: "Ideas sin fecha", flow: "metas", simple: "/metas/ideas", akin: "/proximos" },
  { id: "anual", label: "Anual", flow: "metas", simple: "/metas/anual", wraps: "/anual", nav: { href: "/anual", label: "Anual", rail: "An", room: "metas" } },
  { id: "cuentas", label: "Cuentas", flow: "patrimonio", simple: "/patrimonio", wraps: "/cuentas", nav: { href: "/cuentas", label: "Cuentas", rail: "Cu", room: "patrimonio" } },
  { id: "balance", label: "Balance", flow: "patrimonio", simple: "/patrimonio/balance", wraps: "/balance", nav: { href: "/balance", label: "Balance", rail: "Ba", room: "patrimonio" } },
  // Flujo (25 dic): de dónde entra el dinero, a dónde va y la tabla de los últimos meses.
  { id: "flujo", label: "Flujo", flow: "patrimonio", simple: "/patrimonio/flujo", akin: "/mes" },
  { id: "capital", label: "Capital", flow: "patrimonio", simple: "/patrimonio/capital", wraps: "/equity", nav: { href: "/equity", label: "Capital", rail: "Eq", room: "patrimonio" } },
  { id: "fondeo", label: "Fondeo", flow: "patrimonio", simple: "/patrimonio/fondeo", wraps: "/prop-firms", nav: { href: "/prop-firms", label: "Fondeo", rail: "Pf", room: "patrimonio" } },
  { id: "panorama", label: "Panorama", flow: "patrimonio", simple: "/patrimonio/panorama", wraps: "/panorama", toolHint: "Todo junto en una pantalla, con paneles que puedes mover", nav: { href: "/panorama", label: "Panorama", rail: "Rs", room: "patrimonio" } },
  { id: "simulador", label: "Simulador", flow: "deudas", simple: "/plan/simulador", wraps: "/simulador", toolHint: "Prueba escenarios antes de decidir", nav: { href: "/simulador", label: "Simulador", rail: "Si", room: "deudas" } },
  { id: "etapas", label: "Etapas", flow: "metas", simple: "/metas/etapas", wraps: "/etapas", toolHint: "Plan maestro: estabilidad, emergencia y crecimiento", nav: { href: "/etapas", label: "Etapas", rail: "Et", room: "metas" } },
  { id: "todas", label: "Todas", flow: "herramientas", simple: "/herramientas/todas", akin: "/ajustes", toolHint: "Buscar, fijar y ver lo que el panel hace por dentro" },
  { id: "categorias", label: "Categorías", flow: "herramientas", simple: "/herramientas/categorias", wraps: "/categorias", toolHint: "Mapa de páginas y categorías", nav: { href: "/categorias", label: "Categorías", rail: "Ca", room: "herramientas" } },
  // Reglas (25 dic): «ordénalo una vez»; el banco propone la categoría con ellas.
  { id: "reglas", label: "Reglas", flow: "herramientas", simple: "/herramientas/reglas", akin: "/categorias", toolHint: "Ordena un comercio una vez y el banco lo propone solo" },
  { id: "ajustes", label: "Ajustes", flow: "herramientas", simple: "/herramientas/ajustes", wraps: "/ajustes", toolHint: "Conexiones, respaldo y preferencias", nav: { href: "/ajustes", label: "Ajustes", rail: "Aj", room: "herramientas" } },
  { id: "guia", label: "Guía", flow: "herramientas", simple: "/herramientas/guia", wraps: "/ayuda", toolHint: "Cómo usar el panel", nav: { href: "/ayuda", label: "Guía", rail: "Ay", room: "herramientas" } },
  { id: "mapa-financiero", label: "Mapa financiero", flow: "patrimonio", simple: "/patrimonio/mapa-financiero", wraps: "/mapa-financiero", within: "cuentas", nav: { href: "/mapa-financiero", label: "Mapa financiero", rail: "Mf", room: "patrimonio" } },
  { id: "mapa-bancario", label: "Mapa bancario", flow: "patrimonio", simple: "/patrimonio/mapa-bancario", wraps: "/mapa-bancario", within: "cuentas" },
  { id: "presupuesto-completo", label: "Límites por semana", flow: "plan", simple: "/plan/presupuesto/completo", wraps: "/presupuesto", within: "presupuesto", nav: { href: "/presupuesto", label: "Límites por semana", rail: "Pb", room: "plan" } },
  { id: "proximos-completo", label: "Próximos completo", flow: "metas", simple: "/metas/proximos", wraps: "/proximos", within: "proximos", nav: { href: "/proximos", label: "Próximos", rail: "Px", room: "metas" } },
  { id: "centro-avisos", label: "Avisos internos", flow: "herramientas", simple: "/herramientas/avisos", wraps: "/avisos", within: "ajustes" },
];

// ---------------------------------------------------------------------------
// Índices y consultas
// ---------------------------------------------------------------------------

const POR_ID = new Map(LIENZOS.map((l) => [l.id, l]));

/** Un lienzo por su id; undefined si no existe. */
export function lienzo(id) {
  return POR_ID.get(id);
}

/** El lienzo que envuelve esa ruta vieja ("/deudas" → pasivos); null si ninguno. */
export function porRutaClasica(path) {
  return LIENZOS.find((l) => l.wraps === path) || null;
}

/** El lienzo de esa ruta del marco ("/plan/pasivos" → pasivos, "/plan/simulador" → simulador); null si ninguna. */
export function porRutaSimple(path) {
  return LIENZOS.find((l) => l.simple === path || l.alsoIn?.simple === path) || null;
}

// ---------------------------------------------------------------------------
// Derivaciones — lo que hoy vive escrito a mano en los catálogos.
// `server/verify-lienzos.js` comprueba que esto es idéntico a las tablas vivas.
// ---------------------------------------------------------------------------

/** Reconstruye `NAV_GROUPS` de `src/navGroups.js`. */
export function derivarNavGroups() {
  return SALAS.map((sala) => ({
    id: sala.id,
    title: sala.title,
    blurb: sala.blurb,
    links: sala.links.map((id) => {
      const l = POR_ID.get(id);
      return [l.nav.href, l.nav.label, l.nav.rail];
    }),
    notes: [...sala.notes],
  }));
}

/** Reconstruye `FLOWS` de `src/simple/routes.js`. */
export function derivarFlows() {
  return FLUJOS.map((flujo) => ({
    id: flujo.id,
    label: flujo.label,
    hint: flujo.hint,
    tabs: flujo.tabs
      .map((id) => {
        const l = POR_ID.get(id);
        // Segunda entrada (Simulador dentro de Deudas): misma página, otra ruta.
        const second = l.flow !== flujo.id && l.alsoIn?.flow === flujo.id;
        return {
          id: l.id,
          label: l.label,
          path: second ? l.alsoIn.simple : l.simple,
          ...(l.wraps ? { legacy: l.wraps } : { classic: l.akin }),
          ...(second ? { alias: true } : {}),
        };
      }),
  }));
}

/** Reconstruye `FULL_VIEWS` de `src/simple/routes.js`. */
export function derivarFullViews() {
  return VISTAS_COMPLETAS.map((id) => {
    const l = POR_ID.get(id);
    return { flow: l.flow, tab: l.within, path: l.simple, legacy: l.wraps, label: l.label };
  });
}

/** Reconstruye `TOOL_HINTS` de `src/simple/routes.js`. */
export function derivarToolHints() {
  const hints = {};
  for (const l of LIENZOS) if (l.toolHint) hints[l.id] = l.toolHint;
  return hints;
}
