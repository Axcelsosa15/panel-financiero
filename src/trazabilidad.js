/**
 * «¿De dónde sale?»: cada cifra de Para gastar, abierta en sus partes.
 *
 * No calcula nada nuevo. Toma lo que ya devolvió disponibilidad() (el
 * desglose y sus fuentes) y lo pone en renglones: cada renglón dice si viene
 * de tus cuentas, de un pago con fecha, de lo que escribiste en Cheque o de un
 * cálculo, y lleva el enlace a su origen cuando lo tiene.
 *
 * Lo único que hace es comprobar:
 *  - que los renglones sumen la cifra al centavo,
 *  - que las partes de cada renglón sumen el renglón,
 *  - y que esa cifra sea la misma que enseña la tarjeta.
 * Si algo no cuadra, la diferencia sale como su propio renglón, a la vista,
 * y `cuadra` es false. verify-trazabilidad.js no deja publicar si eso pasa en
 * sus hogares de prueba.
 *
 * Nunca se cae por un dato raro: un importe que no es un número, una lista que
 * falta o un nombre vacío se leen como «dato ilegible» y no cuadran, en vez de
 * romper la hoja o sumar NaN.
 */
import { roundHalfAway } from "../server/finance.js";

/** Centavos de un importe, o null si no es un número de verdad. */
export function centsOf(value) {
  if (value == null || value === "" || typeof value === "boolean") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.round(roundHalfAway(n, 2) * 100);
}
const dollars = (n) => n / 100;
const lista = (value) => (Array.isArray(value) ? value : []);
const texto = (value, otro) => (typeof value === "string" && value.trim() ? value.trim() : otro);
const fechaISO = (value) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null);
/** Suma en centavos; null si alguna parte es ilegible. */
function suma(rows) {
  let total = 0;
  for (const row of rows) {
    if (row.cents == null) return null;
    total += row.cents;
  }
  return total;
}

/** A dónde lleva cada origen. Rutas del panel clásico: el marco nuevo las traduce solo. */
export function hrefDe(ref) {
  if (!ref || typeof ref !== "object") return null;
  const id = ref.id == null || ref.id === "" ? null : encodeURIComponent(String(ref.id));
  const mes = ref.monthId == null || ref.monthId === "" ? null : encodeURIComponent(String(ref.monthId));
  if (ref.tipo === "transferencia") {
    const txn = ref.txnId == null ? null : encodeURIComponent(String(ref.txnId));
    return mes && txn ? `#/mes/${mes}#mov-${txn}` : "#/cuentas#transferencia";
  }
  if (!id) return null;
  if (ref.tipo === "cuenta") return `#/cuentas#cuenta-${id}`;
  if (ref.tipo === "deuda") return `#/deudas#deuda-${id}`;
  if (ref.tipo === "fijo") return `#/presupuesto#budget-line-${id}`;
  if (ref.tipo === "movimiento") return mes ? `#/mes/${mes}#mov-${id}` : null;
  return null;
}

const ORIGEN = Object.freeze({
  cuentas: "De tus cuentas",
  pagos: "Pagos con fecha",
  escrito: "Escrito por ti en Cheque",
  cheque: "Tu cheque en Cheque",
  calculado: "Calculado",
});

function quePago(ref) {
  if (!ref || typeof ref !== "object") return null;
  if (ref.tipo === "deuda") return ref.atraso ? "Deuda atrasada" : "Deuda";
  if (ref.tipo === "fijo") return ref.atraso ? "Gasto fijo vencido" : "Gasto fijo";
  if (ref.tipo === "movimiento") return ref.transferPending ? "Transferencia por revisar" : "Anotado en Movimientos";
  if (ref.tipo === "transferencia") return "Transferencia";
  if (ref.tipo === "extraDeuda") return "Pago extra del plan de deudas";
  return null;
}

/** Una parte de un renglón. Lleva los centavos para sumar sin redondeos de más. */
export function parte(label, value, signo, extra = {}) {
  const c = centsOf(value);
  const signed = c == null ? null : signo * c || 0;
  return { label, cents: signed, monto: signed == null ? null : dollars(signed), ...(c == null ? { ilegible: true } : {}), ...extra };
}

/** Un renglón con sus partes. `signo` −1 para lo que se resta. */
export function fila(clave, label, value, signo, origen, hijos = [], extra = {}) {
  return { ...parte(label, value, signo), clave, origen, origenLabel: ORIGEN[origen], hijos, ...extra };
}

