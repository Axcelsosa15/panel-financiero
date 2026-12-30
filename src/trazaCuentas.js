import { ambiguousAccountLabels, AMOUNT_MAX } from "../server/fieldParsers.js";
/**
 * «¿De dónde sale?» del saldo de una cuenta, del saldo sin tarjetas y del
 * presupuesto que queda en el mes.
 *
 * Mismos renglones y mismas comprobaciones que Para gastar (trazabilidad.js):
 * aquí tampoco se calcula ninguna cifra. Se toma la que enseña la pantalla y
 * las listas con las que se sumó; si algo no suma, sale la diferencia.
 */
import { numericIdentityIndex, numericIdentityKey, uniqueNumericIdentity } from "../server/debtAccountLink.js";
import { accountEffect, assignToBudget } from "../server/finance.js";
import { centsOf as centavosRegistro, num as numeroRegistro } from "../server/financePrimitives.js";
import { FLOW_SECTIONS, isCardAccount, isTransfer } from "../server/ledgerRules.js";
import { accountTotals, balanceHoy } from "./cuentasStats.js";
import { validDate } from "./financialMap.js";
import { transferEvidenceGroups, transferEvidenceLookups, transferIdentityKey, verifiedTransferPair } from "./transferEvidence.js";
import { simpleSummary } from "./simple/simpleModel.js";
import { budgetLineEvidence, budgetNameUncertain, budgetLineDisplay } from "./presupuestoStats.js";
import { centsOf, cerrar, conDiferencia, fila, hrefDe, parte } from "./trazabilidad.js";
import { money } from "./format.js";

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
const inicialCuentaValido = value => centavosValidos(value) && Math.abs(value)<=AMOUNT_MAX;
const importeCuentaValido = value => centavosValidos(value) && value>=0 && value<=AMOUNT_MAX;
const cuentaHoy = (txn, hoy) => !(txn.date && txn.date > hoy);
const idValido = id => Number.isSafeInteger(id)&&id>0;
function identidades(cuentas, txns, lookup=transferEvidenceLookups(cuentas,txns)) {
  return {
    cuentaAmbigua:cuenta=>!idValido(cuenta.id)||lookup.accountFor({accountId:cuenta.id})!==cuenta,
    txnAmbigua:txn=>!idValido(txn.id)||lookup.duplicateTxn(txn),
  };
}

// Revisamos las mismas filas que entran en el saldo registrado de hoy. No
// alteramos el motor, la cantidad original ni el efecto ya registrado.
function motivosCuenta(cuenta, txns, hoy, repeatedLabels, transferenciasPendientes, identidad, referenciasPendientes) {
  const motivos = [];
  if(identidad.cuentaAmbigua(cuenta))motivos.push("Identidad de cuenta por confirmar");
  if(referenciasPendientes)motivos.push(`${referenciasPendientes} movimiento(s) con referencia de cuenta por confirmar`);
  const deHoy=txns.filter(t=>!validDate(t.date)||cuentaHoy(t,hoy));
  const ambiguos=deHoy.filter(identidad.txnAmbigua).length;
  if(ambiguos)motivos.push(`${ambiguos} movimiento(s) con identidad por confirmar`);
  const sinClasificar=deHoy.filter(t=>!isTransfer(t)&&!FLOW_SECTIONS.has(t.section)).length;
  if(sinClasificar)motivos.push(`${sinClasificar} movimiento(s) con clasificación por confirmar`);
  if(repeatedLabels.has(cuenta.id))motivos.push("Nombre de cuenta repetido; confirma si es una cuenta distinta");
  if (blank(cuenta.openingBalance)) motivos.push("Falta confirmar el saldo inicial");
  else if (!inicialCuentaValido(cuenta.openingBalance)) motivos.push("Saldo inicial con precisión no válida");
  const malos = txns.filter((txn) => cuentaHoy(txn, hoy) && !blank(txn.amount) && !importeCuentaValido(txn.amount));
  if (malos.length) motivos.push(`${malos.length} movimiento(s) con precisión no válida`);
  // The ledger includes undated amounts in the registered balance, and a
  // malformed date may be treated as past or future by its lexical cutoff.
  // That still explains the arithmetic, not whether it happened by today.
  const sinFecha = txns.filter(txn => blank(txn.date));
  const fechaInvalida = txns.filter(txn => !blank(txn.date) && !validDate(txn.date));
  const sinMonto = txns.filter(txn => blank(txn.amount) && (!validDate(txn.date) || cuentaHoy(txn, hoy)));
  if (sinFecha.length) motivos.push(`${sinFecha.length} movimiento(s) sin fecha: no se confirma si corresponde(n) a hoy`);
  if (fechaInvalida.length) motivos.push(`${fechaInvalida.length} movimiento(s) con fecha inválida: revisa su fecha real`);
  if (transferenciasPendientes) motivos.push(`${transferenciasPendientes} parte(s) de transferencia sin conciliar: efecto registrado, no confirmado`);
  if (sinMonto.length) motivos.push(`${sinMonto.length} movimiento(s) sin importe: no entra(n) en el saldo registrado`);
  return motivos;
}
/** Calidad de los saldos registrados para las filas de Cuentas/Patrimonio.
 * Las mismas razones de la hoja; un índice evita calcular todas las trazas.
 */
