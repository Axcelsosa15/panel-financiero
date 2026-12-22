import { money, moneyWhole, cuenta } from "./format.js";
import {simulationDataQuality} from "./simuladorScenarios.js";
import { NAV_GROUPS, activeNavLabel, linkIsActive } from "./navGroups.js";

/**
 * Qué cifras muestra la tira del shell. Es un agrupamiento de CIFRAS, no de
 * menú: el nombre del grupo que ve el usuario sale de `shellGroupTitle`.
 */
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
 * Nombre del grupo del menú donde vive la ruta: el mismo flujo que en el
 * diseño nuevo (Hoy, Presupuesto, Deudas, Metas, Patrimonio, Herramientas),
 * porque las salas del menú clásico ya son esos seis flujos.
 */
export function shellGroupTitle(route) {
  const path = route || "/";
  const group = NAV_GROUPS.find((item) => item.links.some(([href]) => linkIsActive(href, path)));
  return group?.title || "Hoy";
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
  const groupTitle = shellGroupTitle(route);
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
  const provisional=simulationDataQuality(state).provisional;

  if (group === "patrimonio") {
    return [
      { id: "debt", label: "Deuda total", value: moneyWhole(dash.totalBalance), hint: "Saldo" },
      { id: "free", label: provisional?"Plazo provisional":"Libre de deudas", value: dash.freeLabel || "—", hint: provisional?"Datos faltantes":"Estimado" },
      { id: "flow", label: "Flujo neto", value: moneyWhole(dash.flow, true), hint: month },
    ].filter(hasValue);
  }

  if (group === "herramientas") {
    return [
      { id: "month", label: "Mes en uso", value: month, hint: "Activo" },
      { id: "due", label: "Por pagar 15d", value: money(dash.due15, { dashZero: true }), hint: cuenta(dash.due15Count, "pago", "pagos") },
      { id: "free", label: provisional?"Plazo provisional":"Libre de deudas", value: dash.freeLabel || "—", hint: provisional?"Datos faltantes":"Estimado" },
    ].filter(hasValue);
  }

  return [
    { id: "flow", label: "Flujo neto", value: moneyWhole(dash.flow, true), hint: month },
    { id: "due", label: "Por pagar 15d", value: money(dash.due15, { dashZero: true }), hint: cuenta(dash.due15Count, "pago", "pagos") },
    { id: "debt", label: "Deuda total", value: moneyWhole(dash.totalBalance), hint: "Saldo" },
  ].filter(hasValue);
}
