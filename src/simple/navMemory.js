/**
 * Memoria de navegación del diseño nuevo, para que pasar de una pantalla a
 * otra no se sienta como empezar de cero:
 *
 *  - Rastro: las rutas por las que pasaste. Si la ruta nueva es la anterior,
 *    fue un «volver» (botón Atrás del navegador o el chip «← Volver a…»), y la
 *    pantalla vuelve al punto donde la dejaste.
 *  - Última pestaña de cada flujo: al tocar el flujo desde otro flujo vuelves a
 *    su pestaña anterior. Presupuesto es la excepción: el menú principal abre
 *    Mes siempre, independientemente de la memoria o del orden de pestañas.
 *
 * Vive fuera de React (módulo) porque SimpleApp se desmonta al ir al panel
 * completo y el rastro tiene que sobrevivir a ese viaje de ida y vuelta.
 * La última pestaña se guarda en sessionStorage: al abrir el panel de nuevo,
 * cada flujo empieza en su primera pestaña.
 */
import { simpleRoute } from "./routes.js";

const MAX_TRAIL = 60;
const STORAGE_KEY = "panel.simple.lastTab";

function clean(route) {
  return (route || "/").replace(/\/+$/, "") || "/";
}

/** Rastro de rutas y posición de scroll de cada una. Fábrica para poder probarla. */
export function createTrail() {
  const trail = [];
  const scroll = new Map();
  let back = false;
  let historyTarget = null;

  return {
    /** Anota una ruta nueva. Devuelve true si fue un «volver» a la anterior. */
    note(route) {
      const path = clean(route);
      const size = trail.length;
      if (size && trail[size - 1] === path) return back;
      historyTarget = null;
      if (size >= 2 && trail[size - 2] === path) {
        trail.pop();
        back = true;
        return true;
      }
      trail.push(path);
      if (trail.length > MAX_TRAIL) trail.shift();
      back = false;
      return false;
    },
    /** Ruta anterior del rastro, o null. */
    previous() {
      return trail.length >= 2 ? trail[trail.length - 2] : null;
    },
    /** ¿La última ruta anotada llegó volviendo atrás? */
    cameBack() {
      return back;
    },
    saveScroll(route, y) {
      scroll.set(clean(route), Math.max(0, Math.round(y || 0)));
    },
    scrollOf(route) {
      return scroll.get(clean(route)) ?? null;
    },
    /** Exact per-history-entry target takes priority, even when it is zero. */
    setHistoryTarget(y) {
      historyTarget = y == null ? null : Math.max(0, Math.round(y));
    },
    /** Target that App will restore; a new/top route need not render all rows. */
    restorationScroll() {
      return historyTarget ?? (back ? scroll.get(trail.at(-1)) ?? null : null);
    },
    size() {
      return trail.length;
    },
  };
}

/** Rastro único de la sesión (lo alimenta App en cada cambio de hash). */
export const sessionTrail = createTrail();

function memoryStore() {
  const data = {};
  return {
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => { data[key] = String(value); },
  };
}

function safeSession() {
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      const probe = "__panel_probe__";
      window.sessionStorage.setItem(probe, "1");
      window.sessionStorage.removeItem(probe);
      return window.sessionStorage;
    }
  } catch {
    // Modo privado o almacenamiento bloqueado: memoria en la pestaña.
  }
  return memoryStore();
}

/** Última pestaña (ruta completa) de cada flujo. */
export function createTabMemory(store = safeSession()) {
  function read() {
    try {
      const parsed = JSON.parse(store.getItem(STORAGE_KEY) || "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  return {
    /** Guarda la ruta como la última del flujo al que pertenece. */
    remember(route) {
      const path = clean(route);
      const current = simpleRoute(path);
      if (!current?.flow) return;
      const data = read();
      if (data[current.flow.id] === path) return;
      data[current.flow.id] = path;
      try {
        store.setItem(STORAGE_KEY, JSON.stringify(data));
      } catch {
        // Sin espacio: se pierde la memoria, no la navegación.
      }
    },
    /**
     * Ruta a la que lleva el botón de un flujo.
     * @param {object} flow  flujo de FLOWS
     * @param {string|null} currentFlowId  flujo abierto ahora
     */
    pathFor(flow, currentFlowId) {
      // Es un destino del menú, no un cambio de la ruta /plan (Varios gastos).
      if (flow.id === "plan") return "/plan/mes";
      const first = flow.tabs[0].path;
      if (flow.id === currentFlowId) return first;
      const saved = read()[flow.id];
      if (!saved) return first;
      // Solo si la ruta guardada sigue siendo de ese flujo (por si cambian las rutas).
      return simpleRoute(saved)?.flow?.id === flow.id ? saved : first;
    },
  };
}

export const sessionTabs = createTabMemory();

/** Nombre corto de una ruta del diseño nuevo para el chip «← Volver a…». null si no es del diseño nuevo. */
export function routeLabel(route) {
  const current = simpleRoute(route);
  if (!current) return null;
  if (current.page === "mas") return "Más";
  if (current.full) return current.full.label;
  const { flow, tab } = current;
  if (!flow || !tab) return null;
  const path = clean(route);
  const sub = current.legacy && path !== tab.path ? subLabel(current.legacy) : "";
  const base = `${flow.label} · ${tab.label}`;
  return sub ? `${base} · ${sub}` : base;
}

function subLabel(legacy) {
  const week = legacy.match(/\/semana\/(\d+)$/);
  if (week) return `Semana ${week[1]}`;
  const day = legacy.match(/\/dia\/(\d{4})-(\d{2})-(\d{2})$/);
  if (day) return `Día ${Number(day[3])}/${Number(day[2])}`;
  return "";
}