export function calidadSaldos(state) {
  const cuentas = state?.accounts?.rows || [];
  const txns = (state?.ledger || []).flatMap(bloque => bloque.transactions || []);
  const porCuenta = new Map(), pendientes = new Map(), referencias=new Map();
  for (const txn of txns) {
    if (!porCuenta.has(txn.accountId)) porCuenta.set(txn.accountId, []);
    porCuenta.get(txn.accountId).push(txn);
    // A legacy typed alias does not enter the canonical account's recorded
    // arithmetic. It does, however, invalidate confidence in that balance.
    if(!idValido(txn.accountId)&&(!validDate(txn.date)||cuentaHoy(txn,state?.today))) {
      const key=transferIdentityKey(txn.accountId),id=Number(key);
      if(idValido(id))referencias.set(key,(referencias.get(key)||0)+1);
    }
  }
  const lookup = transferEvidenceLookups(cuentas, txns);
  for (const legs of transferEvidenceGroups(txns,isTransfer).values()) {
    if (verifiedTransferPair(legs,{...lookup,validDate})) continue;
    // Record both legs as facts if available, but a broken pair cannot certify
    // either affected account's current balance. Future-only legs do not
    // contaminate today's balance (the projection presents its own warnings).
    for (const leg of legs) if (!validDate(leg.date) || cuentaHoy(leg,state?.today)) {
      const key=transferIdentityKey(leg.accountId);
      pendientes.set(key,(pendientes.get(key)||0)+1);
    }
  }
  const repeatedLabels=ambiguousAccountLabels(cuentas),identidad=identidades(cuentas,txns,lookup);
  return new Map(cuentas.map(cuenta =>
    [cuenta.id, motivosCuenta(cuenta, porCuenta.get(cuenta.id) || [], state?.today,repeatedLabels,pendientes.get(transferIdentityKey(cuenta.id)) || 0,identidad,referencias.get(transferIdentityKey(cuenta.id))||0)]));
}

function certeza(traza, motivos) {
  if (!motivos.length) return traza;
  // La igualdad del registro y la certeza de sus datos son independientes.
  // Se conserva la comprobación aritmética, pero la hoja no da el visto bueno.
  return { ...traza, cuadraRegistro: traza.cuadra, cuadra: false, partesCompletas: false,
    ilegible: true, provisional: motivos };
}


/** A missing whole figure is different from a broken arithmetic check.
 * Keep the same trace sheet, without claiming a numeric zero. */
function sinDatos(periodo, titulo, motivos) {
  return motivos.length ? { periodo, titulo, hasta: null, total: null, filas: [],
    sinDatos: true, cuadra: false, partesCompletas: false, provisional: motivos } : null;
}