/**
 * Si las partes no suman el renglón, la diferencia va como una parte más,
 * marcada. Nada se esconde para que «cuadre».
 */
export function conDiferencia(row, etiqueta, { explicada = false } = {}) {
  if (!row.hijos.length) return row;
  const partes = suma(row.hijos);
  if (partes == null || row.cents == null) return { ...row, ilegible: true };
  const resto = row.cents - partes;
  if (!resto) return row;
  const extra = { label: etiqueta, cents: resto, monto: dollars(resto), ...(explicada ? { escrito: true } : { diferencia: true }) };
  return { ...row, [explicada ? "ajuste" : "diferencia"]: dollars(resto), hijos: [...row.hijos, extra] };
}

/**
 * Las listas de partes tienen que venir como lista. Si faltan o llegan con
 * otra forma, el renglón no se puede explicar y se dice, en vez de enseñarlo
 * sin partes como si no tuviera.
 */
const formaRota = (value) => !Array.isArray(value);

export function saldo(desglose, fuentes) {
  const rota = formaRota(fuentes.cuentas);
  const hijos = lista(fuentes.cuentas).map((cuenta) => parte(texto(cuenta?.nombre, "Cuenta sin nombre"), cuenta?.monto, 1, {
    nota: cuenta?.tipo === "efectivo" ? "Efectivo · saldo de hoy" : "Banco · saldo de hoy",
    href: hrefDe({ tipo: "cuenta", id: cuenta?.id }),
  }));
  // Si cambiaste el saldo a mano en Cheque, la cifra usa el tuyo: la parte
  // que no viene de las cuentas se dice, con su monto.
  const row = conDiferencia(fila("saldo", "Saldo real hoy", desglose.saldo, 1, "cuentas", hijos), "Cambiado a mano en Cheque", { explicada: true });
  if (rota) return { ...row, ilegible: true };
  return row.ajuste ? { ...row, origen: "escrito", origenLabel: ORIGEN.escrito } : row;
}

/**
 * Cuándo se reserva un pago y cuándo es de verdad no siempre coinciden: un
 * vencido se reserva hoy, y un pago anotado para después se reserva el día
 * que vence lo que paga. Si difieren, la parte lleva las dos fechas.
 */
function otraFecha(ref, fecha) {
  const suya = fechaISO(ref?.date);
  if (!suya || !fecha || suya === fecha) return {};
  if (ref.tipo === "movimiento") return { fechaOrigen: suya, fechaOrigenLabel: "Anotado para el" };
  if (ref.tipo === "deuda" || ref.tipo === "fijo") return { fechaOrigen: suya, fechaOrigenLabel: suya < fecha ? "Vencía el" : "Vence el" };
  return {};
}

export function salidas(value, fuentes) {
  const hijos = lista(fuentes.salidas).map((item) => {
    const fecha = fechaISO(item?.fecha);
    return parte(texto(item?.nombre, "Pago sin nombre"), item?.monto, -1, {
      fecha, nota: quePago(item?.ref), href: hrefDe(item?.ref), ...otraFecha(item?.ref, fecha),
    });
  });
  const row = conDiferencia(fila("compromisos", "Compromisos por vencer", value, -1, "pagos", hijos), "Sin desglosar");
  return formaRota(fuentes.salidas) ? { ...row, ilegible: true } : row;
}

function gastos(label, value, fuentes, { semanal = 0, cobros = 0 } = {}) {
  const tuyos = fuentes.gastos || {};
  const veces = Number.isInteger(cobros) && cobros > 0 ? cobros : 0;
  const porSemana = centsOf(semanal);
  const hijos = [
    parte("Gastos por registrar", tuyos.essentials, -1),
    centsOf(tuyos.extra) ? parte("Gasto extra", tuyos.extra, -1) : null,
    veces && porSemana ? parte(`Gasto por semana × ${veces} ${veces === 1 ? "cobro" : "cobros"}`, dollars(porSemana * veces), -1) : null,
  ].filter(Boolean);
  return conDiferencia(fila("gastos", label, value, -1, "escrito", hijos.length > 1 ? hijos : []), "Sin desglosar");
}

function despues(value, bajo) {
  const c = centsOf(value);
  if (c != null && c <= 0) return null;
  const punto = bajo && fechaISO(bajo.fecha) && centsOf(bajo.saldo) != null && centsOf(bajo.protegido) != null ? bajo : null;
  return fila("despues", "Reservado: pagos de después", value, -1, "calculado", [], {
    bajo: punto,
    nota: "Lo que hay que dejar hoy para que un pago posterior no baje tu saldo del protegido.",
  });
}

