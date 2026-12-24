import { useRef, useState } from "react";
import { presentationStorage } from "./master/presentationStorage.js";

// Presentation only. These IDs never enter the household or saved ledger.
export const ACCOUNT_WIDGET_PREFS_KEY = "panel-financiero-account-widgets-v1";
export const ACCOUNT_WIDGETS = Object.freeze([
  Object.freeze({ id: "cash-today", label: "Efectivo y banco hoy" }),
  Object.freeze({ id: "distribution", label: "Distribución por tipo" }),
  Object.freeze({ id: "activity-week", label: "Actividad de 7 días" }),
  Object.freeze({ id: "account-quality", label: "Salud de los registros" }),
  Object.freeze({ id: "account-activity-details", label: "Detalle de actividad por cuenta" }),
]);

const widgetIds = ACCOUNT_WIDGETS.map(({ id }) => id);
const scopeOf = scope => scope === "patrimonial" ? "patrimonial" : "actual";

/** Missing, malformed and old preferences preserve all previously visible widgets. */
export function normalizeAccountWidgetPrefs(raw) {
  const hidden = new Set(Array.isArray(raw?.hidden) ? raw.hidden : []);
  return { hidden: widgetIds.filter(id => hidden.has(id)) };
}

export function isAccountWidgetEnabled(prefs, id) {
  return !normalizeAccountWidgetPrefs(prefs).hidden.includes(id);
}

export function toggleAccountWidget(prefs, id) {
  const next = normalizeAccountWidgetPrefs(prefs);
  if (!widgetIds.includes(id)) return next; // Core panels cannot be hidden.
  const hidden = new Set(next.hidden);
  if (hidden.has(id)) hidden.delete(id);
  else hidden.add(id);
  return normalizeAccountWidgetPrefs({ hidden: [...hidden] });
}

export function loadAccountWidgetPrefs(scope = "actual", storage) {
  try {
    const raw = presentationStorage(scopeOf(scope), storage).getItem(ACCOUNT_WIDGET_PREFS_KEY);
    return normalizeAccountWidgetPrefs(raw == null ? null : JSON.parse(raw));
  } catch {
    return normalizeAccountWidgetPrefs(null);
  }
}

export function saveAccountWidgetPrefs(scope = "actual", prefs, storage) {
  try {
    const target = storage ?? globalThis.localStorage;
    if (typeof target?.setItem !== "function") return false;
    presentationStorage(scopeOf(scope), target).setItem(
      ACCOUNT_WIDGET_PREFS_KEY,
      JSON.stringify(normalizeAccountWidgetPrefs(prefs))
    );
    return true;
  } catch {
    return false;
  }
}

/** Independent preferences per full-panel design. No write on mount. */
export function useAccountWidgetPrefs(scope = "actual") {
  const activeScope = scopeOf(scope);
  const [scopes, setScopes] = useState(() => Object.fromEntries(
    ["actual", "patrimonial"].map(name => [name, {
      prefs: loadAccountWidgetPrefs(name),
      persisted: null,
    }])
  ));
  const latest = useRef(scopes);

  function update(transform) {
    const prefs = transform(latest.current[activeScope].prefs);
    const persisted = saveAccountWidgetPrefs(activeScope, prefs);
    const next = { ...latest.current, [activeScope]: { prefs, persisted } };
    latest.current = next;
    setScopes(next);
  }

  const { prefs, persisted } = scopes[activeScope];
  return {
    scope: activeScope,
    enabled: id => isAccountWidgetEnabled(prefs, id),
    toggle: id => { if (widgetIds.includes(id)) update(previous => toggleAccountWidget(previous, id)); },
    reset: () => update(() => normalizeAccountWidgetPrefs(null)),
    hiddenCount: prefs.hidden.length,
    totalCount: ACCOUNT_WIDGETS.length,
    visibleCount: ACCOUNT_WIDGETS.length - prefs.hidden.length,
    persisted,
  };
}