/** El saldo de hoy de una cuenta: el inicial y sus movimientos, mes a mes. */
export function trazaCuenta(state, id) {
  const cuenta = (state?.accounts?.rows || []).find((row) => row.id === id);
  if (!cuenta) return null;
  const identidad=identidades(state.accounts?.rows||[],(state.ledger||[]).flatMap(bloque=>bloque.transactions||[]));
  const tarjeta = isCardAccount(cuenta);
  const confirmado = !blank(cuenta.openingBalance);
  const inicialValido = inicialCuentaValido(cuenta.openingBalance);
  const inicial = fila("inicial", "Saldo inicial", confirmado ? cuenta.openingBalance : 0, 1, "escrito", [], {
    origenLabel: `${!confirmado ? "Por confirmar: cuenta como $0 registrado" : !inicialValido ? "Precisión no válida: revisa el importe original " + String(cuenta.openingBalance) : "Escrito por ti en Cuentas"}${tarjeta ? " · lo que debías" : ""}`,
  });
  const bloques = (state.ledger || [])
    .map(({ month, transactions }) => ({ month, txns: (transactions || []).filter((txn) => txn.accountId === id) }))
    .filter((row) => row.txns.length)
    .sort((a, b) => b.month.year - a.month.year || b.month.month - a.month.month || b.month.id - a.month.id);
  const meses = bloques.map(({ month, txns }) => {
      const conMonto = txns.filter(txn => !blank(txn.amount));
      const hijos = conMonto.filter((txn) => cuentaHoy(txn, state.today)).sort(porFecha)
        .map((txn) => parte(nombreDe(txn), accountEffect(txn, tarjeta) / 100, 1, {
          nota: [isTransfer(txn) ? "Transferencia" : GRUPOS[txn.section],
            blank(txn.date) ? "Sin fecha: efecto registrado, no confirmado a hoy" : !validDate(txn.date) ? `Fecha inválida: ${String(txn.date).slice(0,60)}` : null,
            !importeCuentaValido(txn.amount) ? `Precisión no válida · original: ${String(txn.amount)}` : null,
            identidad.txnAmbigua(txn)?"Identidad por confirmar":null].filter(Boolean).join(" · "),
          href:identidad.txnAmbigua(txn)?null:refTxn(txn,month.id).href, fecha: validDate(txn.date) ? txn.date : null,
        }));
      const fuera = conMonto.filter(txn => !cuentaHoy(txn, state.today));
      const futuros = fuera.filter(txn => validDate(txn.date)).length;
      const invalidosFuera = fuera.length - futuros;
      return fila(`mes-${month.id}`, month.label, sumar(hijos), 1, "calculado", hijos, {
        origenLabel: [hijos.length ? "Anotado en Movimientos" : null, futuros ? `${futuros} con fecha futura, aún no ${futuros === 1 ? "cuenta" : "cuentan"}` : null,
          invalidosFuera ? `${invalidosFuera} con fecha inválida fuera del saldo registrado a hoy` : null].filter(Boolean).join(" · "),
      });
    }).filter(row=>row.origenLabel);
  return certeza(cerrar("cuenta", tarjeta ? `${cuenta.name} · lo que debes` : cuenta.name, null, balanceHoy(cuenta) ?? 0, [inicial, ...meses], centsOf(balanceHoy(cuenta) ?? 0)),
    calidadSaldos(state).get(cuenta.id) || []);
}

/** «Saldo sin tarjetas»: tus cuentas, por tipo, con lo que tienen hoy. */
export function trazaLiquido(state, tarjeta = undefined) {
  const rows = state?.accounts?.rows || [];
  const total = accountTotals(rows).liquid;
  const calidad=calidadSaldos(state),identidad=identidades(rows,[]);
  const tipos = new Map();
  const motivos = [];
  for (const row of rows) {
    if (isCardAccount(row)) continue;
    const tipo = TIPOS[row.kind] || "Otras";
    if (!tipos.has(tipo)) tipos.set(tipo, []);
    const nombre = row.name || "Cuenta sin nombre";
    const razones = calidad.get(row.id) || [];
    motivos.push(...razones.map(razon => `${nombre}: ${razon}`));
    tipos.get(tipo).push(parte(nombre, balanceHoy(row) ?? 0, 1, {
      nota: ["Saldo de hoy", ...razones].join(" · "), href: identidad.cuentaAmbigua(row)?null:hrefDe({ tipo: "cuenta", id: row.id }),
    }));
  }
  if (tarjeta === null) return sinDatos("liquido", "Saldo sin tarjetas", [...new Set(motivos)]);
  return certeza(cerrar("liquido", "Saldo sin tarjetas", null, total,
    [...tipos].map(([tipo, hijos]) => fila(tipo, tipo, sumar(hijos), 1, "cuentas", hijos)), centsOf(tarjeta ?? total)), [...new Set(motivos)]);
}

