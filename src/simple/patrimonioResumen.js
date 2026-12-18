/**
 * Patrimonio en tarjetas (fase 3 del plan, 18 dic): encima de Patrimonio ›
 * Cuentas van cinco cifras (neto, efectivo, inversiones y ahorro, deudas y
 * fondeo) y cada una abre la página donde ese dato vive completo.
 *
 * SOLO LEE. Los números salen de `state.balance`, el mismo bloque que pinta
 * Balance, así las dos pantallas nunca dicen cosas distintas. La página de
 * Cuentas sigue igual debajo; aquí no se quita ni se mueve nada.
 *
 * Nunca lanza: si falta un dato o viene roto, esa tarjeta dice «Sin datos» y
 * las demás se siguen pintando. Lo prueba `server/verify-resumen-metas.js`.
 */
import { finite } from "./metasResumen.js";

/** Rutas del marco que abre cada tarjeta. Una sola fuente para la vista y sus pruebas. */
export const PATRIMONIO_LINKS = Object.freeze({
  balance: "/patrimonio/balance",
  capital: "/patrimonio/capital",
  pasivos: "/plan/pasivos",
  fondeo: "/patrimonio/fondeo",
});

/**
 * Las tarjetas, en orden. `value` es null cuando no se puede saber.
 * `link` es null en la de efectivo: la lista de cuentas está justo debajo.
 * El fondeo va aparte del neto, igual que en Balance.
 */
export function resumenPatrimonio(state) {
  const b = state && typeof state === "object" && state.balance && typeof state.balance === "object" ? state.balance : {};
  const liquid = finite(b.liquid);
  const investments = finite(b.investments);
  const savings = finite(b.savings);
  const debts = finite(b.debts);
  const net = finite(b.netWorth);
  const capital = investments == null && savings == null ? null : (investments ?? 0) + (savings ?? 0);
  const fondeo = finite(b.propNet);
  return [
    { id: "neto", label: "Patrimonio neto", value: net, note: "Lo que tienes menos lo que debes", link: PATRIMONIO_LINKS.balance, linkLabel: "Ver Balance", warn: net != null && net < 0 },
    { id: "efectivo", label: "Efectivo en cuentas", value: liquid, note: "Cuenta por cuenta, abajo", link: null, linkLabel: null, warn: false },
    { id: "capital", label: "Inversiones y ahorro", value: capital, note: "Metas de inversión incluidas", link: PATRIMONIO_LINKS.capital, linkLabel: "Ver Capital", warn: false },
    { id: "deudas", label: "Deudas", value: debts == null ? null : Math.max(0, debts), note: "Ya restadas del neto", link: PATRIMONIO_LINKS.pasivos, linkLabel: "Ver Pasivos", warn: false },
    { id: "fondeo", label: "Fondeo (neto)", value: fondeo, note: "Pagos recibidos menos lo gastado; no entra en el neto", link: PATRIMONIO_LINKS.fondeo, linkLabel: "Ver Fondeo", warn: fondeo != null && fondeo < 0 },
  ];
}
