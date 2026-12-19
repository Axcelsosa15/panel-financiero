/**
 * Buscador del panel (arquitectura de información, cambio B, 19 dic 2026).
 *
 * Funciones puras, sin React: arma un índice con TODAS las pantallas de
 * `src/lienzos.js` (las 32, no solo las 19 del menú clásico) y lo filtra por
 * lo que escribes. Lo usan el buscador del diseño nuevo (`Buscador.jsx`) y la
 * paleta Ctrl+K del panel completo (`commandItems.js`).
 *
 * Solo lee el registro de lienzos: no escribe nada ni toca tus datos.
 */
import { FLUJOS, LIENZOS } from "../lienzos.js";

/**
 * Palabras extra por pantalla: cómo la buscarías aunque no sepas su nombre.
 * Son pistas, no reglas: si falta una, la pantalla igual se encuentra por su
 * nombre y por el nombre de su flujo.
 */
export const PALABRAS = {
  resumen: ["hoy", "inicio", "dia", "te queda", "senales"],
  anotar: ["gasto", "agregar", "registrar", "anotar", "gasto rapido"],
  cierre: ["diario", "journal", "impulsivo", "planeado", "cerrar el dia"],
  rutina: ["momentos", "pasos del dia"],
  patrones: ["habitos", "impulsos", "patron"],
  retos: ["48 horas", "lista de espera", "reto"],
  varios: ["lote", "varios gastos", "registrar varios"],
  pendientes: ["sin categoria", "clasificar", "asignar"],
  presupuesto: ["presupuesto", "limite", "categoria", "por categoria"],
  mes: ["semana", "dia", "calendario de vencimientos", "csv", "exportar mes"],
  movimientos: ["detalle", "ratios", "fondo de emergencia", "conciliacion", "duplicados", "semaforo"],
  cheque: ["cobro", "paycheck", "quincena", "repartir", "liquidez 14 dias"],
  pasivos: ["deudas", "acreedores", "pagar deuda", "cobranza", "atraso"],
  "pagos-fijos": ["vence", "recibos", "fijos", "pagado"],
  simulador: ["avalancha", "bola de nieve", "pago extra", "estrategia", "libre de deudas"],
  "resumen-metas": ["fondo de emergencia", "colchon", "metas", "etapa"],
  proximos: ["vencimientos", "planes", "futuro", "previsto", "programar"],
  apartar: ["ahorrar para", "apartado"],
  ideas: ["sin fecha", "deseos", "algun dia"],
  anual: ["ano", "historial", "mes a mes", "flujo anual"],
  cuentas: ["saldo", "bancos", "transferencias", "cuenta"],
  balance: ["patrimonio neto", "composicion", "activos"],
  capital: ["inversiones", "equity", "ahorros", "metas de inversion", "posiciones"],
  fondeo: ["prop firm", "prop firms", "evaluaciones", "trading", "pagos de fondeo"],
  panorama: ["todo junto", "resumen general", "paneles", "senales"],
  etapas: ["plan maestro", "estabilidad", "emergencia", "crecimiento"],
  categorias: ["nombres", "mapa de paginas", "grupos"],
  ajustes: ["colores", "apariencia", "conexiones", "preferencias", "actualizaciones"],
  guia: ["ayuda", "respaldo", "exportar", "importar", "json", "excel", "empezar de cero", "nombre del hogar"],
  "mapa-financiero": ["liquidez", "liquidez diaria", "calendario", "mapa de cuentas", "proyeccion"],
  "presupuesto-completo": ["presupuesto por semana", "plan de pagos", "semanas", "lineas fijas"],
  "proximos-completo": ["cuotas", "calendario", "programar pagos"],
};

/** Minúsculas y sin acentos: «Límites» y «limites» son lo mismo al buscar. */
export function normaliza(text) {
  return String(text ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const FLUJO_POR_ID = new Map(FLUJOS.map((flujo) => [flujo.id, flujo]));

/** Una entrada por pantalla, en el orden de los flujos. */
export function buildSearchIndex() {
  const orden = new Map();
  FLUJOS.forEach((flujo, i) => flujo.tabs.forEach((id, j) => {
    if (!orden.has(id)) orden.set(id, i * 100 + j);
  }));
  return LIENZOS
    .map((lienzo) => {
      const flujo = FLUJO_POR_ID.get(lienzo.flow);
      const dentro = lienzo.within ? LIENZOS.find((l) => l.id === lienzo.within) : null;
      const donde = dentro ? `${flujo?.label} › ${dentro.label}` : flujo?.label || "";
      const palabras = [
        lienzo.label,
        flujo?.label,
        lienzo.toolHint,
        lienzo.nav?.label,
        ...(PALABRAS[lienzo.id] || []),
      ].filter(Boolean);
      return {
        id: lienzo.id,
        label: lienzo.label,
        where: donde,
        hint: lienzo.toolHint || "",
        path: lienzo.simple,
        rank: orden.has(lienzo.id) ? orden.get(lienzo.id) : 10_000 + (orden.get(lienzo.within) ?? 0),
        label_n: normaliza(lienzo.label),
        keys: palabras.map(normaliza),
        haystack: normaliza(palabras.join(" · ")),
      };
    })
    .sort((a, b) => a.rank - b.rank);
}

/**
 * Filtra el índice. Cada palabra de la búsqueda tiene que aparecer en el nombre
 * o en las pistas. Primero lo que empieza igual que el nombre, luego lo que lo
 * contiene, luego una pista idéntica («liquidez» → Mapa financiero antes que
 * «liquidez 14 dias» → Cheque), luego una pista que empieza así, y al final lo
 * que solo coincide en parte.
 *
 * @param {ReturnType<typeof buildSearchIndex>} index
 * @param {string} query
 * @param {number} [limit]
 */
export function searchScreens(index, query, limit = 8) {
  const q = normaliza(query);
  if (!q) return index.slice(0, limit);
  const words = q.split(" ");
  const hits = [];
  for (const item of index) {
    if (!words.every((word) => item.haystack.includes(word) || item.label_n.includes(word))) continue;
    let score = 5;
    if (item.label_n.startsWith(q)) score = 0;
    else if (item.label_n.includes(q)) score = 1;
    else if (item.keys.includes(q)) score = 2;
    else if (item.keys.some((key) => key.startsWith(q))) score = 3;
    else if (item.haystack.includes(q)) score = 4;
    hits.push({ item, score });
  }
  hits.sort((a, b) => a.score - b.score || a.item.rank - b.item.rank);
  return hits.slice(0, limit).map((hit) => hit.item);
}