/** Los límites del mes menos lo gastado en cada categoría. Null si no hay mes activo. */
export function trazaPresupuesto(state) {
  const resumen = simpleSummary(state);
  if (!resumen.hasMonth) return null;
  const pendientes = new Set();
  const identityUncertain=budgetLineEvidence(state);
  if(GASTO.some(group=>(state.budget?.[group]?.lines||[]).some(identityUncertain)))pendientes.add("Hay límites del mes con identidad por confirmar.");
  if(GASTO.some(group=>(state.budget?.[group]?.lines||[]).some(budgetNameUncertain)))pendientes.add("Hay categorías del mes por identificar.");
  const montoRegistrado = value => centavosRegistro(numeroRegistro(value)) / 100;
  const notaLegado = value => blank(value) ? "Monto sin confirmar · no suma" : centavosValidos(value) ? (value < 0 ? "Importe negativo por revisar" : null)
    : typeof value !== "number" || !Number.isFinite(value)
      ? `Importe no numérico · no suma · original: ${String(value)}`
      : `Precisión no válida · original: ${String(value)}`;
  const limites = GASTO.flatMap((grupo) => (state.budget?.[grupo]?.lines || [])
    .filter(line => !blank(line.monthlyAmount) && (montoRegistrado(line.monthlyAmount) !== 0 || !centavosValidos(line.monthlyAmount)))
    .map(line => {
      if (!centavosValidos(line.monthlyAmount)) pendientes.add("Hay límites del mes con precisión no válida.");
      else if (line.monthlyAmount < 0) pendientes.add("Hay límites del mes con importe negativo.");
      return parte(budgetLineDisplay(line), montoRegistrado(line.monthlyAmount), 1, {
        nota: [GRUPOS[grupo], line.week ? `Semana ${line.week}` : null, notaLegado(line.monthlyAmount), identityUncertain(line)?"Identidad por confirmar":null].filter(Boolean).join(" · "),
        href: identityUncertain(line)?null:`#/presupuesto${line.week ? `/${line.week}` : ""}#budget-line-${encodeURIComponent(line.id)}`,
      });
    }));
  const { month, transactions } = state.ledger.find((row) => row.month.id === state.activeMonth.id);
  const {duplicateTxn}=transferEvidenceLookups([],state.ledger.flatMap(row=>row.transactions||[]));
  const cuentas = new Map((state.accounts?.rows || []).map((row) => [row.id, row.name]));
  const categorias = new Map();
  for (const txn of transactions || []) {
    if (isTransfer(txn) || !GASTO.includes(txn.section) || (blank(txn.amount) && !txn.name && !txn.notes)) continue;
    const clave = `${txn.section}|${txn.name || ""}`;
    if (!categorias.has(clave)) categorias.set(clave, []);
    categorias.get(clave).push(txn);
  }
  const gastado = [...categorias].map(([clave, txns]) => {
    const hijos = txns.sort(porFecha).map(txn => {
      if (blank(txn.amount)) pendientes.add("Hay movimientos del mes sin importe confirmado.");
      else if (!centavosValidos(txn.amount)) pendientes.add("Hay movimientos del mes con precisión no válida.");
      else if (txn.amount < 0) pendientes.add("Hay movimientos del mes con importe negativo.");
      if (!validDate(txn.date)) pendientes.add("Hay movimientos del mes con fecha sin confirmar.");
      if (duplicateTxn(txn)) pendientes.add("Hay movimientos del mes con identidad por confirmar.");
      return parte(nombreDe(txn), montoRegistrado(txn.amount), -1, {
        nota: [cuentas.get(txn.accountId) || "Sin cuenta", notaLegado(txn.amount), !validDate(txn.date)?"Fecha por confirmar":null, duplicateTxn(txn)?"Identidad por confirmar":null].filter(Boolean).join(" · "),
        ...refTxn(txn, month.id), href:duplicateTxn(txn)?null:refTxn(txn,month.id).href,
      });
    });
    return fila(clave, `Gastado · ${txns[0].name || "Sin categoría"}`, -sumar(hijos), -1, "calculado", hijos, { origenLabel: GRUPOS[txns[0].section] });
  }).sort((a, b) => (a.cents ?? 0) - (b.cents ?? 0));
  return certeza(cerrar("presupuesto", `Presupuesto que te queda · ${month.label}`, null, resumen.left, [
    conDiferencia(fila("limites", "Límites del mes", resumen.budget, 1, "escrito", limites, { origenLabel: "Escritos por ti en Presupuesto" }), "Sin desglosar"),
    ...gastado,
  ], centsOf(resumen.left)), [...pendientes]);
}

