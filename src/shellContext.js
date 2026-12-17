import { money, moneyWhole, cuenta } from "./format.js";
import { activeNavLabel } from "./navGroups.js";

/** Route groups for context-aware shell strip. */
export function shellGroup(route) {
  if (!route) return "flujo";
  if (
    route.startsWith("/etapas") ||
    route.startsWith("/balance") ||
    route.startsWith("/cuentas") ||
    route.startsWith("/equity") ||
    route.startsWith("/inversiones") ||
    route.startsWith("/prop-firms") ||
    route.startsWith("/deudas")
  ) {
    return "patrimonio";
  }
  if (
    route.startsWith("/simulador") ||
    route.startsWith("/categorias") ||
    route.startsWith("/ajustes") ||
    route.startsWith("/ayuda")
  ) {
    return "herramientas";
  }
  return "flujo";
}

/**
 * Compact page + month context for the sticky shell (Spanish).
 */
export function shellContext(route, state) {
  const page = activeNavLabel(route);
  const month = state?.activeMonth?.label || "";
  const household = state?.household?.name || "";
  const today = state?.today || "";
  const group = shellGroup(route);
  const groupTitle =
    group === "patrimonio" ? "Patrimonio" : group === "herramientas" ? "Herramientas" : "Flujo";
  return { page, month, household, today, group, groupTitle };
}

/**
 * Una cifra que vale «—» no dice nada y aun así se come ~130px de pantalla en
 * un móvil, justo encima del contenido. Si no hay valor, no hay baldosa.
 */
function hasValue(stat) {
  return Boolean(stat.value) && stat.value !== "—";
}

/**
 * Hasta tres cifras rápidas para la tira del shell — solo campos de lectura del
 * dashboard. Las que no tengan valor se descartan.
 */
export function shellStripStats(route, state) {
  const dash = state?.dashboard;
  if (!dash) return [];
  const group = shellGroup(route);
  const month = state?.activeMonth?.label || "—";

  if (group === "patrimonio") {
    return [
      { id: "debt", label: "Deuda total", value: moneyWhole(dash.totalBalance), hint: "Saldo" },
      { id: "free", label: "Libre de deudas", value: dash.freeLabel || "—", hint: "Meta" },
      { id: "flow", label: "Flujo neto", value: moneyWhole(dash.flow, true), hint: month },
    ].filter(hasValue);
  }

  if (group === "herramientas") {
    return [
      { id: "month", label: "Mes en uso", value: month, hint: "Activo" },
      { id: "due", label: "Por pagar 15d", value: money(dash.due15, { dashZero: true }), hint: cuenta(dash.due15Count, "pago", "pagos") },
      { id: "free", label: "Libre de deudas", value: dash.freeLabel || "—", hint: "Simulador" },
    ].filter(hasValue);
  }

  return [
    { id: "flow", label: "Flujo neto", value: moneyWhole(dash.flow, true), hint: month },
    { id: "due", label: "Por pagar 15d", value: money(dash.due15, { dashZero: true }), hint: cuenta(dash.due15Count, "pago", "pagos") },
    { id: "debt", label: "Deuda total", value: moneyWhole(dash.totalBalance), hint: "Saldo" },
  ].filter(hasValue);
}
