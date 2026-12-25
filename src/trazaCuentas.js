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

// Igual que los widgets de Cuentas: un importe legado que no representa
// centavos exactos no se vuelve válido porque el motor redondeara su efecto.
const centavosValidos = (value) => typeof value === "number" && Number.isFinite(value)
  && Number.isSafeInteger(Math.round(value * 100)) && Math.abs(value * 100 - Math.round(value * 100)) <= 1e-6;
const cuentaHoy = (txn, hoy) => !(txn.date && txn.date > hoy);

// Revisamos las mismas filas que entran en el saldo registrado de hoy. No
// alteramos el motor, la cantidad original ni el efecto ya registrado.
function motivosCuenta(cuenta, txns, hoy) {
  const motivos = [];
  if (blank(cuenta.openingBalance)) motivos.push("Falta confirmar el saldo inicial");
  else if (!centavosValidos(cuenta.openingBalance)) motivos.push("Saldo inicial con precisión no válida");
  const malos = txns.filter((txn) => cuentaHoy(txn, hoy) && !blank(txn.amount) && !centavosValidos(txn.amount));
  if (malos.length) motivos.push(`${malos.length} movimiento(s) con precisión no válida`);
  return motivos;
}
/** Calidad de los saldos registrados para las filas de Cuentas/Patrimonio.
 * Las mismas razones de la hoja; un índice evita calcular todas las trazas.
 */
export function calidadSaldos(state) {
  const porCuenta = new Map();
  for (const bloque of state?.ledger || []) for (const txn of bloque.transactions || []) {
    if (!porCuenta.has(txn.accountId)) porCuenta.set(txn.accountId, []);
    porCuenta.get(txn.accountId).push(txn);
  }
  return new Map((state?.accounts?.rows || []).map(cuenta =>
    [cuenta.id, motivosCuenta(cuenta, porCuenta.get(cuenta.id) || [], state?.today)]));
}

function certeza(traza, motivos) {
  if (!motivos.length) return traza;
  // La igualdad del registro y la certeza de sus datos son independientes.
  // Se conserva la comprobación aritmética, pero la hoja no da el visto bueno.
  return { ...traza, cuadraRegistro: traza.cuadra, cuadra: false, partesCompletas: false,
    ilegible: true, provisional: motivos };
}


/** El saldo de hoy de una cuenta: el inicial y sus movimientos, mes a mes. */
export function trazaCuenta(state, id) {
  const cuenta = (state?.accounts?.rows || []).find((row) => row.id === id);
  if (!cuenta) return null;
  const tarjeta = isCardAccount(cuenta);
  const confirmado = !blank(cuenta.openingBalance);
  const inicialValido = centavosValidos(cuenta.openingBalance);
  const inicial = fila("inicial", "Saldo inicial", confirmado ? cuenta.openingBalance : 0, 1, "escrito", [], {
    origenLabel: `${!confirmado ? "Por confirmar: cuenta como $0 registrado" : !inicialValido ? "Precisión no válida: revisa el importe original " + String(cuenta.openingBalance) : "Escrito por ti en Cuentas"}${tarjeta ? " · lo que debías" : ""}`,
  });
  const bloques = (state.ledger || [])
    .map(({ month, transactions }) => ({ month, txns: (transactions || []).filter((txn) => txn.accountId === id && !blank(txn.amount)) }))
    .filter((row) => row.txns.length)
    .sort((a, b) => b.month.year - a.month.year || b.month.month - a.month.month || b.month.id - a.month.id);
  const meses = bloques.map(({ month, txns }) => {
      const hijos = txns.filter((txn) => cuentaHoy(txn, state.today)).sort(porFecha)
        .map((txn) => parte(nombreDe(txn), accountEffect(txn, tarjeta) / 100, 1, {
          nota: [isTransfer(txn) ? "Transferencia" : GRUPOS[txn.section],
            !centavosValidos(txn.amount) ? `Precisión no válida · original: ${String(txn.amount)}` : null].filter(Boolean).join(" · "),
          ...refTxn(txn, month.id),
        }));
      const futuros = txns.length - hijos.length;
      return fila(`mes-${month.id}`, month.label, sumar(hijos), 1, "calculado", hijos, {
        origenLabel: [hijos.length ? "Anotado en Movimientos" : null, futuros ? `${futuros} con fecha futura, aún no ${futuros === 1 ? "cuenta" : "cuentan"}` : null].filter(Boolean).join(" · "),
      });
    });
  return certeza(cerrar("cuenta", tarjeta ? `${cuenta.name} · lo que debes` : cuenta.name, null, balanceHoy(cuenta) ?? 0, [inicial, ...meses], centsOf(balanceHoy(cuenta) ?? 0)),
    motivosCuenta(cuenta, bloques.flatMap(bloque => bloque.txns), state.today));
}

/** «Saldo sin tarjetas»: tus cuentas, por tipo, con lo que tienen hoy. */
export function trazaLiquido(state) {
  const rows = state?.accounts?.rows || [];
  const total = accountTotals(rows).liquid;
  const tipos = new Map();
  const porCuenta = new Map();
  for (const bloque of state?.ledger || []) for (const txn of bloque.transactions || []) {
    if (!porCuenta.has(txn.accountId)) porCuenta.set(txn.accountId, []);
    porCuenta.get(txn.accountId).push(txn);
  }
  const motivos = [];
  for (const row of rows) {
    if (isCardAccount(row)) continue;
    const tipo = TIPOS[row.kind] || "Otras";
    if (!tipos.has(tipo)) tipos.set(tipo, []);
    const nombre = row.name || "Cuenta sin nombre";
    const razones = motivosCuenta(row, porCuenta.get(row.id) || [], state.today);
    motivos.push(...razones.map(razon => `${nombre}: ${razon}`));
    tipos.get(tipo).push(parte(nombre, balanceHoy(row) ?? 0, 1, {
      nota: ["Saldo de hoy", ...razones].join(" · "), href: hrefDe({ tipo: "cuenta", id: row.id }),
    }));
  }
  return certeza(cerrar("liquido", "Saldo sin tarjetas", null, total,
    [...tipos].map(([tipo, hijos]) => fila(tipo, tipo, sumar(hijos), 1, "cuentas", hijos)), centsOf(total)), [...new Set(motivos)]);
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