/** Margen de las líneas de una semana, no el flujo completo de esa semana.
 * Reutiliza la asignación del motor por movimiento/identidad de línea. Un
 * gasto fuera del límite semanal no entra en este margen; no se duplica
 * cuando se reparte entre líneas repetidas del mismo nombre. */
export function trazaPresupuestoSemana(state, week) {
  if (![1, 2, 3, 4].includes(week) || !state?.activeMonth) return null;
  const bucket = state.budgetWeeks?.find(row => row.week === week);
  const ledger = state.ledger?.find(row => row.month.id === state.activeMonth.id);
  if (!bucket || !ledger) return null;
  const pendientes = new Set();
  const {duplicateTxn}=transferEvidenceLookups([],state.ledger.flatMap(row=>row.transactions||[]));
  const lines = GASTO.flatMap(group => state.budget?.[group]?.lines || []);
  const seleccion = GASTO.flatMap(group => bucket.groups?.[group]?.lines || []);
  const identityUncertain=budgetLineEvidence(state);
  if(seleccion.some(identityUncertain))pendientes.add("Hay límites con identidad por confirmar.");
  if(seleccion.some(budgetNameUncertain))pendientes.add("Hay categorías por identificar.");
  const selectedIds = new Set(seleccion.map(line => line.id));
  const byName = new Map();
  for (const line of lines) {
    if (!line.name) continue;
    if (!byName.has(line.name)) byName.set(line.name, []);
    byName.get(line.name).push(line);
  }
  const limites = seleccion.map(line => {
    if (blank(line.monthlyAmount)) pendientes.add("Hay límites sin monto confirmado.");
    else if (!centavosValidos(line.monthlyAmount)) pendientes.add("Hay límites con precisión no válida.");
    else if (line.monthlyAmount < 0) pendientes.add("Hay límites con importe negativo.");
    return parte(budgetLineDisplay(line), centavosRegistro(numeroRegistro(line.monthlyAmount)) / 100, 1, {
      nota: [GRUPOS[line.group], identityUncertain(line)?"Identidad por confirmar":null, blank(line.monthlyAmount) ? "Monto sin confirmar · no suma" : !centavosValidos(line.monthlyAmount) ? `Original: ${String(line.monthlyAmount)}` : line.monthlyAmount < 0 ? "Importe negativo por revisar" : null].filter(Boolean).join(" · "),
      href: identityUncertain(line)?null:`#/presupuesto/${week}#budget-line-${encodeURIComponent(line.id)}`,
    });
  });
  const cuentas = new Map((state.accounts?.rows || []).map(row => [row.id, row.name]));
  const gastos = [];
  for (const txn of [...(ledger.transactions || [])].sort(porFecha)) {
    if (Number(txn.week) !== week || isTransfer(txn) || !GASTO.includes(txn.section) || !txn.name) continue;
    const possible = byName.get(txn.name) || [];
    if (!possible.some(line => selectedIds.has(line.id))) continue;
    if (duplicateTxn(txn)) pendientes.add("Hay movimientos con identidad por confirmar.");
    if (!validDate(txn.date)) pendientes.add("Hay movimientos con fecha sin confirmar.");
    if (blank(txn.amount)) {
      pendientes.add("Hay movimientos de categorías semanales sin importe; no entran en el margen.");
      gastos.push(parte(nombreDe(txn), 0, -1, {
        nota: [cuentas.get(txn.accountId) || "Sin cuenta", "Monto sin confirmar · no suma", duplicateTxn(txn)?"Identidad por confirmar":null].filter(Boolean).join(" · "),
        ...refTxn(txn, ledger.month.id), href:duplicateTxn(txn)?null:refTxn(txn,ledger.month.id).href,
      }));
      continue;
    }
    const allocated = assignToBudget(possible, [txn]).spentByLine;
    const weekly = [...allocated].filter(([id]) => selectedIds.has(id));
    if (!weekly.length) continue;
    const centavos = weekly.reduce((total, [, value]) => total + value, 0);
    if (!centavosValidos(txn.amount)) pendientes.add("Hay movimientos con precisión no válida.");
    else if (txn.amount < 0) pendientes.add("Hay movimientos con importe negativo.");
    gastos.push(parte(nombreDe(txn), centavos / 100, -1, {
      nota: [cuentas.get(txn.accountId) || "Sin cuenta", !centavosValidos(txn.amount) ? `Original: ${String(txn.amount)}` : txn.amount < 0 ? "Importe negativo por revisar" : null,!validDate(txn.date)?"Fecha por confirmar":null,duplicateTxn(txn)?"Identidad por confirmar":null].filter(Boolean).join(" · "),
      ...refTxn(txn, ledger.month.id), href:duplicateTxn(txn)?null:refTxn(txn,ledger.month.id).href,
    }));
  }
  const margin = (centavosRegistro(bucket.amount) - centavosRegistro(bucket.spent)) / 100;
  const planRow = fila("limites", `Límites de semana ${week}`, bucket.amount, 1, "escrito", limites, { origenLabel: "Escritos por ti en Presupuesto" });
  const spentRow = fila("gastado", "Gastado en límites semanales", bucket.spent, -1, "calculado", gastos, { origenLabel: "Movimientos asignados a estos límites, no todas las salidas reales" });
  // Una suma sin fuentes no puede dar el visto bueno si el motor tiene importe.
  if (!limites.length && bucket.amount !== 0) planRow.ilegible = true;
  if (!gastos.length && bucket.spent !== 0) spentRow.ilegible = true;
  return certeza(cerrar("presupuesto-semana", `Margen del plan · Semana ${week} · ${ledger.month.label}`, null, margin, [
    conDiferencia(planRow, "Sin desglosar"),
    conDiferencia(spentRow, "Sin desglosar"),
  ], centsOf(margin)), [...pendientes]);
}

