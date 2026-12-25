/**
 * «¿De dónde sale?»: cada cifra de Para gastar, abierta en sus partes.
 *
 * No calcula nada nuevo. Toma lo que ya devolvió disponibilidad() (el
 * desglose y sus fuentes) y lo pone en renglones: cada renglón dice si viene
 * de tus cuentas, de un pago con fecha, de lo que escribiste en Cheque o de un
 * cálculo, y lleva el enlace a su origen cuando lo tiene.
 *
 * Lo único que hace es comprobar: que los renglones sumen la cifra al centavo
 * y que las partes de cada renglón sumen el renglón. Si algo no cuadra, la
 * diferencia sale como su propio renglón, a la vista, y `cuadra` es false.
 * verify-trazabilidad.js no deja publicar si eso pasa en sus hogares.
 */
import { roundHalfAway } from "../server/finance.js";

const cents = (n) => Math.round(roundHalfAway(Number(n) || 0, 2) * 100);
const dollars = (n) => n / 100;
const suma = (rows) => rows.reduce((total, row) => total + cents(row.monto), 0);

/** A dónde lleva cada origen. Rutas del panel clásico: el marco nuevo las traduce solo. */
export function hrefDe(ref) {
  if (!ref || ref.id == null) return null;
  if (ref.tipo === "cuenta") return `#/cuentas#cuenta-${ref.id}`;
  if (ref.tipo === "deuda") return `#/deudas#deuda-${ref.id}`;
  if (ref.tipo === "fijo") return `#/presupuesto#budget-line-${ref.id}`;
  if (ref.tipo === "movimiento") return ref.monthId != null ? `#/mes/${ref.monthId}#mov-${ref.id}` : null;
  if (ref.tipo === "transferencia") return ref.monthId != null && ref.txnId != null ? `#/mes/${ref.monthId}#mov-${ref.txnId}` : "#/cuentas#transferencia";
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
  if (!ref) return null;
  if (ref.tipo === "deuda") return ref.atraso ? "Deuda atrasada" : "Deuda";
  if (ref.tipo === "fijo") return ref.atraso ? "Gasto fijo vencido" : "Gasto fijo";
  if (ref.tipo === "movimiento") return "Anotado en Movimientos";
  if (ref.tipo === "transferencia") return "Transferencia";
  return null;
}

/** Un renglón con sus partes. `signo` −1 para lo que se resta. */
function fila(clave, label, monto, signo, origen, hijos = [], extra = {}) {
  return { clave, label, monto: dollars(signo * cents(monto)), origen, origenLabel: ORIGEN[origen], hijos, ...extra };
}

/**
 * Si las partes no suman el renglón, la diferencia va como una parte más,
 * marcada. Nada se esconde para que «cuadre».
 */
function conDiferencia(row, etiqueta, { explicada = false } = {}) {
  if (!row.hijos.length) return row;
  const resto = cents(row.monto) - suma(row.hijos);
  if (!resto) return row;
  const parte = { label: etiqueta, monto: dollars(resto), ...(explicada ? { escrito: true } : { diferencia: true }) };
  return { ...row, [explicada ? "ajuste" : "diferencia"]: dollars(resto), hijos: [...row.hijos, parte] };
}

function saldo(desglose, fuentes) {
  const hijos = fuentes.cuentas.map((cuenta) => ({
    label: cuenta.nombre, nota: cuenta.tipo === "efectivo" ? "Efectivo · saldo de hoy" : "Banco · saldo de hoy",
    monto: cuenta.monto, href: hrefDe({ tipo: "cuenta", id: cuenta.id }),
  }));
  // Si cambiaste el saldo a mano en Cheque, la cifra usa el tuyo: la parte
  // que no viene de las cuentas se dice, con su monto.
  const row = conDiferencia(fila("saldo", "Saldo real hoy", desglose.saldo, 1, "cuentas", hijos), "Cambiado a mano en Cheque", { explicada: true });
  return row.ajuste ? { ...row, origen: "escrito", origenLabel: ORIGEN.escrito } : row;
}

function salidas(monto, fuentes) {
  const hijos = fuentes.salidas.map((item) => ({
    label: item.nombre, fecha: item.fecha, nota: quePago(item.ref), monto: dollars(-cents(item.monto)), href: hrefDe(item.ref),
  }));
  return conDiferencia(fila("compromisos", "Compromisos por vencer", monto, -1, "pagos", hijos), "Sin desglosar");
}

function gastos(label, monto, fuentes, { semanal = 0, cobros = 0 } = {}) {
  const hijos = [
    { label: "Gastos hasta cobrar", monto: dollars(-cents(fuentes.gastos.essentials)) },
    cents(fuentes.gastos.extra) ? { label: "Gasto extra", monto: dollars(-cents(fuentes.gastos.extra)) } : null,
    cobros && cents(semanal) ? { label: `Gasto por semana × ${cobros} ${cobros === 1 ? "cobro" : "cobros"}`, monto: dollars(-cents(semanal) * cobros) } : null,
  ].filter(Boolean);
  return conDiferencia(fila("gastos", label, monto, -1, "escrito", hijos.length > 1 ? hijos : []), "Sin desglosar");
}