/**
 * Cierra la traza: total, renglón de diferencia si hace falta y el veredicto.
 * `tarjeta` es lo que enseña la tarjeta (monto, o −falta), en centavos.
 */
export function cerrar(periodo, titulo, hasta, neto, filas, tarjeta) {
  const total = centsOf(neto);
  const visto = suma(filas);
  const ilegible = total == null || visto == null || filas.some((row) => row.ilegible || row.hijos.some((h) => h.ilegible));
  const resto = ilegible ? 0 : total - visto;
  const todas = resto ? [...filas, { clave: "diferencia", label: "Diferencia sin explicar", cents: resto, monto: dollars(resto), origen: "calculado", origenLabel: ORIGEN.calculado, hijos: [], diferencia: true }] : filas;
  const coincide = total != null && tarjeta != null && total === tarjeta;
  return {
    periodo, titulo, hasta: fechaISO(hasta), total: total == null ? null : dollars(total), filas: todas,
    cuadra: !ilegible && !resto && coincide,
    partesCompletas: !ilegible && !todas.some((row) => row.diferencia),
    ilegible, coincideConTarjeta: coincide,
  };
}

/** Lo que enseña la tarjeta para un periodo, en centavos con signo. */
function cifraDeTarjeta(periodo) {
  const monto = centsOf(periodo?.monto);
  const falta = centsOf(periodo?.falta ?? 0);
  return monto == null || falta == null ? null : monto - falta;
}

/** La semana: de hoy al cobro. */
function semana(data) {
  const { desglose: d, fuentes } = data.semana;
  const filas = [
    saldo(d, fuentes),
    salidas(d.compromisos, fuentes),
    gastos("Reservado: gastos por registrar y extra", d.gastos, fuentes),
    fila("protegido", "Reservado: saldo protegido", d.protegido, -1, "escrito"),
    despues(d.despues, fuentes.bajo),
  ].filter(Boolean);
  return cerrar("semana", "Esta semana", data.semana.hasta, d.neto, filas, cifraDeTarjeta(data.semana));
}

/** El mes: con los cheques que llegan antes de fin de mes. */
function mes(data) {
  const { desglose: d, fuentes } = data.mes;
  const cobrosRotos = formaRota(fuentes.cobros);
  const cobros = lista(fuentes.cobros).map((row) => parte("Cobro", row?.monto, 1, { fecha: fechaISO(row?.fecha), nota: "Proyección de tu cheque", href: "#/cheque" }));
  const filas = [
    saldo(d, fuentes),
    centsOf(d.porCobrar) !== 0 ? { ...conDiferencia(fila("porCobrar", "Por cobrar (proyección)", d.porCobrar, 1, "cheque", cobros), "Sin desglosar"), ...(cobrosRotos ? { ilegible: true } : {}) } : null,
    salidas(d.compromisos, fuentes),
    gastos("Reservado: gastos del mes", d.gastos, fuentes, fuentes.gastos || {}),
    fila("protegido", "Reservado: saldo protegido", d.protegido, -1, "escrito"),
    despues(d.despues, fuentes.bajo),
  ].filter(Boolean);
  return cerrar("mes", "Este mes", data.mes.hasta, d.neto, filas, cifraDeTarjeta(data.mes));
}

/**
 * Hoy no es una resta: es la parte del día de la semana. Los pasos van en
 * orden y se comprueban uno a uno, con el redondeo al centavo a la vista.
 */