/**
 * «Patrimonio neto»: lo que tienes menos lo que debes, con cada cuenta,
 * inversión, ahorro y deuda que entra. Las mismas filas y la misma regla que
 * `state.balance.netWorthToday` (server/finance.js): cuentas sin tarjeta a hoy,
 * valor actual de cada inversión, saldo de cada ahorro y lo que se debe de cada
 * deuda (nunca menos de cero). Un dato que falta no se vuelve cero en silencio:
 * esa fila se marca y la hoja no da el visto bueno.
 */
// Las partes del patrimonio, una sola vez para el neto, Capital y Deudas.
const valorLegible = (value) => !blank(value) && typeof value !== "boolean" && Number.isFinite(Number(value));
const registrado = (value) => centavosRegistro(value) / 100;
const notaPrecision = (value) => centavosValidos(value) ? null : "Precisión no válida · original: " + String(value);
const partesInversiones = (state) => (state?.investments?.rows || []).filter((row) => typeof row.currentValue === "number" && Number.isFinite(row.currentValue)).map((row) =>
  parte(row.name || "Inversión sin nombre", registrado(row.currentValue), 1, { nota: [row.accountName, "Valor de hoy, escrito por ti", notaPrecision(row.currentValue)].filter(Boolean).join(" · ") }));
const partesAhorros = (state) => (state?.savings?.rows || []).filter((row) => valorLegible(row.balance)).map((row) =>
  parte(row.name || "Ahorro sin nombre", registrado(Number(row.balance)), 1, { nota: ["Saldo escrito por ti", notaPrecision(row.balance)].filter(Boolean).join(" · ") }));
// Misma cifra que el neto (server/finance.js `owedAfterPayments`): el saldo
// guardado menos los pagos efectivos ya anotados cuando el motor lo conoce.
const debeTrasPagos = (row) => valorLegible(row.owedAfterPayments) ? Math.max(0, Number(row.owedAfterPayments)) : Math.max(0, Number(row.currentBalance));
const partesDeudas = (state, signo) => (state?.debts?.rows || []).filter((row) => valorLegible(row.currentBalance)).map((row) =>
  parte(row.name || "Deuda sin nombre", registrado(debeTrasPagos(row)), signo, {
    nota: [debeTrasPagos(row) > 0 ? "Lo que debes hoy" : "Saldada",
      centsOf(debeTrasPagos(row)) < centsOf(Math.max(0, Number(row.currentBalance))) ? `Saldo guardado ${money(Number(row.currentBalance))} menos los pagos anotados` : null,
      notaPrecision(row.currentBalance)].filter(Boolean).join(" · "), href: hrefDe({ tipo: "deuda", id: row.id }),
  }));
