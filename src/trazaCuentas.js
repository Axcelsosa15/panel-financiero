/**
 * «¿De dónde sale?» del saldo de una cuenta, del saldo sin tarjetas y del
 * presupuesto que queda en el mes.
 *
 * Mismos renglones y mismas comprobaciones que Para gastar (trazabilidad.js):
 * aquí tampoco se calcula ninguna cifra. Se toma la que enseña la pantalla y
 * las listas con las que se sumó; si algo no suma, sale la diferencia.
 */
import { accountEffect } from "../server/finance.js";
import { isCardAccount, isTransfer } from "../server/ledgerRules.js";
import { accountTotals, balanceHoy } from "./cuentasStats.js";
import { simpleSummary } from "./simple/simpleModel.js";
import { centsOf, cerrar, conDiferencia, fila, hrefDe, parte } from "./trazabilidad.js";

const blank = (value) => value == null || value === "";
const GRUPOS = { fijo: "Fijo", variable: "Variable", ahorro: "Ahorro", deuda: "Deuda", ingreso: "Ingreso" };
const GASTO = ["fijo", "variable", "ahorro", "deuda"];
const TIPOS = { banco: "Banco", efectivo: "Efectivo", ahorro: "Ahorro" };

const porFecha = (a, b) => String(b.date || "").localeCompare(String(a.date || "")) || b.id - a.id;
const nombreDe = (txn) => txn.name || txn.notes || (isTransfer(txn) ? "Transferencia" : "Movimiento");
const refTxn = (txn, monthId) => ({ fecha: txn.date || null, href: hrefDe({ tipo: "movimiento", id: txn.id, monthId }) });
const sumar = (hijos) => hijos.reduce((sum, hijo) => sum + (hijo.cents ?? 0), 0) / 100;

/** El saldo de hoy de una cuenta: el inicial y sus movimientos, mes a mes. */
export function trazaCuenta(state, id) {
  const cuenta = (state?.accounts?.rows || []).find((row) => row.id === id);
  if (!cuenta) return null;
  const tarjeta = isCardAccount(cuenta);
  const confirmado = !blank(cuenta.openingBalance);
  const inicial = fila("inicial", "Saldo inicial", confirmado ? cuenta.openingBalance : 0, 1, "escrito", [], {
    origenLabel: `${confirmado ? "Escrito por ti en Cuentas" : "Por confirmar: cuenta como $0"}${tarjeta ? " · lo que debías" : ""}`,
  });
  const meses = (state.ledger || [])
    .map(({ month, transactions }) => ({ month, txns: (transactions || []).filter((txn) => txn.accountId === id && !blank(txn.amount)) }))
    .filter((row) => row.txns.length)
    .sort((a, b) => b.month.year - a.month.year || b.month.month - a.month.month || b.month.id - a.month.id)
    .map(({ month, txns }) => {
      const hijos = txns.filter((txn) => !(txn.date && txn.date > state.today)).sort(porFecha)
        .map((txn) => parte(nombreDe(txn), accountEffect(txn, tarjeta) / 100, 1, { nota: isTransfer(txn) ? "Transferencia" : GRUPOS[txn.section], ...refTxn(txn, month.id) }));
      const futuros = txns.length - hijos.length;
      return fila(`mes-${month.id}`, month.label, sumar(hijos), 1, "calculado", hijos, {
        origenLabel: [hijos.length ? "Anotado en Movimientos" : null, futuros ? `${futuros} con fecha futura, aún no ${futuros === 1 ? "cuenta" : "cuentan"}` : null].filter(Boolean).join(" · "),
      });
    });
  return cerrar("cuenta", tarjeta ? `${cuenta.name} · lo que debes` : cuenta.name, null, balanceHoy(cuenta) ?? 0, [inicial, ...meses], centsOf(balanceHoy(cuenta) ?? 0));
}

/** «Saldo sin tarjetas»: tus cuentas, por tipo, con lo que tienen hoy. */
export function trazaLiquido(state) {
  const rows = state?.accounts?.rows || [];
  const total = accountTotals(rows).liquid;
  const tipos = new Map();
  for (const row of rows) {
    if (isCardAccount(row)) continue;
    const tipo = TIPOS[row.kind] || "Otras";
    if (!tipos.has(tipo)) tipos.set(tipo, []);
    tipos.get(tipo).push(parte(row.name || "Cuenta sin nombre", balanceHoy(row) ?? 0, 1, { nota: "Saldo de hoy", href: hrefDe({ tipo: "cuenta", id: row.id }) }));
  }
  return cerrar("liquido", "Saldo sin tarjetas", null, total,
    [...tipos].map(([tipo, hijos]) => fila(tipo, tipo, sumar(hijos), 1, "cuentas", hijos)), centsOf(total));
}

/** Los límites del mes menos lo gastado en cada categoría. Null si no hay mes activo. */
export function trazaPresupuesto(state) {
  const resumen = simpleSummary(state);
  if (!resumen.hasMonth) return null;
  const limites = GASTO.flatMap((grupo) => (state.budget?.[grupo]?.lines || []).filter((line) => centsOf(line.monthlyAmount))
    .map((line) => parte(line.name || "Sin nombre", line.monthlyAmount, 1, {
      nota: [GRUPOS[grupo], line.week ? `Semana ${line.week}` : null].filter(Boolean).join(" · "),
      href: `#/presupuesto${line.week ? `/${line.week}` : ""}#budget-line-${encodeURIComponent(line.id)}`,
    })));
  const { month, transactions } = state.ledger.find((row) => row.month.id === state.activeMonth.id);
  const cuentas = new Map((state.accounts?.rows || []).map((row) => [row.id, row.name]));
  const categorias = new Map();
  for (const txn of transactions || []) {
    if (blank(txn.amount) || isTransfer(txn) || !GASTO.includes(txn.section)) continue;
    const clave = `${txn.section}|${txn.name || ""}`;
    if (!categorias.has(clave)) categorias.set(clave, []);
    categorias.get(clave).push(txn);
  }
  const gastado = [...categorias].map(([clave, txns]) => {
    const hijos = txns.sort(porFecha).map((txn) => parte(nombreDe(txn), txn.amount, -1, { nota: cuentas.get(txn.accountId) || "Sin cuenta", ...refTxn(txn, month.id) }));
    return fila(clave, `Gastado · ${txns[0].name || "Sin categoría"}`, -sumar(hijos), -1, "calculado", hijos, { origenLabel: GRUPOS[txns[0].section] });
  }).sort((a, b) => (a.cents ?? 0) - (b.cents ?? 0));
  return cerrar("presupuesto", `Presupuesto que te queda · ${month.label}`, null, resumen.left, [
    conDiferencia(fila("limites", "Límites del mes", resumen.budget, 1, "escrito", limites, { origenLabel: "Escritos por ti en Presupuesto" }), "Sin desglosar"),
    ...gastado,
  ], centsOf(resumen.left));
}