function hoy(data) {
  const d = data.hoy.desglose;
  const semanaC = centsOf(d.semana);
  const gastado = centsOf(d.gastado);
  const parteC = centsOf(d.parte);
  const dias = Number.isInteger(d.dias) && d.dias > 0 ? d.dias : null;
  const gastos = lista(data.hoy.fuentes?.gastos).map((row) => {
    const g = parte(texto(row?.nombre, "Gasto sin nombre"), row?.monto, -1, { href: hrefDe({ tipo: "movimiento", id: row?.id, monthId: row?.monthId }) });
    return { ...g, nota: g.cents == null ? "Gasto de hoy · su importe no se puede leer y no cuenta" : "Gasto de hoy" };
  });
  // Un gasto ilegible no cuenta (como en el saldo): la cuenta cuadra con los
  // demás, y la hoja lo marca para que lo arregles.
  const legibles = gastos.filter((row) => row.cents != null);
  const ilegibles = gastos.length - legibles.length;
  const tarjeta = centsOf(data.hoy.monto);
  if (semanaC == null || gastado == null || parteC == null || dias == null || suma(legibles) == null) {
    return { periodo: "hoy", titulo: "Hoy", total: tarjeta == null ? null : dollars(tarjeta), pasos: [], cuadra: false, ilegible: true };
  }
  const base = semanaC + gastado;
  const resto = base - parteC * dias;
  const neto = Math.min(parteC - gastado, Math.max(0, semanaC));
  const pasos = [
    { label: "Para gastar esta semana", monto: dollars(semanaC) },
    gastado ? { label: "Más lo que ya gastaste hoy", monto: dollars(gastado), nota: "Vuelve antes de repartir, para no encoger también mañana" } : null,
    { label: `Repartido entre ${dias} ${dias === 1 ? "día" : "días"} hasta el cobro`, monto: dollars(parteC), nota: resto ? `Por día, sin fracciones de centavo: ${resto === 1 ? "sobra 1 centavo, que se queda" : `sobran ${resto} centavos, que se quedan`} en la semana` : "Por día" },
    gastado ? { label: "Menos lo que ya gastaste hoy", monto: dollars(-gastado), hijos: legibles } : null,
    ilegibles ? { label: ilegibles === 1 ? "Un gasto de hoy no cuenta" : `${ilegibles} gastos de hoy no cuentan`, monto: null, ilegible: true, nota: "Su importe no se puede leer: ábrelo y corrígelo", hijos: gastos.filter((row) => row.cents == null) } : null,
    neto < parteC - gastado ? { label: "Nunca más que la semana", monto: dollars(neto), nota: "La semana tiene menos que la parte del día" } : null,
    // La tarjeta nunca enseña un «hoy» negativo: el paso que lo lleva a cero se ve.
    neto < 0 ? { label: "Ya pasaste tu parte de hoy", monto: 0, cero: true, nota: "Se muestra en cero, no en negativo. Lo de más ya bajó la semana." } : null,
  ].filter(Boolean);
  const cuadra = neto === centsOf(d.neto)
    && Math.floor(base / dias) === parteC
    && suma(legibles) === -gastado
    && tarjeta === Math.max(0, neto);
  // Mañana, si hoy no gastas más y nada más cambia: lo de hoy ya bajó la
  // semana y mañana no hay nada «ya gastado» que devolver, así que la semana
  // se reparte entre un día menos. El último día antes del cobro no hay mañana.
  const manana = dias >= 2 && semanaC > 0 ? Math.min(Math.floor(semanaC / (dias - 1)), semanaC) : null;
  return { periodo: "hoy", titulo: "Hoy", total: dollars(Math.max(0, neto)), neto: dollars(neto), pasos, cuadra, ilegible: ilegibles > 0, partesCompletas: ilegibles === 0, manana: manana == null ? null : dollars(manana) };
}

/**
 * @param data     lo que devuelve disponibilidad()
 * @param periodo  "hoy" | "semana" | "mes"
 * @returns la traza, o null si ese periodo no tiene cifra o no trae con qué explicarla.
 */
export function trazar(data, periodo) {
  if (!data || typeof data !== "object") return null;
  const p = data[periodo];
  if (!p || typeof p !== "object" || p.monto == null) return null;
  let traza = null;
  if (periodo === "semana" || periodo === "mes") {
    if (!p.desglose || !p.fuentes) return null;
    traza = periodo === "semana" ? semana(data) : mes(data);
  } else if (periodo === "hoy" && p.desglose && data.semana?.monto != null) traza = hoy(data);
  return traza ? { ...traza, provisional: provisional(data) } : null;
}

/**
 * Cuadrar al centavo no hace firme una cifra provisional: la hoja repite por
 * qué lo es (lo mismo que dice la tarjeta), para no leer «✓» como «seguro».
 */
function provisional(data) {
  // Los previstos ya tienen sus renglones en la tarjeta; aquí solo lo que falta o no cuadra en los datos.
  return lista(data.motivos).filter((row) => typeof row === "string" && row.trim()).map((row) => row.trim()).slice(0, 4);
}

/**
 * Lo mismo, pero sin poder romper la pantalla: si algo falla, null (la cifra
 * se queda como texto) y el error se avisa a `alFallar`.
 */
export function trazarSeguro(data, periodo, alFallar) {
  try {
    return trazar(data, periodo);
  } catch (error) {
    try { alFallar?.(error); } catch { /* avisar nunca rompe nada */ }
    return null;
  }
}