const filaInversiones = (hijos) => (hijos.length ? fila("inversiones", "Inversiones", sumar(hijos), 1, "escrito", hijos, { origenLabel: "Valor de hoy, escrito por ti en Capital" }) : null);
const filaAhorros = (hijos) => (hijos.length ? fila("ahorros", "Ahorro registrado", sumar(hijos), 1, "escrito", hijos, { origenLabel: "Escrito por ti en Capital" }) : null);

export function trazaPatrimonio(state, tarjeta = state?.balance?.netWorthToday ?? state?.balance?.netWorth) {
  const total = state?.balance?.netWorthToday ?? state?.balance?.netWorth;
  const liquido = trazaLiquido(state);
  const motivos = [...(liquido?.provisional || []), ...patrimonioIncompleto(state)];
  if (tarjeta === null) return sinDatos("patrimonio", "Patrimonio neto", [...new Set(motivos)]);
  if (total == null || !Number.isFinite(Number(total))) return null;
  const cuentas = (liquido?.filas || []).filter((row) => row.clave !== "diferencia").flatMap((row) => row.hijos);
  const deudas = partesDeudas(state, -1);
  const filas = [
    fila("cuentas", "Cuentas sin tarjeta", sumar(cuentas), 1, "cuentas", cuentas),
    filaInversiones(partesInversiones(state)),
    filaAhorros(partesAhorros(state)),
    deudas.length ? fila("deudas", "Menos lo que debes", sumar(deudas), 1, "escrito", deudas, { origenLabel: "Saldo de cada deuda en Pasivos" }) : null,
  ].filter(Boolean);
  // Lo que falta (sin valor, sin saldo, deuda incompleta…) lo dice como en la tarjeta.
  return certeza(cerrar("patrimonio", "Patrimonio neto", null, Number(total), filas, centsOf(tarjeta)), [...new Set(motivos)]);
}

/** «Inversiones y ahorro»: el valor de hoy de cada inversión y el saldo de cada ahorro. */
export function trazaCapital(state, tarjeta) {
  const inversiones = partesInversiones(state), ahorros = partesAhorros(state);
  const motivos = calidadPatrimonioDetalle(state).capital;
  if (tarjeta === null || (!inversiones.length && !ahorros.length)) return sinDatos("capital", "Inversiones y ahorro", motivos);
  const inv = centsOf(state?.balance?.investments ?? 0), ah = centsOf(state?.balance?.savings ?? 0);
  // Missing/invalid subtotals do not gain a numeric amount from Number(null).
  const total = inv == null || ah == null ? tarjeta : (inv + ah) / 100;
  if (total == null || !Number.isFinite(total)) return sinDatos("capital", "Inversiones y ahorro", motivos);
  return certeza(cerrar("capital", "Inversiones y ahorro", null, total, [filaInversiones(inversiones), filaAhorros(ahorros)].filter(Boolean), centsOf(tarjeta ?? total)), motivos);
}

/** «Deudas»: lo que debes hoy de cada deuda, con su flecha; nunca menos de cero. */
export function trazaDeudas(state, tarjeta) {
  const deudas = partesDeudas(state, 1);
  const motivos = calidadPatrimonioDetalle(state).deudas;
  if (tarjeta === null || !deudas.length) return sinDatos("deudas", "Deudas", motivos);
  const total = state?.balance?.debts;
  if (total == null || !Number.isFinite(Number(total))) return sinDatos("deudas", "Deudas", motivos);
  return certeza(cerrar("deudas", "Deudas", null, Number(total), [fila("deudas", "Lo que debes", sumar(deudas), 1, "escrito", deudas, { origenLabel: "Saldo de cada deuda en Pasivos" })], centsOf(tarjeta ?? total)), motivos);
}

