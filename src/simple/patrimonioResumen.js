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
import { propCashEvidence, propEvidenceReason } from "../propFirmsStats.js";
import { cuenta, money } from "../format.js";
import { finite } from "./metasResumen.js";
import {patrimonialSummary} from "../master/patrimonialSummary.js";
import { calidadPatrimonioDetalle } from "../trazaCuentas.js";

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
  // Full state exposes data presence; compatibility with historical callers
  // supplying only the computed balance remains unchanged.
  const hasDetail = [state?.accounts?.rows,state?.debts?.rows,state?.investments?.rows,state?.savings?.rows].every(Array.isArray);
  const quality = hasDetail ? patrimonialSummary(state) : null;
  const liquid = finite(quality ? quality.liquid : b.liquidToday ?? b.liquid);
  const investments = finite(quality ? quality.investments : b.investments);
  const savings = finite(quality ? quality.savings : b.savings);
  const debts = finite(quality ? quality.debt : b.debts);
  const net = finite(quality ? quality.net : b.netWorthToday ?? b.netWorth);
  const motivos = hasDetail ? calidadPatrimonioDetalle(state) : {capital:[],deudas:[]};
  const provisional = !!quality?.warnings.length || Boolean(motivos.capital.length || motivos.deudas.length);
  const conCuentas = Boolean(quality?.cashRows.length);
  const conCapital = hasDetail && Boolean(state.investments.rows.length || state.savings.rows.length);
  const conDeudas = hasDetail && Boolean(state.debts.rows.length);
  const liquidIncomplete = !!(quality?.unassigned || quality?.saldoProvisional || quality?.cashRows.some(a=>a.openingBalance==null || a.openingBalance===""));
  const capital = investments == null && savings == null ? null : (investments ?? 0) + (savings ?? 0);
  const fundEvidence = Array.isArray(state?.propFirms?.rows) ? propCashEvidence(state.propFirms.rows,state.today) : null;
  const fondeo = fundEvidence && !fundEvidence.netKnown ? null : finite(b.propNet);
  const fondoParcial = !!fundEvidence?.provisional;
  const cards = [
    { id: "neto", label: "Patrimonio neto", value: net, note: net==null?"Sin datos suficientes":provisional?"Provisional · revisa el Balance":"Activos registrados menos pasivos registrados", link: PATRIMONIO_LINKS.balance, linkLabel: "Ver Balance", inspectable: conCuentas || conCapital || conDeudas, warn: provisional || (net != null && net < 0) },
    { id: "efectivo", label: "Saldo sin tarjetas", value: liquid, note: [(liquidIncomplete ? "Provisional · revisa registros" : null), quality?.liquidExpected == null ? (!liquidIncomplete?"Cuenta por cuenta, abajo":null) : `Previsto ${money(quality.liquidExpected)} con ${cuenta(quality.futureCount, "movimiento futuro", "movimientos futuros")}`].filter(Boolean).join(" · "), link: null, linkLabel: null, inspectable: conCuentas, warn: liquidIncomplete },
    { id: "capital", label: "Inversiones y ahorro", value: capital, note: motivos.capital.length ? "Provisional · revisa los valores" : capital == null ? "Sin valores registrados" : "Valor registrado; metas en Capital", link: PATRIMONIO_LINKS.capital, linkLabel: "Ver Capital", inspectable: conCapital, warn: Boolean(motivos.capital.length) },
    { id: "deudas", label: "Deudas", value: debts == null ? null : Math.max(0, debts), note: motivos.deudas.length ? "Provisional · revisa los saldos" : debts == null ? "Sin saldos registrados" : "Ya restadas del neto", link: PATRIMONIO_LINKS.pasivos, linkLabel: "Ver Pasivos", inspectable: conDeudas, warn: Boolean(motivos.deudas.length) },
    { id: "fondeo", label: "Fondeo (neto)", value: fondeo, note: fondoParcial ? fundEvidence.netKnown ? `Neto parcial · ${propEvidenceReason(fundEvidence)}; no entra en el neto` : "Neto por confirmar; no entra en el neto" : "Pagos recibidos menos lo gastado; no entra en el neto", link: PATRIMONIO_LINKS.fondeo, linkLabel: "Ver Fondeo", warn: fondoParcial || (fondeo != null && fondeo < 0) },
  ];
  // Mantén la explicación completa en note para la traza; el panel cerrado
  // solo necesita la condición que cambia la interpretación y la cifra.
  const compact = {
    neto: net==null?null:provisional?"Provisional":"Activos − pasivos",
    efectivo: [liquidIncomplete?"Provisional":null,quality?.liquidExpected==null?null:`Previsto ${money(quality.liquidExpected)}`].filter(Boolean).join(" · ") || "Cuentas abajo",
    capital: motivos.capital.length?"Provisional":capital==null?null:"Valor registrado",
    deudas: motivos.deudas.length?"Provisional":debts==null?null:"Restadas del neto",
    fondeo: fondoParcial?(fundEvidence?.netKnown?"Parcial · fuera del neto":"Por confirmar · fuera del neto"):"Fuera del patrimonio",
  };
  return cards.map(card=>({...card,compactNote:compact[card.id]}));
}