function despues(monto, bajo) {
  if (!(cents(monto) > 0)) return null;
  return fila("despues", "Reservado: pagos de después", monto, -1, "calculado", [], {
    bajo: bajo || null,
    nota: "Lo que hay que dejar hoy para que un pago posterior no baje tu saldo del protegido.",
  });
}

function cerrar(periodo, titulo, hasta, neto, filas) {
  const total = cents(neto);
  const visto = suma(filas);
  const sinCuadrar = filas.some((row) => row.diferencia);
  const resto = total - visto;
  const todas = resto ? [...filas, { clave: "diferencia", label: "Diferencia sin explicar", monto: dollars(resto), origen: "calculado", origenLabel: ORIGEN.calculado, hijos: [], diferencia: true }] : filas;
  return { periodo, titulo, hasta, total: dollars(total), filas: todas, cuadra: !resto, partesCompletas: !sinCuadrar };
}

/** La semana: de hoy al cobro. */
function semana(data) {
  const { desglose: d, fuentes } = data.semana;
  const filas = [
    saldo(d, fuentes),
    salidas(d.compromisos, fuentes),
    gastos("Reservado: gastos hasta cobrar", d.gastos, fuentes),
    fila("protegido", "Reservado: saldo protegido", d.protegido, -1, "escrito"),
    despues(d.despues, fuentes.bajo),
  ].filter(Boolean);
  return cerrar("semana", "Esta semana", data.semana.hasta, d.neto, filas);
}

/** El mes: con los cheques que llegan antes de fin de mes. */
function mes(data) {
  const { desglose: d, fuentes } = data.mes;
  const cobros = fuentes.cobros.map((row) => ({ label: "Cobro", fecha: row.fecha, nota: "Proyección de tu cheque", monto: row.monto, href: "#/cheque" }));
  const filas = [
    saldo(d, fuentes),
    cents(d.porCobrar) ? conDiferencia(fila("porCobrar", "Por cobrar (proyección)", d.porCobrar, 1, "cheque", cobros), "Sin desglosar") : null,
    salidas(d.compromisos, fuentes),
    gastos("Reservado: gastos del mes", d.gastos, fuentes, fuentes.gastos),
    fila("protegido", "Reservado: saldo protegido", d.protegido, -1, "escrito"),
    despues(d.despues, fuentes.bajo),
  ].filter(Boolean);
  return cerrar("mes", "Este mes", data.mes.hasta, d.neto, filas);
}

/**
 * Hoy no es una resta: es la parte del día de la semana. Los pasos van en
 * orden y se comprueban uno a uno, con el redondeo al centavo a la vista.
 */
function hoy(data) {
  const d = data.hoy.desglose;
  const base = cents(d.semana) + cents(d.gastado);
  const parte = cents(d.parte);
  const resto = base - parte * d.dias;
  const neto = Math.min(parte - cents(d.gastado), Math.max(0, cents(d.semana)));
  const gastos = data.hoy.fuentes.gastos.map((row) => ({
    label: row.nombre, nota: "Gasto de hoy", monto: dollars(-cents(row.monto)), href: hrefDe({ tipo: "movimiento", id: row.id, monthId: row.monthId }),
  }));
  const pasos = [
    { label: "Para gastar esta semana", monto: d.semana },
    cents(d.gastado) ? { label: "Más lo que ya gastaste hoy", monto: d.gastado, nota: "Vuelve antes de repartir, para no encoger también mañana" } : null,
    { label: `Repartido entre ${d.dias} ${d.dias === 1 ? "día" : "días"} hasta el cobro`, monto: d.parte, nota: resto ? `Por día, sin fracciones de centavo: ${resto === 1 ? "sobra 1 centavo, que se queda" : `sobran ${resto} centavos, que se quedan`} en la semana` : "Por día" },
    cents(d.gastado) ? { label: "Menos lo que ya gastaste hoy", monto: dollars(-cents(d.gastado)), hijos: gastos } : null,
    neto < parte - cents(d.gastado) ? { label: "Nunca más que la semana", monto: dollars(neto), nota: "La semana tiene menos que la parte del día" } : null,
  ].filter(Boolean);
  const cuadra = neto === cents(d.neto) && Math.floor(base / d.dias) === parte && suma(gastos) === -cents(d.gastado);
  return { periodo: "hoy", titulo: "Hoy", total: dollars(Math.max(0, neto)), neto: dollars(neto), pasos, cuadra };
}

/**
 * @param data     lo que devuelve disponibilidad()
 * @param periodo  "hoy" | "semana" | "mes"
 * @returns la traza, o null si ese periodo no tiene cifra.
 */
export function trazar(data, periodo) {
  if (!data || data[periodo]?.monto == null) return null;
  if (periodo === "semana" && data.semana.fuentes) return semana(data);
  if (periodo === "mes" && data.mes.fuentes) return mes(data);
  if (periodo === "hoy" && data.hoy.desglose && data.semana.monto != null) return hoy(data);
  return null;
}