/** Same missing-value reasons for the cards and their trace sheets. */
export function calidadPatrimonioDetalle(state) {
  const capital = [], deudas = [];
  const inversiones = state?.investments?.rows || [], ahorros = state?.savings?.rows || [], obligaciones = state?.debts?.rows || [];
  const sinValor = inversiones.filter(row => blank(row.currentValue));
  if (sinValor.length) capital.push(`${sinValor.length === 1 ? "1 inversión sin valor de hoy" : `${sinValor.length} inversiones sin valor de hoy`}: no entra${sinValor.length === 1 ? "" : "n"} · ${sinValor.map(row=>row.name || "Inversión sin nombre").join(", ")}`);
  const sinSaldo = ahorros.filter(row => blank(row.balance));
  if (sinSaldo.length) capital.push(`${sinSaldo.length === 1 ? "1 ahorro sin saldo" : `${sinSaldo.length} ahorros sin saldo`}: no entra${sinSaldo.length === 1 ? "" : "n"} · ${sinSaldo.map(row=>row.name || "Ahorro sin nombre").join(", ")}`);
  // PF-AUDIT-005: el banco ya bajó por lo ahorrado y Ahorros todavía no lo tiene.
  const sinSumar = state?.savings?.pendingLedger;
  if (sinSumar?.count > 0) capital.push(`${Number(sinSumar.amount).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 })} de ahorro anotado (${sinSumar.count === 1 ? "1 movimiento" : `${sinSumar.count} movimientos`}${sinSumar.sinFirma ? " de este mes" : ""}) no figura en Ahorros: el patrimonio sale bajo hasta que guardes el saldo del ahorro`);
  const sinDeuda = obligaciones.filter(row => blank(row.currentBalance));
  if (sinDeuda.length) deudas.push(`${sinDeuda.map(row=>row.name || "Deuda sin nombre").join(", ")}: falta lo que debes; no se resta`);
  for(const [rows, campo, motivos, sinNombre] of [
    [inversiones, "currentValue", capital, "Inversión sin nombre"],
    [ahorros, "balance", capital, "Ahorro sin nombre"],
    [obligaciones, "currentBalance", deudas, "Deuda sin nombre"],
  ]) for(const row of rows){
    if (blank(row[campo])) continue;
    if (!valorLegible(row[campo]) || (campo === "currentValue" && typeof row[campo] !== "number")) {
      motivos.push(`${row.name || sinNombre}: importe no válido; no se confirma`);
    } else if (!centavosValidos(row[campo])) motivos.push(`${row.name || sinNombre}: precisión no válida`);
  }
  return { capital, deudas };
}

/** Un saldo de tarjeta es una evidencia de pasivo, no otro pasivo para sumar.
 * Sólo se confirma si la identidad, saldo al corte y vínculo explícito cuadran. */
export function tarjetasPorConciliar(state) {
  const cuentas = state?.accounts?.rows || [], deudas = state?.debts?.rows || [];
  const cuentaIndex = numericIdentityIndex(cuentas), deudaIndex = numericIdentityIndex(deudas);
  const calidad = calidadSaldos(state);
  return cuentas.filter(isCardAccount).filter(cuenta => {
    if (!uniqueNumericIdentity(cuentaIndex, cuenta.id) || calidad.get(cuenta.id)?.length) return true;
    const saldo = Object.hasOwn(cuenta,"balanceToday")?cuenta.balanceToday:cuenta.balance;
    if (!centavosValidos(saldo) || !centavosValidos(cuenta.openingBalance)) return true;
    const links = deudas.filter(row => numericIdentityKey(row.accountId) === cuenta.id);
    if (!links.length) return saldo !== 0;
    const deuda = links[0];
    return links.length !== 1 || deuda.accountId !== cuenta.id || !uniqueNumericIdentity(deudaIndex, deuda.id)
      || !centavosValidos(deuda.currentBalance) || centsOf(saldo) !== centsOf(deuda.currentBalance);
  });
}

function patrimonioIncompleto(state) {
  const {capital, deudas} = calidadPatrimonioDetalle(state);
  return [...capital,...deudas,...tarjetasPorConciliar(state).map(row=>`${row.name || "Tarjeta sin nombre"}: tarjeta por conciliar con Pasivos; no se confirma el patrimonio`)];
}
